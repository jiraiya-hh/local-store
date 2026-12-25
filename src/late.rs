//! Clothes that were in the shop but not yet in the program. The seller adds them while
//! selling; the owner writes later what they had cost.

use crate::db::{to_baht, to_kyat};
use crate::error::{refuse, Result};
use crate::stock;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;

/// An item the seller did not find in the list.
#[derive(Deserialize)]
pub struct Unlisted {
	pub name: String,
	pub size: String,
	pub colour: String,
	/// The selling price of one piece, in hundredths of a baht.
	pub price: i64,
	pub qty: i64,
	/// More pieces of it that stay in the shop.
	pub left: i64,
}

/// What one piece had cost, transport included.
#[derive(Deserialize)]
pub struct Paid {
	pub currency: String,
	/// In hundredths of the currency.
	pub cents: i64,
	/// Kyat for one baht on the day it was bought, in thousandths.
	pub rate_milli: i64,
}

/// Puts the pieces into stock without a cost and returns the item. An item that is already
/// there keeps its price.
pub fn add(work: &Connection, key: &str, u: &Unlisted) -> Result<i64> {
	let (name, size, colour) = (u.name.trim(), u.size.trim(), u.colour.trim());
	if name.is_empty() {
		return refuse("Write the name of the item.");
	}
	if !(1..=1000).contains(&u.qty) || !(0..=100_000).contains(&u.left) {
		return refuse("Write how many pieces.");
	}
	if !(0..=100_000_000).contains(&u.price) {
		return refuse("Check the price.");
	}
	let item: i64 = work.query_row(
		"INSERT INTO item (name, size, colour, price, price_thb) VALUES (?, ?, ?, 0, ?)
		 ON CONFLICT DO UPDATE SET price_thb = coalesce(price_thb, excluded.price_thb) RETURNING id",
		params![name, size, colour, u.price],
		|r| r.get(0),
	)?;
	// Otherwise the same pieces would be counted twice.
	if stock::free(work, item)? > 0 {
		return refuse(format!("{name} is already in the list. Choose it there."));
	}
	stock::share_code(work, name, "")?;
	work.execute(
		"INSERT INTO batch (item_id, request_key, qty, remaining, currency, cost_cents, rate_milli,
			extra, total, value, total_thb, value_thb, cost_state)
		 VALUES (?1, ?2, ?3, ?3, 'MMK', 0, 1000, 0, 0, 0, 0, 0, 1)",
		params![item, key, u.qty + u.left],
	)?;
	Ok(item)
}

/// Writes what the pieces of a batch had cost, also those already sold, returned or lost. The
/// other batches of the item that still have no cost get the same one.
pub fn set_cost(conn: &mut Connection, batch: i64, p: &Paid) -> Result<()> {
	if !(0..=1_000_000_000_000).contains(&p.cents) {
		return refuse("Check the price.");
	}
	if !(1..=100_000_000).contains(&p.rate_milli) {
		return refuse("Write how many kyat one baht is.");
	}
	let (rate, kyat, baht) = match p.currency.as_str() {
		"THB" => (p.rate_milli, to_kyat(p.cents, p.rate_milli), p.cents),
		"MMK" if p.cents % 100 != 0 => return refuse("Write the amount in whole kyat."),
		"MMK" => (1000, p.cents / 100, to_baht(p.cents / 100, p.rate_milli)),
		_ => return refuse("Choose baht or kyat."),
	};
	let work = conn.transaction()?;
	let state = work
		.query_row("SELECT cost_state FROM batch WHERE id = ?", [batch], |r| {
			r.get::<_, i64>(0)
		})
		.optional()?;
	if !matches!(state, Some(1 | 2)) {
		return refuse("The cost of this purchase cannot be changed.");
	}
	let batches = {
		let mut found = work.prepare(
			"SELECT id, total / qty, total_thb / qty FROM batch WHERE id = ?1 OR (?2 = 1 AND cost_state = 1
				AND item_id = (SELECT item_id FROM batch WHERE id = ?1))",
		)?;
		let rows = found.query_map(params![batch, state], |r| {
			Ok((r.get(0)?, r.get(1)?, r.get(2)?))
		})?;
		rows.collect::<rusqlite::Result<Vec<(i64, i64, i64)>>>()?
	};
	for (id, old_kyat, old_baht) in batches {
		// One piece costs a whole number, so every sum below is exact.
		work.execute(
			"UPDATE batch SET currency = ?2, cost_cents = ?3, goods_cents = qty * ?3, rate_milli = ?4,
				baht_milli = ?5, total = qty * ?6, value = remaining * ?6, total_thb = qty * ?7,
				value_thb = remaining * ?7, cost_state = 2 WHERE id = ?1",
			params![id, p.currency, p.cents, rate, p.rate_milli, kyat, baht],
		)?;
		work.execute(
			"UPDATE taken SET cost = qty * ?2, back_cost = back_qty * ?2, cost_thb = qty * ?3,
				back_thb = back_qty * ?3 WHERE batch_id = ?1",
			[id, kyat, baht],
		)?;
		work.execute(
			"UPDATE write_off SET (cost, cost_thb) = (SELECT sum(cost), iif(count(*) = count(cost_thb),
				sum(cost_thb), NULL) FROM taken WHERE write_off_id = write_off.id)
			 WHERE id IN (SELECT write_off_id FROM taken WHERE batch_id = ?)",
			[id],
		)?;
		for (comeback, pieces) in came_back(&work, id)? {
			work.execute(
				"UPDATE comeback SET cost = cost + ?2, cost_thb = cost_thb + ?3 WHERE id = ?1",
				[
					comeback,
					pieces * (kyat - old_kyat),
					pieces * (baht - old_baht),
				],
			)?;
		}
	}
	Ok(work.commit()?)
}

/// How many pieces of the batch each return brought back. A line may have pieces of several
/// batches; `stock::put_back` fills them from the newest to the oldest, and so does this.
fn came_back(conn: &Connection, batch: i64) -> Result<Vec<(i64, i64)>> {
	let pairs = |sql: &str, id: i64| -> Result<Vec<(i64, i64)>> {
		let mut found = conn.prepare(sql)?;
		let rows = found.query_map([id], |r| Ok((r.get(0)?, r.get(1)?)))?;
		Ok(rows.collect::<rusqlite::Result<_>>()?)
	};
	let mut result = Vec::new();
	let lines = pairs(
		"SELECT DISTINCT line_id, 0 FROM taken WHERE batch_id = ? AND back_qty > 0",
		batch,
	)?;
	for (line, _) in lines {
		let mut returns = pairs(
			"SELECT id, qty FROM comeback WHERE line_id = ? ORDER BY id DESC",
			line,
		)?;
		let sources = pairs(
			"SELECT batch_id, back_qty FROM taken WHERE line_id = ? AND back_qty > 0 ORDER BY id DESC",
			line,
		)?;
		for (source, mut pieces) in sources {
			while pieces > 0 {
				let Some((comeback, open)) = returns.last_mut() else {
					break;
				};
				let now = pieces.min(*open);
				if source == batch {
					result.push((*comeback, now));
				}
				pieces -= now;
				*open -= now;
				if *open == 0 {
					returns.pop();
				}
			}
		}
	}
	Ok(result)
}
