// The main screen: orders and payment, stock, the rate, joining a phone.
let all = null, stock = [], shown = "", stockShown = "";
const long = (s) => s < 90 ? tr("{0} s", s) : s < 5400 ? tr("{0} min", Math.round(s / 60)) : tr("{0} h", (s / 3600).toFixed(1));
const line = (text, kind = "") => h("p", { class: kind }, text);
const rateText = (milli) => (milli / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 });
const baht = (cents) => amount("THB", Math.round(cents));
/** A choice between a few values. */
const choice = (name, values, chosen) => {
	const select = h("select", {}, Object.entries(values).map(([value, text]) => h("option", { value }, text)));
	if (chosen) select.value = chosen;
	return [select, h("label", {}, name, select)];
};
/** What a purchase costs in all, in kyat and, with a rate, in hundredths of a baht. */
function costOf(b, extra) {
	const kyat = Math.round(b.goods_cents * (b.currency === "THB" ? b.rate_milli : 1000) / 100000) + extra;
	return { kyat, baht: !b.rate_milli ? null : b.currency === "THB" ? b.goods_cents + extra * 100000 / b.rate_milli : kyat * 100000 / b.rate_milli };
}
const costText = ({ kyat, baht: cents }, pieces = 1) => cents === null ? ks(Math.round(kyat / pieces)) : `${baht(cents / pieces)} (${ks(Math.round(kyat / pieces))})`;
/** Today's rate for stock paid in this currency: baht are bought, or sold to get kyat. */
const todayRate = (currency) => all && all.rate ? currency === "MMK" && all.rate.sell_milli || all.rate.buy_milli : null;
const rateField = (currency) => todayRate(currency) ? String(todayRate(currency) / 1000) : "";

async function api(path, body) {
	const file = body instanceof Blob;
	const options = { signal: AbortSignal.timeout(file || path.startsWith("backup") || path.startsWith("restore") ? 60000 : 8000) };
	if (file) Object.assign(options, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body });
	else if (body) Object.assign(options, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
	const answer = await fetch("/api/" + path, options).catch(() => { throw new Error(tr("The store program does not answer. Please try again.")); });
	const data = await answer.json().catch(() => ({ error: tr("Please check the numbers.") }));
	if (!answer.ok) throw new Error(said(data.error));
	return data;
}

let toastTimer;
function toast(text) {
	const box = $("toast") || h("div", { id: "toast", role: "alert" });
	// An open dialog covers the page, so the message goes inside it.
	([...document.querySelectorAll("dialog[open]")].pop() || document.body).append(box);
	box.textContent = text;
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => box.remove(), 5000);
}

/** Sends a change; one tap is one change. Returns the answer, or null after saying what went wrong. */
async function change(button, path, body) {
	button.disabled = true;
	try {
		const answer = await api(path, body);
		await refresh();
		return answer;
	} catch (e) {
		toast(e.message);
		return null;
	} finally {
		button.disabled = false;
	}
}

/** Opens a dialog; `build(close)` returns its contents. */
function dialog(title, build) {
	const box = h("dialog");
	const close = () => box.close();
	box.onclose = () => box.remove();
	box.append(h("h2", {}, title), ...build(close), h("p", { style: "margin-top:24px" }, h("button", { type: "button", onclick: close }, tr("Close"))));
	document.body.append(box);
	box.showModal();
	// The first button may be far down; reading starts at the top.
	box.scrollTop = 0;
}
const field = (name, props) => {
	const input = h("input", { autocomplete: "off", ...props });
	return [input, h("label", {}, name, input)];
};

function payDialog(sale) {
	const full = sale.full + sale.fee;
	dialog(tr("Order {0}", sale.id), (close) => {
		const [currency, currencyBox] = choice(tr("Customer pays in"), { THB: tr("Baht"), MMK: tr("Kyat") });
		const [rate, rateBox] = field("", { inputmode: "decimal" });
		const [agreed, agreedBox] = field(tr("Agreed price"), { inputmode: "decimal" });
		const [given, givenBox] = field(tr("Money received"), { inputmode: "decimal" });
		const worth = line("", "soft"), back = line("", "sum");
		const inBaht = () => currency.value === "THB";
		const milli = () => number(rate, 1000) || null;
		/** The full price; in kyat rounded up to the smallest note, 50 Ks. */
		const suggest = () => { agreed.value = inBaht() ? String(full / 100) : milli() ? String(Math.ceil(full * milli() / 5000000) * 50) : ""; show(); };
		/** Baht received are sold for kyat; kyat received buy baht. */
		const begin = () => {
			rateBox.firstChild.textContent = inBaht() ? tr("ဘတ်ရောင်း ကျပ်ဝယ်, today: 1 baht = … Ks") : tr("ကျပ်ရောင်း ဘတ်ဝယ်, today: 1 baht = … Ks");
			rate.value = rateField(inBaht() ? "MMK" : "THB"); given.value = ""; suggest();
		};
		const read = () => ({ currency: currency.value, due_cents: number(agreed, 100), received_cents: number(given, 100), rate_milli: milli() });
		const show = () => {
			const p = read(), missing = p.received_cents !== null && p.received_cents < p.due_cents;
			worth.textContent = !p.rate_milli || p.due_cents === null ? "" : inBaht() ? `${baht(p.due_cents)} = ${ks(Math.round(p.due_cents * p.rate_milli / 100000))}`
				: `${ks(p.due_cents / 100)} = ${baht(p.due_cents * 1000 / p.rate_milli)}`;
			back.className = "sum " + (missing ? "bad" : "good");
			const change = Math.abs(p.received_cents - p.due_cents);
			back.textContent = p.received_cents === null || p.due_cents === null ? "" : missing ? tr("{0} missing", amount(p.currency, change))
				: inBaht() && change && p.rate_milli ? tr("Change {0} or {1}", amount(p.currency, change), ks(Math.round(change * p.rate_milli / 100000)))
				: tr("Change {0}", amount(p.currency, change));
		};
		currency.onchange = begin;
		rate.oninput = () => inBaht() ? show() : suggest();
		agreed.oninput = given.oninput = show;
		const exact = h("button", { type: "button", onclick: () => { given.value = agreed.value; show(); } }, tr("Exact money"));
		const pay = h("button", { class: "main", onclick: async () => {
			const p = read();
			if (!p.rate_milli) { toast(tr("Write how many kyat one baht is today.")); return; }
			if (p.due_cents === null || p.received_cents === null) { toast(tr("Write the money received.")); return; }
			if (await change(pay, `sale/${sale.id}/pay`, p)) close();
		} }, tr("Paid"));
		begin();
		return [line(baht(full), "sum"), sale.fee > 0 && line(tr("With {0} for delivery", baht(sale.fee)), "soft"), h("div", { class: "row" }, currencyBox), h("div", { class: "row" }, rateBox),
			h("div", { class: "row" }, agreedBox, givenBox), worth, back, h("div", { class: "row" }, exact, pay)].filter(Boolean);
	});
}

function returnDialog(sale) {
	dialog(tr("Return from order {0}", sale.id), (close) => [
		line(tr("The pieces go back into stock. For an exchange, make a new order afterwards."), "soft"),
		...sale.lines.filter((l) => l.returned < l.qty).map((l) => {
			const button = h("button", { onclick: async () => {
				const done = await change(button, `line/${l.id}/return`, { qty: 1, returned: l.returned });
				if (!done) return;
				close();
				dialog(tr("Give back"), () => [line(amount(done.currency, done.cents), "sum"), line(l.name)]);
			} }, tr("Return 1"));
			return h("div", { class: "card" }, line(tr("{0} × {1}", l.qty - l.returned, l.name)), button);
		})]);
}

function sentButton(sale) {
	const button = h("button", { class: "main", onclick: () => change(button, `sale/${sale.id}/sent`, {}) }, tr("Sent"));
	return button;
}

function saleCard(sale) {
	const open = sale.status === "open";
	const cancel = h("button", { class: "danger", onclick: () => dialog(tr("Cancel order {0}?", sale.id), (close) => {
		const yes = h("button", { class: "danger", onclick: async () => { if (await change(yes, `sale/${sale.id}/cancel`, {})) close(); } }, tr("Cancel the order"));
		return [line(tr("Its pieces can be sold again.")), yes];
	}) }, tr("Cancel"));
	return h("div", { class: "card" + (open ? "" : " closed") },
		h("div", { class: "top" }, h("span", {}, open ? baht(sale.full + sale.fee) : amount(sale.currency, sale.due_cents)), h("span", { class: "soft" }, tr("No. {0}", sale.id))),
		sale.lines.map((l) => line(l.returned ? tr("{0} × {1} ({2} returned)", l.qty, l.name, l.returned) : tr("{0} × {1}", l.qty, l.name))),
		sale.refunded > 0 && line(tr("Given back: {0}", amount(sale.currency, sale.refunded))),
		!open && sale.rate_milli && line(tr("= {0} at {1}", sale.currency === "THB" ? ks(sale.total) : baht(sale.total_thb), rateText(sale.rate_milli)), "soft"),
		sale.deliver === 1 && line(sale.fee ? tr("Deliver to {0} ({1})", sale.address, baht(sale.fee)) : tr("Deliver to {0}", sale.address)),
		sale.gone_at && line(tr("Sent {0}", clock(sale.gone_at)), "soft"),
		line(`${sale.seller === "Phone" ? tr("Phone") : sale.seller}, ${clock(open ? sale.sent_at : sale.closed_at)}`, "soft"),
		h("div", { class: "actions" }, open
			? [h("button", { class: "main", onclick: () => payDialog(sale) }, tr("Take payment")), cancel]
			: [sale.deliver === 1 && !sale.gone_at && sentButton(sale), sale.lines.some((l) => l.returned < l.qty) && h("button", { onclick: () => returnDialog(sale) }, tr("Return"))]));
}

function buyDialog(from) {
	const last = from && from.batches[0];
	dialog(tr("Add stock"), (close) => {
		const [name, nameBox] = field(tr("Item"), { value: from ? from.name : "", maxLength: 60 });
		const [code, codeBox] = field(tr("Code, if you use one"), { value: from ? from.code : "", maxLength: 30 });
		// A known code brings its name; a name that is already written stays.
		code.onchange = () => {
			const known = code.value.trim() && stock.find((i) => i.code.toLowerCase() === code.value.trim().toLowerCase());
			if (known && !name.value.trim()) name.value = known.name;
		};
		const [size, sizeBox] = field(tr("Size"), { value: from ? from.size : "", maxLength: 30 });
		const [colour, colourBox] = field(tr("Colour"), { value: from ? from.colour : "", maxLength: 30 });
		const [qty, qtyBox] = field(tr("Pieces"), { inputmode: "numeric" });
		const [paid, paidBox] = field(tr("Price you paid"), { inputmode: "decimal" });
		const [per, perBox] = choice(tr("for"), { all: tr("all pieces"), one: tr("one piece") }, localStorage.getItem("priceper"));
		per.onchange = () => localStorage.setItem("priceper", per.value);
		const [money, moneyBox] = choice(tr("in"), { MMK: tr("Kyat"), THB: tr("Baht") }, last && last.currency);
		const [rate, rateBox] = field("", { inputmode: "decimal", value: rateField(money.value) });
		money.onchange = () => { rate.value = rateField(money.value); show(); };
		const [extra, extraBox] = field(tr("Transport and other costs for all pieces, Ks"), { inputmode: "numeric" });
		const [price, priceBox] = field(tr("Selling price of one piece, baht"), { inputmode: "decimal", value: from && from.price !== null ? String(from.price / 100) : "" });
		const result = h("div", { role: "status" });
		let key = newKey();
		const read = () => {
			const pieces = number(qty), price_paid = number(paid, 100);
			return { key, code: code.value, name: name.value, size: size.value, colour: colour.value, price: number(price, 100), qty: pieces, currency: money.value,
				goods_cents: price_paid === null || !pieces ? null : per.value === "all" ? price_paid : price_paid * pieces,
				rate_milli: number(rate, 1000) || null, extra: extra.value.trim() ? number(extra) : 0 };
		};
		/** Everything needed is there; with kyat the rate may be missing. */
		const complete = (b) => b.qty && b.goods_cents !== null && b.extra !== null && (b.rate_milli || (b.currency === "MMK" && !rate.value.trim()));
		const show = () => {
			rateBox.firstChild.textContent = money.value === "THB" ? tr("ကျပ်ရောင်း ဘတ်ဝယ်, when you paid: 1 baht = … Ks") : tr("ဘတ်ရောင်း ကျပ်ဝယ်, on the day you bought: 1 baht = … Ks");
			const b = read();
			result.replaceChildren();
			if (!complete(b)) return;
			const cost = costOf(b, b.extra), each = cost.baht === null ? null : Math.round(cost.baht / b.qty);
			result.append(line(tr("All {0}: {1}", b.qty, costText(cost))), line(tr("One piece: {0}", costText(cost, b.qty))));
			if (each === null) result.append(line(tr("Write the rate to see the gain."), "bad"));
			else if (b.price !== null) result.append(line(b.price < each ? tr("You lose {0} on each piece.", baht(each - b.price)) : tr("You gain {0} on each piece.", baht(b.price - each)), b.price < each ? "bad" : "good"));
		};
		const save = h("button", { class: "main" }, tr("Save"));
		const form = h("form", { oninput: show, onsubmit: async (e) => {
			e.preventDefault();
			const b = read();
			if (!b.name.trim() || !complete(b) || b.price === null) {
				toast(tr("Fill in the item, pieces, price paid, rate and selling price.")); return;
			}
			if (!await change(save, "stock", b)) return;
			// Ready for the next size of the same item; the transport is counted once.
			key = newKey();
			toast(tr("Saved: {0} × {1}", b.qty, [b.name, b.size, b.colour].filter((t) => t.trim()).join(", ")));
			size.value = qty.value = extra.value = "";
			// The price of a whole batch belongs to that batch only.
			if (per.value === "all") paid.value = "";
			show(); size.focus();
		} }, nameBox, h("div", { class: "row", style: "margin-top:12px" }, codeBox), h("div", { class: "row" }, sizeBox, colourBox, qtyBox),
			h("div", { class: "row" }, paidBox), h("div", { class: "row" }, perBox, moneyBox), h("div", { class: "row" }, rateBox),
			h("div", { class: "row" }, extraBox), h("div", { class: "row" }, priceBox), result, h("div", { class: "row" }, save));
		show();
		return [form];
	});
}

function importHelp() {
	const row = (tag, cells) => h("tr", {}, cells.map((c) => h(tag, {}, c)));
	dialog(tr("Add stock from Excel or CSV"), (close) => [
		line(tr("The first row needs these headings. The order does not matter.")),
		h("table", {}, row("th", [tr("Item"), tr("Code"), tr("Size"), tr("Pieces"), tr("Cost"), tr("Price")]),
			row("td", [tr("Shirt"), "A12", "M", "10", "13000", "150"]), row("td", ["", "", "L", "5", "13000", "150"])),
		line(tr("Cost is what one piece cost you. If you paid one price for all pieces of a row, call the column Batch price instead. Price is what you sell one piece for, in baht.")),
		line(tr("If the costs are not all in one currency or at one rate, add these two columns. If not, the app asks once for the whole file.")),
		h("table", {}, row("th", [tr("Currency"), tr("Exchange rate")]), row("td", [tr("Kyat"), "150"]), row("td", [tr("Baht"), "148.5"])),
		line(tr("The rate is how many kyat one baht was on the day you bought. Code and Size may be left out, and Colour can be added."), "soft"),
		h("button", { class: "main", onclick: () => { close(); $("file").click(); } }, tr("Choose the file"))]);
}

function importDialog(found) {
	dialog(tr("Check before adding"), (close) => {
		const money = h("select", {}, h("option", { value: "MMK" }, tr("Kyat")), h("option", { value: "THB" }, tr("Baht")));
		const moneyBox = h("label", {}, tr("The costs are in"), money);
		const [rate, rateBox] = field(tr("Rate on the day you bought: 1 baht = … Ks"), { inputmode: "decimal", value: rateField("MMK") });
		const [extra, extraBox] = field(tr("Transport and other costs for the whole file, Ks"), { inputmode: "numeric" });
		const result = h("div", { role: "status" }), rows = h("div"), key = newKey();
		moneyBox.hidden = found.lines.every((l) => l.currency);
		const read = () => found.lines.map((l) => {
			const currency = l.currency || money.value;
			return { ...l, currency, rate_milli: l.rate_milli || number(rate, 1000) || null };
		});
		const save = h("button", { class: "main" });
		const show = () => {
			const lines = read(), more = extra.value.trim() ? number(extra) : 0;
			rateBox.hidden = found.lines.every((l) => l.rate_milli);
			const pieces = lines.reduce((sum, l) => sum + l.qty, 0), ready = lines.length > 0 && more !== null && lines.every((l) => l.rate_milli || l.currency === "MMK");
			save.disabled = !ready;
			save.textContent = tr("Add {0} pieces", pieces.toLocaleString("en-US"));
			const together = lines.map((l) => costOf(l, more * l.qty / pieces));
			const sum = { kyat: together.reduce((s, c) => s + c.kyat, 0), baht: together.every((c) => c.baht !== null) ? together.reduce((s, c) => s + c.baht, 0) : null };
			result.replaceChildren(ready ? line(tr("Together {0}", costText(sum)), "sum")
				: line(lines.length ? tr("Write the rate of the day you bought.") : tr("No row can be used."), "bad"));
			rows.replaceChildren(...(ready && sum.baht === null ? [line(tr("Write the rate to see the gain."), "bad")] : []), ...lines.map((l, n) => {
				const each = ready && together[n].baht !== null ? Math.round(together[n].baht / l.qty) : null;
				return h("div", { class: "card" }, line(tr("{0} × {1}", l.qty, [l.name, details(l)].filter(Boolean).join(", "))),
					line(each === null ? tr("{0} for all, selling at {1}", amount(l.currency, l.goods_cents), baht(l.price))
						: tr("{0} for all, one piece costs {1}, selling at {2}", amount(l.currency, l.goods_cents), baht(each), baht(l.price)), "soft"),
					l.called && line(tr("The file says \"{0}\", but the code {1} is {2}. It goes to {2}.", l.called, l.code, l.name)),
					l.old_price !== null && l.old_price !== l.price && line(tr("The selling price changes: it is {0} now.", baht(l.old_price))),
					each !== null && l.price < each && line(tr("You lose {0} on each piece.", baht(each - l.price)), "bad"));
			}));
		};
		save.onclick = async () => {
			const lines = read(), more = extra.value.trim() ? number(extra) : 0;
			if (!await change(save, "import", { file: found.file, key, extra: more, lines })) return;
			close();
			toast(tr("Added {0} pieces.", lines.reduce((sum, l) => sum + l.qty, 0).toLocaleString("en-US")));
		};
		money.onchange = () => { rate.value = rateField(money.value); show(); };
		rate.oninput = extra.oninput = show;
		show();
		return [found.before && line(tr("This file was already added on {0}. Adding it again counts everything twice.", clock(found.before)), "bad"),
			found.problems.length > 0 && h("div", { style: "margin-bottom:16px" }, line(tr("{0} rows will not be added:", found.problems.length), "bad"), found.problems.map((p) => line(said(p)))),
			h("div", { class: "row" }, moneyBox, rateBox), h("div", { class: "row" }, extraBox), result, save, h("div", { style: "margin-top:16px" }, rows)].filter(Boolean);
	});
}

async function readFile() {
	const file = $("file").files[0];
	// Emptied, so that the same file can be chosen again after a correction.
	const bytes = file && new Blob([await file.arrayBuffer()]);
	$("file").value = "";
	if (!bytes) return;
	try { importDialog(await api("import/preview", bytes)); } catch (e) { toast(e.message); }
}

function passwordDialog(then) {
	dialog(tr("Backup password"), (close) => {
		const [word, wordBox] = field(tr("At least 8 letters or numbers"), { maxLength: 100, autocapitalize: "off", spellcheck: false });
		const save = h("button", { class: "main", onclick: async () => {
			if (!await change(save, "backup/password", { password: word.value })) return;
			close();
			if (then) then(); else toast(tr("Password saved. It counts for new backups; older files keep the old one."));
		} }, tr("Use this password"));
		return [line(tr("Every backup is locked with this password, so a lost phone or a seller cannot read your costs.")),
			line(tr("Write it on paper and keep it at home. Without it nobody can open a backup, not even the maker of this app."), "bad"),
			h("div", { class: "row" }, wordBox), save];
	});
}

async function saveBackup() {
	if (!all) return;
	if (!all.backup.ready) { passwordDialog(saveBackup); return; }
	// In the Android app, Android asks where to put the file and backupDone() follows.
	if (window.LocalStoreApp) { window.LocalStoreApp.saveBackup(); return; }
	$("save").disabled = true;
	try {
		const answer = await fetch("/api/backup", { signal: AbortSignal.timeout(60000) });
		if (!answer.ok) throw new Error(said((await answer.json()).error));
		saveFile(await answer.blob(), nameOf(answer));
		await api("backup/saved", {});
		window.backupDone("");
	} catch (e) { window.backupDone(e.message); } finally { $("save").disabled = false; }
}
/** Called when the file is written; `problem` is empty when all went well. */
window.backupDone = (problem) => {
	toast(problem ? tr("The backup was not saved: {0}", said(problem)) : tr("Backup saved. Keep it somewhere other than this device."));
	refresh();
};

/** Says what is in the backup before it replaces anything. */
function restoreDialog(found) {
	dialog(tr("Bring this back?"), (close) => {
		const yes = h("button", { class: "danger", onclick: async () => {
			if (!await change(yes, "restore", {})) return;
			close();
			stockShown = shown = "";
			toast(tr("The backup is back. Order phones may need to scan the picture again."));
			refresh();
		} }, tr("Replace everything here"));
		return [line(tr("State of {0}", found.until ? clock(found.until) : tr("an unknown day")), "sum"),
			line(tr("{0} items, {1} pieces in stock, {2} paid sales", found.items, found.pieces.toLocaleString("en-US"), found.sales)),
			line(tr("Everything on this device is replaced. What is here now stays as a copy, so you can go back.")), yes];
	});
}

async function restoreChoice() {
	const names = await api("copies").catch(() => []);
	dialog(tr("Bring back a backup"), (close) => [
		line(tr("From a backup file, for example after a lost or broken device:")),
		h("button", { class: "main", onclick: () => { close(); $("backupfile").click(); } }, tr("Choose the file")),
		h("p", { style: "margin-top:24px" }, names.length ? tr("Or a copy on this device, after a mistake:") : ""),
		...names.map((name) => {
			const button = h("button", { style: "display:block;width:100%;margin-bottom:8px", onclick: async () => {
				const found = await change(button, "restore/copy", { name });
				if (found) { close(); restoreDialog(found); }
			} }, name.endsWith("before restoring") ? tr("{0}, before bringing back", name.slice(0, 16)) : name);
			return button;
		})]);
}

async function readBackup() {
	const file = $("backupfile").files[0], bytes = file && await file.arrayBuffer();
	$("backupfile").value = "";
	if (!bytes) return;
	dialog(tr("Password of this backup"), (close) => {
		const [word, wordBox] = field(tr("Password"), { maxLength: 100, autocapitalize: "off", spellcheck: false });
		const open = h("button", { class: "main", onclick: async () => {
			const found = await change(open, "restore/file", new Blob([JSON.stringify(word.value) + "\n", bytes]));
			if (found) { close(); restoreDialog(found); }
		} }, tr("Open the backup"));
		return [h("div", { class: "row" }, wordBox), open];
	});
}

/** What a piece had cost that a seller added while selling. */
function costDialog(item, b) {
	dialog([item.name, details(item)].filter(Boolean).join(", "), (close) => {
		const old = b.cost_state === 2;
		const [paid, paidBox] = field(tr("Price you paid for one piece"), { inputmode: "decimal", value: old ? String(b.goods_cents / b.qty / 100) : "" });
		const [money, moneyBox] = choice(tr("in"), { MMK: tr("Kyat"), THB: tr("Baht") }, b.currency);
		const [rate, rateBox] = field("", { inputmode: "decimal", value: old ? String(b.baht_milli / 1000) : rateField(money.value) });
		const result = h("div", { role: "status" });
		const read = () => ({ currency: money.value, cents: number(paid, 100), rate_milli: number(rate, 1000) });
		const show = () => {
			rateBox.firstChild.textContent = money.value === "THB" ? tr("ကျပ်ရောင်း ဘတ်ဝယ်, when you paid: 1 baht = … Ks") : tr("ဘတ်ရောင်း ကျပ်ဝယ်, on the day you bought: 1 baht = … Ks");
			const p = read();
			result.replaceChildren();
			if (p.cents === null || !p.rate_milli) return;
			const cost = costOf({ ...p, goods_cents: p.cents }, 0), each = Math.round(cost.baht);
			result.append(line(tr("One piece: {0}", costText(cost))));
			if (item.price !== null) result.append(line(item.price < each ? tr("You lose {0} on each piece.", baht(each - item.price)) : tr("You gain {0} on each piece.", baht(item.price - each)), item.price < each ? "bad" : "good"));
		};
		money.onchange = () => { rate.value = rateField(money.value); show(); };
		paid.oninput = rate.oninput = show;
		const save = h("button", { class: "main", onclick: async () => {
			const p = read();
			if (p.cents === null || !p.rate_milli) { toast(tr("Write the price and the rate.")); return; }
			if (await change(save, `batch/${b.id}/cost`, p)) { close(); toast(tr("Saved. The gain is counted again, also for pieces already sold.")); }
		} }, tr("Save"));
		show();
		return [line(tr("Add your transport and other costs for one piece to the price."), "soft"), h("div", { class: "row" }, paidBox, moneyBox), h("div", { class: "row" }, rateBox), result, save];
	});
}

const REASONS = ["Damaged", "Lost", "Own use or gift"];
function itemDialog(id) {
	const item = stock.find((i) => i.id === id);
	dialog([item.name, details(item)].filter(Boolean).join(", "), (close) => {
		const [name, nameBox] = field(tr("Name"), { value: item.name, maxLength: 60 });
		const [code, codeBox] = field(tr("Code"), { value: item.code, maxLength: 30 });
		const rename = h("button", { onclick: async () => { if (await change(rename, `item/${id}/name`, { name: name.value, code: code.value })) close(); } }, tr("Change name or code"));
		const [price, priceBox] = field(tr("Selling price, baht"), { inputmode: "decimal", value: item.price === null ? "" : String(item.price / 100) });
		const save = h("button", { onclick: async () => {
			if (number(price, 100) === null) { toast(tr("Write a price.")); return; }
			if (await change(save, `item/${id}/price`, { price: number(price, 100) })) close();
		} }, tr("Change price"));
		const [out, outBox] = field(tr("Pieces that leave without a sale"), { inputmode: "numeric" });
		const why = REASONS.map((reason) => {
			const button = h("button", { onclick: async () => {
				if (!number(out)) { toast(tr("Write how many pieces.")); return; }
				if (await change(button, `item/${id}/out`, { qty: number(out), reason })) close();
			} }, tr(reason));
			return button;
		});
		const batches = item.batches.map((b) => {
			const remove = h("button", { class: "danger", onclick: async () => { if (await change(remove, `batch/${b.id}/remove`, {})) close(); } }, tr("Entered by mistake: remove"));
			const price_paid = amount(b.currency, b.goods_cents), goods = b.currency === "THB" ? tr("{0} at {1}", price_paid, rateText(b.rate_milli)) : price_paid;
			const write = b.cost_state > 0 && h("button", { class: b.cost_state === 1 ? "main" : "", onclick: () => { close(); costDialog(item, b); } }, b.cost_state === 1 ? tr("Write what it cost") : tr("Correct the cost"));
			return h("div", { class: "card" }, line(tr("{0}: {1} pieces, {2} left", clock(b.at), b.qty, b.remaining)),
				b.cost_state === 1 ? line(tr("Added while selling. The cost is not written yet."), "bad") : line(tr("{0}. Together {1}.", b.extra ? tr("{0}, other costs {1}", goods, ks(b.extra)) : goods, costText({ kyat: b.total, baht: b.total_thb })), "soft"),
				h("div", { class: "actions" }, write, b.remaining === b.qty && remove));
		});
		return [h("p", {}, h("button", { class: "main", onclick: () => { close(); buyDialog(item); } }, tr("Buy more"))),
			h("div", { class: "row", style: "align-items:end" }, priceBox, save), outBox, h("div", { class: "actions", style: "margin-bottom:24px" }, why),
			h("div", { class: "row" }, nameBox, codeBox), h("p", { class: "soft" }, tr("This changes all sizes and colours of the item. Its stock and sales stay.")), h("p", { style: "margin-bottom:24px" }, rename),
			h("h2", {}, tr("Bought")), ...batches];
	});
}

function drawStock() {
	const wanted = $("find").value.trim().toLowerCase();
	const news = JSON.stringify(stock) + wanted;
	if (news === stockShown) return;
	stockShown = news;
	const pieces = stock.reduce((sum, i) => sum + i.pieces, 0), value = stock.reduce((sum, i) => sum + i.value, 0);
	const known = stock.every((i) => !i.pieces || i.value_thb !== null), cents = known ? stock.reduce((sum, i) => sum + (i.value_thb || 0), 0) : null;
	$("worth").textContent = tr("In stock: {0} pieces, bought for {1}", pieces.toLocaleString("en-US"), costText({ kyat: value, baht: cents }));
	// Items that wait for their cost come first.
	const found = stock.filter((i) => matches(i, wanted)).sort((a, b) => (b.no_cost > 0) - (a.no_cost > 0));
	$("list").replaceChildren(...found.map((i) => h("div", { class: "card" },
		h("div", { class: "top" }, h("span", {}, [i.name, details(i)].filter(Boolean).join(", ")), h("span", { class: i.pieces ? "" : "bad" }, i.pieces ? tr("{0} left", i.pieces) : tr("Sold out"))),
		i.code && line(tr("Code {0}", i.code), "soft"), i.free < i.pieces && line(tr("{0} in open orders", i.pieces - i.free), "soft"),
		i.price === null ? line(tr("Prices are in baht now. Tap Open and write the price. It was {0}.", ks(i.old_price)), "bad")
			: line(i.pieces && !i.no_cost ? tr("Selling at {0}, cost {1}", baht(i.price), costText({ kyat: i.value, baht: i.value_thb }, i.pieces)) : tr("Selling at {0}", baht(i.price))),
		i.no_cost > 0 && line(tr("The cost is not written yet."), "bad"),
		i.again !== null && i.price !== null && line(i.again > i.price ? tr("Buying again today: {0}. Your price is too low.", baht(i.again)) : tr("Buying again today: {0}", baht(i.again)), i.again > i.price ? "bad" : "soft"),
		h("div", { class: "actions" }, h("button", { onclick: () => itemDialog(i.id) }, tr("Open")), i.no_cost > 0 && h("button", { class: "main", onclick: () => costDialog(i, i.batches[0]) }, tr("Write what it cost"))))));
	if (!found.length) $("list").append(line(stock.length ? tr("Nothing found.") : tr("No stock yet. Tap Add stock."), "soft"));
}

function draw() {
	// Drawn again only after a change, so that a button does not vanish under a finger.
	const { now, ...rest } = all;
	const news = JSON.stringify(rest) + Math.floor(now / 60) + !stock.length;
	if (news === shown) return;
	shown = news;
	const open = all.sales.filter((s) => s.status === "open"), waits = (s) => s.status === "paid" && s.deliver === 1 && !s.gone_at;
	const tosend = all.sales.filter(waits), closed = all.sales.filter((s) => s.status === "paid" && !waits(s));
	const todo = open.length + tosend.length;
	$("tabs").firstChild.textContent = todo ? tr("Orders ({0})", todo) : tr("Orders");
	$("open").replaceChildren(...open.map(saleCard));
	if (!open.length) $("open").append(line(tr("No open orders."), "soft"));
	$("tosend").hidden = !tosend.length;
	$("sendlist").replaceChildren(...tosend.map(saleCard));
	$("closed").replaceChildren(...closed.map(saleCard));
	$("rateold").textContent = !all.rate ? "" : all.rate.sell_milli ? tr("Last saved {0}: buy {1}, sell {2}", clock(all.rate.at), rateText(all.rate.buy_milli), rateText(all.rate.sell_milli))
		: tr("Last saved {0}: buy {1}", clock(all.rate.at), rateText(all.rate.buy_milli));
	drawRates();
	const { backup } = all;
	const last = backup.at ? tr("Last backup: {0}, to {1}", clock(backup.at), said(backup.to)) : tr("There is no backup outside this device yet.");
	$("backupstate").textContent = last;
	$("backupstate").className = overdue(backup, now) ? "bad" : "good";
	$("nobackup").hidden = !stock.length || !overdue(backup, now);
	$("nobackuptext").textContent = tr("{0} If this device is lost, everything since then is lost.", last);
	$("qr").innerHTML = all.qr || "";
	$("address").textContent = all.address || tr("No Wi-Fi. Join the shop's Wi-Fi or turn on the hotspot.");
	const { first_start, breaks, pauses, misses, missed } = all.health;
	$("health").replaceChildren(line(tr("Watched since {0} ({1})", clock(first_start), long(now - first_start)), "soft"),
		line(tr("Breaks: {0}", breaks), breaks ? "bad" : "good"), ...pauses.map((p) => line(p.kind === "asleep" ? tr("{0}: asleep for {1}", clock(p.from), long(p.to - p.from)) : tr("{0}: stopped for {1}", clock(p.from), long(p.to - p.from)), "soft")),
		line(tr("Times the phone could not reach this device: {0}", misses), misses ? "bad" : "good"), ...missed.map((at) => line(clock(at), "soft")));
}

const dayText = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
let span = "month", moneyShown = "";
/** The first and last day of a button, or the two days the person chose. */
function days() {
	const d = new Date(), y = d.getFullYear(), m = d.getMonth();
	const [from, to] = { today: [d, d], month: [new Date(y, m, 1), new Date(y, m + 1, 0)], last: [new Date(y, m - 1, 1), new Date(y, m, 0)], year: [new Date(y, 0, 1), new Date(y, 11, 31)] }[span] || [];
	if (from) { $("from").value = dayText(from); $("to").value = dayText(to); }
	return [$("from").value, $("to").value];
}
const EXPENSES = ["Rent", "Electricity", "Delivery", "Other"];

function drawMoney(r) {
	const news = JSON.stringify(r) + span;
	if (news === moneyShown) return;
	moneyShown = news;
	for (const b of $("spans").children) b.setAttribute("aria-pressed", b.value === span);
	const inBaht = (v) => v === null ? "?" : (v / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace("-", "−");
	const inKyat = (v) => v.toLocaleString("en-US").replace("-", "−");
	const row = (name, both, sign = 1, kind = "") => h("tr", { class: kind }, h("td", {}, name), h("td", {}, inBaht(both.baht === null ? null : both.baht * sign || 0)), h("td", {}, inKyat(both.kyat * sign || 0)));
	const head = (name) => h("tr", {}, h("th", {}, name), h("th", {}, tr("Baht")), h("th", {}, tr("Ks")));
	/** Gain for every 100 put in. */
	const roi = (gain, put) => gain === null || !put ? tr("not known") : `${(gain * 100 / put).toFixed(1).replace("-", "−")}%`;
	const word = (v) => v < 0 ? tr("Loss") : tr("Gain"), kind = (v) => "sum " + (v < 0 ? "bad" : "good");
	const { kyat, baht: cents } = r.gain;
	$("report").replaceChildren(
		cents === null ? h("p", { class: "sum", style: "margin:16px 0 0" }, tr("In baht: not known")) : h("p", { class: kind(cents), style: "margin:16px 0 0" }, `${word(cents)} ${baht(Math.abs(cents))}`),
		h("p", { class: kyat < 0 ? "bad" : "good", style: "font-size:19px" }, `${word(kyat)} ${ks(Math.abs(kyat))}`),
		...[(r.put_in.baht > 0 || r.put_in.kyat > 0) && h("p", { style: "margin-bottom:16px" }, h("b", {}, tr("ROI {0} in baht, {1} in kyat", roi(cents, r.put_in.baht), roi(kyat, r.put_in.kyat))),
			h("span", { class: "soft", style: "display:block" }, cents !== null && r.put_in.baht > 0 ? tr("100 baht put into what you sold, and into expenses and losses, came back as {0}.", Math.round(100 + cents * 100 / r.put_in.baht)) : ""))].filter(Boolean),
		...[r.no_cost > 0 && line(tr("{0} pieces have no cost yet, so the real gain is smaller. Open Stock and write what they cost.", r.no_cost), "bad"),
			cents === null && line(tr("Some purchases, sales or expenses have no baht rate. Save the rate in Rate, and write it when you add stock."), "bad"),
			cents !== null && kyat >= 0 && cents < 0 && line(tr("You have more kyat than before, but it buys fewer baht. Your prices may be too low to buy the same stock again."), "bad")].filter(Boolean),
		h("table", { class: "sheet" }, head(tr("How it comes together")), row(tr("{0} pieces sold", r.pieces.toLocaleString("en-US")), r.received), row(tr("What they had cost"), r.cost, -1),
			row(tr("Delivery fees from customers"), r.fees), row(tr("Shop expenses"), r.spent, -1), row(tr("Damaged or lost"), r.lost, -1), row(word(kyat), r.gain, 1, "total"),
			...(r.own.kyat ? [row(tr("Own use"), r.own, -1), row(tr("Left after own use"), r.left, 1, "total")] : [])),
		h("table", { class: "sheet" }, head(tr("Invested")), row(tr("New stock bought in this time"), r.bought), row(tr("Stock in the store now, at cost"), r.shelf)),
		line(tr("Money in minus money out in this time: {0}. Below zero is normal after buying stock: that money is in the clothes.", costText(r.cash)), "soft"));
	const own = (e) => e.kind === "Own use";
	const spentCard = (e) => {
		const remove = h("button", { class: "danger", onclick: () => change(remove, `expense/${e.id}/remove`, {}) }, tr("Remove"));
		return h("div", { class: "card" }, h("div", { class: "top" }, h("span", {}, e.note ? `${tr(e.kind)}: ${e.note}` : tr(e.kind)), h("span", {}, amount(e.currency, e.cents))),
			h("div", { class: "actions", style: "align-items:center;justify-content:space-between" }, h("span", { class: "soft" }, e.day), remove));
	};
	const spent = r.expenses.filter((e) => !own(e)), taken = r.expenses.filter(own);
	$("expenses").replaceChildren(...spent.map(spentCard));
	if (!spent.length) $("expenses").append(line(tr("None in this time."), "soft"));
	$("outs").replaceChildren(...taken.map(spentCard), ...r.outs.map((o) => {
		const remove = h("button", { class: "danger", onclick: () => change(remove, `out/${o.id}/remove`, {}) }, tr("Remove"));
		return h("div", { class: "card" }, h("div", { class: "top" }, h("span", {}, tr("{0} × {1}", o.qty, o.name)), h("span", {}, o.baht === null ? ks(o.kyat) : baht(o.baht))),
			h("div", { class: "actions", style: "align-items:center;justify-content:space-between" }, h("span", { class: "soft" }, `${tr(o.reason)}, ${o.day}`), o.can_undo === 1 && remove));
	}));
	if (!r.outs.length && !taken.length) $("outs").append(line(tr("None in this time."), "soft"));
}

async function loadMoney() {
	if ($("money").hidden) return;
	const [from, to] = days();
	if (!from || !to || from > to) { moneyShown = ""; $("report").replaceChildren(line(tr("Choose the first and the last day."), "bad")); return; }
	const r = await api(`report?from=${from}&to=${to}`);
	// Another time may have been chosen while the answer was on its way.
	if ($("from").value === from && $("to").value === to) drawMoney(r);
}

/** A shop expense, or money the owner takes. */
function spendDialog(own) {
	dialog(own ? tr("Own use") : tr("Add an expense"), (close) => {
		const [kind, kindBox] = choice(tr("For"), Object.fromEntries((own ? ["Own use"] : EXPENSES).map((k) => [k, tr(k)])));
		kindBox.hidden = own;
		const [note, noteBox] = field(tr("Note, if you like"), { maxLength: 100 });
		const [cost, costBox] = field(tr("Amount"), { inputmode: "decimal" });
		const [currency, currencyBox] = choice(tr("in"), { MMK: tr("Kyat"), THB: tr("Baht") }, own ? "THB" : "MMK");
		const [day, dayBox] = field(tr("Day"), { type: "date", value: dayText(new Date()) });
		const key = newKey();
		const save = h("button", { class: "main", onclick: async () => {
			if (!number(cost, 100)) { toast(tr("Write the amount.")); return; }
			if (await change(save, "expense", { key, day: day.value, kind: kind.value, note: note.value, currency: currency.value, cents: number(cost, 100) })) close();
		} }, tr("Save"));
		return [h("div", { class: "row" }, kindBox), h("div", { class: "row" }, costBox, currencyBox), h("div", { class: "row" }, dayBox), h("div", { class: "row" }, noteBox),
			line(own ? tr("This is not a loss of the shop. The report shows it after the gain.") : tr("Buying stock is not an expense here: use Add stock."), "soft"), save];
	});
}

/** Pieces that leave the shop without a sale. */
function outDialog(title, reasons) {
	dialog(title, (close) => {
		const left = stock.filter((i) => i.free > 0);
		if (!left.length) return [line(tr("No stock yet. Tap Add stock."), "soft")];
		const [find, findBox] = field(tr("Find by name or code"), { type: "search" });
		const [item, itemBox] = choice(tr("Item"), {});
		const show = () => {
			const old = item.value;
			item.replaceChildren(...left.filter((i) => matches(i, find.value.trim().toLowerCase())).map((i) =>
				h("option", { value: i.id }, `${[i.name, details(i)].filter(Boolean).join(", ")} (${tr("{0} left", i.free)})`)));
			if ([...item.options].some((o) => o.value === old)) item.value = old;
		};
		find.oninput = show;
		findBox.hidden = left.length < 10;
		show();
		const [qty, qtyBox] = field(tr("Pieces"), { inputmode: "numeric", value: "1" });
		const [why, whyBox] = choice(tr("What happened"), Object.fromEntries(reasons.map((r) => [r, tr(r)])));
		whyBox.hidden = reasons.length < 2;
		const save = h("button", { class: "main", onclick: async () => {
			if (!item.value || !number(qty)) { toast(tr("Choose the item and write how many pieces.")); return; }
			if (await change(save, `item/${item.value}/out`, { qty: number(qty), reason: why.value })) close();
		} }, tr("Save"));
		return [h("div", { class: "row" }, findBox), h("div", { class: "row" }, itemBox), h("div", { class: "row" }, qtyBox, whyBox),
			line(reasons.includes("Lost") ? tr("The pieces leave the stock, and what they cost counts as a loss.") : tr("This is not a loss of the shop. The report shows it after the gain."), "soft"), save];
	});
}

/** The rates to count with: those being written now, or else the last saved ones. */
function ratesNow() {
	const buy = number($("buyrate"), 1000), sell = number($("sellrate"), 1000), saved = all && all.rate || {};
	return buy || sell ? { buy_milli: buy || saved.buy_milli, sell_milli: sell || null, before: saved } : { ...saved, before: saved.before || {} };
}
// Baht are sold at one rate and bought at the other. Either side may be written; the other one follows.
const calculators = ["sellcalc", "buycalc"].map((id) => {
	const inputs = [...$(id).querySelectorAll("input")], [bahtSide, kyatSide] = id === "sellcalc" ? inputs : [...inputs].reverse();
	let from = null;
	const show = () => {
		const { buy_milli, sell_milli } = ratesNow(), rate = id === "sellcalc" && sell_milli || buy_milli || sell_milli;
		$(id).querySelector("p span").textContent = rate ? tr("1 baht = {0} Ks", rateText(rate)) : tr("Write today's rate below.");
		if (!from) return;
		const amount = number(from, 100), other = from === bahtSide ? kyatSide : bahtSide;
		const text = (n, places) => n.toLocaleString("en-US", { maximumFractionDigits: places });
		other.value = amount === null || !rate ? "" : from === bahtSide ? text(amount * rate / 100000, 0) : text(amount * 10 / rate, 2);
	};
	for (const input of inputs) input.oninput = () => { from = input; show(); };
	return show;
});

/** Is it a good day to change money? The earlier rate against the one of now. */
function drawRates() {
	for (const show of calculators) show();
	const now = ratesNow(), { before } = now;
	const card = (title, old, rate, higherIsGood, words, example) => {
		if (!old || !rate) return null;
		const diff = rate - old, sign = diff > 0 ? "+" : diff < 0 ? "−" : "", good = diff !== 0 && diff > 0 === higherIsGood;
		return h("div", { class: "card" }, line(title, "soft"), line(diff === 0 ? words[2] : good ? words[0] : words[1], diff === 0 ? "" : good ? "good" : "bad"),
			line(tr("{0} → {1} ({2} Ks, {3}%)", rateText(old), rateText(rate), sign + rateText(Math.abs(diff)), sign + Math.abs(diff * 100 / old).toFixed(1)), "soft"), line(example(old, rate), "soft"));
	};
	const cards = [
		card(tr("ဘတ်ရောင်း ကျပ်ဝယ် (baht to kyat)"), before.sell_milli, now.sell_milli, true,
			[tr("If you have baht, change them now: you get more kyat."), tr("If there is no hurry, do not change yet: you get fewer kyat."), tr("The rate is the same. Changing gives what it gave before.")],
			(old, rate) => tr("10,000 baht: before {0}, now {1}", ks(old * 10), ks(rate * 10))),
		card(tr("ကျပ်ရောင်း ဘတ်ဝယ် (kyat to baht)"), before.buy_milli, now.buy_milli, false,
			[tr("A good time to buy baht: fewer kyat for more baht."), tr("Think before buying baht: they cost more now."), tr("The rate is the same. Buying costs what it did before.")],
			(old, rate) => tr("100,000 Ks: before {0}, now {1}", baht(1e10 / old), baht(1e10 / rate))),
	].filter(Boolean);
	const swapped = now.sell_milli > now.buy_milli && line(tr("The rate for selling baht is higher than for buying them. Did you mix up the two?"), "bad");
	$("compare").replaceChildren(...[swapped, cards.length > 0 && h("h2", { style: "margin-top:32px" }, tr("Last time and now")), before.at && cards.length > 0 && line(tr("Last time: {0}", clock(before.at)), "soft"), ...cards].filter(Boolean));
}
$("buyrate").oninput = $("sellrate").oninput = drawRates;

async function refresh() {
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
for (const b of $("tabs").children) b.onclick = () => { openTab(b.value); scrollTo(0, 0); showMoney(); };
for (const b of $("spans").children) b.onclick = () => { span = b.value; showMoney(); };
$("from").onchange = $("to").onchange = () => { span = ""; showMoney(); };
$("spend").onclick = () => spendDialog(false);
$("lose").onclick = () => outDialog(tr("Damaged or lost"), ["Damaged", "Lost"]);
$("own").onclick = () => dialog(tr("Own use"), (close) => [h("div", { class: "row" },
	h("button", { class: "main", onclick: () => { close(); spendDialog(true); } }, tr("Cash")),
	h("button", { class: "main", onclick: () => { close(); outDialog(tr("Own use"), ["Own use or gift"]); } }, tr("Clothes")))]);
$("new").onclick = () => { if (all) location.href = `/#${all.code}`; };
$("buy").onclick = () => buyDialog(null);
$("import").onclick = importHelp;
$("file").onchange = () => readFile().catch((e) => toast(tr("The file cannot be opened: {0}", e.message)));
$("save").onclick = $("backupnow").onclick = saveBackup;
$("password").onclick = () => passwordDialog(null);
$("restore").onclick = restoreChoice;
$("backupfile").onchange = () => readBackup().catch((e) => toast(tr("The file cannot be opened: {0}", e.message)));
$("find").oninput = drawStock;
$("rates").onsubmit = async (e) => {
	e.preventDefault();
	const buy_milli = number($("buyrate"), 1000), sell_milli = $("sellrate").value.trim() ? number($("sellrate"), 1000) : null;
	if (!buy_milli || ($("sellrate").value.trim() && !sell_milli)) { toast(tr("Write how many kyat one baht is.")); return; }
	if (await change(e.submitter, "rate", { buy_milli, sell_milli })) { $("buyrate").value = $("sellrate").value = ""; drawRates(); toast(tr("Rate saved.")); }
};
openTab(sessionStorage.getItem("tab") || "orders");
refresh();
setInterval(refresh, 3000);
