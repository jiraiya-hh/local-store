//! Backups: one encrypted file that leaves this device, daily copies that stay on it,
//! and bringing either of them back.

use crate::db::{self, setting};
use crate::error::{refuse, Error, Result};
use argon2::{Algorithm, Argon2, Params, Version};
use chacha20poly1305::aead::{Aead, Payload};
use chacha20poly1305::{KeyInit, XChaCha20Poly1305, XNonce};
use rusqlite::{backup, params, Connection, OpenFlags};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// A file is: this mark, 16 bytes of salt, 24 bytes of nonce, the encrypted database.
const MARK: &[u8] = b"LocalStoreBackup1\n";
const SALT: usize = 16;
const NONCE: usize = 24;
/// Daily copies kept on the device.
const DAYS: usize = 14;

fn failed(what: &str, why: impl std::fmt::Display) -> Error {
	Error::Refused(format!("{what}: {why}"))
}

fn random<const N: usize>() -> Result<[u8; N]> {
	let mut bytes = [0; N];
	getrandom::fill(&mut bytes).map_err(|e| failed("No random numbers", e))?;
	Ok(bytes)
}

/// Slow on purpose, so that a found file cannot be opened by trying many passwords.
fn key_from(password: &str, salt: &[u8]) -> Result<[u8; 32]> {
	let slow = Params::new(64 * 1024, 3, 1, None).map_err(|e| failed("Password", e))?;
	let mut key = [0; 32];
	Argon2::new(Algorithm::Argon2id, Version::V0x13, slow)
		.hash_password_into(password.trim().as_bytes(), salt, &mut key)
		.map_err(|e| failed("Password", e))?;
	Ok(key)
}

/// The key a new password gives, worked out before the database is needed.
pub struct NewKey {
	salt: [u8; SALT],
	key: [u8; 32],
}

pub fn new_key(password: &str) -> Result<NewKey> {
	if password.trim().chars().count() < 8 {
		return refuse("The password needs at least 8 letters or numbers.");
	}
	let salt = random()?;
	Ok(NewKey { key: key_from(password, &salt)?, salt })
}

/// Only the key is kept, never the password.
pub fn set_key(conn: &Connection, new: &NewKey) -> Result<()> {
	conn.execute(
		"INSERT OR REPLACE INTO setting VALUES
			('backup_salt', hex(?)), ('backup_key', hex(?))",
		params![&new.salt[..], &new.key[..]],
	)?;
	Ok(())
}

fn bytes_of(conn: &Connection, name: &str) -> Result<Vec<u8>> {
	match setting(conn, name)? {
		Some(hex) => Ok(conn.query_row("SELECT unhex(?)", [hex], |r| r.get(0))?),
		None => refuse("Choose a backup password on the main device first."),
	}
}

/// Writes a complete copy of the database to a file that does not exist yet.
fn copy_to(conn: &Connection, file: &Path) -> Result<()> {
	conn.execute("VACUUM INTO ?", [file.to_string_lossy()])?;
	Ok(())
}

fn remove(file: &Path) -> Result<()> {
	match std::fs::remove_file(file) {
		Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
			Err(failed("An old file is in the way", e))
		}
		_ => Ok(()),
	}
}

/// The encrypted backup of everything.
pub fn make(conn: &Connection, folder: &Path) -> Result<Vec<u8>> {
	let (salt, key) = (bytes_of(conn, "backup_salt")?, bytes_of(conn, "backup_key")?);
	let file = folder.join("outgoing.db");
	remove(&file)?;
	copy_to(conn, &file)?;
	let plain = std::fs::read(&file).map_err(|e| failed("The backup could not be made", e));
	remove(&file)?;
	lock(&plain?, &salt, &key)
}

fn lock(plain: &[u8], salt: &[u8], key: &[u8]) -> Result<Vec<u8>> {
	let nonce = random::<NONCE>()?;
	let head = [MARK, salt].concat();
	let cipher = XChaCha20Poly1305::new_from_slice(key).map_err(|e| failed("Key", e))?;
	let body = cipher
		.encrypt(XNonce::from_slice(&nonce), Payload { msg: plain, aad: &head })
		.map_err(|e| failed("The backup could not be made", e))?;
	Ok([&head[..], &nonce, &body].concat())
}

fn unlock(file: &[u8], password: &str) -> Result<Vec<u8>> {
	let head = MARK.len() + SALT;
	if !file.starts_with(MARK) || file.len() < head + NONCE {
		return refuse("This is not a Local Store backup.");
	}
	let key = key_from(password, &file[MARK.len()..head])?;
	let cipher = XChaCha20Poly1305::new_from_slice(&key).map_err(|e| failed("Key", e))?;
	let (nonce, body) = file[head..].split_at(NONCE);
	cipher.decrypt(XNonce::from_slice(nonce), Payload { msg: body, aad: &file[..head] })
		.map_err(|_| Error::Refused("Wrong password, or the file is damaged.".into()))
}

/// Remembers that a copy has left this device.
pub fn left(conn: &Connection, to: &str) -> Result<()> {
	conn.execute(
		"INSERT OR REPLACE INTO setting VALUES
			('backup_at', unixepoch()), ('backup_to', ?)",
		[to],
	)?;
	Ok(())
}

pub fn state(conn: &Connection) -> Result<Value> {
	let at = setting(conn, "backup_at")?.and_then(|v| v.parse::<i64>().ok());
	Ok(json!({
		"ready": setting(conn, "backup_key")?.is_some(),
		"at": at,
		"to": setting(conn, "backup_to")?,
	}))
}

fn copies_in(folder: &Path) -> PathBuf {
	folder.join("copies")
}

/// Names of the copies on this device, newest first.
pub fn copies(folder: &Path) -> Result<Vec<String>> {
	let unreadable = |e| failed("The copies cannot be read", e);
	let place = copies_in(folder);
	if !place.exists() {
		return Ok(Vec::new());
	}
	let mut names = Vec::new();
	for file in std::fs::read_dir(place).map_err(unreadable)? {
		let name = file.map_err(unreadable)?.file_name();
		// Other files are not ours.
		if let Some(name) = name.to_str().and_then(|n| n.strip_suffix(".db")) {
			names.push(name.to_string());
		}
	}
	names.sort_unstable_by(|a, b| b.cmp(a));
	Ok(names)
}

fn is_daily(name: &str) -> bool {
	name.len() == "2026-12-25".len()
}

/// One copy a day stays on the device, for mistakes; the older ones are removed.
pub fn daily(conn: &Connection, folder: &Path) -> Result<()> {
	let today: String = conn.query_row("SELECT date('now', 'localtime')", [], |r| r.get(0))?;
	let place = copies_in(folder);
	let file = place.join(format!("{today}.db"));
	if file.exists() {
		return Ok(());
	}
	std::fs::create_dir_all(&place).map_err(|e| failed("Today's copy could not be made", e))?;
	// Under another name until it is complete.
	let unfinished = place.join("unfinished");
	remove(&unfinished)?;
	copy_to(conn, &unfinished)?;
	std::fs::rename(&unfinished, &file)
		.map_err(|e| failed("Today's copy could not be made", e))?;
	for old in copies(folder)?.iter().filter(|n| is_daily(n)).skip(DAYS) {
		remove(&place.join(format!("{old}.db")))?;
	}
	Ok(())
}

/// What is about to be brought back.
fn waiting(folder: &Path) -> PathBuf {
	folder.join("incoming.db")
}

/// Opens a backup file, checks it, and says what is in it. Nothing is replaced yet.
pub fn check_file(folder: &Path, file: &[u8], password: &str) -> Result<Value> {
	let plain = unlock(file, password)?;
	remove(&waiting(folder))?;
	std::fs::write(waiting(folder), plain)
		.map_err(|e| failed("There is no room for the backup", e))?;
	check(folder)
}

/// The same for a copy on this device.
pub fn check_copy(folder: &Path, name: &str) -> Result<Value> {
	if !copies(folder)?.iter().any(|n| n == name) {
		return refuse("This copy is no longer there.");
	}
	remove(&waiting(folder))?;
	std::fs::copy(copies_in(folder).join(format!("{name}.db")), waiting(folder))
		.map_err(|e| failed("There is no room for the copy", e))?;
	check(folder)
}

fn check(folder: &Path) -> Result<Value> {
	let found = Connection::open_with_flags(waiting(folder), OpenFlags::SQLITE_OPEN_READ_ONLY)?;
	let sound: String = found.query_row("PRAGMA integrity_check(1)", [], |r| r.get(0))?;
	let version: i64 = found.query_row("PRAGMA user_version", [], |r| r.get(0))?;
	if sound != "ok" || version < 2 {
		return refuse("This backup is damaged.");
	}
	db::not_newer(version)?;
	db::json_of(
		&found,
		"SELECT json_object('items', (SELECT count(*) FROM item),
			'pieces', (SELECT coalesce(sum(remaining), 0) FROM batch),
			'sales', (SELECT count(*) FROM sale WHERE status = 'paid'),
			'until', (SELECT CAST(value AS INTEGER) FROM setting
				WHERE key = 'last_beat'))",
		&[],
	)
}

/// Replaces everything with the checked backup. What was here before stays as a copy.
pub fn restore(conn: &mut Connection, folder: &Path, now: i64) -> Result<()> {
	if !waiting(folder).exists() {
		return refuse("Choose the backup again.");
	}
	let before: String = conn.query_row(
		"SELECT strftime('%Y-%m-%d %H.%M.%f', 'now', 'localtime') || ' before restoring'",
		[],
		|r| r.get(0),
	)?;
	std::fs::create_dir_all(copies_in(folder)).map_err(|e| failed("No room for a copy", e))?;
	copy_to(conn, &copies_in(folder).join(format!("{before}.db")))?;
	{
		let from = Connection::open_with_flags(
			waiting(folder),
			OpenFlags::SQLITE_OPEN_READ_ONLY,
		)?;
		// All or nothing: SQLite finishes the whole copy or leaves the old data.
		backup::Backup::new(&from, conn)?.run_to_completion(1000, Duration::ZERO, None)?;
	}
	db::prepare(conn)?;
	// The time before this device took over is not a break of this device.
	conn.execute("INSERT OR REPLACE INTO setting VALUES ('last_beat', ?)", [now.to_string()])?;
	remove(&waiting(folder))
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::stock::{list, set_rate};

	struct Place(PathBuf);
	impl Place {
		fn new() -> Place {
			let name = u64::from_le_bytes(random().unwrap());
			let place = std::env::temp_dir().join(format!("local-store-{name:x}"));
			std::fs::create_dir_all(&place).unwrap();
			Place(place)
		}
	}
	impl Drop for Place {
		fn drop(&mut self) {
			let _ = std::fs::remove_dir_all(&self.0);
		}
	}

	fn shop(place: &Place) -> Connection {
		db::open(&place.0.join("store.db")).unwrap()
	}

	fn add_shirts(conn: &mut Connection, key: &str) {
		let bought = serde_json::from_value(json!({
			"key": key, "code": "", "name": "Shirt", "size": "M", "colour": "", "price": 18000,
			"qty": 10, "currency": "THB", "goods_cents": 100_000, "rate_milli": 130_000, "extra": 0,
		}));
		crate::stock::stock_in(conn, &bought.unwrap()).unwrap();
	}

	#[test]
	fn a_lost_device_comes_back_on_another_one() {
		let (old, new) = (Place::new(), Place::new());
		let mut shop_one = shop(&old);
		add_shirts(&mut shop_one, "a");
		assert!(make(&shop_one, &old.0).is_err(), "no password yet");
		assert!(new_key("short").is_err());
		set_key(&shop_one, &new_key("မြန်မာ pass 1").unwrap()).unwrap();
		let file = make(&shop_one, &old.0).unwrap();
		assert!(
			!file.windows(5).any(|w| w == b"Shirt"),
			"nothing can be read without the password"
		);

		let mut shop_two = shop(&new);
		set_rate(&shop_two, 150_000, None).unwrap();
		assert!(check_file(&new.0, &file, "wrong password").is_err());
		assert!(restore(&mut shop_two, &new.0, 5).is_err(), "nothing was checked");
		let seen = check_file(&new.0, &file, " မြန်မာ pass 1 ").unwrap();
		assert_eq!((&seen["items"], &seen["pieces"]), (&json!(1), &json!(10)));
		restore(&mut shop_two, &new.0, 5).unwrap();
		assert_eq!(list(&shop_two).unwrap(), list(&shop_one).unwrap());
		assert_eq!(
			setting(&shop_two, "code").unwrap(),
			setting(&shop_one, "code").unwrap()
		);
		assert_eq!(setting(&shop_two, "last_beat").unwrap().unwrap(), "5");

		// Work goes on, is still there after a restart, and can be backed up again.
		add_shirts(&mut shop_two, "b");
		drop(shop_two);
		let mut shop_two = shop(&new);
		assert_eq!(list(&shop_two).unwrap()[0]["pieces"], 20);
		let mode: String =
			shop_two.query_row("PRAGMA journal_mode", [], |r| r.get(0)).unwrap();
		assert_eq!(mode, "wal");
		make(&shop_two, &new.0).unwrap();

		// What the second device had before was kept.
		let before = copies(&new.0).unwrap().pop().unwrap();
		check_copy(&new.0, &before).unwrap();
		restore(&mut shop_two, &new.0, 6).unwrap();
		assert_eq!(list(&shop_two).unwrap(), json!([]));
		assert!(!crate::stock::rate(&shop_two).unwrap().is_null());
	}

	#[test]
	fn a_changed_file_is_refused() {
		let salt = [7; SALT];
		let file =
			lock(b"some data", &salt, &key_from("password", &salt).unwrap()).unwrap();
		assert_eq!(unlock(&file, "password").unwrap(), b"some data");
		for place in [3, MARK.len() + 2, MARK.len() + SALT + 2, file.len() - 1] {
			let mut bad = file.clone();
			bad[place] ^= 1;
			assert!(unlock(&bad, "password").is_err(), "byte {place}");
		}
		assert!(unlock(&file[..file.len() - 5], "password").is_err());
		assert!(unlock(b"", "password").is_err());
	}

	#[test]
	fn a_backup_of_a_newer_app_is_not_touched() {
		let place = Place::new();
		let mut conn = shop(&place);
		set_key(&conn, &new_key("password").unwrap()).unwrap();
		conn.pragma_update(None, "user_version", 99).unwrap();
		let file = make(&conn, &place.0).unwrap();
		assert!(check_file(&place.0, &file, "password").is_err());
		assert!(db::prepare(&mut conn).is_err());
	}

	#[test]
	fn only_the_newest_daily_copies_stay() {
		let place = Place::new();
		let conn = shop(&place);
		std::fs::create_dir_all(copies_in(&place.0)).unwrap();
		for day in 1..=20 {
			std::fs::write(
				copies_in(&place.0).join(format!("2020-01-{day:02}.db")),
				"",
			)
			.unwrap();
		}
		std::fs::write(
			copies_in(&place.0).join("2019-01-01 10.00.00 before restoring.db"),
			"",
		)
		.unwrap();
		daily(&conn, &place.0).unwrap();
		daily(&conn, &place.0).unwrap();
		let names = copies(&place.0).unwrap();
		assert_eq!((names.len(), names[DAYS - 1].as_str()), (DAYS + 1, "2020-01-08"));
		assert!(names[DAYS].ends_with("before restoring"));
	}
}
