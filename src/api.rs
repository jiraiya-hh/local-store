//! The web side. The main screen works only on the main device itself; the order
//! phone must send the code from the QR picture.

use crate::backup;
use crate::db;
use crate::error::{refuse, Error, Result};
use crate::import::{self, Import};
use crate::late::{self, Paid};
use crate::report::{self, Expense};
use crate::sales::{self, Order, Payment};
use crate::stock::{self, Bought};
use axum::body::Bytes;
use axum::extract::{ConnectInfo, DefaultBodyLimit, Path, Query, Request, State};
use axum::http::{header, HeaderMap};
use axum::middleware::{self, Next};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use qrcode::render::svg;
use rusqlite::Connection;
use serde::Deserialize;
use serde_json::{json, Value};
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

/// The largest spreadsheet accepted.
const MOST_BYTES: usize = 5 * 1024 * 1024;
/// The largest backup accepted: many years of sales.
const MOST_BACKUP: usize = 200 * 1024 * 1024;

/// The scripts of both pages; none of them holds a secret.
const SCRIPTS: [(&str, &str); 14] = [
	("/words.js", include_str!("../web/words.js")),
	("/common.js", include_str!("../web/common.js")),
	("/order.js", include_str!("../web/order.js")),
	("/dialog.js", include_str!("../web/dialog.js")),
	("/payment.js", include_str!("../web/payment.js")),
	("/stock.js", include_str!("../web/stock.js")),
	("/buy.js", include_str!("../web/buy.js")),
	("/item.js", include_str!("../web/item.js")),
	("/import.js", include_str!("../web/import.js")),
	("/backup.js", include_str!("../web/backup.js")),
	("/money.js", include_str!("../web/money.js")),
	("/rate.js", include_str!("../web/rate.js")),
	("/update.js", include_str!("../web/update.js")),
	("/main.js", include_str!("../web/main.js")),
];

#[derive(Clone)]
pub struct App {
	pub conn: Arc<Mutex<Connection>>,
	pub folder: Arc<PathBuf>,
	pub port: u16,
}

type Done = Result<Json<Value>>;

impl App {
	/// The connection, also after another request failed: SQLite has undone its work.
	pub fn db(&self) -> MutexGuard<'_, Connection> {
		self.conn.lock().unwrap_or_else(|broken| broken.into_inner())
	}
}

pub fn now() -> i64 {
	SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64)
}

/// Every address: the pages for all, `main` for this device alone, `phone` with the code.
pub fn router(app: App) -> Router {
	let main = Router::new()
		.route("/main", get(|| async { Html(include_str!("../web/main.html")) }))
		.route(
			"/api/restore/file",
			post(check_file).layer(DefaultBodyLimit::max(MOST_BACKUP)),
		)
		.route("/api/restore/copy", post(check_copy))
		.route("/api/restore", post(restore))
		.route("/api/copies", get(copies))
		.route("/api/backup", get(main_backup))
		.route("/api/backup/saved", post(backup_saved))
		.route("/api/backup/password", post(backup_password))
		.route("/api/overview", get(overview))
		.route("/api/sale/{id}/pay", post(pay))
		.route("/api/sale/{id}/sent", post(send))
		.route("/api/sale/{id}/cancel", post(cancel))
		.route("/api/line/{id}/return", post(give_back))
		.route("/api/stock", get(stock_list).post(stock_in))
		.route(
			"/api/import/preview",
			post(preview_import).layer(DefaultBodyLimit::max(MOST_BYTES)),
		)
		.route("/api/import", post(save_import).layer(DefaultBodyLimit::max(MOST_BYTES)))
		.route("/api/batch/{id}/remove", post(undo_stock_in))
		.route("/api/batch/{id}/cost", post(set_cost))
		.route("/api/item/{id}/name", post(rename))
		.route("/api/item/{id}/price", post(set_price))
		.route("/api/item/{id}/out", post(write_off))
		.route("/api/out/{id}/remove", post(undo_write_off))
		.route("/api/rate", post(set_rate))
		.route("/api/report", get(money))
		.route("/api/expense", post(spend))
		.route("/api/expense/{id}/remove", post(remove_expense))
		.route_layer(middleware::from_fn(only_main));
	let phone = Router::new()
		.route("/api/items", get(items))
		.route("/api/order", post(order))
		.route("/api/phone-backup", get(phone_backup).post(phone_backup_saved))
		.route("/api/phone-backup/state", get(phone_backup_state))
		.route("/api/missed", post(missed))
		.route_layer(middleware::from_fn_with_state(app.clone(), only_joined));
	let scripts = SCRIPTS.iter().fold(Router::new(), |all, &(name, text)| {
		all.route(name, get(move || file("text/javascript; charset=utf-8", text)))
	});
	Router::new()
		.route("/", get(|| async { Html(include_str!("../web/order.html")) }))
		.route("/style.css", get(|| file("text/css", include_str!("../web/style.css"))))
		.merge(scripts)
		.merge(main)
		.merge(phone)
		.with_state(app)
}

async fn file(kind: &'static str, text: &'static str) -> impl IntoResponse {
	([(header::CONTENT_TYPE, kind), (header::CACHE_CONTROL, "no-cache")], text)
}

/// The main device itself, by a local name: another website cannot pretend to be it.
async fn only_main(
	ConnectInfo(from): ConnectInfo<SocketAddr>,
	headers: HeaderMap,
	request: Request,
	next: Next,
) -> Response {
	let host = headers.get(header::HOST).and_then(|h| h.to_str().ok()).unwrap_or("");
	let name = host.rsplit_once(':').map_or(host, |(name, _)| name);
	let own_page = headers
		.get(header::ORIGIN)
		.is_none_or(|o| o.to_str().is_ok_and(|o| o == format!("http://{host}")));
	if from.ip().is_loopback() && ["localhost", "127.0.0.1"].contains(&name) && own_page {
		return next.run(request).await;
	}
	Error::NotAllowed("Only the main device can do this.").into_response()
}

async fn only_joined(
	State(app): State<App>,
	headers: HeaderMap,
	request: Request,
	next: Next,
) -> Response {
	let code = db::setting(&app.db(), "code");
	match code {
		Err(e) => e.into_response(),
		Ok(Some(code)) if headers.get("x-code").is_some_and(|h| h == code.as_str()) => {
			next.run(request).await
		}
		Ok(_) => Error::NotAllowed("Scan the picture on the main device again.")
			.into_response(),
	}
}

async fn overview(State(app): State<App>) -> Done {
	let conn = app.db();
	let code = db::setting(&conn, "code")?.ok_or(rusqlite::Error::QueryReturnedNoRows)?;
	let mut all = json!({
		"now": now(), "sales": sales::list(&conn)?, "rate": stock::rate(&conn)?,
		"health": db::health(&conn)?, "backup": backup::state(&conn)?, "code": code,
	});
	if let Some(address) = crate::wifi_address(&app.folder) {
		let link = format!("http://{address}:{}/#{code}", app.port);
		all["qr"] = qrcode::QrCode::new(&link)
			.map(|qr| qr.render::<svg::Color>().min_dimensions(220, 220).build())
			.map_or(Value::Null, Value::from);
		all["address"] = json!(format!("{address}:{}", app.port));
	}
	Ok(Json(all))
}

/// The backup file, named after the day.
fn backup_file(app: &App) -> Result<Response> {
	let conn = app.db();
	let day: String = conn.query_row("SELECT date('now', 'localtime')", [], |r| r.get(0))?;
	let head = [
		(header::CONTENT_TYPE, "application/octet-stream".to_string()),
		(
			header::CONTENT_DISPOSITION,
			format!("attachment; filename=\"local-store-{day}.backup\""),
		),
		(header::CACHE_CONTROL, "no-store".to_string()),
	];
	Ok((head, backup::make(&conn, &app.folder)?).into_response())
}

async fn main_backup(State(app): State<App>) -> Result<Response> {
	backup_file(&app)
}

async fn backup_saved(State(app): State<App>) -> Done {
	backup::left(&app.db(), "a file")?;
	done()
}

async fn phone_backup(State(app): State<App>) -> Result<Response> {
	backup_file(&app)
}

#[derive(Deserialize)]
struct Saved {
	seller: String,
}

async fn phone_backup_saved(State(app): State<App>, Json(s): Json<Saved>) -> Done {
	backup::left(&app.db(), &format!("the phone of {}", s.seller))?;
	done()
}

async fn phone_backup_state(State(app): State<App>) -> Done {
	let mut state = backup::state(&app.db())?;
	state["now"] = json!(now());
	Ok(Json(state))
}

#[derive(Deserialize)]
struct Password {
	password: String,
}

async fn backup_password(State(app): State<App>, Json(p): Json<Password>) -> Done {
	let key = backup::new_key(&p.password)?;
	backup::set_key(&app.db(), &key)?;
	done()
}

#[derive(Deserialize)]
struct Days {
	from: String,
	to: String,
}

async fn money(State(app): State<App>, Query(days): Query<Days>) -> Done {
	Ok(Json(report::report(&app.db(), &days.from, &days.to)?))
}

async fn spend(State(app): State<App>, Json(expense): Json<Expense>) -> Done {
	report::spend(&app.db(), &expense)?;
	done()
}

async fn remove_expense(State(app): State<App>, Path(id): Path<i64>) -> Done {
	report::remove(&app.db(), id)?;
	done()
}

async fn copies(State(app): State<App>) -> Done {
	Ok(Json(json!(backup::copies(&app.folder)?)))
}

/// The body is the password as JSON, a line break, and the backup file.
async fn check_file(State(app): State<App>, body: Bytes) -> Done {
	let Some(end) = body.iter().position(|&b| b == b'\n') else {
		return refuse("Choose the backup again.");
	};
	let Ok(password) = serde_json::from_slice::<String>(&body[..end]) else {
		return refuse("Write the password again.");
	};
	Ok(Json(backup::check_file(&app.folder, &body[end + 1..], &password)?))
}

#[derive(Deserialize)]
struct Copy {
	name: String,
}

async fn check_copy(State(app): State<App>, Json(copy): Json<Copy>) -> Done {
	Ok(Json(backup::check_copy(&app.folder, &copy.name)?))
}

async fn restore(State(app): State<App>) -> Done {
	backup::restore(&mut app.db(), &app.folder, now())?;
	done()
}

fn done() -> Done {
	Ok(Json(json!({ "ok": true })))
}

async fn items(State(app): State<App>) -> Done {
	Ok(Json(stock::for_sale(&app.db())?))
}

async fn order(State(app): State<App>, Json(order): Json<Order>) -> Done {
	Ok(Json(json!({ "id": sales::place(&mut app.db(), &order)? })))
}

async fn pay(State(app): State<App>, Path(id): Path<i64>, Json(p): Json<Payment>) -> Done {
	sales::pay(&mut app.db(), id, &p)?;
	done()
}

async fn send(State(app): State<App>, Path(id): Path<i64>) -> Done {
	sales::send(&app.db(), id)?;
	done()
}

async fn cancel(State(app): State<App>, Path(id): Path<i64>) -> Done {
	sales::cancel(&app.db(), id)?;
	done()
}

#[derive(Deserialize)]
struct Return {
	qty: i64,
	returned: i64,
}

async fn give_back(State(app): State<App>, Path(id): Path<i64>, Json(r): Json<Return>) -> Done {
	let refund = sales::give_back(&mut app.db(), id, r.qty, r.returned)?;
	Ok(Json(json!(refund)))
}

async fn stock_list(State(app): State<App>) -> Done {
	Ok(Json(stock::list(&app.db())?))
}

async fn stock_in(State(app): State<App>, Json(bought): Json<Bought>) -> Done {
	stock::stock_in(&mut app.db(), &bought)?;
	done()
}

async fn preview_import(State(app): State<App>, file: Bytes) -> Result<Json<import::Preview>> {
	Ok(Json(import::preview(&app.db(), &file)?))
}

async fn save_import(State(app): State<App>, Json(import): Json<Import>) -> Done {
	import::save(&mut app.db(), &import)?;
	done()
}

async fn undo_stock_in(State(app): State<App>, Path(id): Path<i64>) -> Done {
	stock::undo_stock_in(&mut app.db(), id)?;
	done()
}

async fn set_cost(State(app): State<App>, Path(id): Path<i64>, Json(paid): Json<Paid>) -> Done {
	late::set_cost(&mut app.db(), id, &paid)?;
	done()
}

#[derive(Deserialize)]
struct Called {
	name: String,
	code: String,
}

async fn rename(State(app): State<App>, Path(id): Path<i64>, Json(c): Json<Called>) -> Done {
	stock::rename(&mut app.db(), id, &c.name, &c.code)?;
	done()
}

#[derive(Deserialize)]
struct Price {
	price: i64,
}

async fn set_price(State(app): State<App>, Path(id): Path<i64>, Json(p): Json<Price>) -> Done {
	stock::set_price(&app.db(), id, p.price)?;
	done()
}

#[derive(Deserialize)]
struct Out {
	qty: i64,
	reason: String,
}

async fn write_off(State(app): State<App>, Path(id): Path<i64>, Json(out): Json<Out>) -> Done {
	stock::write_off(&mut app.db(), id, out.qty, &out.reason)?;
	done()
}

async fn undo_write_off(State(app): State<App>, Path(id): Path<i64>) -> Done {
	stock::undo_write_off(&mut app.db(), id)?;
	done()
}

#[derive(Deserialize)]
struct Rate {
	buy_milli: i64,
	sell_milli: Option<i64>,
}

async fn set_rate(State(app): State<App>, Json(r): Json<Rate>) -> Done {
	stock::set_rate(&app.db(), r.buy_milli, r.sell_milli)?;
	done()
}

#[derive(Deserialize)]
struct Missed {
	seller: String,
	times: Vec<i64>,
}

async fn missed(State(app): State<App>, Json(m): Json<Missed>) -> Done {
	db::missed(&app.db(), &m.seller, &m.times)?;
	done()
}
