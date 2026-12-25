//! Local Store: runs on the shop's main device; the order phone uses it over Wi-Fi.

mod api;
mod backup;
mod db;
mod error;
mod import;
mod late;
mod report;
mod sales;
mod stock;

use std::io::Read;
use std::net::{IpAddr, SocketAddr, UdpSocket};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

type Outcome<T> = Result<T, Box<dyn std::error::Error>>;

const HELP: &str = "local-store --folder DIR [--port 8090] [--with-parent]
  --with-parent  stop when standard input closes (used by the Android app)";

/// This device's address on the Wi-Fi. The Android app writes it to a file, because
/// Android does not let programs look for themselves.
pub fn wifi_address(folder: &Path) -> Option<IpAddr> {
	if let Ok(text) = std::fs::read_to_string(folder.join("address")) {
		return text.trim().parse().ok();
	}
	let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
	socket.connect("8.8.8.8:80").ok()?;
	Some(socket.local_addr().ok()?.ip())
}

/// Ends with the app that started this program, so that no copy is left on the port.
fn end_with_parent() {
	std::thread::spawn(|| {
		let mut rest = [0; 64];
		while matches!(std::io::stdin().read(&mut rest), Ok(n) if n > 0) {}
		std::process::exit(0);
	});
}

/// Opens the shop's data and answers until the app ends.
#[tokio::main(worker_threads = 2)]
async fn main() -> Outcome<()> {
	let (mut folder, mut port) = (None, 8090);
	let mut args = std::env::args().skip(1);
	while let Some(arg) = args.next() {
		match arg.as_str() {
			"--folder" => folder = args.next().map(PathBuf::from),
			"--port" => port = args.next().ok_or(HELP)?.parse()?,
			"--with-parent" => end_with_parent(),
			_ => return Err(HELP.into()),
		}
	}
	let folder = folder.ok_or(HELP)?;
	// The port comes first: a second copy must not touch the data.
	let listener = tokio::net::TcpListener::bind(("0.0.0.0", port)).await?;
	std::fs::create_dir_all(&folder)?;
	let mut conn = db::open(&folder.join("store.db"))?;
	db::beat(&mut conn, api::now(), true)?;
	// The shop must open even when there is no room for a copy.
	if let Err(e) = backup::daily(&conn, &folder) {
		eprintln!("{e}");
	}
	let app = api::App { conn: Arc::new(Mutex::new(conn)), folder: Arc::new(folder), port };
	let awake = app.clone();
	tokio::spawn(async move {
		loop {
			tokio::time::sleep(Duration::from_secs(db::BEAT)).await;
			let mut conn = awake.db();
			let done = db::beat(&mut conn, api::now(), false)
				.and_then(|()| backup::daily(&conn, &awake.folder));
			if let Err(e) = done {
				eprintln!("{e}");
			}
		}
	});
	println!("Local Store is running: http://localhost:{port}/main");
	let service = api::router(app).into_make_service_with_connect_info::<SocketAddr>();
	Ok(axum::serve(listener, service).await?)
}
