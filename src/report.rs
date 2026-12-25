//! Shop expenses, and what was gained or lost between two days, in kyat and in baht.

use crate::db::{json_of, to_baht, to_kyat};
use crate::error::{refuse, Result};
use crate::stock::FULL_NAME;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Deserialize)]
pub struct Expense {
	/// Made by the screen, so that a second tap saves nothing.
	pub key: String,
	pub day: String,
	pub kind: String,
	pub note: String,
	pub currency: String,
	pub cents: i64,
}

/// An amount in kyat, and in hundredths of a baht if every part of it had a rate.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
pub struct Both {
	pub kyat: i64,
	pub baht: Option<i64>,
}

impl Both {
	fn plus(self, more: Both) -> Both {
		Both {
			kyat: self.kyat + more.kyat,
			baht: self.baht.zip(more.baht).map(|(a, b)| a + b),
		}
	}

	fn minus(self, less: Both) -> Both {
		self.plus(Both { kyat: -less.kyat, baht: less.baht.map(|b| -b) })
	}
}

fn is_day(text: &str) -> bool {
	text.len() == 10
		&& text.bytes().enumerate().all(|(i, b)| match i {
			4 | 7 => b == b'-',
			_ => b.is_ascii_digit(),
		})
}

/// Saves an expense at the rate for buying baht that was known on its day.
pub fn spend(conn: &Connection, e: &Expense) -> Result<()> {
	if !is_day(&e.day) {
		return refuse("Choose the day.");
	}
	if !["Rent", "Electricity", "Delivery", "Other", "Own use"].contains(&e.kind.as_str()) {
		return refuse("Choose what it was for.");
	}
	if !(1..=1_000_000_000_000).contains(&e.cents) {
		return refuse("Write the amount.");
	}
	// The last rate up to that day; for an earlier day, the first one ever written.
	let rate: Option<i64> = conn
		.query_row(
			"SELECT buy_milli FROM rate ORDER BY date(at, 'unixepoch', 'localtime') > ?1,
				iif(date(at, 'unixepoch', 'localtime') > ?1, id, -id) LIMIT 1",
			[&e.day],
			|r| r.get(0),
		)
		.optional()?;
	let both = match (e.currency.as_str(), rate) {
		("MMK", _) if e.cents % 100 != 0 => {
			return refuse("Write the amount in whole kyat.")
		}
		("MMK", rate) => {
			Both { kyat: e.cents / 100, baht: rate.map(|r| to_baht(e.cents / 100, r)) }
		}
		("THB", Some(rate)) => Both { kyat: to_kyat(e.cents, rate), baht: Some(e.cents) },
		("THB", None) => return refuse("Save today's rate first."),
		_ => return refuse("Choose baht or kyat."),
	};
	conn.execute(
		"INSERT OR IGNORE INTO expense
			(request_key, day, kind, note, currency, cents, total, total_thb)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
		params![
			e.key,
			e.day,
			e.kind,
			e.note.trim(),
			e.currency,
			e.cents,
			both.kyat,
			both.baht
		],
	)?;
	Ok(())
}

pub fn remove(conn: &Connection, expense: i64) -> Result<()> {
	conn.execute("DELETE FROM expense WHERE id = ?", [expense])?;
	Ok(())
}

/// The days a report is about, the first and the last one included.
struct Span<'a> {
	conn: &'a Connection,
	from: &'a str,
	to: &'a str,
}

impl Span<'_> {
	/// Adds up `kyat` and `baht` of the rows whose `day` is in this time.
	fn sum(&self, rows: &str) -> Result<Both> {
		let sql = format!("SELECT coalesce(sum(kyat), 0),
				iif(count(*) = count(baht), coalesce(sum(baht), 0), NULL)
			 FROM ({rows}) WHERE day BETWEEN ? AND ?");
		Ok(self.conn.query_row(&sql, [self.from, self.to], |r| {
			Ok(Both { kyat: r.get(0)?, baht: r.get(1)? })
		})?)
	}

	/// A number asked for with the first day as ?1 and the last as ?2.
	fn count(&self, sql: &str) -> Result<i64> {
		Ok(self.conn.query_row(sql, [self.from, self.to], |r| r.get(0))?)
	}

	fn list(&self, sql: &str) -> Result<Value> {
		json_of(self.conn, sql, &[&self.from, &self.to])
	}
}

/// What was gained or lost between two days, and where it comes from.
pub fn report(conn: &Connection, from: &str, to: &str) -> Result<Value> {
	if !is_day(from) || !is_day(to) || from > to {
		return refuse("Choose the first and the last day.");
	}
	let span = Span { conn, from, to };
	let (received, cost) = (received(&span)?, cost(&span)?);
	let fees = span.sum(
		"SELECT fee kyat, fee_thb baht, date(closed_at, 'unixepoch', 'localtime') day
		 FROM sale WHERE status = 'paid' AND fee > 0",
	)?;
	let spent = span.sum(
		"SELECT total kyat, total_thb baht, day FROM expense WHERE kind != 'Own use'",
	)?;
	// What the owner takes, in money or clothes, is not a loss of the shop.
	let own_money = span.sum(
		"SELECT total kyat, total_thb baht, day FROM expense WHERE kind = 'Own use'",
	)?;
	let own = own_money.plus(gone(&span, "reason = 'Own use or gift'")?);
	let lost = gone(&span, "reason != 'Own use or gift'")?;
	let bought = span.sum(
		"SELECT total kyat, total_thb baht, date(at, 'unixepoch', 'localtime') day FROM batch",
	)?;
	let goods = received.minus(cost);
	let gain = goods.plus(fees).minus(spent).minus(lost);
	// What the gain is measured against. Unsold stock is not in it: it has earned nothing yet.
	let put_in = cost.plus(spent).plus(lost);
	let cash = received.plus(fees).minus(spent).minus(own_money).minus(bought);
	Ok(json!({
		"pieces": pieces_sold(&span)?, "no_cost": pieces_without_cost(&span)?,
		"received": received, "cost": cost, "goods": goods, "fees": fees, "spent": spent,
		"lost": lost, "gain": gain, "own": own, "left": gain.minus(own), "put_in": put_in,
		"bought": bought, "shelf": shelf(conn)?, "cash": cash,
		"expenses": expenses(&span)?, "outs": outs(&span)?,
	}))
}

/// What customers paid for the goods, less what was given back.
fn received(span: &Span) -> Result<Both> {
	let sales = span.sum(
		"SELECT total kyat, total_thb baht, date(closed_at, 'unixepoch', 'localtime') day
		 FROM sale WHERE status = 'paid'",
	)?;
	let refunds = span.sum(
		"SELECT refund kyat, refund_thb baht, date(at, 'unixepoch', 'localtime') day
		 FROM comeback",
	)?;
	Ok(sales.minus(refunds))
}

/// What the sold pieces had cost, less those that came back.
fn cost(span: &Span) -> Result<Both> {
	let taken = span.sum(
		"SELECT t.cost kyat, t.cost_thb baht,
			date(s.closed_at, 'unixepoch', 'localtime') day
		 FROM taken t JOIN sale_line l ON l.id = t.line_id JOIN sale s ON s.id = l.sale_id",
	)?;
	let returned = span
		.sum("SELECT cost kyat, cost_thb baht, date(at, 'unixepoch', 'localtime') day
		 FROM comeback")?;
	Ok(taken.minus(returned))
}

/// What the pieces had cost that left without a sale, for `reason`.
fn gone(span: &Span, reason: &str) -> Result<Both> {
	span.sum(&format!("SELECT cost kyat, cost_thb baht, date(at, 'unixepoch', 'localtime') day
		 FROM write_off WHERE {reason}"))
}

/// What the stock had cost that is in the shop now, whatever the days.
fn shelf(conn: &Connection) -> Result<Both> {
	Ok(conn.query_row(
		"SELECT coalesce(sum(value), 0),
			iif(count(*) = count(value_thb), coalesce(sum(value_thb), 0), NULL)
		 FROM batch WHERE remaining > 0",
		[],
		|r| Ok(Both { kyat: r.get(0)?, baht: r.get(1)? }),
	)?)
}

fn pieces_sold(span: &Span) -> Result<i64> {
	span
		.count("SELECT coalesce((SELECT sum(l.qty) FROM sale_line l JOIN sale s ON s.id = l.sale_id
				WHERE s.status = 'paid'
				AND date(s.closed_at, 'unixepoch', 'localtime') BETWEEN ?1 AND ?2), 0)
			- coalesce((SELECT sum(qty) FROM comeback
				WHERE date(at, 'unixepoch', 'localtime') BETWEEN ?1 AND ?2), 0)")
}

/// Pieces that went out while nobody had written what they cost.
fn pieces_without_cost(span: &Span) -> Result<i64> {
	span.count("SELECT coalesce(sum(t.qty - t.back_qty), 0) FROM taken t
		 JOIN batch b ON b.id = t.batch_id AND b.cost_state = 1
		 LEFT JOIN sale_line l ON l.id = t.line_id LEFT JOIN sale s ON s.id = l.sale_id
		 LEFT JOIN write_off w ON w.id = t.write_off_id
		 WHERE date(coalesce(s.closed_at, w.at), 'unixepoch', 'localtime')
			BETWEEN ?1 AND ?2")
}

fn expenses(span: &Span) -> Result<Value> {
	span.list("SELECT json_group_array(json_object('id', id, 'day', day, 'kind', kind,
			'note', note, 'currency', currency, 'cents', cents)) FROM
		 (SELECT * FROM expense WHERE day BETWEEN ? AND ? ORDER BY day DESC, id DESC)")
}

/// The pieces that left without a sale, one by one.
fn outs(span: &Span) -> Result<Value> {
	span.list(&format!(
		"SELECT json_group_array(json_object('id', id, 'day', day, 'name', name,
			'qty', qty, 'reason', reason, 'kyat', cost, 'baht', cost_thb,
			'can_undo', can_undo)) FROM
		 (SELECT w.*, date(w.at, 'unixepoch', 'localtime') day, {FULL_NAME} name,
			EXISTS (SELECT 1 FROM taken WHERE write_off_id = w.id) can_undo
		  FROM write_off w JOIN item i ON i.id = w.item_id
		  WHERE day BETWEEN ? AND ? ORDER BY w.id DESC)"
	))
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::db::in_memory;
	use crate::sales::{give_back, pay, place};
	use crate::stock::{set_rate, stock_in, write_off};

	fn from<T: serde::de::DeserializeOwned>(value: Value) -> T {
		serde_json::from_value(value).unwrap()
	}

	fn expense(key: &str, day: &str, currency: &str, cents: i64) -> Expense {
		from(
			json!({ "key": key, "day": day, "kind": "Rent", "note": "", "currency": currency, "cents": cents }),
		)
	}

	/// 100 shirts for 10,000 baht at 130; everything happens on `day`.
	fn shop(day: &str) -> Connection {
		let mut conn = in_memory();
		set_rate(&conn, 150_000, Some(148_000)).unwrap();
		stock_in(&mut conn, &from(json!({ "key": "a", "code": "", "name": "Shirt", "size": "M", "colour": "",
			"price": 20000, "qty": 100, "currency": "THB", "goods_cents": 1_000_000, "rate_milli": 130_000, "extra": 0 })))
		.unwrap();
		let sale = place(
			&mut conn,
			&from(
				json!({ "seller": "a", "key": "o", "lines": [{ "item_id": 1, "qty": 3 }],
			"delivery": { "address": "x", "fee": 2000 } }),
			),
		)
		.unwrap();
		pay(&mut conn, sale, &from(json!({ "currency": "MMK", "due_cents": 6_300_000, "received_cents": 6_300_000, "rate_milli": 150_000 }))).unwrap();
		give_back(&mut conn, 1, 1, 0).unwrap();
		write_off(&mut conn, 1, 1, "Lost").unwrap();
		for (table, column) in [
			("batch", "at"),
			("sale", "closed_at"),
			("comeback", "at"),
			("write_off", "at"),
			("rate", "at"),
		] {
			conn.execute(
				&format!("UPDATE {table} SET {column} = unixepoch(?, 'utc')"),
				[format!("{day} 12:00")],
			)
			.unwrap();
		}
		conn
	}

	#[test]
	fn the_report_adds_up_in_both_moneys() {
		let conn = shop("2026-12-10");
		spend(&conn, &expense("r", "2026-12-31", "MMK", 450_000)).unwrap();
		spend(&conn, &expense("r", "2026-12-31", "MMK", 450_000)).unwrap();
		let r = report(&conn, "2026-12-01", "2026-12-31").unwrap();
		let both = |kyat: i64, baht: i64| json!({ "kyat": kyat, "baht": baht });
		assert_eq!(r["pieces"], 2);
		assert_eq!(r["received"], both(40_000, 26_667));
		assert_eq!(r["cost"], both(26_000, 20_000));
		assert_eq!(r["goods"], both(14_000, 6_667));
		assert_eq!(r["fees"], both(3_000, 2_000));
		assert_eq!(r["lost"], both(13_000, 10_000));
		assert_eq!(r["spent"], both(4_500, 3_000));
		// More kyat than before would need +; here both show a loss.
		assert_eq!(
			r["gain"],
			both(14_000 + 3_000 - 13_000 - 4_500, 6_667 + 2_000 - 10_000 - 3_000)
		);
		assert_eq!(r["put_in"], both(26_000 + 13_000 + 4_500, 33_000));
		assert_eq!(r["bought"], both(1_300_000, 1_000_000));
		assert_eq!(r["shelf"], both(97 * 13_000, 970_000));
		assert_eq!(r["cash"]["kyat"], 40_000 + 3_000 - 4_500 - 1_300_000);
		// What was bought is either sold, lost or on the shelf.
		assert_eq!(1_300_000, 26_000 + 13_000 + 97 * 13_000);
	}

	#[test]
	fn what_the_owner_takes_is_not_a_loss() {
		let day = "2026-12-10";
		let mut conn = shop(day);
		let before = report(&conn, day, day).unwrap();
		let taken = Expense { kind: "Own use".into(), ..expense("own", day, "THB", 5_000) };
		spend(&conn, &taken).unwrap();
		write_off(&mut conn, 1, 1, "Own use or gift").unwrap();
		conn.execute("UPDATE write_off SET at = (SELECT min(at) FROM write_off)", [])
			.unwrap();
		let r = report(&conn, day, day).unwrap();
		for same in ["gain", "put_in", "lost", "spent"] {
			assert_eq!(r[same], before[same], "{same}");
		}
		// 50 baht at 150, and a shirt that had cost 100 baht at 130.
		assert_eq!(r["own"], json!({ "kyat": 7_500 + 13_000, "baht": 15_000 }));
		let number = |v: &Value| v.as_i64().unwrap();
		assert_eq!(number(&r["left"]["baht"]), number(&r["gain"]["baht"]) - 15_000);
		assert_eq!(
			number(&r["cash"]["baht"]),
			number(&before["cash"]["baht"]) - 5_000,
			"a shirt is not money"
		);
	}

	#[test]
	fn other_days_are_left_out() {
		let conn = shop("2026-12-31");
		let empty = report(&conn, "2027-01-01", "2027-01-31").unwrap();
		assert_eq!(
			(&empty["gain"], &empty["pieces"]),
			(&json!({ "kyat": 0, "baht": 0 }), &json!(0))
		);
		assert_eq!(report(&conn, "2026-12-31", "2026-12-31").unwrap()["pieces"], 2);
		assert!(report(&conn, "2026-12-31", "2026-12-01").is_err());
		assert!(report(&conn, "yesterday", "2026-12-01").is_err());
	}

	#[test]
	fn an_expense_uses_the_rate_of_its_day() {
		let conn = in_memory();
		assert!(
			spend(&conn, &expense("a", "2026-12-05", "THB", 10_000)).is_err(),
			"no rate yet"
		);
		spend(&conn, &expense("a", "2026-12-05", "MMK", 10_000)).unwrap();
		assert_eq!(
			report(&conn, "2026-12-01", "2026-12-31").unwrap()["gain"]["baht"],
			Value::Null
		);
		assert!(spend(&conn, &expense("b", "2026-12-05", "MMK", 0)).is_err());
		for (day, rate) in [("2026-12-10", 130_000), ("2026-12-20", 150_000)] {
			set_rate(&conn, rate, None).unwrap();
			conn.execute(
				"UPDATE rate SET at = unixepoch(?, 'utc') WHERE buy_milli = ?",
				params![format!("{day} 12:00"), rate],
			)
			.unwrap();
		}
		for (day, kyat) in
			[("2026-12-02", 13_000), ("2026-12-15", 13_000), ("2026-12-20", 15_000)]
		{
			spend(&conn, &expense(day, day, "THB", 10_000)).unwrap();
			assert_eq!(
				report(&conn, day, day).unwrap()["spent"]["kyat"],
				kyat,
				"{day}"
			);
		}
		remove(&conn, 1).unwrap();
		assert_eq!(report(&conn, "2026-12-05", "2026-12-05").unwrap()["spent"]["kyat"], 0);
	}
}
