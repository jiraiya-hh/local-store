// Checks the manual: every button it names is in the app, every link and picture exists, and it fits a phone.
// Usage: node tests/manual-check.mjs [PICTURE_FOLDER]   (needs Chromium)
import fs from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { chromium, open, until, wait } from "./browser.mjs";

const page = fs.readFileSync("docs/index.html", "utf8");
const { SCREEN } = vm.runInNewContext(fs.readFileSync("web/words.js", "utf8") + "\n;({ SCREEN })", {
	localStorage: { getItem: () => "my" },
	navigator: {},
	document: { documentElement: {}, title: "", querySelectorAll: () => [] },
});
// A label may go on, as in "... (လိုလျှင်)".
const known = Object.values(SCREEN);
const wrong = [...page.matchAll(/<b>(.+?)<\/b>/g)]
	.map((m) => m[1])
	.filter((t) => !known.some((k) => k === t || k.startsWith(t + " (")));
assert.deepEqual([...new Set(wrong)], [], "these buttons are not in the app");
for (const [, file] of page.matchAll(/(?:src|href)="([^"#:]+)"/g))
	assert.ok(fs.existsSync("docs/" + file), file);

const folder = mkdtempSync(join(homedir(), "local-store-check-")),
	browser = chromium(folder, "my"),
	pictures = process.argv[2];
try {
	await until("browser", async () => (await fetch("http://127.0.0.1:18091/json/version")).ok);
	const url = "file://" + resolve("docs/index.html");
	for (const [name, width, height] of [
		["phone", 390, 780],
		["small", 340, 700],
		["wide", 1200, 900],
	]) {
		const tab = await open(url, width, height, { folder, pictures });
		await wait(300);
		await tab.picture(`${name}-top.png`);
		await tab.run(
			`document.documentElement.style.scrollBehavior = "auto"; document.getElementById("manual").scrollIntoView()`,
		);
		await tab.picture(`${name}-map.png`);
		if (width < 860) {
			await tab.tap("၂");
			await tab.tap("၃");
			await tab.picture(`${name}-open.png`);
		}
		for (const id of [...page.matchAll(/<article id="(\w+)"/g)].map((m) => m[1])) {
			await tab.run(
				`document.documentElement.style.scrollBehavior = "auto"; document.querySelector('#map a[href="#${id}"]').click()`,
			);
			await until(id, () =>
				tab.run(
					`[...document.querySelectorAll("article")].filter((a) => !a.hidden).map((a) => a.id).join() === "${id}"`,
				),
			);
			assert.ok(
				await tab.run("document.documentElement.scrollWidth <= innerWidth"),
				`${id} is too wide at ${width}`,
			);
			if (id === "buy" || id === "pay") {
				await wait(300);
				await tab.picture(`${name}-${id}.png`);
			}
		}
	}
	console.log("The manual is good.");
} finally {
	const gone = new Promise((r) => browser.on("exit", r));
	browser.kill();
	await gone;
	rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
}
