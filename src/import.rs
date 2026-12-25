//! Stock from a spreadsheet (Excel, LibreOffice or CSV). Reading saves nothing.

use crate::error::{refuse, Error, Result};
use crate::stock::{add, name_of, Bought};
use calamine::{open_workbook_auto_from_rs, Data, Reader};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::Cursor;

const MOST_ROWS: usize = 3000;
/// Excel turns a size such as 10-12 into a date.
const DATE: &str = "(date)";

#[derive(Serialize, Deserialize, Debug)]
pub struct Line {
	code: String,
	name: String,
	size: String,
	colour: String,
	qty: i64,
	/// The price of all pieces of the row, in hundredths of the currency.
	goods_cents: i64,
	/// The selling price of one piece, in hundredths of a baht.
	price: i64,
	/// Null when the file does not say; the screen then asks once for all rows.
	currency: Option<String>,
	rate_milli: Option<i64>,
	/// The selling price now, if the item is known.
	#[serde(default)]
	old_price: Option<i64>,
	/// The name in the file, when the code already belongs to another name.
	#[serde(default)]
	called: Option<String>,
}

#[derive(Serialize)]
pub struct Preview {
	lines: Vec<Line>,
	/// Rows that cannot be used, with the row number as the spreadsheet shows it.
	problems: Vec<String>,
	/// Recognises the same file when it comes again.
	file: String,
	/// When this file was added before.
	before: Option<i64>,
}

#[derive(Deserialize)]
pub struct Import {
	file: String,
	/// Made by the screen, so that a second tap does not add everything twice.
	key: String,
	/// Transport and so on for the whole file, in kyat.
	extra: i64,
	lines: Vec<Line>,
}

struct Columns {
	code: Option<usize>,
	name: Option<usize>,
	size: Option<usize>,
	colour: Option<usize>,
	qty: usize,
	cost: usize,
	/// The cost column is for the whole batch, not for one piece.
	whole: bool,
	/// From a heading such as "Cost (baht)".
	cost_in: Option<&'static str>,
	price: Option<usize>,
	/// The heading says that the selling price is in kyat.
	price_in_kyat: bool,
	currency: Option<usize>,
	rate: Option<usize>,
}

type Row = (usize, Vec<String>);

/// What a file would add, and which rows cannot be used.
pub fn preview(conn: &Connection, bytes: &[u8]) -> Result<Preview> {
	let rows = if bytes.starts_with(b"PK") || bytes.starts_with(&[0xD0, 0xCF]) {
		workbook_rows(bytes)?
	} else {
		text_rows(bytes)?
	};
	if rows.len() > MOST_ROWS {
		return refuse("This file is too long. Please split it into parts of 3,000 rows.");
	}
	let (columns, first) = find_columns(&rows)?;
	let file = mark(bytes);
	let mut result = Preview {
		lines: Vec::new(),
		problems: Vec::new(),
		before: conn.query_row(
			"SELECT max(at) FROM batch WHERE request_key LIKE ? || '-%'",
			[&file],
			|r| r.get(0),
		)?,
		file,
	};
	let mut names = Names::default();
	for (number, cells) in &rows[first..] {
		if cells.iter().all(|c| c.trim().is_empty()) {
			continue;
		}
		match read_line(conn, &Cells { columns: &columns, cells }, &mut names) {
			Ok(line) => result.lines.push(line),
			Err(Error::Refused(why)) => {
				result.problems.push(format!("Row {number}: {why}"));
			}
			Err(other) => return Err(other),
		}
	}
	if result.lines.is_empty() && result.problems.is_empty() {
		return refuse("There are no items in this file.");
	}
	Ok(result)
}

/// The names and codes met so far in the file.
#[derive(Default)]
struct Names {
	by_code: HashMap<String, String>,
	above: Option<(String, String)>,
}

impl Names {
	/// The name and code of a row. A code that is already used decides the name; a code
	/// alone may be a new item's name; a row with neither belongs to the item above it.
	fn find(
		&mut self,
		conn: &Connection,
		written: &str,
		code: &str,
	) -> Result<Option<(String, String)>> {
		if written.is_empty() && code.is_empty() {
			return Ok(self.above.clone());
		}
		let mut name = if written.is_empty() { code } else { written }.to_string();
		if !code.is_empty() {
			let key = code.to_lowercase();
			if let Some(known) =
				self.by_code.get(&key).cloned().or(name_of(conn, code)?)
			{
				name = known;
			}
			self.by_code.insert(key, name.clone());
		}
		self.above = Some((name.clone(), code.to_string()));
		Ok(self.above.clone())
	}
}

/// One row of the file.
struct Cells<'a> {
	columns: &'a Columns,
	cells: &'a [String],
}

impl Cells<'_> {
	fn at(&self, column: usize) -> &str {
		self.cells.get(column).map_or("", |c| c.trim())
	}

	/// Empty also when the file has no such column.
	fn maybe(&self, column: Option<usize>) -> &str {
		column.map_or("", |c| self.at(c))
	}
}

fn unclear<T>(item: &str, what: &str, text: &str) -> Result<T> {
	refuse(format!("{item}: {what} \"{text}\" is not clear"))
}

/// Turns a row into a line. A refusal says why the row cannot be used.
fn read_line(conn: &Connection, row: &Cells, names: &mut Names) -> Result<Line> {
	let columns = row.columns;
	let (size, colour) = (row.maybe(columns.size), row.maybe(columns.colour));
	let written = row.maybe(columns.name);
	let (name, code) = name_and_code(conn, row, names)?;
	let called = (!written.is_empty() && written.to_lowercase() != name.to_lowercase())
		.then(|| written.to_string());
	let parts = [name.as_str(), size, colour];
	let item = parts.into_iter().filter(|t| !t.is_empty()).collect::<Vec<_>>().join(", ");
	if parts.contains(&DATE) {
		return refuse(format!("{item}: Excel made a date of this. Write it as text"));
	}
	let Some(qty) = read_number(row.at(columns.qty), 1).filter(|&n| n > 0) else {
		return unclear(&item, "pieces", row.at(columns.qty));
	};
	let Some(cost) = read_number(row.at(columns.cost), 100) else {
		return unclear(&item, "cost", row.at(columns.cost));
	};
	let old_price = conn
		.query_row(
			"SELECT price_thb FROM item WHERE name = ? AND size = ? AND colour = ?",
			params![name, size, colour],
			|r| r.get(0),
		)
		.optional()?
		.flatten();
	Ok(Line {
		goods_cents: if columns.whole { cost } else { cost.saturating_mul(qty) },
		price: read_price(row, &item, old_price)?,
		currency: read_currency(row, &item)?,
		rate_milli: read_rate(row, &item)?,
		size: size.into(),
		colour: colour.into(),
		name,
		qty,
		old_price,
		code,
		called,
	})
}

/// Which item a row is about. A row of totals is not an item.
fn name_and_code(conn: &Connection, row: &Cells, names: &mut Names) -> Result<(String, String)> {
	let columns = row.columns;
	let (written, code) = (row.maybe(columns.name), row.maybe(columns.code));
	let sum = |text: &str| {
		["total", "sum", "စုစုပေါင်း"].iter().any(|t| text.to_lowercase().starts_with(t))
	};
	if let Some(text) = [written, code].into_iter().find(|t| sum(t)) {
		return refuse(format!("\"{text}\" looks like a sum, not an item"));
	}
	let all = [written, code, row.maybe(columns.size), row.maybe(columns.colour)];
	if all.iter().all(|t| t.is_empty()) {
		return refuse("no item name");
	}
	match names.find(conn, written, code)? {
		Some(found) => Ok(found),
		None => refuse("no item name"),
	}
}

/// The selling price in hundredths of a baht. An empty cell keeps the price of a known item.
fn read_price(row: &Cells, item: &str, old: Option<i64>) -> Result<i64> {
	let text = row.maybe(row.columns.price);
	let currency = currency_in(text);
	if currency == Some("MMK")
		|| (row.columns.price_in_kyat && !text.is_empty() && currency.is_none())
	{
		return refuse(format!("{item}: write the selling price in baht"));
	}
	match (read_number(text, 100), old) {
		(Some(price), _) => Ok(price),
		(None, Some(old)) if text.is_empty() => Ok(old),
		_ => unclear(item, "selling price", text),
	}
}

/// The currency of the cost: from its own column, beside the number, or from the heading.
fn read_currency(row: &Cells, item: &str) -> Result<Option<String>> {
	let text = row.maybe(row.columns.currency);
	let found = currency_in(text)
		.or_else(|| currency_in(row.at(row.columns.cost)))
		.or(row.columns.cost_in.filter(|_| text.is_empty()));
	if found.is_none() && !text.is_empty() {
		return unclear(item, "currency", text);
	}
	Ok(found.map(String::from))
}

/// Kyat for one baht in thousandths, if the file says it.
fn read_rate(row: &Cells, item: &str) -> Result<Option<i64>> {
	let text = row.maybe(row.columns.rate);
	let rate = read_number(text, 1000).filter(|&r| r > 0);
	if rate.is_none() && !text.is_empty() {
		return unclear(item, "rate", text);
	}
	Ok(rate)
}

/// Saves the rows of a preview, all or none. The transport is shared by the number of pieces.
pub fn save(conn: &mut Connection, import: &Import) -> Result<()> {
	let pieces: i64 = import.lines.iter().map(|l| l.qty.clamp(0, 1_000_000)).sum();
	if pieces == 0 || import.extra < 0 {
		return refuse("There is nothing to add.");
	}
	let work = conn.transaction()?;
	let (mut counted, mut shared) = (0, 0);
	for (n, line) in import.lines.iter().enumerate() {
		counted += line.qty;
		let until_here = crate::db::share(import.extra, counted, pieces);
		add(
			&work,
			&Bought {
				key: format!("{}-{}-{n}", import.file, import.key),
				code: line.code.clone(),
				name: line.name.clone(),
				size: line.size.clone(),
				colour: line.colour.clone(),
				price: line.price,
				qty: line.qty,
				currency: line.currency.clone().unwrap_or_default(),
				goods_cents: line.goods_cents,
				rate_milli: line.rate_milli,
				extra: until_here - shared,
			},
		)
		.map_err(|e| match e {
			Error::Refused(why) => Error::Refused(format!("{}: {why}", line.name)),
			other => other,
		})?;
		shared = until_here;
	}
	Ok(work.commit()?)
}

/// A short mark of the file's contents (FNV-1a), only to notice the same file again.
fn mark(bytes: &[u8]) -> String {
	let hash = bytes.iter().fold(0xcbf2_9ce4_8422_2325_u64, |hash, &b| {
		(hash ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
	});
	format!("file{hash:016x}")
}

/// The first sheet that is not empty.
fn workbook_rows(bytes: &[u8]) -> Result<Vec<Row>> {
	let unreadable = |e: calamine::Error| {
		Error::Refused(format!("This spreadsheet cannot be read: {e}"))
	};
	let mut book = open_workbook_auto_from_rs(Cursor::new(bytes)).map_err(unreadable)?;
	for name in book.sheet_names() {
		let range = book.worksheet_range(&name).map_err(unreadable)?;
		let Some((top, _)) = range.start() else {
			continue;
		};
		let text = |cell: &Data| match cell {
			Data::DateTime(_) | Data::DateTimeIso(_) => DATE.to_string(),
			// 0.1 + 0.2 in Excel is 0.30000000000000004.
			Data::Float(n) => ((n * 1e6).round() / 1e6).to_string(),
			other => other.to_string(),
		};
		return Ok(range
			.rows()
			.enumerate()
			.map(|(i, row)| (top as usize + i + 1, row.iter().map(text).collect()))
			.collect());
	}
	refuse("This spreadsheet is empty.")
}

/// The rows of a CSV file, whatever stands between its cells.
fn text_rows(bytes: &[u8]) -> Result<Vec<Row>> {
	let Ok(text) = std::str::from_utf8(bytes) else {
		return refuse(
			"The letters in this CSV file cannot be read. Please save it as Excel (.xlsx) instead.",
		);
	};
	let text = text.trim_start_matches('\u{feff}');
	let line = text.lines().next().unwrap_or("");
	let count = |c: u8| line.bytes().filter(|&b| b == c).count();
	let separator =
		b",;\t".iter().copied().max_by_key(|&c| (count(c), c == b',')).unwrap_or(b',');
	let mut reader = csv::ReaderBuilder::new()
		.has_headers(false)
		.flexible(true)
		.delimiter(separator)
		.from_reader(text.as_bytes());
	let mut rows = Vec::new();
	for record in reader.records() {
		let record = record.map_err(|e| {
			Error::Refused(format!("This CSV file cannot be read: {e}"))
		})?;
		let number = record.position().map_or(0, |p| p.line() as usize);
		rows.push((number, record.iter().map(String::from).collect()));
	}
	Ok(rows)
}

/// The headings that are still free, in small letters.
struct Headings(Vec<Option<String>>);

impl Headings {
	/// Takes the first heading that starts with one of the words. Each is used once, so the
	/// order of asking matters: "cost price" is not the selling price.
	fn take(&mut self, words: &[&str]) -> Option<usize> {
		let found = self.0.iter().position(|heading| {
			heading.as_ref().is_some_and(|h| words.iter().any(|w| h.starts_with(w)))
		})?;
		self.0[found] = None;
		Some(found)
	}
}

/// Finds the heading row. Without headings nothing is guessed: cost and selling price
/// are too easy to confuse.
fn find_columns(rows: &[Row]) -> Result<(Columns, usize)> {
	for (i, (_, cells)) in rows.iter().enumerate().take(10) {
		if let Some(columns) = columns_in(cells) {
			return Ok((columns, i + 1));
		}
	}
	refuse("The first row needs the headings Item, Pieces, Cost and Price. Code, Size and Colour are welcome too.")
}

/// The columns, if this row has the headings for item, pieces and cost.
fn columns_in(cells: &[String]) -> Option<Columns> {
	let mut free = Headings(cells.iter().map(|c| Some(c.trim().to_lowercase())).collect());
	let sell = free.take(&["sell", "sale", "ရောင်းဈေး", "ရောင်းစျေး"]);
	let batch = free.take(&["batch", "total", "all pieces", "စုစုပေါင်း"]);
	let one = free.take(&["cost", "buy", "bought", "purchase", "ဝယ်ဈေး", "ဝယ်စျေး", "အရင်း"]);
	let price = sell.or_else(|| free.take(&["price", "ဈေး", "စျေး"]));
	let qty = free.take(&["piece", "pcs", "qty", "quantity", "count", "အရေအတွက်", "ခု"])?;
	// Before the name, because "Item code" also starts with "item".
	let code = free.take(CODE);
	let name = free.take(NAME);
	let cost = one.or(batch)?;
	name.or(code)?;
	Some(Columns {
		code,
		name,
		qty,
		cost,
		whole: one.is_none(),
		cost_in: currency_in(&cells[cost]),
		price,
		price_in_kyat: price.is_some_and(|p| currency_in(&cells[p]) == Some("MMK")),
		size: free.take(&["size", "ဆိုဒ်", "အရွယ်"]),
		colour: free.take(&["colour", "color", "အရောင်"]),
		// Before the currency: these also start with ငွေ.
		rate: free.take(RATE),
		currency: free.take(&["currency", "money", "ငွေ"]),
	})
}

const CODE: &[&str] = &["code", "id", "sku", "item code", "item id", "item no", "no.", "ကုဒ်"];
const NAME: &[&str] = &["item", "name", "product", "cloth", "description", "အမည်", "ပစ္စည်း"];
const RATE: &[&str] = &["rate", "exchange", "ဘတ်ဈေး", "ဘတ်စျေး", "ငွေလဲ", "ငွေဈေး", "ငွေစျေး"];

const BAHT: [&str; 4] = ["thb", "baht", "฿", "ဘတ်"];
const KYAT: [&str; 5] = ["mmk", "kyats", "kyat", "ks", "ကျပ်"];

fn currency_in(text: &str) -> Option<&'static str> {
	let text = text.to_lowercase();
	let has = |words: &[&str]| words.iter().any(|w| text.contains(w));
	match (has(&BAHT), has(&KYAT)) {
		(true, false) => Some("THB"),
		(false, true) => Some("MMK"),
		_ => None,
	}
}

/// Reads "2500", "2,500 Ks", "99.50 baht" and "၂၅၀၀" as a whole number of 1/`times`.
/// Anything unclear is None, never a guess.
fn read_number(text: &str, times: i64) -> Option<i64> {
	let plain: String = text
		.chars()
		.map(|c| match c {
			'\u{1040}'..='\u{1049}' => char::from(b'0' + (c as u32 - 0x1040) as u8),
			other => other,
		})
		.collect::<String>()
		.to_lowercase();
	let plain = BAHT.iter().chain(&KYAT).fold(plain, |t, unit| t.replace(unit, ""));
	let (whole, rest) = plain.trim().split_once('.').unwrap_or((plain.trim(), ""));
	// A comma must stand before three digits; "2,5" could mean anything.
	let mut groups = whole.split(',');
	let first = groups.next()?;
	if whole.contains(',')
		&& (first.is_empty() || first.len() > 3 || groups.any(|g| g.len() != 3))
	{
		return None;
	}
	let digits = whole.replace(',', "");
	let all_digits = |t: &str| t.chars().all(|c| c.is_ascii_digit());
	if digits.is_empty() || digits.len() > 12 || !all_digits(&digits) || !all_digits(rest) {
		return None;
	}
	// Digits after the point that this number has no place for are an error, not rounded away.
	let places = times.ilog10() as usize;
	let rest = rest.trim_end_matches('0');
	if rest.len() > places {
		return None;
	}
	let rest = format!("{rest:0<places$}");
	let small: i64 = if places == 0 { 0 } else { rest.parse().ok()? };
	Some(digits.parse::<i64>().ok()? * times + small)
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::db::in_memory;

	fn import(p: Preview, key: &str, extra: i64) -> Import {
		let mut lines = p.lines;
		for l in &mut lines {
			l.currency.get_or_insert("THB".into());
			l.rate_milli.get_or_insert(130_000);
		}
		Import { file: p.file, key: key.into(), extra, lines }
	}

	#[test]
	fn reads_numbers_people_write_and_refuses_unclear_ones() {
		for (text, times, number) in [
			("2,500 Ks", 1, 2500),
			("2500.00", 1, 2500),
			("၂၅၀၀", 1, 2500),
			("99.5 baht", 100, 9950),
			("131.25", 1000, 131_250),
			("0", 100, 0),
		] {
			assert_eq!(read_number(text, times), Some(number), "{text}");
		}
		for text in ["", "2,5", "12.5", "ask", "-100", "2500/3000", ".", DATE, "1e5"] {
			assert_eq!(read_number(text, 1), None, "{text}");
		}
	}

	/// The same headings as the Burmese help shows (web/words.js).
	#[test]
	fn burmese_headings_are_read() {
		let conn = in_memory();
		let file = "ပစ္စည်း,ကုဒ်,ဆိုဒ်,အရောင်,အရေအတွက်,ဝယ်ဈေး,ရောင်းဈေး,ငွေကြေး,ဘတ်ဈေး\n\
			ရှပ်အင်္ကျီ,A12,M,အပြာ,၁၀,၁၃၀၀၀,150.50,ကျပ်,၁၅၀\n";
		let p = preview(&conn, file.as_bytes()).unwrap();
		let l = &p.lines[0];
		assert_eq!((l.name.as_str(), l.code.as_str()), ("ရှပ်အင်္ကျီ", "A12"));
		assert_eq!((l.size.as_str(), l.colour.as_str()), ("M", "အပြာ"));
		assert_eq!((l.qty, l.goods_cents, l.price), (10, 13_000_000, 15_050));
		assert_eq!(l.currency.as_deref(), Some("MMK"));
		assert_eq!(l.rate_milli, Some(150_000));

		let batch =
			"ပစ္စည်း,အရေအတွက်,စုစုပေါင်းဈေး,ရောင်းဈေး,ငွေဈေး,ငွေကြေး\nရှပ်,100,500000,80,၁၅၀,ကျပ်\n";
		let p = preview(&conn, batch.as_bytes()).unwrap();
		assert_eq!((p.lines[0].goods_cents, p.lines[0].price), (50_000_000, 8_000));
		assert_eq!(p.lines[0].currency.as_deref(), Some("MMK"));
		assert_eq!(p.lines[0].rate_milli, Some(150_000));
	}

	#[test]
	fn a_selling_price_in_kyat_is_not_taken_for_baht() {
		let conn = in_memory();
		for file in [
			"Item,Pieces,Cost,Price\nShirt,1,13000,\"18,000 Ks\"",
			"Item,Pieces,Cost,Price (kyat)\nShirt,1,13000,18000",
		] {
			let p = preview(&conn, file.as_bytes()).unwrap();
			assert_eq!(p.problems, ["Row 2: Shirt: write the selling price in baht"]);
		}
	}

	#[test]
	fn an_excel_file_is_read_with_its_problems() {
		let conn = in_memory();
		let p = preview(&conn, include_bytes!("../tests/stock.xlsx")).unwrap();
		let names: Vec<String> =
			p.lines.iter()
				.map(|l| format!("{} {} {}", l.name, l.size, l.colour))
				.collect();
		assert_eq!(
			names,
			["Shirt M Blue", "Shirt L Blue", "လုံချည်  အနီ", "Trousers 32 Black"]
		);
		assert_eq!(
			(p.lines[1].goods_cents, p.lines[1].price, p.lines[1].qty),
			(5 * 9_950, 15_000, 5)
		);
		let currencies: Vec<_> =
			p.lines.iter().map(|l| l.currency.as_deref().unwrap()).collect();
		assert_eq!(currencies, ["THB", "THB", "MMK", "THB"]);
		let problems = p.problems.join("\n");
		assert_eq!(p.problems.len(), 3, "{problems}");
		assert!(p.problems[0].starts_with("Row 6: Dress, (date)"), "{problems}");
		assert!(p.problems[1].starts_with("Row 7: Scarf: selling price"), "{problems}");
		assert!(p.problems[2].starts_with("Row 8: \"Total\""), "{problems}");
	}

	#[test]
	fn a_file_is_added_once_and_no_transport_is_lost() {
		let mut conn = in_memory();
		let file =
			"Item;Size;Pieces;Cost price;Price\nShirt;M;3;100;18000\n;L;4;100;18000\n";
		let p = preview(&conn, file.as_bytes()).unwrap();
		assert_eq!((p.before, p.lines.len()), (None, 2));
		let import = import(p, "k", 1_000);
		save(&mut conn, &import).unwrap();
		save(&mut conn, &import).unwrap();
		let sums: (i64, i64) = conn
			.query_row("SELECT sum(extra), sum(total) FROM batch", [], |r| {
				Ok((r.get(0)?, r.get(1)?))
			})
			.unwrap();
		assert_eq!(sums, (1_000, 7 * 13_000 + 1_000));
		let again = preview(&conn, file.as_bytes()).unwrap();
		assert!(again.before.is_some());
		assert_eq!(again.lines[0].old_price, Some(1_800_000));
	}

	#[test]
	fn a_price_for_the_whole_batch_is_not_multiplied() {
		let conn = in_memory();
		let p = preview(
			&conn,
			b"Item,Pieces,Batch price (baht),Price\nShirt,100,10000,18000",
		)
		.unwrap();
		assert_eq!(
			(p.lines[0].goods_cents, p.lines[0].currency.as_deref()),
			(1_000_000, Some("THB"))
		);
	}

	#[test]
	fn one_bad_row_saves_nothing() {
		let mut conn = in_memory();
		let p = preview(&conn, b"Item,Pieces,Cost,Price\nA,1,1,1\nB,1,1,1").unwrap();
		let mut import = import(p, "k", 0);
		import.lines[1].currency = None;
		assert!(save(&mut conn, &import).is_err());
		let count: i64 =
			conn.query_row("SELECT count(*) FROM item", [], |r| r.get(0)).unwrap();
		assert_eq!(count, 0);
	}

	#[test]
	fn a_known_item_keeps_its_price_when_the_file_has_none() {
		let mut conn = in_memory();
		let first = preview(&conn, b"Item,Pieces,Cost,Price\nScarf,1,20,6000").unwrap();
		save(&mut conn, &import(first, "k", 0)).unwrap();
		let p = preview(&conn, b"Item,Pieces,Cost\nscarf,5,25\nHat,1,20").unwrap();
		assert_eq!((p.lines.len(), p.lines[0].price), (1, 600_000));
		assert!(p.problems[0].contains("Hat: selling price"));
	}

	#[test]
	fn a_known_code_finds_its_item_whatever_it_is_called() {
		let mut conn = in_memory();
		let first = b"Item code,Item,Size,Pieces,Cost,Price\nA12,Shirt,M,1,100,18000\n,,L,1,100,18000";
		let first = preview(&conn, first).unwrap();
		assert_eq!(
			(first.lines[1].name.as_str(), first.lines[1].code.as_str()),
			("Shirt", "A12")
		);
		save(&mut conn, &import(first, "k", 0)).unwrap();
		let p = preview(
			&conn,
			b"Code,Item,Size,Pieces,Cost,Price\na12,Blue one,M,2,100,18000\nA12,,S,1,100,18000\nB7,,,1,50,9000",
		)
		.unwrap();
		let seen: Vec<_> =
			p.lines.iter().map(|l| (l.name.as_str(), l.called.as_deref())).collect();
		assert_eq!(seen, [("Shirt", Some("Blue one")), ("Shirt", None), ("B7", None)]);
		assert_eq!(p.lines[0].old_price, Some(1_800_000));
		save(&mut conn, &import(p, "k", 0)).unwrap();
		let count: i64 =
			conn.query_row("SELECT count(*) FROM item", [], |r| r.get(0)).unwrap();
		assert_eq!(count, 4);
	}

	#[test]
	fn the_example_file_is_good() {
		for file in [
			&include_bytes!("../examples/stock-example.xlsx")[..],
			include_bytes!("../docs/stock-example.xlsx"),
		] {
			let mut conn = in_memory();
			let p = preview(&conn, file).unwrap();
			assert!(p.problems.is_empty(), "{:?}", p.problems);
			let l = &p.lines[1];
			assert_eq!((l.code.as_str(), l.price), ("A12", 15_000));
			assert_eq!(
				(l.currency.as_deref(), l.rate_milli),
				(Some("MMK"), Some(150_000))
			);
			save(&mut conn, &import(p, "k", 0)).unwrap();
		}
	}

	#[test]
	fn a_file_that_cannot_be_understood_is_refused() {
		let conn = in_memory();
		for bytes in [
			&b"PK broken"[..],
			&[0xff, 0xfe, 0x41],
			b"hello",
			b"",
			b"Shirt,10,100,18000",
			b"Item,Pieces,Price\nShirt,10,100",
		] {
			assert!(matches!(preview(&conn, bytes), Err(Error::Refused(_))));
		}
	}
}
