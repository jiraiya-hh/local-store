// The main screen: the newest state from the program, the tabs, and what each button does.
let all = null,
	stock = [],
	shown = "",
	stockShown = "";

const long = (s) => {
	if (s < 90) return tr("{0} s", s);
	return s < 5400 ? tr("{0} min", Math.round(s / 60)) : tr("{0} h", (s / 3600).toFixed(1));
};

/** Shows the newest state. Only after a change, so that a button does not vanish under a finger. */
function draw() {
	const { now, ...rest } = all;
	const news = JSON.stringify(rest) + Math.floor(now / 60) + !stock.length;
	if (news === shown) return;
	shown = news;
	drawOrders();
	drawRates();
	drawBackup();
	$("qr").innerHTML = all.qr || "";
	$("address").textContent =
		all.address || tr("No Wi-Fi. Join the shop's Wi-Fi or turn on the hotspot.");
	drawHealth();
}

function drawBackup() {
	const { backup, now } = all,
		late = overdue(backup, now);
	const last = backup.at
		? tr("Last backup: {0}, to {1}", clock(backup.at), said(backup.to))
		: tr("There is no backup outside this device yet.");
	$("backupstate").textContent = last;
	$("backupstate").className = late ? "bad" : "good";
	$("nobackup").hidden = !stock.length || !late;
	$("nobackuptext").textContent = tr(
		"{0} If this device is lost, everything since then is lost.",
		last,
	);
}

/** Whether this device was always awake and in reach. */
function drawHealth() {
	const { first_start, breaks, pauses, misses, missed } = all.health;
	const pause = (p) => {
		const from = clock(p.from),
			time = long(p.to - p.from);
		return line(
			p.kind === "asleep"
				? tr("{0}: asleep for {1}", from, time)
				: tr("{0}: stopped for {1}", from, time),
			"soft",
		);
	};
	$("health").replaceChildren(
		line(
			tr(
				"Watched since {0} ({1})",
				clock(first_start),
				long(all.now - first_start),
			),
			"soft",
		),
		line(tr("Breaks: {0}", breaks), breaks ? "bad" : "good"),
		...pauses.map(pause),
		line(
			tr("Times the phone could not reach this device: {0}", misses),
			misses ? "bad" : "good",
		),
		...missed.map((at) => line(clock(at), "soft")),
	);
}

async function refresh() {
	drawUpdate();
	try {
		[all, stock] = await Promise.all([api("overview"), api("stock")]);
		$("offline").hidden = true;
		draw();
		drawStock();
		await loadMoney();
	} catch (e) {
		console.error(e);
		$("offline").hidden = false;
	}
}

function openTab(name) {
	for (const b of $("tabs").children) {
		b.setAttribute("aria-selected", b.value === name);
		$(b.value).hidden = b.value !== name;
	}
	sessionStorage.setItem("tab", name);
}

const showMoney = () => loadMoney().catch((e) => toast(e.message));

for (const b of $("tabs").children)
	b.onclick = () => {
		openTab(b.value);
		scrollTo(0, 0);
		showMoney();
	};

for (const b of $("spans").children)
	b.onclick = () => {
		span = b.value;
		showMoney();
	};

$("from").onchange = $("to").onchange = () => {
	span = "";
	showMoney();
};

$("spend").onclick = () => spendDialog(false);

$("lose").onclick = () => outDialog(tr("Damaged or lost"), ["Damaged", "Lost"]);

$("own").onclick = () =>
	dialog(tr("Own use"), (close) => [
		row(
			button(
				tr("Cash"),
				() => {
					close();
					spendDialog(true);
				},
				"main",
			),
			button(
				tr("Clothes"),
				() => {
					close();
					outDialog(tr("Own use"), ["Own use or gift"]);
				},
				"main",
			),
		),
	]);

$("new").onclick = () => {
	if (all) location.href = `/#${all.code}`;
};

$("buy").onclick = () => buyDialog(null);

$("import").onclick = importHelp;

$("file").onchange = () =>
	readFile().catch((e) => toast(tr("The file cannot be opened: {0}", e.message)));

$("save").onclick = $("backupnow").onclick = saveBackup;

$("password").onclick = () => passwordDialog(null);

$("restore").onclick = restoreChoice;

$("backupfile").onchange = () =>
	readBackup().catch((e) => toast(tr("The file cannot be opened: {0}", e.message)));

$("find").oninput = drawStock;

openTab(sessionStorage.getItem("tab") || "orders");

refresh();

setInterval(refresh, 3000);
