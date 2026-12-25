// Goes through the dialogs that the shop test does not open: corrections, removals, copies.
// Usage: cargo build && node tests/dialogs.mjs   (not at the same time as shop.mjs: same ports)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium, open, until, wait } from "./browser.mjs";

const folder = mkdtempSync(join(homedir(), "local-store-check-"));
const main = "http://localhost:18090";
const shop = spawn("target/debug/local-store", ["--folder", folder, "--port", 18090], {
	stdio: "ignore",
});
const browser = chromium(folder, "en");
let code, page;

async function post(path, body) {
	const headers = { "Content-Type": "application/json", "X-Code": code };
	const answer = await fetch(`${main}/api/${path}`, {
		method: "POST",
		headers,
		body: JSON.stringify(body),
	});
	const data = await answer.json();
	assert.ok(answer.ok, `${path}: ${data.error}`);
	return data;
}

const state = async (path) => (await fetch(`${main}/api/${path}`)).json();
const closed = () =>
	until("the dialog closes", () => page.run(`!document.querySelector("dialog")`));
const toasted = (text) =>
	until("message: " + text, () =>
		page.run(`$("toast")?.textContent.includes(${JSON.stringify(text)})`),
	);
/** An empty condition must not become the word "false". */
const noFalse = () =>
	page
		.run(`document.querySelector("dialog").textContent`)
		.then((text) => assert.doesNotMatch(text, /false|null|undefined|NaN/));

async function cancelOrder() {
	await page.sees("Shirt");
	await page.tap("Cancel");
	await noFalse();
	await page.tap("Cancel the order");
	await closed();
	assert.equal((await state("stock"))[0].free, 10);
}

/** An item sold before it was entered: its cost is written, corrected, and stock is removed. */
async function correctItem() {
	await page.tap("Stock");
	await page.tap("Write what it cost");
	await page.fill("Price you paid for one piece", "90");
	await page.run(
		`{ const s = document.querySelector("dialog select"); s.value = "THB"; s.onchange(); }`,
	);
	await page.fill("ကျပ်ရောင်း", "150");
	await noFalse();
	await page.tap("Save");
	await closed();
	const id = (await state("stock")).find((i) => i.name === "Coat").id;
	await page.run(`itemDialog(${id})`);
	await noFalse();
	await page.tap("Correct the cost");
	await page.fill("Price you paid for one piece", "95");
	await page.tap("Save");
	await closed();
	const coat = (await state("stock")).find((i) => i.id === id);
	assert.equal(coat.batches[0].goods_cents, 9500 * coat.batches[0].qty);
	await page.run(`itemDialog(stock.find((i) => i.name === "Shirt").id)`);
	await page.tap("Entered by mistake: remove");
	await closed();
	assert.equal((await state("stock")).find((i) => i.name === "Shirt")?.pieces || 0, 0);
}

async function takeAndRemove() {
	await page.tap("Money");
	await page.tap("Own use");
	await page.tap("Clothes");
	await noFalse();
	await page.tap("Save");
	await closed();
	const listed = (n) =>
		until(`${n} in the list`, () =>
			page.run(`document.querySelectorAll("#outs button").length === ${n}`),
		);
	await listed(1);
	await page.run(`document.querySelector("#outs button").click()`);
	await listed(0);
}

async function bringBack() {
	await page.tap("Set-up");
	await page.tap("Backup password");
	await page.fill("At least 8", "a good password");
	await page.tap("Use this password");
	await toasted("Password saved");
	await page.run(`window.realApi = api; api = async () => { throw new Error("no copies"); }`);
	await page.tap("Bring back a backup");
	await page.sees("no copies");
	await page.run(`api = realApi; document.querySelector("dialog").close()`);
	const [name] = await until("a copy", async () => {
		const names = await state("copies");
		return names.length && names;
	});
	await page.tap("Bring back a backup");
	await page.tap(name);
	await page.sees("Bring this back?");
	await noFalse();
	await page.tap("Replace everything here");
	await toasted("The backup is back");
}

/** The app side is played here: a new version, "Later", and how the loading is shown. */
async function updateApp() {
	const hidden = (id) => page.run(`$("${id}").hidden`);
	assert.equal(await hidden("update"), true, "a laptop has no update button");
	await page.run(`window.update = { version: "0.9.0", latest: "", step: "", percent: 0, problem: "" };
		window.LocalStoreApp = {
			updateState: () => JSON.stringify(update),
			lookForUpdate: () => { update.latest = "0.10.0"; },
			update: () => { update.step = "loading"; update.percent = 40; },
		}; drawUpdate();`);
	// Nobody is asked while typing; the question comes when the field is left.
	await page.tap("Rate");
	await page.run(`$("buyrate").focus(); update.latest = "0.10.0"; drawUpdate()`);
	const asked = () => page.run(`!!document.querySelector("dialog")`);
	assert.equal(await page.run(`document.activeElement.id`), "buyrate");
	assert.equal(await asked(), false);
	await page.run(`$("buyrate").blur()`);
	await page.sees("Version 0.10.0 is ready. Update?");
	await noFalse();
	await page.tap("Later");
	await closed();
	await page.run(`drawUpdate()`);
	assert.equal(await asked(), false, "not again today");
	// Tomorrow the question comes back.
	await page.run(`localStorage.setItem("laterat", Date.now() - 25 * 3600 * 1000)`);
	await page.sees("Version 0.10.0 is ready. Update?");
	await page.tap("Update now");
	await closed();
	await page.sees("Loading the new version: 40%");
	await page.run(
		`update.step = ""; update.problem = "There is not enough space on this device."`,
	);
	await toasted("There is not enough space");
	assert.equal(await page.run(`$("updatenow").disabled`), false);
	await page.run(`delete window.LocalStoreApp; drawUpdate()`);
}

try {
	({ code } = await until("start", () => state("overview")));
	await until("browser", async () => (await fetch("http://127.0.0.1:18091/json/version")).ok);
	await post("rate", { buy_milli: 150000, sell_milli: 148000 });
	const item = { code: "", name: "Shirt", size: "M", colour: "", price: 15000, qty: 10 };
	const paid = { currency: "THB", goods_cents: 100000, rate_milli: 150000, extra: 0 };
	await post("stock", { key: "s", ...item, ...paid });
	const lines = [{ item_id: 1, qty: 2 }];
	await post("order", { seller: "Su", key: "a", delivery: null, lines, unlisted: [] });
	page = await open(main + "/main", 390, 800, { folder });
	await cancelOrder();
	const coat = { name: "Coat", size: "", colour: "", price: 30000, qty: 1, left: 2 };
	const late = { seller: "Su", key: "b", delivery: null, lines: [], unlisted: [coat] };
	await post("order", late);
	await until("the coat", () => page.run(`stock.some((i) => i.name === "Coat")`));
	await correctItem();
	await takeAndRemove();
	await bringBack();
	await updateApp();
	console.log("The dialogs work.");
} finally {
	const programs = [shop, browser];
	const gone = Promise.all(programs.map((p) => new Promise((r) => p.on("exit", r))));
	for (const p of programs) p.kill();
	await gone;
	// The browser's helpers may still write for a moment.
	await wait(500);
	rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
}
