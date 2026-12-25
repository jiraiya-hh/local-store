//! Stock: what was bought, at which rate, and what is left. The oldest pieces go first.

use crate::db::{json_of, share, to_baht, to_kyat};
use crate::error::{refuse, Result};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::Value;

const MOST_PIECES: i64 = 100_000;
const MOST_MONEY: i64 = 10_000_000_000;

/// Pieces that can still be sold: on the shelf and not in an open order.
const FREE: &str = "(SELECT coalesce(sum(remaining), 0) FROM batch WHERE item_id = i.id)
	- (SELECT coalesce(sum(l.qty), 0) FROM sale_line l JOIN sale s ON s.id = l.sale_id
	   WHERE l.item_id = i.id AND s.status = 'open')";
/// "Shirt, M, blue"
pub const FULL_NAME: &str = "i.name || iif(i.size = '', '', ', ' || i.size)
	|| iif(i.colour = '', '', ', ' || i.colour)";

#[derive(Deserialize)]
pub struct Bought {
	/// Made by the screen, so that a purchase sent twice is saved once.
	pub key: String,
	/// The shop's own short code; may be empty.
	pub code: String,
	pub name: String,
	pub size: String,
	pub colour: String,
	/// The selling price of one piece, in hundredths of a baht.
	pub price: i64,
	pub qty: i64,
	pub currency: String,
	/// The price of all pieces together, in hundredths of the currency.
	pub goods_cents: i64,
	/// Kyat for one baht on that day, in thousandths. May be missing when kyat were paid;
	/// then the cost in baht is not known.
	pub rate_milli: Option<i64>,
	/// Transport, customs and so on for the whole purchase, in kyat.
	pub extra: i64,
}

pub fn stock_in(conn: &mut Connection, b: &Bought) -> Result<()> {
	let work = conn.transaction()?;
	add(&work, b)?;
	Ok(work.commit()?)
}

/// Adds one purchase; the caller saves it. A purchase sent twice is saved once.
pub fn add(work: &Connection, b: &Bought) -> Result<()> {
	check(b)?;
	let rate = match (b.currency.as_str(), b.rate_milli) {
		("MMK", _) => 1000,
		("THB", Some(rate)) => rate,
		("THB", None) => return refuse("Write how many kyat you paid for one baht."),
		_ => return refuse("Choose baht or kyat."),
	};
	let total = to_kyat(b.goods_cents, rate) + b.extra;
	let total_thb = b.rate_milli.map(|baht| match b.currency.as_str() {
		"THB" => b.goods_cents + to_baht(b.extra, baht),
		_ => to_baht(total, baht),
	});
	let known: bool = work.query_row(
		"SELECT EXISTS (SELECT 1 FROM batch WHERE request_key = ?)",
		[&b.key],
		|r| r.get(0),
	)?;
	if known {
		return Ok(());
	}
	let item = item_of(work, b)?;
	work.execute(
		"INSERT INTO batch (item_id, request_key, qty, remaining, currency, goods_cents,
			cost_cents, rate_milli, baht_milli, extra, total, value, total_thb, value_thb)
		 VALUES (?1, ?2, ?3, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10, ?11, ?11)",
		params![
			item,
			b.key,
			b.qty,
			b.currency,
			b.goods_cents,
			share(b.goods_cents, 1, b.qty),
			rate,
			b.rate_milli,
			b.extra,
			total,
			total_thb
		],
	)?;
	Ok(())
}

/// Refuses a purchase with something missing or out of reach.
fn check(b: &Bought) -> Result<()> {
	if b.name.trim().is_empty() {
		return refuse("Write the name of the item.");
	}
	if !(1..=MOST_PIECES).contains(&b.qty) {
		return refuse("Write how many pieces.");
	}
	let cents = 0..=MOST_MONEY * 100;
	if !cents.contains(&b.goods_cents)
		|| !cents.contains(&b.price)
		|| !(0..=MOST_MONEY).contains(&b.extra)
	{
		return refuse("Check the prices.");
	}
	if b.rate_milli.is_some_and(|r| !(1..=100_000_000).contains(&r)) {
		return refuse("Write how many kyat you paid for one baht.");
	}
	Ok(())
}

/// The item a purchase belongs to, made if it is new, with its new price and code.
fn item_of(work: &Connection, b: &Bought) -> Result<i64> {
	let name = b.name.trim();
	let item = work.query_row(
		"INSERT INTO item (name, size, colour, price, price_thb) VALUES (?, ?, ?, 0, ?)
		 ON CONFLICT DO UPDATE SET price_thb = excluded.price_thb RETURNING id",
		params![name, b.size.trim(), b.colour.trim(), b.price],
		|r| r.get(0),
	)?;
	share_code(work, name, b.code.trim())?;
	Ok(item)
}

/// The item name a code stands for.
pub fn name_of(conn: &Connection, code: &str) -> Result<Option<String>> {
	Ok(conn.query_row(
		"SELECT name FROM item WHERE code = ? AND code != '' ORDER BY id LIMIT 1",
		[code],
		|r| r.get(0),
	)
	.optional()?)
}

/// Gives all sizes of a name the same code. Without a new code they keep the one they have.
pub fn share_code(conn: &Connection, name: &str, code: &str) -> Result<()> {
	if let Some(owner) = name_of(conn, code)? {
		if owner.to_lowercase() != name.to_lowercase() {
			return refuse(format!("The code {code} already belongs to {owner}."));
		}
	}
	conn.execute(
		"UPDATE item SET code = iif(?2 != '', ?2,
			(SELECT coalesce(max(code), '') FROM item WHERE name = ?1))
		 WHERE name = ?1",
		params![name, code],
	)?;
	Ok(())
}

/// Changes what the shop calls an item, in all its sizes. Stock and sales stay with it.
pub fn rename(conn: &mut Connection, item: i64, name: &str, code: &str) -> Result<()> {
	let (name, code) = (name.trim(), code.trim());
	if name.is_empty() {
		return refuse("Write the name of the item.");
	}
	let work = conn.transaction()?;
	let old: String =
		work.query_row("SELECT name FROM item WHERE id = ?", [item], |r| r.get(0))?;
	let taken: bool = work.query_row(
		"SELECT EXISTS (SELECT 1 FROM item WHERE name = ?1 AND name != ?2)",
		[name, &old],
		|r| r.get(0),
	)?;
	if taken {
		return refuse(format!("There is already an item called {name}."));
	}
	work.execute("UPDATE item SET name = ?, code = '' WHERE name = ?", [name, &old])?;
	share_code(&work, name, code)?;
	Ok(work.commit()?)
}

/// Takes back a purchase entered by mistake, as long as nothing was sold from it.
pub fn undo_stock_in(conn: &mut Connection, batch: i64) -> Result<()> {
	let work = conn.transaction()?;
	let found: Option<(i64, i64, bool)> = work
		.query_row(
			"SELECT item_id, qty, EXISTS (SELECT 1 FROM taken WHERE batch_id = batch.id)
			 FROM batch WHERE id = ?",
			[batch],
			|r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
		)
		.optional()?;
	let Some((item, qty, used)) = found else {
		return refuse("This purchase is already removed.");
	};
	if used || free(&work, item)? < qty {
		return refuse("Pieces of this purchase are already sold or ordered.");
	}
	work.execute("DELETE FROM batch WHERE id = ?", [batch])?;
	Ok(work.commit()?)
}

pub fn free(conn: &Connection, item: i64) -> Result<i64> {
	let sql = format!("SELECT {FREE} FROM item i WHERE i.id = ?");
	Ok(conn.query_row(&sql, [item], |r| r.get(0)).optional()?.unwrap_or(0))
}

/// What pieces cost, in kyat and in hundredths of a baht if a rate is known.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Cost {
	pub kyat: i64,
	pub baht: Option<i64>,
}

impl Cost {
	const NOTHING: Cost = Cost { kyat: 0, baht: Some(0) };

	fn part(self, pieces: i64, of: i64) -> Cost {
		Cost {
			kyat: share(self.kyat, pieces, of),
			baht: self.baht.map(|b| share(b, pieces, of)),
		}
	}

	fn plus(self, more: Cost) -> Cost {
		Cost {
			kyat: self.kyat + more.kyat,
			baht: self.baht.zip(more.baht).map(|(a, b)| a + b),
		}
	}
}

/// Takes pieces off the shelf, oldest purchase first, and returns what they cost.
pub fn take(conn: &Connection, item: i64, qty: i64, line: Option<i64>) -> Result<Cost> {
	let batches = {
		let mut found = conn.prepare(
			"SELECT id, remaining, value, value_thb FROM batch
			 WHERE item_id = ? AND remaining > 0 ORDER BY id",
		)?;
		let rows = found.query_map([item], |r| {
			let value = Cost { kyat: r.get(2)?, baht: r.get(3)? };
			Ok((r.get(0)?, r.get(1)?, value))
		})?;
		rows.collect::<rusqlite::Result<Vec<(i64, i64, Cost)>>>()?
	};
	let (mut wanted, mut cost) = (qty, Cost::NOTHING);
	for (batch, remaining, value) in batches {
		let now = wanted.min(remaining);
		if now == 0 {
			break;
		}
		let part = value.part(now, remaining);
		conn.execute(
			"UPDATE batch SET remaining = remaining - ?, value = value - ?,
				value_thb = value_thb - ?
			 WHERE id = ?",
			params![now, part.kyat, part.baht, batch],
		)?;
		conn.execute(
			"INSERT INTO taken (batch_id, line_id, qty, cost, cost_thb)
			 VALUES (?, ?, ?, ?, ?)",
			params![batch, line, now, part.kyat, part.baht],
		)?;
		wanted -= now;
		cost = cost.plus(part);
	}
	if wanted > 0 {
		return refuse("There are not enough pieces in stock.");
	}
	Ok(cost)
}

/// Puts sold pieces back where they came from and returns what they had cost.
pub fn put_back(conn: &Connection, line: i64, qty: i64) -> Result<Cost> {
	let taken = {
		let mut found = conn.prepare(
			"SELECT id, batch_id, qty - back_qty, cost - back_cost, cost_thb - back_thb
			 FROM taken
			 WHERE line_id = ? AND back_qty < qty ORDER BY id DESC",
		)?;
		let rows = found.query_map([line], |r| {
			let cost = Cost { kyat: r.get(3)?, baht: r.get(4)? };
			Ok((r.get(0)?, r.get(1)?, r.get(2)?, cost))
		})?;
		rows.collect::<rusqlite::Result<Vec<(i64, i64, i64, Cost)>>>()?
	};
	let (mut wanted, mut cost) = (qty, Cost::NOTHING);
	for (id, batch, out, out_cost) in taken {
		let now = wanted.min(out);
		if now == 0 {
			break;
		}
		let part = out_cost.part(now, out);
		conn.execute(
			"UPDATE taken SET back_qty = back_qty + ?, back_cost = back_cost + ?,
				back_thb = back_thb + coalesce(?, 0) WHERE id = ?",
			params![now, part.kyat, part.baht, id],
		)?;
		conn.execute(
			"UPDATE batch SET remaining = remaining + ?, value = value + ?,
				value_thb = value_thb + ?
			 WHERE id = ?",
			params![now, part.kyat, part.baht, batch],
		)?;
		wanted -= now;
		cost = cost.plus(part);
	}
	Ok(cost)
}

/// Pieces that leave without a sale: damaged, lost, given away.
pub fn write_off(conn: &mut Connection, item: i64, qty: i64, reason: &str) -> Result<()> {
	let work = conn.transaction()?;
	if qty < 1 || qty > free(&work, item)? {
		return refuse("There are not that many free pieces.");
	}
	let before: i64 =
		work.query_row("SELECT coalesce(max(id), 0) FROM taken", [], |r| r.get(0))?;
	let cost = take(&work, item, qty, None)?;
	work.execute(
		"INSERT INTO write_off (item_id, qty, reason, cost, cost_thb)
		 VALUES (?, ?, ?, ?, ?)",
		params![item, qty, reason, cost.kyat, cost.baht],
	)?;
	work.execute(
		"UPDATE taken SET write_off_id = ? WHERE id > ?",
		[work.last_insert_rowid(), before],
	)?;
	Ok(work.commit()?)
}

/// Puts the pieces of a mistaken entry back where they came from. Entries from before
/// 0.7.0 do not know where that was.
pub fn undo_write_off(conn: &mut Connection, id: i64) -> Result<()> {
	let work = conn.transaction()?;
	work.execute(
		"UPDATE batch SET remaining = remaining + t.qty, value = value + t.cost,
			value_thb = value_thb + t.cost_thb
		 FROM taken t WHERE t.batch_id = batch.id AND t.write_off_id = ?",
		[id],
	)?;
	if work.execute("DELETE FROM taken WHERE write_off_id = ?", [id])? == 0 {
		return refuse("This entry is already removed.");
	}
	work.execute("DELETE FROM write_off WHERE id = ?", [id])?;
	Ok(work.commit()?)
}

/// The selling price of one piece, in hundredths of a baht.
pub fn set_price(conn: &Connection, item: i64, price: i64) -> Result<()> {
	if !(0..=MOST_MONEY * 100).contains(&price) {
		return refuse("Check the price.");
	}
	conn.execute("UPDATE item SET price_thb = ? WHERE id = ?", [price, item])?;
	Ok(())
}

/// Today's rates; the selling rate may be left out.
pub fn set_rate(conn: &Connection, buy_milli: i64, sell_milli: Option<i64>) -> Result<()> {
	let sensible = 1..=100_000_000;
	if !sensible.contains(&buy_milli) || sell_milli.is_some_and(|s| !sensible.contains(&s)) {
		return refuse("Write how many kyat one baht is.");
	}
	conn.execute(
		"INSERT INTO rate (buy_milli, sell_milli) VALUES (?, ?)",
		params![buy_milli, sell_milli],
	)?;
	Ok(())
}

/// The last rates written, or null; `before` are the last ones of an earlier day.
pub fn rate(conn: &Connection) -> Result<Value> {
	json_of(
		conn,
		"SELECT coalesce((SELECT json_object('at', at, 'buy_milli', buy_milli,
			'sell_milli', sell_milli, 'before', (SELECT json_object('at', b.at,
				'buy_milli', b.buy_milli, 'sell_milli', b.sell_milli) FROM rate b
				WHERE date(b.at, 'unixepoch', 'localtime')
					< date(r.at, 'unixepoch', 'localtime')
				ORDER BY b.id DESC LIMIT 1))
		 FROM rate r ORDER BY id DESC LIMIT 1), 'null')",
		&[],
	)
}

/// What the order phone may see: no costs.
pub fn for_sale(conn: &Connection) -> Result<Value> {
	let sql =
		format!("SELECT json_group_array(json_object('id', id, 'code', code, 'name', name,
			'size', size, 'colour', colour, 'price', price_thb, 'free', free)) FROM (
		 SELECT i.*, {FREE} free FROM item i
		 WHERE free > 0 AND price_thb IS NOT NULL ORDER BY i.name, i.id)");
	json_of(conn, &sql, &[])
}

/// What one piece of the last purchase would cost now, in hundredths of a baht; null without
/// a rate. Kyat are bought by selling baht, so that rate counts if it was written.
const AGAIN: &str = "(SELECT CAST(round((
		iif(n.currency = 'THB', n.goods_cents, n.goods_cents * 1000.0 / t.milli)
		+ iif(n.extra = 0, 0, n.extra * 100000.0 / t.milli)) / n.qty) AS INTEGER)
	 FROM batch n LEFT JOIN (SELECT coalesce(sell_milli, buy_milli) milli FROM rate
		ORDER BY id DESC LIMIT 1) t
	 WHERE n.id = (SELECT max(id) FROM batch WHERE item_id = i.id AND cost_state != 1))";

/// The last purchases of an item; those without a cost first.
const BATCHES: &str = "(SELECT json_group_array(json_object('id', id, 'at', at,
		'cost_state', cost_state, 'qty', qty, 'remaining', remaining,
		'currency', currency, 'goods_cents', goods_cents, 'rate_milli', rate_milli,
		'baht_milli', baht_milli, 'extra', extra, 'total', total, 'total_thb', total_thb))
	 FROM (SELECT * FROM batch WHERE item_id = i.id
		ORDER BY cost_state = 1 DESC, id DESC LIMIT 10))";

/// Everything about the stock, for the main screen. `no_cost` counts purchases whose cost
/// nobody wrote yet. `old_price` is a price in kyat from before 0.7.0, for an item without a
/// price in baht.
pub fn list(conn: &Connection) -> Result<Value> {
	let sql =
		format!("SELECT json_group_array(json_object('id', id, 'code', code, 'name', name,
			'size', size, 'colour', colour, 'price', price_thb,
			'old_price', iif(price_thb IS NULL, price, NULL), 'free', free,
			'pieces', pieces, 'value', value, 'value_thb', value_thb, 'again', again,
			'no_cost', no_cost, 'batches', json(batches))) FROM (
		 SELECT i.*, {FREE} free, {AGAIN} again, {BATCHES} batches,
			(SELECT coalesce(sum(remaining), 0) FROM batch WHERE item_id = i.id) pieces,
			(SELECT coalesce(sum(value), 0) FROM batch WHERE item_id = i.id) value,
			(SELECT iif(count(*) = count(value_thb), sum(value_thb), NULL) FROM batch
			 WHERE item_id = i.id AND remaining > 0) value_thb,
			(SELECT count(*) FROM batch
			 WHERE item_id = i.id AND cost_state = 1) no_cost
		 FROM item i WHERE EXISTS (SELECT 1 FROM batch WHERE item_id = i.id)
		 ORDER BY i.name, i.id)");
	json_of(conn, &sql, &[])
}
