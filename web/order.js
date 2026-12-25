// The order page, on the order phone or on the main device itself.
if (location.hash.length > 1) localStorage.setItem("code", location.hash.slice(1));
$("name").value = localStorage.getItem("name") || "";
$("name").oninput = () => localStorage.setItem("name", $("name").value.trim());
const seller = () => $("name").value.trim() || "Phone";
// On the main device itself there is a way back to its own screen.
$("back").hidden = location.hostname !== "localhost";
$("orders").onclick = () => {
	location.href = "/main";
};
/** The order being made. `chosen` has the pieces of each listed item, `added` the items by hand;
 * `key` stays the same while an order is sent again. */
let items = [],
	chosen = new Map(),
	added = [],
	key = null,
	sending = false;

const empty = () => !chosen.size && !added.length;
function say(text, kind) {
	$("said").textContent = text;
	$("said").className = kind;
}
async function ask(path, body, asFile) {
	const options = {
		headers: { "X-Code": localStorage.getItem("code") || "" },
		signal: AbortSignal.timeout(asFile ? 60000 : 8000),
	};
	if (body) {
		options.method = "POST";
		options.headers["Content-Type"] = "application/json";
		options.body = JSON.stringify(body);
	}
	let answer;
	try {
		answer = await fetch("/api/" + path, options);
	} catch {
		// Kept on the phone and handed over at the next contact.
		const times = JSON.parse(localStorage.getItem("missed") || "[]");
		localStorage.setItem(
			"missed",
			JSON.stringify([...times, Math.floor(Date.now() / 1000)].slice(-500)),
		);
		throw new Error(
			tr(
				"The main device does not answer. Your order is still here: tap Send again.",
			),
		);
	}
	if (asFile && answer.ok) return answer;
	const data = await answer.json();
	if (!answer.ok)
		throw Object.assign(new Error(said(data.error)), {
			refused: answer.status === 409,
		});
	return data;
}
async function reportMissed() {
	const times = JSON.parse(localStorage.getItem("missed") || "[]");
	if (!times.length) return;
	await ask("missed", { seller: seller(), times });
	localStorage.setItem("missed", "[]");
}
const feeNow = () => ($("deliver").checked && $("fee").value.trim() ? number($("fee"), 100) : 0);
$("deliver").onchange = () => {
	$("where").hidden = !$("deliver").checked;
	key = null;
	draw();
};
$("address").oninput = () => {
	key = null;
};
$("fee").oninput = () => {
	key = null;
	draw();
};
/** Shows the items, the ones added by hand, and the sum. */
function draw() {
	const wanted = $("find").value.trim().toLowerCase(),
		found = items.filter((i) => matches(i, wanted));
	$("items").replaceChildren(...found.map(itemButton));
	if (!found.length)
		$("items").append(
			h(
				"p",
				{ class: "soft" },
				items.length
					? tr("Nothing found.")
					: tr("No stock yet. Add it on the main device."),
			),
		);
	$("added").replaceChildren(...added.map(addedCard));
	const goods =
		items.reduce((sum, i) => sum + i.price * (chosen.get(i.id) || 0), 0) +
		added.reduce((sum, a) => sum + a.price * a.qty, 0);
	const total = empty() ? 0 : goods + (feeNow() || 0);
	$("send").textContent = total ? tr("Send {0}", amount("THB", total)) : tr("Send");
	$("send").disabled = empty() || sending;
	$("missing").disabled = $("clear").disabled = sending;
}

/** An item to tap, once for each piece. */
function itemButton(item) {
	const count = chosen.get(item.id) || 0;
	const choose = () => {
		chosen.set(item.id, count + 1);
		changed();
	};
	return h(
		"button",
		{ class: "item", disabled: sending || count >= item.free, onclick: choose },
		item.name,
		h("small", {}, [item.code, details(item)].filter(Boolean).join(" · ")),
		h("small", {}, amount("THB", item.price)),
		h("small", {}, tr("{0} left", item.free)),
		count > 0 && h("b", {}, String(count)),
	);
}

function addedCard(a) {
	const remove = button(
		tr("Remove"),
		() => {
			added = added.filter((other) => other !== a);
			changed();
		},
		"danger",
	);
	remove.disabled = sending;
	return h(
		"div",
		{ class: "card" },
		h(
			"div",
			{ class: "top" },
			h("span", {}, tr("{0} × {1}", a.qty, fullName(a))),
			h("span", {}, amount("THB", a.price * a.qty)),
		),
		h("div", { class: "actions" }, remove),
	);
}

/** A changed order is a new order, so it needs a new key. */
function changed() {
	key = null;
	say("", "");
	draw();
}
$("find").oninput = draw;
$("missing").onclick = () => {
	// What was searched for in vain is probably its name.
	if (!$("newname").value) $("newname").value = $("find").value.trim();
	$("newqty").value = $("newqty").value || "1";
	$("unlisted").hidden = false;
	$("missing").hidden = true;
	$($("newname").value ? "newprice" : "newname").focus();
};
function closeNew() {
	$("unlisted").reset();
	$("unlisted").hidden = true;
	$("missing").hidden = false;
}
$("nonew").onclick = closeNew;
/** What the seller wrote about an item that is not in the list. */
function readNew() {
	const text = (id) => $(id).value.trim();
	return {
		name: text("newname"),
		size: text("newsize"),
		colour: text("newcolour"),
		price: number($("newprice"), 100),
		qty: number($("newqty")),
		left: text("newleft") ? number($("newleft")) : 0,
	};
}
/** Counted twice otherwise. When all listed pieces are chosen, one more may be added. */
function isListed(one) {
	const same = (i) =>
		["name", "size", "colour"].every(
			(k) => i[k].toLowerCase() === one[k].toLowerCase(),
		);
	return added.some(same) || items.some((i) => same(i) && i.free > (chosen.get(i.id) || 0));
}
$("unlisted").onsubmit = (e) => {
	e.preventDefault();
	const one = readNew();
	if (!one.name || one.price === null || !one.qty || one.left === null)
		return say(tr("Write the item, its price and how many pieces."), "bad");
	if (isListed(one)) return say(tr("This item is already there. Tap it in the list."), "bad");
	added.push(one);
	$("find").value = "";
	closeNew();
	changed();
};
/** Brings the newest stock and prices, but never while an order is being chosen. */
async function renew() {
	if (!empty() || sending || document.hidden) return;
	const fresh = await ask("items");
	if (!empty() || sending || JSON.stringify(fresh) === JSON.stringify(items)) return;
	items = fresh;
	draw();
}
/** Empties the order; `all` also what was written about the delivery. */
function startAgain(all) {
	chosen.clear();
	added = [];
	key = null;
	if (!all) return;
	$("find").value = $("address").value = $("fee").value = "";
	$("deliver").checked = false;
	$("where").hidden = true;
}
$("clear").onclick = () => {
	startAgain(false);
	changed();
};

/** Refused, perhaps sold out: takes what is really left, and the seller chooses again. */
async function takeWhatIsLeft() {
	items = (await quietly(ask("items"))) || items;
	for (const [id, n] of [...chosen]) {
		const free = items.find((i) => i.id === id)?.free || 0;
		if (free >= n) continue;
		if (free) chosen.set(id, free);
		else chosen.delete(id);
		key = null;
	}
}

async function send(delivery) {
	key = key || newKey();
	sending = true;
	draw();
	say(tr("Sending…"), "");
	const began = performance.now(),
		lines = [...chosen].map(([item_id, qty]) => ({ item_id, qty }));
	try {
		const { id } = await ask("order", {
			seller: seller(),
			key,
			delivery,
			lines,
			unlisted: added,
		});
		say(
			tr(
				"Order {0} arrived in {1} s",
				id,
				((performance.now() - began) / 1000).toFixed(1),
			),
			"good",
		);
		startAgain(true);
		quietly(reportMissed());
	} catch (e) {
		say(e.message, "bad");
		if (e.refused) await takeWhatIsLeft();
	}
	sending = false;
	draw();
	quietly(renew());
}
$("send").onclick = () => {
	if (!$("unlisted").hidden) return say(tr("Tap Add to this order first, or Close."), "bad");
	const fee = feeNow(),
		delivery = $("deliver").checked ? { address: $("address").value, fee } : null;
	if (delivery && (!delivery.address.trim() || fee === null))
		return say(tr("Write where to deliver, and the fee as a number."), "bad");
	send(delivery);
};

/** Reminds of the backup; the main device itself keeps no second copy of itself. */
async function backupState() {
	if (location.hostname === "localhost") return;
	const state = await ask("phone-backup/state");
	$("backup").hidden = !state.ready || !overdue(state, state.now);
}
$("keep").onclick = async () => {
	$("keep").disabled = true;
	try {
		const answer = await ask("phone-backup", null, true);
		saveFile(await answer.blob(), nameOf(answer));
		await ask("phone-backup", { seller: seller() });
		$("backup").hidden = true;
		say(
			tr(
				"The backup is in this phone's downloads. If the phone asks, choose Keep.",
			),
			"good",
		);
	} catch (e) {
		say(e.message, "bad");
	}
	$("keep").disabled = false;
};
async function load() {
	try {
		items = await ask("items");
		draw();
		say("", "");
		quietly(reportMissed());
	} catch (e) {
		say(e.message, "bad");
		if (!items.length) setTimeout(load, 5000);
	}
}
load();
quietly(backupState());
setInterval(() => {
	if (!document.hidden) quietly(backupState());
}, 60000);
setInterval(() => quietly(renew()), 10000);
