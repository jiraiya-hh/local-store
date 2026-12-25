//! Whole stories: buying, selling, returning. Every kyat and every piece must be found again.

use super::*;
use crate::db::in_memory;
use crate::stock::{free, set_rate, stock_in, undo_stock_in, undo_write_off, write_off, Bought};

fn bought(key: &str, size: &str, qty: i64, baht: i64, rate: i64, extra: i64) -> Bought {
	Bought {
		key: key.into(),
		code: String::new(),
		name: "Shirt".into(),
		size: size.into(),
		colour: String::new(),
		price: 18_000,
		qty,
		currency: "THB".into(),
		goods_cents: qty * baht * 100,
		rate_milli: Some(rate * 1000),
		extra,
	}
}

fn order(key: &str, lines: &[(i64, i64)]) -> Order {
	Order {
		seller: "Mya".into(),
		key: key.into(),
		delivery: None,
		lines: lines
			.iter()
			.map(|&(item_id, qty)| Wanted { item_id, qty })
			.collect(),
	}
}

fn kyat(due: i64, received: i64) -> Payment {
	Payment {
		currency: "MMK".into(),
		due_cents: due * 100,
		received_cents: received * 100,
		// At this rate a price tag in hundredths of a baht is the same number in kyat.
		rate_milli: Some(100_000),
	}
}

fn baht(due_cents: i64, rate: i64) -> Payment {
	Payment {
		currency: "THB".into(),
		due_cents,
		received_cents: due_cents,
		rate_milli: Some(rate * 1000),
	}
}

fn one(conn: &Connection, sql: &str) -> i64 {
	conn.query_row(sql, [], |r| r.get(0)).unwrap()
}

/// Bought = on the shelf + sold and not returned + written off, in pieces and in kyat.
fn all_is_found(conn: &Connection) {
	for sums in [
		"SELECT coalesce(sum(total_thb - value_thb), 0) FROM batch",
		"SELECT count(*) FROM batch WHERE remaining = 0 AND value_thb != 0",
	] {
		let taken = "SELECT coalesce(sum(cost_thb - back_thb), 0) FROM taken";
		let right = if sums.contains("count") {
			0
		} else {
			one(conn, taken)
		};
		assert_eq!(one(conn, sums), right, "baht");
	}
	assert_eq!(
		one(conn, "SELECT coalesce(sum(total - value), 0) FROM batch"),
		one(conn, "SELECT coalesce(sum(cost - back_cost), 0) FROM taken")
	);
	assert_eq!(
		one(conn, "SELECT coalesce(sum(qty - remaining), 0) FROM batch"),
		one(conn, "SELECT coalesce(sum(qty - back_qty), 0) FROM taken")
	);
	assert_eq!(
		one(
			conn,
			"SELECT count(*) FROM batch WHERE remaining = 0 AND value != 0"
		),
		0
	);
}

#[test]
fn baht_become_kyat_at_the_rate_of_the_day() {
	let mut conn = in_memory();
	stock_in(&mut conn, &bought("a", "M", 10, 100, 130, 5_000)).unwrap();
	stock_in(&mut conn, &bought("a", "M", 10, 100, 130, 5_000)).unwrap();
	assert_eq!(
		free(&conn, 1).unwrap(),
		10,
		"a second tap must not add stock"
	);
	assert_eq!(one(&conn, "SELECT total FROM batch"), 135_000);
	assert_eq!(stock::list(&conn).unwrap()[0]["again"], Value::Null);
	set_rate(&conn, 150_000, None).unwrap();
	assert_eq!(stock::list(&conn).unwrap()[0]["again"], 10_333);
	let mut exact = bought("b", "L", 3, 0, 1, 0);
	(exact.goods_cents, exact.rate_milli) = (3 * 9_950, Some(131_250));
	stock_in(&mut conn, &exact).unwrap();
	assert_eq!(one(&conn, "SELECT total FROM batch WHERE id = 2"), 39_178);
}

#[test]
fn the_oldest_pieces_are_sold_first() {
	let mut conn = in_memory();
	stock_in(&mut conn, &bought("a", "M", 2, 100, 130, 0)).unwrap();
	stock_in(&mut conn, &bought("b", "m", 5, 100, 150, 0)).unwrap();
	assert_eq!(
		one(&conn, "SELECT count(*) FROM item"),
		1,
		"M and m are the same size"
	);
	let sale = place(&mut conn, &order("o", &[(1, 3)])).unwrap();
	pay(&mut conn, sale, &kyat(54_000, 60_000)).unwrap();
	assert_eq!(
		one(&conn, "SELECT sum(cost) FROM taken"),
		13_000 * 2 + 15_000
	);
	all_is_found(&conn);
}

#[test]
fn an_order_holds_its_pieces_until_it_is_cancelled() {
	let mut conn = in_memory();
	stock_in(&mut conn, &bought("a", "M", 3, 100, 130, 0)).unwrap();
	let first = place(&mut conn, &order("o1", &[(1, 2)])).unwrap();
	assert_eq!(place(&mut conn, &order("o1", &[(1, 2)])).unwrap(), first);
	assert!(
		place(&mut conn, &order("o2", &[(1, 1), (1, 1)])).is_err(),
		"only one is free"
	);
	assert!(write_off(&mut conn, 1, 2, "Lost").is_err());
	assert!(undo_stock_in(&mut conn, 1).is_err());
	cancel(&conn, first).unwrap();
	assert!(pay(&mut conn, first, &kyat(36_000, 36_000)).is_err());
	place(&mut conn, &order("o2", &[(1, 3)])).unwrap();
	assert!(place(&mut conn, &order("o3", &[])).is_err());
	assert_eq!(
		one(&conn, "SELECT count(*) FROM sale"),
		2,
		"a refused order leaves nothing"
	);
}

#[test]
fn payment_is_taken_once_and_must_be_enough() {
	let mut conn = in_memory();
	stock_in(&mut conn, &bought("a", "M", 3, 100, 130, 0)).unwrap();
	let sale = place(&mut conn, &order("o", &[(1, 2)])).unwrap();
	assert!(pay(&mut conn, sale, &kyat(36_000, 30_000)).is_err());
	assert!(pay(&mut conn, sale, &kyat(40_000, 40_000)).is_err());
	pay(&mut conn, sale, &kyat(35_000, 40_000)).unwrap();
	assert!(pay(&mut conn, sale, &kyat(35_000, 40_000)).is_err());
	assert_eq!(free(&conn, 1).unwrap(), 1);
	all_is_found(&conn);
}

#[test]
fn a_return_gives_back_what_was_really_paid() {
	let mut conn = in_memory();
	stock_in(&mut conn, &bought("a", "M", 3, 100, 130, 1)).unwrap();
	let sale = place(&mut conn, &order("o", &[(1, 3)])).unwrap();
	pay(&mut conn, sale, &kyat(50_000, 50_000)).unwrap();
	assert_eq!(give_back(&mut conn, 1, 1, 0).unwrap().cents, 1_666_700);
	assert!(give_back(&mut conn, 1, 1, 0).is_err(), "a second tap");
	assert_eq!(free(&conn, 1).unwrap(), 1);
	all_is_found(&conn);
	let seen = &list(&conn).unwrap()[0];
	assert_eq!(
		(&seen["full"], &seen["refunded"]),
		(&54_000.into(), &1_666_700.into())
	);
	assert_eq!(seen["lines"][0]["returned"], 1);
	assert!(give_back(&mut conn, 1, 3, 1).is_err());
	assert_eq!(give_back(&mut conn, 1, 2, 1).unwrap().cents, 3_333_300);
	assert_eq!(one(&conn, "SELECT value FROM batch"), 39_001);
	all_is_found(&conn);
}

#[test]
fn a_wrong_purchase_can_be_removed_until_it_is_used() {
	let mut conn = in_memory();
	stock_in(&mut conn, &bought("a", "M", 3, 100, 130, 0)).unwrap();
	undo_stock_in(&mut conn, 1).unwrap();
	assert!(undo_stock_in(&mut conn, 1).is_err());
	stock_in(&mut conn, &bought("b", "M", 3, 100, 130, 0)).unwrap();
	write_off(&mut conn, 1, 1, "Damaged").unwrap();
	assert!(undo_stock_in(&mut conn, 1).is_err());
	all_is_found(&conn);
}

#[test]
fn a_wrong_loss_can_be_removed() {
	let mut conn = in_memory();
	stock_in(&mut conn, &bought("a", "M", 3, 100, 130, 1)).unwrap();
	stock_in(&mut conn, &bought("b", "M", 5, 90, 140, 7)).unwrap();
	let shelf = "SELECT sum(value * 1000 + value_thb + remaining * id) FROM batch";
	let before = one(&conn, shelf);
	write_off(&mut conn, 1, 4, "Lost").unwrap();
	write_off(&mut conn, 1, 1, "Own use or gift").unwrap();
	assert_eq!(free(&conn, 1).unwrap(), 3);
	undo_write_off(&mut conn, 1).unwrap();
	assert!(undo_write_off(&mut conn, 1).is_err(), "a second tap");
	assert_eq!(free(&conn, 1).unwrap(), 7);
	all_is_found(&conn);
	undo_write_off(&mut conn, 2).unwrap();
	assert_eq!(one(&conn, shelf), before);
}

#[test]
fn a_code_belongs_to_one_name_in_all_sizes() {
	let mut conn = in_memory();
	let coded = |key: &str, name: &str, size: &str, code: &str| Bought {
		name: name.into(),
		code: code.into(),
		..bought(key, size, 1, 100, 130, 0)
	};
	stock_in(&mut conn, &coded("a", "Shirt", "M", "")).unwrap();
	stock_in(&mut conn, &coded("b", "Shirt", "L", "A12")).unwrap();
	stock_in(&mut conn, &coded("c", "shirt", "S", "")).unwrap();
	assert_eq!(
		one(&conn, "SELECT count(*) FROM item WHERE code = 'a12'"),
		3
	);
	assert!(stock_in(&mut conn, &coded("d", "Hat", "", "a12")).is_err());
	stock_in(&mut conn, &coded("d", "Hat", "", "")).unwrap();
	assert!(stock::rename(&mut conn, 1, "hat", "A12").is_err());
	stock::rename(&mut conn, 1, "Aung's shirt", "7").unwrap();
	assert_eq!(
		one(
			&conn,
			"SELECT count(*) FROM item WHERE name = 'Aung''s shirt' AND code = '7'"
		),
		3
	);
	stock::rename(&mut conn, 1, "aung's shirt", "").unwrap();
	assert_eq!(one(&conn, "SELECT count(*) FROM item WHERE code != ''"), 0);
	all_is_found(&conn);
}

/// The example in docs/store-flow.drawio.
#[test]
fn gain_in_kyat_can_be_a_loss_in_baht() {
	let mut conn = in_memory();
	stock_in(&mut conn, &bought("a", "M", 100, 100, 130, 50_000)).unwrap();
	assert_eq!(one(&conn, "SELECT total FROM batch"), 1_350_000);
	assert_eq!(one(&conn, "SELECT total_thb FROM batch"), 1_038_462);
	set_rate(&conn, 150_000, Some(148_000)).unwrap();
	let a = place(&mut conn, &order("a", &[(1, 1)])).unwrap();
	assert!(
		pay(&mut conn, a, &baht(150_000, 148)).is_err(),
		"a zero too many"
	);
	assert!(pay(
		&mut conn,
		a,
		&Payment {
			rate_milli: None,
			..baht(15_000, 1)
		}
	)
	.is_err());
	pay(&mut conn, a, &baht(14_000, 148)).unwrap();
	let b = place(&mut conn, &order("b", &[(1, 1)])).unwrap();
	let at_150 = Payment {
		rate_milli: Some(150_000),
		..kyat(15_000, 15_000)
	};
	pay(&mut conn, b, &at_150).unwrap();
	let gain = |sale: i64| {
		let sql = "SELECT s.total - t.cost, s.total_thb - t.cost_thb FROM sale s
			JOIN sale_line l ON l.sale_id = s.id JOIN taken t ON t.line_id = l.id WHERE s.id = ?";
		conn.query_row(sql, [sale], |r| {
			Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?))
		})
		.unwrap()
	};
	assert_eq!(gain(a), (20_720 - 13_500, 14_000 - 10_385));
	assert_eq!(gain(b), (1_500, 10_000 - 10_385));
	all_is_found(&conn);
}

#[test]
fn a_paid_delivery_waits_until_it_is_sent() {
	let mut conn = in_memory();
	stock_in(&mut conn, &bought("a", "M", 5, 100, 130, 0)).unwrap();
	let with = |key: &str, address: &str, fee| Order {
		delivery: Some(Delivery {
			address: address.into(),
			fee,
		}),
		..order(key, &[(1, 2)])
	};
	assert!(place(&mut conn, &with("a", " ", 0)).is_err());
	let sale = place(&mut conn, &with("a", "Ma Mya, 09 123", 2_000)).unwrap();
	assert!(send(&conn, sale).is_err(), "not paid yet");
	assert!(
		pay(&mut conn, sale, &kyat(1_000, 1_000)).is_err(),
		"less than the fee"
	);
	pay(&mut conn, sale, &baht(26_000, 148)).unwrap();
	assert_eq!(one(&conn, "SELECT total FROM sale"), 260 * 148 - 2_960);
	assert_eq!(one(&conn, "SELECT total_thb FROM sale"), 24_000);
	// The fee is not part of a return.
	let back = give_back(&mut conn, 1, 1, 0).unwrap();
	assert_eq!(
		back,
		Refund {
			currency: "THB".into(),
			cents: 12_000
		}
	);
	send(&conn, sale).unwrap();
	assert!(send(&conn, sale).is_err());
	all_is_found(&conn);
}

#[test]
fn without_a_rate_the_cost_in_baht_is_unknown_not_zero() {
	let mut conn = in_memory();
	let paid_kyat = |key: &str, rate| Bought {
		currency: "MMK".into(),
		goods_cents: 13_000_000,
		rate_milli: rate,
		..bought(key, "M", 10, 0, 1, 0)
	};
	stock_in(&mut conn, &paid_kyat("a", None)).unwrap();
	assert_eq!(stock::list(&conn).unwrap()[0]["value_thb"], Value::Null);
	let sale = place(&mut conn, &order("o", &[(1, 10)])).unwrap();
	pay(&mut conn, sale, &kyat(180_000, 180_000)).unwrap();
	assert_eq!(
		one(&conn, "SELECT count(*) FROM taken WHERE cost_thb IS NULL"),
		1
	);
	assert_eq!(
		one(&conn, "SELECT count(*) FROM sale WHERE total_thb IS NULL"),
		0
	);
	give_back(&mut conn, 1, 1, 0).unwrap();
	stock_in(&mut conn, &paid_kyat("b", Some(130_000))).unwrap();
	assert_eq!(
		one(&conn, "SELECT total_thb FROM batch WHERE id = 2"),
		100_000
	);
}

#[test]
fn data_of_the_version_before_gets_its_baht() {
	let mut conn = Connection::open_in_memory().unwrap();
	conn.execute_batch(include_str!("../tests/version3.sql"))
		.unwrap();
	crate::db::prepare(&mut conn).unwrap();
	assert_eq!(
		one(&conn, "SELECT total_thb FROM batch WHERE id = 1"),
		103_846
	);
	assert_eq!(
		one(&conn, "SELECT goods_cents FROM batch WHERE id = 1"),
		100_000
	);
	assert_eq!(
		one(
			&conn,
			"SELECT count(*) FROM batch WHERE currency = 'MMK' AND total_thb IS NULL"
		),
		1
	);
	assert_eq!(
		one(
			&conn,
			"SELECT coalesce(sum(total_thb - value_thb), 0) FROM batch"
		),
		one(
			&conn,
			"SELECT coalesce(sum(cost_thb - back_thb), 0) FROM taken"
		)
	);
	assert_eq!(
		one(&conn, "SELECT due_cents FROM sale WHERE status = 'paid'"),
		3_500_000
	);
	assert_eq!(give_back(&mut conn, 1, 1, 1).unwrap().cents, 1_750_000);
	assert_eq!(one(&conn, "SELECT remaining FROM batch WHERE id = 1"), 10);
}

/// A price in kyat from before 0.7.0 is never taken for baht.
#[test]
fn old_prices_wait_for_the_shop_and_open_orders_become_baht() {
	for rate in [None, Some(150_000)] {
		let mut conn = Connection::open_in_memory().unwrap();
		conn.execute_batch(include_str!("../tests/version3.sql"))
			.unwrap();
		conn.execute_batch(
			"INSERT INTO sale (id, seller, request_key, status) VALUES (9, 'a', 'open', 'open');
			 INSERT INTO sale_line (id, sale_id, item_id, name, price, qty) VALUES (9, 9, 1, 'Shirt', 18000, 1);",
		)
		.unwrap();
		if let Some(rate) = rate {
			set_rate(&conn, rate, None).unwrap();
		}
		crate::db::prepare(&mut conn).unwrap();
		assert_eq!(stock::for_sale(&conn).unwrap(), serde_json::json!([]));
		let old = |conn: &Connection| {
			let items = stock::list(conn).unwrap();
			let item = items.as_array().unwrap().iter().find(|i| i["id"] == 1);
			item.unwrap()["old_price"].clone()
		};
		assert_eq!(old(&conn), 18_000);
		assert!(place(&mut conn, &order("new", &[(1, 1)])).is_err());
		let done = pay(&mut conn, 9, &baht(12_000, 150));
		assert_eq!(
			done.is_ok(),
			rate.is_some(),
			"without a rate it is cancelled"
		);
		stock::set_price(&conn, 1, 15_000).unwrap();
		place(&mut conn, &order("new", &[(1, 1)])).unwrap();
		assert_eq!(old(&conn), Value::Null);
		all_is_found(&conn);
	}
}

/// Many random days in the shop; the numbers must always add up.
#[test]
fn nothing_gets_lost_in_a_long_time() {
	let mut conn = in_memory();
	let mut seed = 42_u64;
	let mut dice = |sides: i64| {
		seed = seed
			.wrapping_mul(6_364_136_223_846_793_005)
			.wrapping_add(1_442_695_040_888_963_407);
		((seed >> 33) as i64) % sides
	};
	set_rate(&conn, 150_000, None).unwrap();
	let (mut refused, mut returns) = (0, 0);
	for n in 0..1500 {
		let key = n.to_string();
		let done = match dice(6) {
			0 => {
				let size = ["S", "M", "L"][dice(3) as usize];
				stock_in(
					&mut conn,
					&bought(
						&key,
						size,
						1 + dice(20),
						37 + dice(200),
						100 + dice(60),
						dice(5000),
					),
				)
			}
			1 | 2 => place(&mut conn, &order(&key, &[(1 + dice(3), 1 + dice(4))]))
				.map(|_| ()),
			3 => {
				let sale = 1 + dice(n / 4 + 1);
				let full = full_price(&conn, sale).unwrap();
				let due = full - dice(full / 5 + 1);
				if dice(2) == 0 {
					pay(&mut conn, sale, &baht(due, 148))
				} else {
					pay(&mut conn, sale, &kyat(due, full))
				}
			}
			4 => {
				let line = 1 + dice(n / 4 + 1);
				let before = conn
					.query_row(
						"SELECT returned FROM sale_line WHERE id = ?",
						[line],
						|r| r.get(0),
					)
					.unwrap_or(0);
				let back =
					give_back(&mut conn, line, 1 + dice(2), before).map(|_| ());
				returns += i64::from(back.is_ok());
				back
			}
			_ => write_off(&mut conn, 1 + dice(3), 1 + dice(2), "Lost"),
		};
		refused += i64::from(done.is_err());
		all_is_found(&conn);
		assert_eq!(one(&conn, "SELECT count(*) FROM item i WHERE (SELECT coalesce(sum(remaining), 0) FROM batch
			WHERE item_id = i.id) < (SELECT coalesce(sum(l.qty), 0) FROM sale_line l JOIN sale s
			ON s.id = l.sale_id WHERE s.status = 'open' AND l.item_id = i.id)"), 0, "more held than there is");
	}
	assert!(
		refused < 1300 && returns > 10,
		"{refused} refused, {returns} returns"
	);
	assert_eq!(one(&conn, "SELECT count(*) FROM sale s WHERE status = 'paid' AND total <
		(SELECT coalesce(sum(refund), 0) FROM comeback c JOIN sale_line l ON l.id = c.line_id WHERE l.sale_id = s.id)"), 0);
}
