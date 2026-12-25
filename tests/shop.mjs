// A day in the shop in a real browser (Chromium): stock in, orders, payment, return.
// Usage: node tests/shop.mjs PROGRAM [PICTURE_FOLDER]   (after cargo build)
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir, networkInterfaces } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const [program = "target/debug/local-store", pictures] = process.argv.slice(2);
const folder = mkdtempSync(join(homedir(), "local-store-test-"));
const port = 18090, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const lan = Object.values(networkInterfaces()).flat().find((a) => a.family === "IPv4" && !a.internal)?.address;
const start = () => spawn(program, ["--folder", folder, "--port", port], { stdio: "inherit" });
let shop = start();
const browser = spawn("chromium", ["--headless=new", "--lang=en-GB", "--remote-debugging-port=18091", `--user-data-dir=${folder}/browser`, "about:blank"], { stdio: "ignore" });
async function until(what, ask) {
	for (let i = 0; i < 100; i++) { try { const v = await ask(); if (v) return v; } catch {} await wait(250); }
	throw new Error("Did not happen: " + what);
}
async function open(url, width, height) {
	const tab = await (await fetch("http://127.0.0.1:18091/json/new?" + encodeURIComponent(url), { method: "PUT" })).json();
	const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
	let n = 0; const open = new Map();
	ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { open.get(d.id)(d.result); open.delete(d.id); } };
	const send = (method, params = {}) => new Promise((r) => { open.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
	await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
	const run = async (js) => { const r = await send("Runtime.evaluate", { expression: js, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
	// A tap before the page is ready would be lost.
	await until("load " + url, () => run(`document.readyState === "complete" && location.href !== "about:blank"`));
	const fill = (label, value) => until("fill " + label, () => run(`(() => { const all = [...document.querySelectorAll("label")].filter((l) => l.offsetParent && l.textContent.startsWith(${JSON.stringify(label)})); const i = all.at(-1)?.querySelector("input, select"); if (!i) return false; i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`));
	const choose = async (path, input = "#file") => { const { root } = await send("DOM.getDocument"); const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: input }); await send("DOM.setFileInputFiles", { nodeId, files: [path] }); };
	await send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: folder });
	return { run, fill, choose, picture: async (name) => pictures && await send("Page.bringToFront") && writeFileSync(join(pictures, name), Buffer.from((await send("Page.captureScreenshot")).data, "base64")),
		tap: (text) => until("tap " + text, () => run(`(() => { const b = [...document.querySelectorAll("button")].find((b) => !b.disabled && b.offsetParent && b.textContent.startsWith(${JSON.stringify(text)})); if (b) b.click(); return !!b; })()`)),
		sees: (text) => until("see " + text, () => run(`document.body.innerText.includes(${JSON.stringify(text)})`)).catch(async (e) => { console.log(await run("document.body.innerText")); throw e; }) };
}
try {
	const main = `http://localhost:${port}`;
	const { code, address } = await until("start", async () => (await fetch(main + "/api/overview")).json());
	assert.equal(address, `${lan}:${port}`);
	await until("browser", async () => (await fetch("http://127.0.0.1:18091/json/version")).ok);
	assert.equal((await fetch(`http://${lan}:${port}/api/overview`)).status, 403, "the phone must not see the main screen");
	assert.equal((await fetch(`http://${lan}:${port}/api/items`)).status, 403, "a stranger without the code gets nothing");
	const tablet = await open(main + "/main", 390, 800);
	await tablet.tap("Rate"); await tablet.fill("ကျပ်ရောင်း", "၁၅၀"); await tablet.tap("Save"); await tablet.sees("buy 150");
	await tablet.tap("Stock"); await tablet.tap("Add stock");
	await tablet.fill("Item", "Shirt"); await tablet.fill("Size", "M"); await tablet.fill("Colour", "Blue"); await tablet.fill("Pieces", "10");
	await tablet.fill("Price you paid", "1000"); await tablet.fill("in", "THB"); await tablet.fill("ကျပ်ရောင်း ဘတ်ဝယ်, when", "130"); await tablet.fill("Transport", "5,000"); await tablet.fill("Selling price", "150");
	await tablet.sees("One piece: 103.85 baht (13,500 Ks)"); await tablet.sees("You gain 46.15 baht"); await tablet.picture("buy.png");
	await tablet.tap("Save"); await tablet.sees("Saved: 10 × Shirt, M, Blue");
	await tablet.fill("Size", "L"); await tablet.fill("Pieces", "1"); await tablet.fill("for", "one"); await tablet.fill("Price you paid", "100"); await tablet.fill("Selling price", "120.5"); await tablet.tap("Save");
	await tablet.sees("Saved: 1 × Shirt, L, Blue"); await tablet.tap("Close");
	await tablet.sees("In stock: 11 pieces, bought for 1,138.46 baht (148,000 Ks)"); await tablet.sees("Buying again today: 103.33 baht");
	await tablet.picture("stock.png");

	const phone = await open(`http://${lan}:${port}/#${code}`, 390, 780);
	await phone.sees("10 left"); assert.ok(!(await phone.run("document.body.innerText")).includes("103"), "the phone must not see costs");
	const tapItem = (size) => until("tap " + size, () => phone.run(`(() => { const b = [...document.querySelectorAll(".item")].find((b) => !b.disabled && b.textContent.includes("${size}, Blue")); if (b) b.click(); return !!b; })()`));
	await tapItem("M"); await tapItem("M"); await phone.picture("phone.png");
	await phone.tap("Send 300 baht"); await phone.sees("Order 1 arrived"); await phone.sees("8 left");
	// The program is gone for a moment: the phone keeps its order and notes it.
	shop.kill(); await wait(500);
	await tapItem("L"); await phone.tap("Send"); await phone.sees("does not answer");
	shop = start(); await until("start again", async () => (await fetch(main + "/main")).ok);
	await phone.tap("Send 120.5 baht"); await phone.sees("Order 2 arrived");

	await tablet.tap("Orders (2)"); await tablet.picture("orders.png"); await tablet.tap("Take payment");
	await tablet.fill("Money received", "250"); await tablet.sees("50 baht missing"); await tablet.fill("Customer pays in", "MMK"); await tablet.sees("45,000 Ks = 300 baht");
	await tablet.fill("Agreed price", "42000"); await tablet.fill("Money received", "45000"); await tablet.sees("Change 3,000 Ks"); await tablet.picture("pay.png");
	await tablet.tap("Paid"); await tablet.sees("Orders (1)");
	await tablet.tap("Return"); await tablet.tap("Return 1"); await tablet.sees("21,000 Ks"); await tablet.tap("Close");
	await tablet.sees("(1 returned)");
	// One device alone: the main device orders too, and only what is free.
	await tablet.tap("New order on this device"); await tablet.sees("9 left"); await tablet.tap("Shirt"); await tablet.tap("Send 150 baht");
	await tablet.sees("Order 3 arrived"); await tablet.tap("Back to orders"); await tablet.sees("Orders (2)");
	await tablet.tap("Set-up"); await tablet.sees("could not reach this device: 1");
	await tablet.tap("Stock"); await tablet.sees("In stock: 10 pieces, bought for 1,034.62 baht (134,500 Ks)"); await tablet.sees("1 in open orders");
	await tablet.tap("Open"); await tablet.sees("1,000 baht at 130"); await tablet.picture("item.png");
	// The shop's own name and code, in all sizes, also on the phone.
	await tablet.fill("Name", "Aung shirt"); await tablet.fill("Code", "A12"); await tablet.tap("Change name or code"); await tablet.sees("Aung shirt, L, Blue"); await tablet.sees("Code A12");
	await phone.run("load()"); await phone.sees("A12 · M, Blue");
	await phone.run(`$("find").value = "a12"; draw()`); await phone.sees("Aung shirt");
	// A spreadsheet: checked first, then added; the same file again gives a warning.
	const file = join(process.cwd(), "tests/stock.xlsx");
	await tablet.tap("From Excel"); await tablet.picture("help.png"); await tablet.tap("Close"); await tablet.choose(file);
	await tablet.sees("3 rows will not be added"); await tablet.fill("Rate on the day", "130"); await tablet.fill("Transport", "3100");
	await tablet.sees("Add 31 pieces"); await tablet.sees("411,775 Ks)"); await tablet.picture("import.png");
	await tablet.tap("Add 31 pieces"); await tablet.sees("In stock: 41 pieces, bought for 4,202.12 baht (546,275 Ks)");
	await tablet.choose(file); await tablet.sees("This file was already added");
	await tablet.tap("Close");
	// The phone keeps a locked copy; after a mistake or a loss it brings everything back.
	await tablet.tap("Set-up"); await tablet.sees("There is no backup outside"); await tablet.tap("Backup password");
	await tablet.fill("At least 8", "short"); await tablet.tap("Use this"); await tablet.sees("needs at least 8");
	await tablet.fill("At least 8", "ရွှေဆိုင် 2026"); await tablet.picture("password.png"); await tablet.tap("Use this");
	await until("password", async () => (await (await fetch(main + "/api/overview")).json()).backup.ready);
	await phone.run("backupState()"); await phone.picture("keep.png"); await phone.tap("Save today's backup"); await phone.sees("in this phone's downloads");
	const saved = await until("file", () => readdirSync(folder).find((f) => f.endsWith(".backup") && statSync(join(folder, f)).size > 1000));
	await tablet.sees("to the phone of Phone");
	await tablet.tap("Stock"); await tablet.tap("Add stock"); await tablet.fill("Item", "Mistake"); await tablet.fill("Pieces", "999"); await tablet.fill("Price you paid", "1"); await tablet.fill("Selling price", "1");
	await tablet.tap("Save"); await tablet.sees("Saved: 999"); await tablet.tap("Close"); await tablet.sees("In stock: 1,040 pieces");
	await tablet.tap("Set-up"); await tablet.tap("Bring back"); await tablet.sees("Or a copy on this device"); await tablet.tap("Close");
	await tablet.choose(join(folder, saved), "#backupfile"); await tablet.fill("Password", "wrong one"); await tablet.tap("Open the backup"); await tablet.sees("Wrong password");
	await tablet.fill("Password", "ရွှေဆိုင် 2026"); await tablet.tap("Open the backup"); await tablet.sees("41 pieces in stock, 1 paid sales"); await tablet.picture("restore.png");
	await tablet.tap("Replace everything"); await tablet.sees("The backup is back"); await tablet.tap("Stock"); await tablet.sees("In stock: 41 pieces, bought for 4,202.12 baht (546,275 Ks)");
	await tablet.tap("Set-up"); await tablet.picture("setup.png");
	// A delivery, paid in baht at the order, waits until it is sent.
	await phone.run("load()"); await phone.sees("8 left"); await phone.tap("Aung shirt"); await phone.run(`$("deliver").click()`);
	await phone.fill("Delivery fee", "20"); await phone.tap("Send 170 baht"); await phone.sees("Write where to deliver");
	await phone.fill("Name, place", "Ma Mya, Mandalay, 09 123"); await phone.picture("deliver.png"); await phone.tap("Send 170 baht"); await phone.sees("arrived");
	await tablet.tap("Orders (3)"); await tablet.sees("Ma Mya, Mandalay");
	await tablet.run(`[...document.querySelectorAll("#open .card")].at(-1).querySelector("button").click()`);
	await tablet.fill("ဘတ်ရောင်း ကျပ်ဝယ်, today", "148"); await tablet.fill("Money received", "200"); await tablet.sees("170 baht = 25,160 Ks"); await tablet.sees("Change 30 baht or 4,440 Ks");
	await tablet.picture("paybaht.png"); await tablet.tap("Paid"); await tablet.sees("Paid, to send"); await tablet.picture("tosend.png");
	await tablet.sees("= 25,160 Ks at 148"); await tablet.tap("Sent"); await tablet.sees("Orders (2)"); await tablet.sees("Sent ");
	// Kyat: 21,000 + 25,160 - 3,000 rent - 27,000 for two shirts. Baht: 140 + 170 - 20 - 207.69.
	await tablet.tap("Money"); await tablet.sees("2 pieces sold"); await tablet.tap("Shop expense"); await tablet.fill("Amount", "3000"); await tablet.fill("Note", "December"); await tablet.tap("Save");
	await tablet.sees("Rent: December"); await tablet.sees("Gain 16,160 Ks"); await tablet.sees("Gain 82.31 baht"); await tablet.sees("ROI 36.2% in baht, 53.9% in kyat"); await tablet.picture("money.png");
	await tablet.run(`scrollTo(0, 9999)`); await tablet.picture("money2.png");
	// Two pieces are lost by mistake and come back; one is really taken home.
	await tablet.tap("Damaged or lost"); await tablet.fill("Pieces", "2"); await tablet.fill("What happened", "Lost"); await tablet.tap("Save"); await tablet.sees("Lost, 20");
	await tablet.run(`document.querySelector("#outs button").click()`); await tablet.sees("Gain 16,160 Ks");
	await tablet.tap("Own use"); await tablet.picture("own.png"); await tablet.tap("Clothes"); await tablet.tap("Save"); await tablet.sees("Own use or gift, 20");
	await tablet.tap("Own use"); await tablet.tap("Cash"); await tablet.fill("Amount", "50"); await tablet.tap("Save"); await tablet.sees("50 baht");
	// The gain stays; 82.31 - 50 - the shirt's 103.85 (its batch: 1,038.46 for ten).
	await tablet.sees("Left after own use"); await tablet.sees("Gain 16,160 Ks"); await tablet.sees("−71.5"); await tablet.picture("own2.png");
	for (const left of [1, 0]) { await tablet.run(`document.querySelector("#outs button").click()`); await until("removed", () => tablet.run(`document.querySelectorAll("#outs button").length === ${left}`)); }
	await tablet.sees("Gain 16,160 Ks");
	await tablet.tap("Last month"); await tablet.sees("0 pieces sold"); await tablet.sees("None in this time");
	// The same screens in Burmese: no English left, nothing wider than the phone.
	const plainScreen = async (page, name) => {
		const [english, wide] = JSON.parse(await page.run(`JSON.stringify([[...new Set(document.body.innerText.match(/[A-Za-z]{3,}/g))], document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll("button")].some((b) => b.offsetParent && b.scrollWidth > b.clientWidth + 1)])`));
		const left = english.filter((w) => !["English", "Excel", "CSV", "ROI", "Aung", "Shirt", "shirt", "Blue", "Red", "Trousers", "Black", "Mya", "Mandalay", "December", "xlsx", "Text", "app"].includes(w));
		await page.picture(`my-${name}.png`); if (left.length) console.log(await page.run("document.body.innerText")); assert.deepEqual([name, left, wide], [name, [], false]);
	};
	await tablet.tap("Set-up"); await tablet.tap("မြန်မာ"); await tablet.tap("အော်ဒါ (2)"); await phone.run("load()"); await phone.tap("မြန်မာ"); await tablet.sees("အော်ဒါ");
	await tablet.sees("ပြီးသွားသော"); await until("orders", () => tablet.run(`document.querySelectorAll("#open .card").length > 0`)); await plainScreen(tablet, "orders");
	await tablet.tap("ငွေယူရန်"); await plainScreen(tablet, "pay"); await tablet.tap("ပိတ်ရန်");
	await tablet.tap("ပစ္စည်း"); await tablet.sees("လက်ကျန်"); await plainScreen(tablet, "stock");
	await tablet.tap("ပစ္စည်း ထည့်ရန်"); await plainScreen(tablet, "buy"); await tablet.tap("ပိတ်ရန်");
	await tablet.tap("Excel"); await plainScreen(tablet, "help"); await tablet.tap("ပိတ်ရန်");
	await tablet.tap("ဖွင့်ရန်"); await plainScreen(tablet, "item"); await tablet.tap("ပိတ်ရန်");
	await tablet.tap("စာရင်း"); await tablet.sees("ရောင်းပြီး 2 ထည်"); await plainScreen(tablet, "money");
	await tablet.tap("ဆိုင်စားရိတ်"); await plainScreen(tablet, "spend"); await tablet.tap("ပိတ်ရန်");
	await tablet.tap("ပျက်စီး၊ ပျောက်ဆုံး"); await plainScreen(tablet, "lose"); await tablet.tap("ပိတ်ရန်");
	await tablet.tap("ကိုယ်တိုင်သုံး"); await tablet.tap("ငွေ"); await plainScreen(tablet, "own"); await tablet.tap("ပိတ်ရန်");
	await tablet.tap("ဘတ်ဈေး"); await plainScreen(tablet, "rate");
	await tablet.tap("ဆက်တင်"); await plainScreen(tablet, "setup"); await tablet.tap("မိတ္တူမှ"); await plainScreen(tablet, "restore");
	await phone.sees("ထည် ကျန်"); await phone.run(`$("deliver").click()`); await plainScreen(phone, "phone");
	console.log("The shop works.");
} finally { shop.kill(); browser.kill(); }
