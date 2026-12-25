// Orders on the main screen: payment, returns, deliveries.

function drawOrders() {
	const waits = (s) => s.status === "paid" && s.deliver === 1 && !s.gone_at;
	const open = all.sales.filter((s) => s.status === "open"),
		tosend = all.sales.filter(waits);
	const closed = all.sales.filter((s) => s.status === "paid" && !waits(s)),
		todo = open.length + tosend.length;
	$("tabs").firstElementChild.textContent = todo ? tr("Orders ({0})", todo) : tr("Orders");
	$("open").replaceChildren(...open.map(saleCard));
	if (!open.length) $("open").append(line(tr("No open orders."), "soft"));
	$("tosend").hidden = !tosend.length;
	$("sendlist").replaceChildren(...tosend.map(saleCard));
	$("closed").replaceChildren(...closed.map(saleCard));
}

/** One order with what can be done with it now. */
function saleCard(sale) {
	const open = sale.status === "open",
		seller = sale.seller === "Phone" ? tr("Phone") : sale.seller;
	const total = open ? baht(sale.full + sale.fee) : amount(sale.currency, sale.due_cents);
	return h(
		"div",
		{ class: "card" + (open ? "" : " closed") },
		h(
			"div",
			{ class: "top" },
			h("span", {}, total),
			h("span", { class: "soft" }, tr("No. {0}", sale.id)),
		),
		sale.lines.map((l) =>
			line(
				l.returned
					? tr("{0} × {1} ({2} returned)", l.qty, l.name, l.returned)
					: tr("{0} × {1}", l.qty, l.name),
			),
		),
		sale.refunded > 0 &&
			line(tr("Given back: {0}", amount(sale.currency, sale.refunded))),
		!open &&
			sale.rate_milli &&
			line(
				tr(
					"= {0} at {1}",
					sale.currency === "THB"
						? ks(sale.total)
						: baht(sale.total_thb),
					rateText(sale.rate_milli),
				),
				"soft",
			),
		sale.deliver === 1 &&
			line(
				sale.fee
					? tr("Deliver to {0} ({1})", sale.address, baht(sale.fee))
					: tr("Deliver to {0}", sale.address),
			),
		sale.gone_at && line(tr("Sent {0}", clock(sale.gone_at)), "soft"),
		line(`${seller}, ${clock(open ? sale.sent_at : sale.closed_at)}`, "soft"),
		h("div", { class: "actions" }, open ? openActions(sale) : paidActions(sale)),
	);
}

const openActions = (sale) => [
	button(tr("Take payment"), () => payDialog(sale), "main"),
	button(tr("Cancel"), () => cancelDialog(sale), "danger"),
];
const paidActions = (sale) => [
	sale.deliver === 1 &&
		!sale.gone_at &&
		button(tr("Sent"), (b) => change(b, `sale/${sale.id}/sent`, {}), "main"),
	sale.lines.some((l) => l.returned < l.qty) &&
		button(tr("Return"), () => returnDialog(sale)),
];

function cancelDialog(sale) {
	dialog(tr("Cancel order {0}?", sale.id), (close) => [
		line(tr("Its pieces can be sold again.")),
		button(
			tr("Cancel the order"),
			async (b) => {
				if (await change(b, `sale/${sale.id}/cancel`, {})) close();
			},
			"danger",
		),
	]);
}

/** What the customer pays with; begins with the full price in baht at today's rate. */
function payFields(full, changed) {
	const currency = choice(tr("Customer pays in"), { THB: tr("Baht"), MMK: tr("Kyat") });
	const [rate, agreed, given] = ["", tr("Agreed price"), tr("Money received")].map((name) =>
		field(name, { inputmode: "decimal" }),
	);
	const read = () => ({
		currency: currency.value,
		due_cents: number(agreed, 100),
		received_cents: number(given, 100),
		rate_milli: number(rate, 1000) || null,
	});
	const suggest = () => {
		agreed.value = suggestion(full, read());
		changed(read());
	};
	/** Baht received are sold for kyat; kyat received buy baht. */
	const begin = () => {
		const inBaht = currency.value === "THB";
		relabel(
			rate,
			inBaht
				? tr("ဘတ်ရောင်း ကျပ်ဝယ်, today: 1 baht = … Ks")
				: tr("ကျပ်ရောင်း ဘတ်ဝယ်, today: 1 baht = … Ks"),
		);
		rate.value = rateField(inBaht ? "MMK" : "THB");
		given.value = "";
		suggest();
	};
	const exact = () => {
		given.value = agreed.value;
		changed(read());
	};
	currency.onchange = begin;
	rate.oninput = () => (currency.value === "THB" ? changed(read()) : suggest());
	agreed.oninput = given.oninput = () => changed(read());
	begin();
	return { currency, rate, agreed, given, read, exact };
}

/** Asks what the customer pays, in baht or kyat, and counts the change. */
function payDialog(sale) {
	const full = sale.full + sale.fee,
		worth = line("", "soft"),
		back = line("", "sum");
	const f = payFields(full, (p) => {
		worth.textContent = otherMoney(p);
		back.className = "sum " + (isMissing(p) ? "bad" : "good");
		back.textContent = changeText(p);
	});
	dialog(tr("Order {0}", sale.id), (close) => {
		const paid = async (b) => {
			if (await takePayment(b, sale, f.read())) close();
		};
		return [
			line(baht(full), "sum"),
			sale.fee > 0 && line(tr("With {0} for delivery", baht(sale.fee)), "soft"),
			row(f.currency),
			row(f.rate),
			row(f.agreed, f.given),
			worth,
			back,
			row(button(tr("Exact money"), f.exact), button(tr("Paid"), paid, "main")),
		];
	});
}

/** The full price; in kyat rounded up to the smallest note, 50 Ks. */
function suggestion(full, { currency, rate_milli }) {
	if (currency === "THB") return String(full / 100);
	return rate_milli ? String(Math.ceil((full * rate_milli) / 5000000) * 50) : "";
}

const isMissing = (p) => p.received_cents !== null && p.received_cents < p.due_cents;

/** The agreed price in both moneys. */
function otherMoney({ currency, due_cents, rate_milli }) {
	if (!rate_milli || due_cents === null) return "";
	if (currency === "THB")
		return `${baht(due_cents)} = ${ks(Math.round((due_cents * rate_milli) / 100000))}`;
	return `${ks(due_cents / 100)} = ${baht((due_cents * 1000) / rate_milli)}`;
}

/** What to give back. Change for baht may also be given in kyat. */
function changeText(p) {
	if (p.received_cents === null || p.due_cents === null) return "";
	const left = Math.abs(p.received_cents - p.due_cents),
		text = amount(p.currency, left);
	if (isMissing(p)) return tr("{0} missing", text);
	if (p.currency !== "THB" || !left || !p.rate_milli) return tr("Change {0}", text);
	return tr("Change {0} or {1}", text, ks(Math.round((left * p.rate_milli) / 100000)));
}

/** Sends the payment, or says what is still missing. */
async function takePayment(button, sale, p) {
	if (!p.rate_milli) return toast(tr("Write how many kyat one baht is today."));
	if (p.due_cents === null || p.received_cents === null)
		return toast(tr("Write the money received."));
	return change(button, `sale/${sale.id}/pay`, p);
}

/** Pieces that come back, one at a time. */
function returnDialog(sale) {
	dialog(tr("Return from order {0}", sale.id), (close) => [
		line(
			tr(
				"The pieces go back into stock. For an exchange, make a new order afterwards.",
			),
			"soft",
		),
		...sale.lines
			.filter((l) => l.returned < l.qty)
			.map((l) =>
				h(
					"div",
					{ class: "card" },
					line(tr("{0} × {1}", l.qty - l.returned, l.name)),
					button(tr("Return 1"), async (b) => {
						const done = await change(
							b,
							`line/${l.id}/return`,
							{ qty: 1, returned: l.returned },
						);
						if (!done) return;
						close();
						dialog(tr("Give back"), () => [
							line(
								amount(done.currency, done.cents),
								"sum",
							),
							line(l.name),
						]);
					}),
				),
			),
	]);
}
