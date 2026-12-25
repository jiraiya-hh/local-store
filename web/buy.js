// The dialog for new stock.

/** The fields of a purchase; with an item they start with what is known about it. */
function buyFields(from) {
	const text = (name, value) => field(name, { value: value || "", maxLength: 30 }),
		last = from && from.batches[0];
	const currency = moneyChoice(tr("in"), last && last.currency);
	return {
		name: field(tr("Item"), { value: from ? from.name : "", maxLength: 60 }),
		code: text(tr("Code, if you use one"), from && from.code),
		size: text(tr("Size"), from && from.size),
		colour: text(tr("Colour"), from && from.colour),
		qty: field(tr("Pieces"), { inputmode: "numeric" }),
		paid: field(tr("Price you paid"), { inputmode: "decimal" }),
		per: choice(
			tr("for"),
			{ all: tr("all pieces"), one: tr("one piece") },
			localStorage.getItem("priceper"),
		),
		currency,
		rate: field("", { inputmode: "decimal", value: rateField(currency.value) }),
		extra: field(tr("Transport and other costs for all pieces, Ks"), {
			inputmode: "numeric",
		}),
		price: field(tr("Selling price of one piece, baht"), {
			inputmode: "decimal",
			value: from && from.price !== null ? String(from.price / 100) : "",
		}),
	};
}

/** The purchase as the program wants it; null where a number is missing or unclear. */
function readPurchase(f, key) {
	const qty = number(f.qty),
		paid = number(f.paid, 100),
		pieces = f.per.value === "all" ? 1 : qty;
	return {
		key,
		code: f.code.value,
		name: f.name.value,
		size: f.size.value,
		colour: f.colour.value,
		price: number(f.price, 100),
		qty,
		currency: f.currency.value,
		goods_cents: paid === null || !qty ? null : paid * pieces,
		rate_milli: number(f.rate, 1000) || null,
		extra: f.extra.value.trim() ? number(f.extra) : 0,
	};
}

/** Everything needed is there; with kyat the rate may be left empty. */
function isComplete(b, rate) {
	const rated = b.rate_milli || (b.currency === "MMK" && !rate.value.trim());
	return b.qty && b.goods_cents !== null && b.extra !== null && rated;
}

/** What the purchase costs, and what each piece will bring. */
function purchaseLines(b) {
	const cost = costOf(b, b.extra),
		lines = [
			line(tr("All {0}: {1}", b.qty, costText(cost))),
			line(tr("One piece: {0}", costText(cost, b.qty))),
		];
	if (cost.baht === null) lines.push(line(tr("Write the rate to see the gain."), "bad"));
	else if (b.price !== null) lines.push(gainLine(b.price, Math.round(cost.baht / b.qty)));
	return lines;
}

/**
 * Ready for the next size of the same item: the transport is counted once, and the
 * price of a whole batch belongs to that batch only.
 */
function clearForNext(f) {
	f.size.value = f.qty.value = f.extra.value = "";
	if (f.per.value === "all") f.paid.value = "";
	f.size.focus();
}

/** The item as it is called in the message after saving. */
const boughtName = (b) => [b.name, b.size, b.colour].filter((t) => t.trim()).join(", ");

/** Adds stock, one size after the other; `from` is an item that is bought again. */
function buyDialog(from) {
	const f = buyFields(from),
		result = h("div", { role: "status" }),
		save = h("button", { class: "main" }, tr("Save"));
	let key = newKey();
	const show = () => {
		labelRate(f.rate, f.currency.value);
		const b = readPurchase(f, key);
		result.replaceChildren(...(isComplete(b, f.rate) ? purchaseLines(b) : []));
	};
	f.per.onchange = () => localStorage.setItem("priceper", f.per.value);
	f.currency.onchange = () => {
		f.rate.value = rateField(f.currency.value);
		show();
	};
	// A known code brings its name; a name that is already written stays.
	f.code.onchange = () => {
		const code = f.code.value.trim().toLowerCase(),
			known = code && stock.find((i) => i.code.toLowerCase() === code);
		if (known && !f.name.value.trim()) f.name.value = known.name;
	};
	const submit = async (e) => {
		e.preventDefault();
		const b = readPurchase(f, key);
		if (!b.name.trim() || !isComplete(b, f.rate) || b.price === null)
			return toast(
				tr("Fill in the item, pieces, price paid, rate and selling price."),
			);
		if (!(await change(save, "stock", b))) return;
		key = newKey();
		toast(tr("Saved: {0} × {1}", b.qty, boughtName(b)));
		clearForNext(f);
		show();
	};
	show();
	dialog(tr("Add stock"), () => [
		h(
			"form",
			{ oninput: show, onsubmit: submit },
			row(f.name),
			row(f.code),
			row(f.size, f.colour, f.qty),
			row(f.paid),
			row(f.per, f.currency),
			row(f.rate),
			row(f.extra),
			row(f.price),
			result,
			row(save),
		),
	]);
}
