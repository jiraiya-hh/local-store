// Drives Chromium for the shop test and for the pictures of the manual.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const chromium = (folder, language) =>
	spawn(
		"chromium",
		[
			"--headless=new",
			`--lang=${language}`,
			"--remote-debugging-port=18091",
			`--user-data-dir=${folder}/browser`,
			"about:blank",
		],
		{ stdio: "ignore" },
	);
export async function until(what, ask) {
	for (let i = 0; i < 100; i++) {
		try {
			const v = await ask();
			if (v) return v;
		} catch {}
		await wait(250);
	}
	throw new Error("Did not happen: " + what);
}
/** Opens a page; pictures go into the folder `pictures`, if there is one. */
export async function open(url, width, height, { folder, pictures, scale = 1 }) {
	const tab = await (
		await fetch("http://127.0.0.1:18091/json/new?" + encodeURIComponent(url), {
			method: "PUT",
		})
	).json();
	const ws = new WebSocket(tab.webSocketDebuggerUrl);
	await new Promise((r) => {
		ws.onopen = r;
	});
	let n = 0;
	const open = new Map();
	ws.onmessage = (m) => {
		const d = JSON.parse(m.data);
		if (d.id) {
			open.get(d.id)(d.result);
			open.delete(d.id);
		}
	};
	const send = (method, params = {}) =>
		new Promise((r) => {
			open.set(++n, r);
			ws.send(JSON.stringify({ id: n, method, params }));
		});
	await send("Emulation.setDeviceMetricsOverride", {
		width,
		height,
		deviceScaleFactor: scale,
		mobile: width < 600,
	});
	const run = async (js) => {
		const r = await send("Runtime.evaluate", {
			expression: js,
			awaitPromise: true,
			returnByValue: true,
		});
		if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
		return r.result.value;
	};
	// A tap before the page is ready would be lost.
	await until("load " + url, () =>
		run(`document.readyState === "complete" && location.href !== "about:blank"`),
	);
	const fill = (label, value) =>
		until("fill " + label, () =>
			run(
				`(() => { const all = [...document.querySelectorAll("label")].filter((l) => l.offsetParent && l.textContent.startsWith(${JSON.stringify(label)})); const i = all.at(-1)?.querySelector("input, select"); if (!i) return false; i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`,
			),
		);
	const choose = async (path, input = "#file") => {
		const { root } = await send("DOM.getDocument");
		const { nodeId } = await send("DOM.querySelector", {
			nodeId: root.nodeId,
			selector: input,
		});
		await send("DOM.setFileInputFiles", { nodeId, files: [path] });
	};
	await send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: folder });
	return {
		run,
		fill,
		choose,
		picture: async (name) =>
			pictures &&
			(await send("Page.bringToFront")) &&
			writeFileSync(
				join(pictures, name),
				Buffer.from((await send("Page.captureScreenshot")).data, "base64"),
			),
		tap: (text) =>
			until("tap " + text, () =>
				run(
					`(() => { const b = [...document.querySelectorAll("button")].find((b) => !b.disabled && b.offsetParent && b.textContent.startsWith(${JSON.stringify(text)})); if (b) b.click(); return !!b; })()`,
				),
			).catch(async (e) => {
				console.log(await run("document.body.innerText"));
				throw e;
			}),
		sees: (text) =>
			until("see " + text, () =>
				run(`document.body.innerText.includes(${JSON.stringify(text)})`),
			).catch(async (e) => {
				console.log(await run("document.body.innerText"));
				throw e;
			}),
	};
}
