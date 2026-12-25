// Takes the pictures of the manual from the real app, with made-up goods.
// Usage: cargo build && node tests/manual-pictures.mjs   (needs Chromium and cwebp or Python with PIL)
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, open, until } from "./browser.mjs";

const folder = mkdtempSync(join(homedir(), "local-store-manual-")),
	port = 18090,
	main = `http://localhost:${port}`;
const shop = spawn("target/debug/local-store", ["--folder", folder, "--port", port], {
	stdio: "ignore",
});
const browser = chromium(folder, "my");
const post = async (path, body) => {
	const r = await fetch(`${main}/api/${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	const data = await r.json();
	if (!r.ok) throw new Error(path + ": " + data.error);
	return data;
};
try {
	const { code } = await until("start", async () =>
		(await fetch(main + "/api/overview")).json(),
	);
	await until("browser", async () => (await fetch("http://127.0.0.1:18091/json/version")).ok);
	await post("rate", { buy_milli: 150000, sell_milli: 148000 });
	let key = 0;
	const buy = (name, code, size, colour, qty, cost, price) =>
		post("stock", {
			key: `b${++key}`,
			code,
			name,
			size,
			colour,
			qty,
			price: price * 100,
			currency: "MMK",
			goods_cents: qty * cost * 100,
			rate_milli: 148000,
			extra: 0,
		});
	await buy("ရှပ်အင်္ကျီ", "A12", "M", "အပြာ", 20, 13000, 150);
	await buy("ရှပ်အင်္ကျီ", "A12", "L", "အပြာ", 15, 13000, 150);
	await buy("လုံချည်", "", "", "အနီ", 30, 7000, 80);
	await buy("ဂါဝန်", "D5", "M", "အဖြူ", 10, 21000, 240);
	const { headers } = { headers: { "Content-Type": "application/json", "X-Code": code } };
	const order = async (lines, delivery = null) =>
		(
			await (
				await fetch(main + "/api/order", {
					method: "POST",
					headers,
					body: JSON.stringify({
						seller: "ဆုဆု",
						key: `o${++key}`,
						delivery,
						lines: lines.map(([item_id, qty]) => ({
							item_id,
							qty,
						})),
					}),
				})
			).json()
		).id;
	const pay = async (id, baht) =>
		post(`sale/${id}/pay`, {
			currency: "THB",
			due_cents: baht * 100,
			received_cents: baht * 100,
			rate_milli: 148000,
		});
	await pay(
		await order([
			[1, 3],
			[3, 2],
		]),
		610,
	);
	await pay(await order([[4, 2]]), 480);
	await pay(await order([[2, 1]], { address: "မမြ၊ ဈေးလမ်း", fee: 2000 }), 170);
	await order([[1, 2]]);

	const inBurmese = async (path) => {
		const tab = await open(main + path, 390, 720, {
			folder,
			pictures: folder,
			scale: 2,
		});
		if (!(await tab.run("burmese"))) {
			await tab.run(`localStorage.setItem("language", "my"); location.reload()`);
			await until("Burmese", () =>
				tab.run(`burmese && document.readyState === "complete"`),
			);
		}
		return tab;
	};
	const page = await inBurmese("/main");
	const shot = async (name) => {
		await page.run(
			"document.activeElement.blur(); document.querySelector('#toast')?.remove?.(); new Promise((r) => setTimeout(r, 150))",
		);
		await page.picture(name + ".png");
	};
	const at = (text) =>
		page.run(
			`{ const el = [...document.querySelectorAll("h2, table")].find((e) => e.offsetParent && e.textContent.includes(${JSON.stringify(text)})); scrollTo(0, el.getBoundingClientRect().top + scrollY - 76); }`,
		);
	const close = () => page.tap("ပိတ်ရန်");
	await page.run(`$("nobackup").style.display = "none"`);
	await page.sees("ဈေးလမ်း");
	await page.tap("ငွေယူရန်");
	await page.fill("ဝယ်သူပေးငွေ", "500");
	await shot("pay");
	await close();
	await at("ငွေရပြီး၊ ပို့ရန်ကျန်");
	await shot("send");
	await page.tap("ပစ္စည်း ပြန်လက်ခံရန်");
	await shot("return");
	await close();
	await page.run("scrollTo(0, 0)");
	await page.tap("ဘတ်ဈေး");
	await page.run(
		`{ const put = (id, value) => { const i = $(id).querySelector("input"); i.value = value; i.oninput(); }; put("sellcalc", "300"); put("buycalc", "100000"); }`,
	);
	await shot("convert");
	await page.fill("ကျပ်ရောင်း", "150");
	await page.fill("ဘတ်ရောင်း", "148");
	await at("အခု ဘတ်ဈေး");
	await shot("rate");
	await page.run("scrollTo(0, 0)");
	await page.tap("ပစ္စည်း");
	await page.sees("လက်ကျန်");
	await page.run("scrollTo(0, 0)");
	await shot("stock");
	await page.tap("ဖွင့်ရန်");
	await shot("item");
	await close();
	await page.tap("ပစ္စည်း ထည့်ရန်");
	for (const [label, value] of [
		["ပစ္စည်း", "ရှပ်အင်္ကျီ"],
		["ကုဒ်", "A12"],
		["ဆိုဒ်", "M"],
		["အရောင်", "အပြာ"],
		["အရေအတွက်", "20"],
		["ဝယ်ပေးရငွေ", "260000"],
		["ဘယ်လောက်", "all"],
		["၁ ထည် ရောင်းဈေး", "150"],
	])
		await page.fill(label, value);
	await shot("buy");
	await page.run(`document.querySelector("dialog").scrollTop = 9999`);
	await shot("buy2");
	await close();
	await page.choose(resolve("docs/stock-example.xlsx"));
	await page.sees("မထည့်မီ စစ်ပါ");
	await shot("import");
	await close();
	await page.tap("စာရင်း");
	await page.sees("ရောင်းပြီး");
	await page.run("scrollTo(0, 0)");
	await shot("write");
	await page.tap("ဆိုင်စားရိတ်");
	await page.fill("ငွေပမာဏ", "20000");
	await shot("spend");
	await page.tap("သိမ်းရန်");
	await page.sees("ဆိုင်ခန်းခ");
	await page.tap("ပျက်စီး၊ ပျောက်ဆုံး");
	await shot("lost");
	await page.tap("သိမ်းရန်");
	await until("lost", () =>
		page.run(`document.querySelectorAll("#outs button").length === 1`),
	);
	await page.tap("ကိုယ်တိုင်သုံး");
	await page.tap("ငွေ");
	await page.fill("ငွေပမာဏ", "50");
	await shot("own");
	await page.tap("သိမ်းရန်");
	await until("own", () =>
		page.run(`document.querySelectorAll("#outs button").length === 2`),
	);
	await at("အမြတ် အရှုံး");
	await shot("gain");
	await at("ဘယ်လိုတွက်သလဲ");
	await shot("gain2");
	// No real address and no real code in a public picture.
	await page.tap("ဆက်တင်");
	await page.run(
		`scrollTo(0, 0); clearInterval(1); for (let i = 0; i < 99; i++) clearInterval(i); $("address").textContent = "192.168.1.5:8090"; $("qr").style.filter = "blur(5px)"`,
	);
	await shot("join");
	await at("အရန်မိတ္တူ");
	await shot("backup");
	await page.run(
		`window.LocalStoreApp = { updateState: () => JSON.stringify({ version: "0.10.0", latest: "0.11.0", step: "", percent: 0, problem: "" }) }; scrollTo(0, 0); drawUpdate()`,
	);
	await shot("update");
	await page.tap("နောက်မှ");
	await page.run(`delete window.LocalStoreApp; drawUpdate()`);
	await page.tap("မိတ္တူမှ");
	await shot("restore");
	const phone = await inBurmese(`/#${code}`);
	await phone.sees("ထည် ကျန်");
	await phone.run(`$("back").hidden = true; $("name").value = "ဆုဆု"`);
	await phone.tap("ရှပ်အင်္ကျီ");
	await phone.tap("ရှပ်အင်္ကျီ");
	await phone.picture("order.png");
	await phone.run(
		`$("deliver").click(); $("address").value = "မမြ၊ ဈေးလမ်း"; $("fee").value = "20"; $("fee").oninput(); scrollTo(0, 9999)`,
	);
	await phone.picture("deliver.png");
	await phone.run(
		`$("clear").click(); $("deliver").click(); $("find").value = "ကုတ်အင်္ကျီ"; draw()`,
	);
	await phone.tap("စာရင်းထဲ မရှိသေးလျှင်");
	await phone.run(
		`$("newprice").value = "300"; $("newqty").value = "1"; $("newleft").value = "4"; document.activeElement.blur(); scrollTo(0, 60)`,
	);
	await phone.picture("unlisted.png");
	execFileSync(
		"python3",
		[
			"-c",
			`
import glob, os, sys
from PIL import Image
for f in glob.glob(sys.argv[1] + "/*.png"):
    Image.open(f).convert("RGB").save("docs/pictures/" + os.path.basename(f)[:-4] + ".webp", quality=82)
`,
			folder,
		],
		{ stdio: "inherit" },
	);
	console.log("The pictures are ready.");
} finally {
	const gone = Promise.all([shop, browser].map((p) => new Promise((r) => p.on("exit", r))));
	shop.kill();
	browser.kill();
	await gone;
	rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
}
