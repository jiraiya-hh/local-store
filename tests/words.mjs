// Finds texts without Burmese, words nobody uses, and lost {0} places. Usage: node tests/words.mjs
import fs from "node:fs";
import vm from "node:vm";

const read = (name) => fs.readFileSync(name, "utf8");
const words = vm.runInNewContext(read("web/words.js") + "\n;({ SCREEN, MESSAGES, tr, said })", {
	localStorage: { getItem: () => "my" },
	navigator: {},
	document: { documentElement: {}, title: "", querySelectorAll: () => [] },
});
const problems = [];
const places = (text) => [...new Set(text.match(/\{\d\}/g))].sort().join();
for (const list of [words.SCREEN, words.MESSAGES]) {
	for (const [english, burmese] of Object.entries(list)) {
		if (places(english) !== places(burmese)) problems.push(`places differ: ${english}`);
		if (!/[\u1000-\u109f]/.test(burmese)) problems.push(`not Burmese: ${english}`);
	}
}

const pages = read("web/main.html") + read("web/order.html");
const scripts = fs
	.readdirSync("web")
	.filter((f) => f.endsWith(".js") && f !== "words.js")
	.map((f) => read("web/" + f))
	.join("\n");
const used = new Set([
	...[...scripts.matchAll(/\btr\(\s*"((?:[^"\\]|\\.)+)"/g)].map((m) =>
		m[1].replaceAll('\\"', '"'),
	),
	...[...pages.matchAll(/data-tr>([^<]+)</g)].map((m) => m[1]),
	...[...pages.matchAll(/(?:placeholder|aria-label)="([^"]+)"/g)].map((m) => m[1]),
	...[...pages.matchAll(/<title>([^<]+)</g)]
		.map((m) => m[1])
		.filter((t) => t !== "Local Store"),
	...[...scripts.matchAll(/const (?:REASONS|EXPENSES) = (\[.*\])/g)].flatMap((m) =>
		JSON.parse(m[1]),
	),
]);
for (const text of used)
	if (!(text in words.SCREEN)) problems.push(`no Burmese on the screen: ${text}`);
for (const text of Object.keys(words.SCREEN))
	if (!used.has(text)) problems.push(`not used any more: ${text}`);
// A text that was never given to tr().
for (const [, text] of scripts.matchAll(
	/(?:\}, |placeholder: |line\(|toast\(|say\(|dialog\(|field\(|\? |: )["`]([A-Z][a-z]+ [^"`]*|[A-Z][a-z]{2,})["`]/g,
)) {
	if (!["Phone"].includes(text)) problems.push(`not translated: ${text}`);
}
for (const [, text] of pages
	.split("<script")[0]
	.matchAll(/<(?:button|h1|h2|p|label|span)[^>]*>([A-Z][^<]+)</g)) {
	if (!pages.includes(`data-tr>${text}<`)) problems.push(`not translated: ${text}`);
}

const plain = (text) =>
	text
		.replaceAll('\\"', "'")
		.replaceAll('"', "'")
		.replace(/\{\w*\}/g, "{}");
const rust = fs
	.readdirSync("src")
	.filter((f) => !f.includes("test"))
	.map((f) => read("src/" + f).split("#[cfg(test)]")[0])
	.join("\n");
const java = fs
	.readdirSync("android/java/mm/localstore")
	.map((f) => read("android/java/mm/localstore/" + f))
	.join("\n");
const all = plain(rust + java);
const known = new Set(Object.keys(words.MESSAGES).map(plain));
const spoken = [...rust.matchAll(/failed\(\s*"([^"]+)"/g)]
	.map((m) => plain(m[1]) + ": {}")
	.concat(
		[
			...rust.matchAll(
				/(?:refuse|NotAllowed|Refused|format!|push|write!|Err)\(\s*(?:f, |format!\(\s*|&format!\(\s*)?"((?:[^"\\]|\\.)+)"/g,
			),
		]
			.map((m) => plain(m[1]))
			// Not for people: database commands, file headers, joints between two messages; "is not clear" is checked below.
			.filter(
				(m) =>
					m.includes(" ") &&
					!/^(ALTER|DELETE|SELECT|INSERT|UPDATE|PRAGMA|VACUUM|ATTACH|WITH|attachment|\{\}: \{\}($| '))/.test(
						m,
					),
			),
	);
for (const text of new Set(spoken))
	if (!known.has(text)) problems.push(`message without Burmese: ${text}`);
for (const text of known) {
	if (
		!all.includes(text) &&
		!all.includes(text.replace(/:? ?\{\}$/, "")) &&
		!/^\{\}: .+ is not clear$/.test(text)
	)
		problems.push(`message not used: ${text}`);
}

for (const [english, ...parts] of [
	["Only 3 left: Shirt, M, Blue", "Shirt, M, Blue", "3"],
	['Row 7: Shirt, M: cost "ask" is not clear', "Shirt, M", "ask", "7", "ဝယ်ဈေး"],
	["Row 2: no item name", "2", "ပစ္စည်းအမည်"],
	["Shirt: Check the prices.", "Shirt", "ဈေးများ"],
	["the phone of Su", "Su"],
]) {
	const text = words.said(english);
	if (
		text === english ||
		/[a-z]{4}/.test(text.replace(/Shirt/g, "")) ||
		!parts.every((p) => text.includes(p))
	)
		problems.push(`wrong: ${english} -> ${text}`);
}
if (words.said("Shirt: Check") !== "Shirt: Check")
	problems.push("an unknown message must stay as it is");
console.log(
	problems.length
		? problems.join("\n")
		: `WORDS OK (${used.size} on the screens, ${known.size} messages)`,
);
process.exit(problems.length ? 1 : 0);
