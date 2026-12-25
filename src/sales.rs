//! Orders, payment and returns.

use crate::db::{json_of, share, to_baht, to_kyat};
use crate::error::{refuse, Result};
use crate::late::{self, Unlisted};
use crate::stock;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

#[derive(Deserialize)]
pub struct Wanted {
	pub item_id: i64,
	pub qty: i64,
}

#[derive(Deserialize)]
pub struct Order {
	pub seller: String,
	/// Made by the phone, so an order sent twice is saved once.
	pub key: String,
	pub lines: Vec<Wanted>,
	/// Items the seller did not find in the list.
	#[serde(default)]
	pub unlisted: Vec<Unlisted>,
	#[serde(default)]
	pub delivery: Option<Delivery>,
}

#[derive(Deserialize)]
pub struct Delivery {
	/// Name, place and phone number, as the shop writes them.
	pub address: String,
	/// What the customer pays for it, in hundredths of a baht.
	pub fee: i64,
}

#[derive(Deserialize)]
pub struct Payment {
	pub currency: String,
	/// What the customer agreed to pay, delivery included, in hundredths of the currency.
	pub due_cents: i64,
	pub received_cents: i64,
	/// Kyat for one baht today, in thousandths.
	pub rate_milli: Option<i64>,
}

/// Money to give back, in hundredths of the currency the customer paid in.
#[derive(Serialize, Debug, PartialEq)]
pub struct Refund {
	pub currency: String,
	pub cents: i64,
}

/// Saves an order and holds its pieces, so that nobody else can sell them.
pub fn place(conn: &mut Connection, order: &Order) -> Result<i64> {
	let work = conn.transaction()?;
	let earlier = work
		.query_row("SELECT id FROM sale WHERE request_key = ?", [&order.key], |r| r.get(0))
		.optional()?;
	if let Some(id) = earlier {
		return Ok(id);
	}
	let wanted = pieces_wanted(order)?;
	let (deliver, address, fee) = where_to(order)?;
	work.execute(
		"INSERT INTO sale (seller, request_key, deliver, address, fee_thb)
		 VALUES (?, ?, ?, ?, ?)",
		params![order.seller, order.key, deliver, address, fee],
	)?;
	let sale = work.last_insert_rowid();
	for (item, qty) in wanted {
		hold(&work, sale, item, qty)?;
	}
	// After the listed ones: when all listed pieces are taken, there may be more in the shop.
	for (n, new) in order.unlisted.iter().enumerate() {
		let item = late::add(&work, &format!("{}/{n}", order.key), new)?;
		let name = full_name(&work, item)?;
		write_line(&work, sale, item, &name, new.price, new.qty)?;
	}
	work.commit()?;
	Ok(sale)
}

/// How many pieces of each listed item the order wants, an item chosen twice added up.
fn pieces_wanted(order: &Order) -> Result<BTreeMap<i64, i64>> {
	let mut wanted = BTreeMap::new();
	for line in &order.lines {
		if !(1..=1000).contains(&line.qty) {
			return refuse("Choose at least one item.");
		}
		*wanted.entry(line.item_id).or_insert(0) += line.qty;
	}
	if wanted.is_empty() && order.unlisted.is_empty() {
		return refuse("Choose at least one item.");
	}
	Ok(wanted)
}

/// Whether to deliver, where to, and the fee in hundredths of a baht.
fn where_to(order: &Order) -> Result<(bool, &str, i64)> {
	match &order.delivery {
		None => Ok((false, "", 0)),
		Some(d) if d.address.trim().is_empty() => refuse("Write where to deliver."),
		Some(d) if !(0..=100_000_000).contains(&d.fee) => refuse("Check the delivery fee."),
		Some(d) => Ok((true, d.address.trim(), d.fee)),
	}
}

/// Adds a listed item to an order, if enough pieces are free.
fn hold(work: &Connection, sale: i64, item: i64, qty: i64) -> Result<()> {
	let price: Option<i64> = work
		.query_row("SELECT price_thb FROM item WHERE id = ?", [item], |r| r.get(0))
		.optional()?
		.flatten();
	let Some(price) = price else {
		return refuse("This item is no longer sold.");
	};
	let name = full_name(work, item)?;
	let free = stock::free(work, item)?;
	if free < qty {
		return refuse(format!("Only {free} left: {name}"));
	}
	write_line(work, sale, item, &name, price, qty)
}

fn full_name(conn: &Connection, item: i64) -> Result<String> {
	let sql = format!("SELECT {} FROM item i WHERE id = ?", stock::FULL_NAME);
	Ok(conn.query_row(&sql, [item], |r| r.get(0))?)
}

fn write_line(
	work: &Connection,
	sale: i64,
	item: i64,
	name: &str,
	price: i64,
	qty: i64,
) -> Result<()> {
	work.execute(
		"INSERT INTO sale_line (sale_id, item_id, name, price, qty) VALUES (?, ?, ?, ?, ?)",
		params![sale, item, name, price, qty],
	)?;
	Ok(())
}

/// Takes the money for the agreed amount, which may be lower than the price tags. The sale
/// is kept in kyat and in baht at today's rate.
pub fn pay(conn: &mut Connection, sale: i64, p: &Payment) -> Result<()> {
	let work = conn.transaction()?;
	let full = full_price(&work, sale)?;
	let fee_thb: i64 =
		work.query_row("SELECT fee_thb FROM sale WHERE id = ?", [sale], |r| r.get(0))?;
	let a = agreed(p, full, fee_thb)?;
	let received = if p.currency == "MMK" { p.received_cents / 100 } else { a.total + a.fee };
	close(&work, sale, "paid")?;
	work.execute(
		"UPDATE sale SET currency = ?, rate_milli = ?, due_cents = ?, received_cents = ?,
			total = ?, total_thb = ?, fee = ?, received = ? WHERE id = ?",
		params![
			p.currency,
			a.rate,
			p.due_cents,
			p.received_cents,
			a.total,
			a.total_thb,
			a.fee,
			received,
			sale
		],
	)?;
	let lines = {
		let mut lines =
			work.prepare("SELECT id, item_id, qty FROM sale_line WHERE sale_id = ?")?;
		let found = lines.query_map([sale], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
		found.collect::<rusqlite::Result<Vec<(i64, i64, i64)>>>()?
	};
	for (line, item, qty) in lines {
		stock::take(&work, item, qty, Some(line))?;
	}
	Ok(work.commit()?)
}

/// The agreed amount without the delivery fee, in both moneys.
struct Agreed {
	rate: i64,
	/// In kyat.
	total: i64,
	/// In hundredths of a baht.
	total_thb: i64,
	/// The delivery fee in kyat.
	fee: i64,
}

/// Checks a payment against the price tags. `full` and `fee_thb` are in hundredths of a baht.
fn agreed(p: &Payment, full: i64, fee_thb: i64) -> Result<Agreed> {
	if !(0..=1_000_000_000_000).contains(&p.due_cents) {
		return refuse("Check the agreed price.");
	}
	if p.received_cents < p.due_cents {
		return refuse("The money received is less than the price.");
	}
	let Some(rate) = p.rate_milli.filter(|r| (1..=100_000_000).contains(r)) else {
		return refuse("Write how many kyat one baht is today.");
	};
	let fee = to_kyat(fee_thb, rate);
	let (total, total_thb, most) = match p.currency.as_str() {
		"THB" => {
			let total_thb = p.due_cents - fee_thb;
			(to_kyat(total_thb, rate), total_thb, full)
		}
		"MMK" if p.due_cents % 100 != 0 => {
			return refuse("Write the amount in whole kyat.");
		}
		"MMK" => {
			let kyat = p.due_cents / 100;
			// Whole notes may be a little more than the price tags.
			let most = full + to_baht(1000, rate);
			(kyat - fee, to_baht(kyat, rate) - fee_thb, most)
		}
		_ => return refuse("Choose baht or kyat."),
	};
	if total_thb > most {
		return refuse("The agreed price cannot be higher than the full price.");
	}
	if total < 0 || total_thb < 0 {
		return refuse("The agreed price is less than the delivery fee.");
	}
	Ok(Agreed { rate, total, total_thb, fee })
}

pub fn cancel(conn: &Connection, sale: i64) -> Result<()> {
	close(conn, sale, "cancelled")
}

fn close(conn: &Connection, sale: i64, status: &str) -> Result<()> {
	let saved = conn.execute(
		"UPDATE sale SET status = ?, closed_at = unixepoch() WHERE id = ? AND status = 'open'",
		params![status, sale],
	)?;
	if saved == 0 {
		return refuse("This order is already paid or cancelled.");
	}
	Ok(())
}

fn full_price(conn: &Connection, sale: i64) -> Result<i64> {
	Ok(conn.query_row(
		"SELECT coalesce(sum(price * qty), 0) FROM sale_line WHERE sale_id = ?",
		[sale],
		|r| r.get(0),
	)?)
}

/// A paid delivery has left the shop.
pub fn send(conn: &Connection, sale: i64) -> Result<()> {
	let saved = conn.execute(
		"UPDATE sale SET gone_at = unixepoch()
		 WHERE id = ? AND deliver AND status = 'paid' AND gone_at IS NULL",
		[sale],
	)?;
	if saved == 0 {
		return refuse("This order is already sent.");
	}
	Ok(())
}

/// A line of a paid order.
struct Sold {
	sale: i64,
	currency: String,
	total: i64,
	total_thb: Option<i64>,
	price: i64,
	qty: i64,
	returned: i64,
}

/// Takes sold pieces back into stock and returns the money to give back. `returned` is how
/// many the screen showed as returned before, so that a second tap does nothing.
pub fn give_back(conn: &mut Connection, line: i64, qty: i64, returned: i64) -> Result<Refund> {
	let work = conn.transaction()?;
	let Some(sold) = sold_line(&work, line)? else {
		return refuse("This order is not paid.");
	};
	if sold.returned != returned {
		return refuse("This return is already saved.");
	}
	if qty < 1 || qty > sold.qty - sold.returned {
		return refuse("That is more than was sold.");
	}
	let (refund, refund_thb) = refund_of(&work, &sold, qty)?;
	let cents = match refund_thb {
		Some(baht) if sold.currency == "THB" => baht,
		_ => refund * 100,
	};
	let cost = stock::put_back(&work, line, qty)?;
	work.execute("UPDATE sale_line SET returned = returned + ? WHERE id = ?", [qty, line])?;
	work.execute(
		"INSERT INTO comeback (line_id, qty, refund, refund_cents, refund_thb, cost, cost_thb)
		 VALUES (?, ?, ?, ?, ?, ?, ?)",
		params![line, qty, refund, cents, refund_thb, cost.kyat, cost.baht],
	)?;
	work.commit()?;
	Ok(Refund { currency: sold.currency, cents })
}

fn sold_line(conn: &Connection, line: i64) -> Result<Option<Sold>> {
	let found = conn.query_row(
		"SELECT s.id, s.currency, s.total, s.total_thb, l.price, l.qty, l.returned
		 FROM sale_line l JOIN sale s ON s.id = l.sale_id
		 WHERE l.id = ? AND s.status = 'paid'",
		[line],
		|r| {
			Ok(Sold {
				sale: r.get(0)?,
				currency: r.get(1)?,
				total: r.get(2)?,
				total_thb: r.get(3)?,
				price: r.get(4)?,
				qty: r.get(5)?,
				returned: r.get(6)?,
			})
		},
	);
	Ok(found.optional()?)
}

/// What the pieces were really paid with, in kyat and in hundredths of a baht at the rate of
/// that day. It is the share of all returns so far less what was given back before, so that
/// a whole order returned in parts gives back exactly what was paid.
fn refund_of(conn: &Connection, sold: &Sold, qty: i64) -> Result<(i64, Option<i64>)> {
	let full = full_price(conn, sold.sale)?;
	let (tags, before, before_thb): (i64, i64, i64) = conn.query_row(
		"SELECT (SELECT sum(price * returned) FROM sale_line WHERE sale_id = ?1),
			(SELECT coalesce(sum(c.refund), 0) FROM comeback c
			 JOIN sale_line l ON l.id = c.line_id WHERE l.sale_id = ?1),
			(SELECT coalesce(sum(c.refund_thb), 0) FROM comeback c
			 JOIN sale_line l ON l.id = c.line_id WHERE l.sale_id = ?1)",
		[sold.sale],
		|r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
	)?;
	if full == 0 {
		return Ok((0, sold.total_thb.map(|_| 0)));
	}
	let part = |amount, before| share(amount, tags + sold.price * qty, full) - before;
	Ok((part(sold.total, before), sold.total_thb.map(|t| part(t, before_thb))))
}

/// Open orders, oldest first, and the last closed ones.
pub fn list(conn: &Connection) -> Result<Value> {
	json_of(
		conn,
		"SELECT json_group_array(json_object('id', id, 'seller', seller, 'status', status,
			'sent_at', sent_at, 'closed_at', closed_at, 'currency', currency,
			'rate_milli', rate_milli, 'due_cents', due_cents, 'deliver', deliver,
			'address', address, 'fee', fee_thb, 'gone_at', gone_at, 'full', tags,
			'total', total + fee, 'total_thb', total_thb + fee_thb,
			'refunded', refunded, 'lines', json(lines))) FROM (
		 SELECT s.*,
			(SELECT sum(price * qty) FROM sale_line WHERE sale_id = s.id) tags,
			(SELECT coalesce(sum(c.refund_cents), 0) FROM comeback c
			 JOIN sale_line l ON l.id = c.line_id WHERE l.sale_id = s.id) refunded,
			(SELECT json_group_array(json_object('id', id, 'name', name,
				'price', price, 'qty', qty, 'returned', returned))
			 FROM sale_line WHERE sale_id = s.id) lines
		 FROM sale s
		 WHERE s.status = 'open'
			OR (s.status = 'paid' AND s.deliver AND s.gone_at IS NULL)
			OR s.id IN (SELECT id FROM sale WHERE status = 'paid'
				ORDER BY closed_at DESC, id DESC LIMIT 40)
		 ORDER BY s.status != 'open', iif(s.status = 'open', s.id, -s.closed_at), -s.id)",
		&[],
	)
}

#[cfg(test)]
#[path = "shop_tests.rs"]
mod tests;
