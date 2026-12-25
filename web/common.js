// Shared by the main screen and the order phone.
const $ = (id) => document.getElementById(id);

/** Makes an element. Text is always added as text, never as HTML. */
function h(tag, props, ...children) {
	const el = document.createElement(tag);
	for (const [key, value] of Object.entries(props || {})) {
		if (key === "class") el.className = value;
		else if (key in el) el[key] = value;
		else el.setAttribute(key, value);
	}
	el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
	return el;
}

/** A button; its action gets the button itself. */
const button = (text, action, kind = "") => {
	const el = h("button", { type: "button", class: kind }, text);
	el.onclick = () => action(el);
	return el;
};
/** Things side by side. A field brings its label along. */
const row = (...parts) =>
	h(
		"div",
		{ class: "row" },
		parts.map((p) => (p.parentElement?.tagName === "LABEL" ? p.parentElement : p)),
	);
/** For what costs the person nothing when it fails: it is tried again soon, or not needed. */
const quietly = (work) => work.catch((e) => console.warn(e));

const ks = (n) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US")} ${tr("Ks")}`;
/** An amount in hundredths of baht ("THB") or kyat ("MMK"). */
const amount = (currency, cents) =>
	currency === "THB"
		? `${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 2 }).replace("-", "−")} ${tr("baht")}`
		: ks(Math.round(cents / 100));
const newKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const details = (item) => [item.size, item.colour].filter(Boolean).join(", ");

/** "Shirt, M, blue" */
const fullName = (item) => [item.name, details(item)].filter(Boolean).join(", ");

/** The number in a field, times `times`, as a whole number; Burmese digits work too. Null if it is not a number. */
function number(field, times = 1) {
	const text = field.value
		.replace(/[၀-၉]/g, (d) => d.charCodeAt(0) - 0x1040)
		.replace(/[,\s]/g, "");
	return /^\d+(\.\d*)?$|^\.\d+$/.test(text) ? Math.round(Number(text) * times) : null;
}
/** Finds an item by its code, name, size or colour. */
const matches = (item, wanted) =>
	`${item.code} ${item.name} ${item.size} ${item.colour}`.toLowerCase().includes(wanted);
/** Hands a file to the browser's downloads. */
function saveFile(blob, name) {
	const link = h("a", { href: URL.createObjectURL(blob), download: name });
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
/** The file name the store gives a backup. */
const nameOf = (answer) =>
	(/filename="([^"]+)"/.exec(answer.headers.get("Content-Disposition")) || [])[1] ||
	"local-store.backup";
/** A day without a backup is too long. */
const overdue = (backup, now) => !backup.at || now - backup.at > 20 * 3600;
