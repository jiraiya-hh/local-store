// One item: its price and name, what was bought of it, and pieces that leave without a sale.
const REASONS = ["Damaged", "Lost", "Own use or gift"];

/** Everything about one item, and what can be done with it. */
function itemDialog(id) {
	const item = stock.find((i) => i.id === id);
	dialog(fullName(item), (close) => {
		const send = async (b, path, body) => {
			if (await change(b, `item/${id}/${path}`, body)) close();
		};
		const more = button(
			tr("Buy more"),
			() => {
				close();
				buyDialog(item);
			},
			"main",
		);
		return [
			h("p", {}, more),
			priceField(item, send),
			leaveFields(send),
			nameFields(item, send),
			h("h2", {}, tr("Bought")),
			item.batches.map((b) => batchCard(item, b, close)),
		];
	});
}

function priceField(item, send) {
	const price = field(tr("Selling price, baht"), {
		inputmode: "decimal",
		value: item.price === null ? "" : String(item.price / 100),
	});
	const save = button(tr("Change price"), (b) => {
		const cents = number(price, 100);
		return cents === null
			? toast(tr("Write a price."))
			: send(b, "price", { price: cents });
	});
	const both = row(price, save);
	both.style.alignItems = "end";
	return both;
}

/** Pieces that were damaged, lost or taken: one button for each reason. */
function leaveFields(send) {
	const out = field(tr("Pieces that leave without a sale"), { inputmode: "numeric" });
	const leave = (reason) =>
		button(tr(reason), (b) => {
			const qty = number(out);
			return qty
				? send(b, "out", { qty, reason })
				: toast(tr("Write how many pieces."));
		});
	return [
		out.parentElement,
		h("div", { class: "actions", style: "margin-bottom:24px" }, REASONS.map(leave)),
	];
}

function nameFields(item, send) {
	const name = field(tr("Name"), { value: item.name, maxLength: 60 }),
		code = field(tr("Code"), { value: item.code, maxLength: 30 });
	const save = button(tr("Change name or code"), (b) =>
		send(b, "name", { name: name.value, code: code.value }),
	);
	return [
		row(name, code),
		line(
			tr(
				"This changes all sizes and colours of the item. Its stock and sales stay.",
			),
			"soft",
		),
		h("p", { style: "margin-bottom:24px" }, save),
	];
}

/** One purchase of the item. */
function batchCard(item, b, close) {
	const missing = b.cost_state === 1;
	const write = button(
		missing ? tr("Write what it cost") : tr("Correct the cost"),
		() => {
			close();
			costDialog(item, b);
		},
		missing ? "main" : "",
	);
	const remove = button(
		tr("Entered by mistake: remove"),
		async (el) => {
			if (await change(el, `batch/${b.id}/remove`, {})) close();
		},
		"danger",
	);
	return h(
		"div",
		{ class: "card" },
		line(tr("{0}: {1} pieces, {2} left", clock(b.at), b.qty, b.remaining)),
		missing
			? line(tr("Added while selling. The cost is not written yet."), "bad")
			: paidLine(b),
		h(
			"div",
			{ class: "actions" },
			b.cost_state > 0 && write,
			b.remaining === b.qty && remove,
		),
	);
}

/** What was paid for a purchase. */
function paidLine(b) {
	const paid = amount(b.currency, b.goods_cents),
		goods =
			b.currency === "THB"
				? tr("{0} at {1}", paid, rateText(b.rate_milli))
				: paid;
	return line(
		tr(
			"{0}. Together {1}.",
			b.extra ? tr("{0}, other costs {1}", goods, ks(b.extra)) : goods,
			costText({ kyat: b.total, baht: b.total_thb }),
		),
		"soft",
	);
}

/** What a piece had cost that a seller added while selling. */
function costDialog(item, b) {
	const old = b.cost_state === 2,
		result = h("div", { role: "status" });
	const paid = field(tr("Price you paid for one piece"), {
		inputmode: "decimal",
		value: old ? String(b.goods_cents / b.qty / 100) : "",
	});
	const currency = moneyChoice(tr("in"), b.currency);
	const rate = field("", {
		inputmode: "decimal",
		value: old ? String(b.baht_milli / 1000) : rateField(currency.value),
	});
	const read = () => ({
		currency: currency.value,
		cents: number(paid, 100),
		rate_milli: number(rate, 1000),
	});
	const show = () => {
		labelRate(rate, currency.value);
		const p = read();
		result.replaceChildren();
		if (p.cents === null || !p.rate_milli) return;
		const cost = costOf({ ...p, goods_cents: p.cents }, 0);
		result.append(line(tr("One piece: {0}", costText(cost))));
		if (item.price !== null) result.append(gainLine(item.price, Math.round(cost.baht)));
	};
	currency.onchange = () => {
		rate.value = rateField(currency.value);
		show();
	};
	paid.oninput = rate.oninput = show;
	show();
	dialog(fullName(item), (close) => [
		line(tr("Add your transport and other costs for one piece to the price."), "soft"),
		row(paid, currency),
		row(rate),
		result,
		button(
			tr("Save"),
			async (el) => {
				const p = read();
				if (p.cents === null || !p.rate_milli)
					return toast(tr("Write the price and the rate."));
				if (!(await change(el, `batch/${b.id}/cost`, p))) return;
				close();
				toast(
					tr(
						"Saved. The gain is counted again, also for pieces already sold.",
					),
				);
			},
			"main",
		),
	]);
}

/** Pieces that leave the shop without a sale. */
function outDialog(title, reasons) {
	const left = stock.filter((i) => i.free > 0);
	if (!left.length)
		return dialog(title, () => [line(tr("No stock yet. Tap Add stock."), "soft")]);
	const { find, item } = itemChoice(left),
		qty = field(tr("Pieces"), { inputmode: "numeric", value: "1" });
	const why = choice(tr("What happened"), Object.fromEntries(reasons.map((r) => [r, tr(r)])));
	hide(why, reasons.length < 2);
	const loss = tr("The pieces leave the stock, and what they cost counts as a loss.");
	const own = tr("This is not a loss of the shop. The report shows it after the gain.");
	dialog(title, (close) => {
		const save = async (b) => {
			if (!item.value || !number(qty))
				return toast(tr("Choose the item and write how many pieces."));
			if (
				await change(b, `item/${item.value}/out`, {
					qty: number(qty),
					reason: why.value,
				})
			)
				close();
		};
		return [
			row(find),
			row(item),
			row(qty, why),
			line(reasons.includes("Lost") ? loss : own, "soft"),
			button(tr("Save"), save, "main"),
		];
	});
}

/** A list of items to choose from; many items also get a search field. */
function itemChoice(items) {
	const find = field(tr("Find by name or code"), { type: "search" }),
		item = choice(tr("Item"), {});
	const option = (i) =>
		h("option", { value: i.id }, `${fullName(i)} (${tr("{0} left", i.free)})`);
	const show = () => {
		const old = item.value,
			found = items.filter((i) => matches(i, find.value.trim().toLowerCase()));
		item.replaceChildren(...found.map(option));
		if (found.some((i) => String(i.id) === old)) item.value = old;
	};
	find.oninput = show;
	hide(find, items.length < 10);
	show();
	return { find, item };
}
