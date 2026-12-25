//! The database file, its settings, and a diary of when the program was not running.

use crate::error::{refuse, Result};
use rusqlite::types::Type;
use rusqlite::{params, Connection, OptionalExtension, ToSql};
use serde_json::{json, Value};
use std::path::Path;

/// The program notes that it is awake this often, in seconds.
pub const BEAT: u64 = 10;
/// A silence longer than this counts as a break.
const BREAK_AFTER: i64 = 30;

/// Costs are in whole kyat. `cost_cents` is the price of one piece in hundredths of the
/// currency it was bought in, and `rate_milli` is kyat for one baht in thousandths.
/// `value` is what the pieces still in a batch cost, so no kyat is lost to rounding.
const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pause (
	id INTEGER PRIMARY KEY, from_at INTEGER NOT NULL, to_at INTEGER NOT NULL,
	kind TEXT NOT NULL CHECK (kind IN ('asleep','stopped')));
CREATE TABLE IF NOT EXISTS missed (
	id INTEGER PRIMARY KEY, seller TEXT NOT NULL, at INTEGER NOT NULL,
	UNIQUE (seller, at));
CREATE TABLE IF NOT EXISTS rate (
	id INTEGER PRIMARY KEY, at INTEGER NOT NULL DEFAULT (unixepoch()),
	buy_milli INTEGER NOT NULL CHECK (buy_milli > 0),
	sell_milli INTEGER CHECK (sell_milli > 0));
CREATE TABLE IF NOT EXISTS item (
	id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE,
	size TEXT NOT NULL COLLATE NOCASE, colour TEXT NOT NULL COLLATE NOCASE,
	price INTEGER NOT NULL CHECK (price >= 0), UNIQUE (name, size, colour));
CREATE TABLE IF NOT EXISTS batch (
	id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES item(id),
	request_key TEXT NOT NULL UNIQUE, at INTEGER NOT NULL DEFAULT (unixepoch()),
	qty INTEGER NOT NULL CHECK (qty > 0),
	remaining INTEGER NOT NULL CHECK (remaining BETWEEN 0 AND qty),
	currency TEXT NOT NULL CHECK (currency IN ('THB','MMK')),
	cost_cents INTEGER NOT NULL CHECK (cost_cents >= 0),
	rate_milli INTEGER NOT NULL CHECK (rate_milli > 0),
	extra INTEGER NOT NULL CHECK (extra >= 0),
	total INTEGER NOT NULL, value INTEGER NOT NULL CHECK (value >= 0));
CREATE INDEX IF NOT EXISTS batch_item ON batch(item_id);
CREATE TABLE IF NOT EXISTS sale (
	id INTEGER PRIMARY KEY, seller TEXT NOT NULL, request_key TEXT NOT NULL UNIQUE,
	status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','paid','cancelled')),
	sent_at INTEGER NOT NULL DEFAULT (unixepoch()), closed_at INTEGER,
	total INTEGER, received INTEGER);
CREATE INDEX IF NOT EXISTS sale_status ON sale(status);
CREATE TABLE IF NOT EXISTS sale_line (
	id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL REFERENCES sale(id),
	item_id INTEGER NOT NULL REFERENCES item(id), name TEXT NOT NULL,
	price INTEGER NOT NULL, qty INTEGER NOT NULL CHECK (qty > 0),
	returned INTEGER NOT NULL DEFAULT 0 CHECK (returned BETWEEN 0 AND qty));
CREATE INDEX IF NOT EXISTS line_sale ON sale_line(sale_id);
CREATE INDEX IF NOT EXISTS line_item ON sale_line(item_id);
CREATE TABLE IF NOT EXISTS write_off (
	id INTEGER PRIMARY KEY, at INTEGER NOT NULL DEFAULT (unixepoch()),
	item_id INTEGER NOT NULL REFERENCES item(id), qty INTEGER NOT NULL CHECK (qty > 0),
	reason TEXT NOT NULL, cost INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS taken (
	id INTEGER PRIMARY KEY, batch_id INTEGER NOT NULL REFERENCES batch(id),
	line_id INTEGER REFERENCES sale_line(id),
	qty INTEGER NOT NULL CHECK (qty > 0), cost INTEGER NOT NULL,
	back_qty INTEGER NOT NULL DEFAULT 0 CHECK (back_qty BETWEEN 0 AND qty),
	back_cost INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS taken_line ON taken(line_id);
CREATE TABLE IF NOT EXISTS comeback (
	id INTEGER PRIMARY KEY, at INTEGER NOT NULL DEFAULT (unixepoch()),
	line_id INTEGER NOT NULL REFERENCES sale_line(id), qty INTEGER NOT NULL,
	refund INTEGER NOT NULL, cost INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS expense (
	id INTEGER PRIMARY KEY, request_key TEXT NOT NULL UNIQUE, day TEXT NOT NULL,
	kind TEXT NOT NULL, note TEXT NOT NULL, currency TEXT NOT NULL,
	cents INTEGER NOT NULL CHECK (cents > 0), total INTEGER NOT NULL, total_thb INTEGER);
CREATE INDEX IF NOT EXISTS expense_day ON expense(day);
INSERT OR IGNORE INTO setting VALUES
	('code', lower(hex(randomblob(8)))), ('first_start', unixepoch());
";

/// Since 0.4.0 every cost and every payment is known in kyat and in baht. Baht is in
/// hundredths and null when nobody wrote a rate. `goods_cents` is the price of all pieces in
/// the currency of the batch; `due_cents` is what the customer agreed to pay, delivery
/// included, in the currency of the sale, while `total` and `total_thb` are the goods alone.
const BOTH_MONEYS: &str = "
ALTER TABLE batch ADD COLUMN goods_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE batch ADD COLUMN baht_milli INTEGER;
ALTER TABLE batch ADD COLUMN total_thb INTEGER;
ALTER TABLE batch ADD COLUMN value_thb INTEGER;
ALTER TABLE taken ADD COLUMN cost_thb INTEGER;
ALTER TABLE taken ADD COLUMN back_thb INTEGER NOT NULL DEFAULT 0;
ALTER TABLE write_off ADD COLUMN cost_thb INTEGER;
ALTER TABLE comeback ADD COLUMN refund_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE comeback ADD COLUMN refund_thb INTEGER;
ALTER TABLE comeback ADD COLUMN cost_thb INTEGER;
ALTER TABLE sale ADD COLUMN currency TEXT NOT NULL DEFAULT 'MMK';
ALTER TABLE sale ADD COLUMN rate_milli INTEGER;
ALTER TABLE sale ADD COLUMN due_cents INTEGER;
ALTER TABLE sale ADD COLUMN received_cents INTEGER;
ALTER TABLE sale ADD COLUMN total_thb INTEGER;
ALTER TABLE sale ADD COLUMN deliver INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sale ADD COLUMN address TEXT NOT NULL DEFAULT '';
ALTER TABLE sale ADD COLUMN fee INTEGER NOT NULL DEFAULT 0 CHECK (fee >= 0);
ALTER TABLE sale ADD COLUMN gone_at INTEGER;
UPDATE batch SET goods_cents = qty * cost_cents;
UPDATE batch SET baht_milli = rate_milli, total_thb = round(total * 100000.0 / rate_milli)
	WHERE currency = 'THB';
UPDATE taken SET cost_thb = (SELECT round(b.total_thb * 1.0 * taken.cost / max(b.total, 1))
	FROM batch b WHERE b.id = batch_id);
UPDATE taken SET back_thb = round(cost_thb * 1.0 * back_cost / max(cost, 1))
	WHERE cost_thb IS NOT NULL;
UPDATE batch SET value_thb = total_thb
	- coalesce((SELECT sum(cost_thb - back_thb) FROM taken WHERE batch_id = batch.id), 0);
UPDATE comeback SET refund_cents = refund * 100;
UPDATE sale SET due_cents = total * 100, received_cents = received * 100 WHERE total IS NOT NULL;
";

/// Since 0.7.0 selling prices and delivery fees are in hundredths of a baht. `item.price` is
/// the old price in kyat; nobody can know the right price in baht, so the shop writes it again.
/// `sale_line.price` of a paid sale only says how the money is shared between its lines.
/// Open orders are turned into baht at the last rate; without any rate they are cancelled.
const PRICES_IN_BAHT: &str = "
ALTER TABLE item ADD COLUMN price_thb INTEGER CHECK (price_thb >= 0);
ALTER TABLE sale ADD COLUMN fee_thb INTEGER;
ALTER TABLE taken ADD COLUMN write_off_id INTEGER REFERENCES write_off(id);
UPDATE sale SET status = 'cancelled', closed_at = unixepoch()
	WHERE status = 'open' AND NOT EXISTS (SELECT 1 FROM rate);
UPDATE sale SET rate_milli = (SELECT buy_milli FROM rate ORDER BY id DESC LIMIT 1)
	WHERE status = 'open';
UPDATE sale SET fee_thb = iif(fee = 0, 0,
	CAST(round(fee * 100000.0 / rate_milli) AS INTEGER));
UPDATE sale_line SET price =
	(SELECT CAST(round(sale_line.price * 100000.0 / s.rate_milli) AS INTEGER)
	FROM sale s WHERE s.id = sale_id)
	WHERE sale_id IN (SELECT id FROM sale WHERE status = 'open');
";

/// Since 0.9.0 a seller can add an item while selling it. `cost_state`: 0 the cost was written
/// with the purchase, 1 nobody wrote it yet and it counts as nothing, 2 it was written later.
const COST_LATER: &str = "
ALTER TABLE batch ADD COLUMN cost_state INTEGER NOT NULL DEFAULT 0
	CHECK (cost_state IN (0,1,2));
";

/// The form of the data this program knows.
const VERSION: i64 = 7;

/// Data of a newer app must not be changed by an older one.
pub fn not_newer(version: i64) -> Result<()> {
	if version > VERSION {
		return refuse(
			"This data was made by a newer Local Store. Please update the app first.",
		);
	}
	Ok(())
}

/// Opens the file. Every change reaches the disk before it is confirmed.
pub fn open(path: &Path) -> Result<Connection> {
	let mut conn = Connection::open(path)?;
	prepare(&mut conn)?;
	Ok(conn)
}

/// Brings the data to the form this program knows.
pub fn prepare(conn: &mut Connection) -> Result<()> {
	conn.pragma_update(None, "journal_mode", "WAL")?;
	conn.pragma_update(None, "synchronous", "FULL")?;
	conn.pragma_update(None, "foreign_keys", true)?;
	let work = conn.transaction()?;
	let version: i64 = work.query_row("PRAGMA user_version", [], |r| r.get(0))?;
	not_newer(version)?;
	let test_app: bool = work.query_row(
		"SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE name = 'sale_line')",
		[],
		|r| r.get(0),
	)?;
	// The test app (0.0.1) had sample items in other columns. They are set aside, not deleted.
	if version == 0 && test_app {
		work.execute_batch(
			"DROP INDEX line_sale; ALTER TABLE sale_line RENAME TO test_sale_line;
			 ALTER TABLE sale RENAME TO test_sale; ALTER TABLE item RENAME TO test_item;",
		)?;
	}
	work.execute_batch(SCHEMA)?;
	// The shop's own short code for an item came with 0.2.0. All sizes of a name share it.
	if version < 3 {
		work.execute_batch(
			"ALTER TABLE item ADD COLUMN code TEXT NOT NULL DEFAULT '' COLLATE NOCASE;",
		)?;
	}
	if version < 4 {
		work.execute_batch(BOTH_MONEYS)?;
	}
	if version < 6 {
		work.execute_batch(PRICES_IN_BAHT)?;
	}
	if version < 7 {
		work.execute_batch(COST_LATER)?;
	}
	work.pragma_update(None, "user_version", VERSION)?;
	Ok(work.commit()?)
}

pub fn setting(conn: &Connection, key: &str) -> Result<Option<String>> {
	Ok(conn.query_row("SELECT value FROM setting WHERE key = ?", [key], |r| r.get(0))
		.optional()?)
}

/// Runs a query whose only result is one JSON text.
pub fn json_of(conn: &Connection, sql: &str, with: &[&dyn ToSql]) -> Result<Value> {
	let text: String = conn.query_row(sql, with, |r| r.get(0))?;
	serde_json::from_str(&text).map_err(|e| {
		let why = Box::new(e);
		rusqlite::Error::FromSqlConversionFailure(0, Type::Text, why).into()
	})
}

/// `part` of `whole` shares of an amount, rounded to a whole kyat.
pub fn share(amount: i64, part: i64, whole: i64) -> i64 {
	let (amount, part, whole) = (i128::from(amount), i128::from(part), i128::from(whole));
	((2 * amount * part + whole) / (2 * whole)) as i64
}

/// Kyat as hundredths of a baht, at `rate` thousandths of a kyat for one baht.
pub fn to_baht(kyat: i64, rate: i64) -> i64 {
	share(kyat, 100_000, rate)
}

pub fn to_kyat(baht_cents: i64, rate: i64) -> i64 {
	share(baht_cents, rate, 100_000)
}

/// Notes that the program is awake at `now`, and records the break before it, if any.
pub fn beat(conn: &mut Connection, now: i64, just_started: bool) -> Result<()> {
	let work = conn.transaction()?;
	let last = setting(&work, "last_beat")?.and_then(|v| v.parse::<i64>().ok());
	if let Some(last) = last.filter(|last| now - last > BREAK_AFTER) {
		let kind = if just_started { "stopped" } else { "asleep" };
		work.execute(
			"INSERT INTO pause (from_at, to_at, kind) VALUES (?, ?, ?)",
			params![last, now, kind],
		)?;
	}
	work.execute("INSERT OR REPLACE INTO setting VALUES ('last_beat', ?)", [now.to_string()])?;
	Ok(work.commit()?)
}

/// Keeps the moments when a phone could not reach this device.
pub fn missed(conn: &Connection, seller: &str, times: &[i64]) -> Result<()> {
	for at in times.iter().take(500) {
		conn.execute(
			"INSERT OR IGNORE INTO missed (seller, at) VALUES (?, ?)",
			params![seller, at],
		)?;
	}
	Ok(())
}

/// How well this device stays awake and in reach.
pub fn health(conn: &Connection) -> Result<Value> {
	let pauses = json_of(
		conn,
		"SELECT json_group_array(json_object('from', from_at, 'to', to_at, 'kind', kind))
		 FROM (SELECT * FROM pause ORDER BY id DESC LIMIT 8)",
		&[],
	)?;
	let missed = json_of(
		conn,
		"SELECT json_group_array(at) FROM (SELECT at FROM missed ORDER BY at DESC LIMIT 8)",
		&[],
	)?;
	let (breaks, misses): (i64, i64) = conn.query_row(
		"SELECT (SELECT count(*) FROM pause), (SELECT count(*) FROM missed)",
		[],
		|r| Ok((r.get(0)?, r.get(1)?)),
	)?;
	let first = setting(conn, "first_start")?.and_then(|v| v.parse::<i64>().ok());
	Ok(json!({
		"pauses": pauses, "missed": missed, "breaks": breaks, "misses": misses,
		"first_start": first,
	}))
}

#[cfg(test)]
pub fn in_memory() -> Connection {
	let mut conn = Connection::open_in_memory().unwrap();
	prepare(&mut conn).unwrap();
	conn
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn only_a_long_silence_is_a_break() {
		let mut conn = in_memory();
		beat(&mut conn, 1000, true).unwrap();
		beat(&mut conn, 1010, false).unwrap();
		beat(&mut conn, 1040, false).unwrap();
		assert_eq!(health(&conn).unwrap()["breaks"], 0);
		beat(&mut conn, 1340, false).unwrap();
		beat(&mut conn, 1400, true).unwrap();
		let seen = health(&conn).unwrap();
		assert_eq!(seen["pauses"][1], json!({"from": 1040, "to": 1340, "kind": "asleep"}));
		assert_eq!(seen["pauses"][0]["kind"], "stopped");
	}

	#[test]
	fn the_test_app_keeps_its_diary_and_code() {
		let mut conn = Connection::open_in_memory().unwrap();
		conn.execute_batch(
			"CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);
			 INSERT INTO setting VALUES ('code', 'abc');
			 CREATE TABLE item (id INTEGER PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL);
			 INSERT INTO item VALUES (1, 'Shirt M', 18000);
			 CREATE TABLE sale (id INTEGER PRIMARY KEY, seller TEXT, request_key TEXT, sent_at INTEGER, paid_at INTEGER);
			 INSERT INTO sale VALUES (1, 'a', 'k', 1, NULL);
			 CREATE TABLE sale_line (id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL REFERENCES sale(id),
				item_id INTEGER NOT NULL REFERENCES item(id), name TEXT, price INTEGER, qty INTEGER);
			 INSERT INTO sale_line VALUES (1, 1, 1, 'Shirt M', 18000, 1);
			 CREATE INDEX line_sale ON sale_line(sale_id);",
		)
		.unwrap();
		prepare(&mut conn).unwrap();
		prepare(&mut conn).unwrap();
		assert_eq!(setting(&conn, "code").unwrap().unwrap(), "abc");
		let count = |sql| conn.query_row::<i64, _, _>(sql, [], |r| r.get(0)).unwrap();
		assert_eq!(count("SELECT count(*) FROM item"), 0);
		assert_eq!(count("SELECT count(*) FROM test_sale_line"), 1);
	}

	#[test]
	fn shares_are_rounded_to_the_nearest_kyat() {
		assert_eq!((share(100, 1, 3), share(200, 1, 3), share(5, 1, 2)), (33, 67, 3));
	}
}
