// Expenses, own use, and the report of gain and loss.
const dayText = (d) =>
	`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

let span = "month",
	moneyShown = "";

/** The first and last day of a button, or the two days the person chose. */
function days() {
	const d = new Date(),
		y = d.getFullYear(),
		m = d.getMonth();
	const [from, to] =
		{
			today: [d, d],
			month: [new Date(y, m, 1), new Date(y, m + 1, 0)],
			last: [new Date(y, m - 1, 1), new Date(y, m, 0)],
			year: [new Date(y, 0, 1), new Date(y, 11, 31)],
		}[span] || [];
	if (from) {
		$("from").value = dayText(from);
		$("to").value = dayText(to);
	}
	return [$("from").value, $("to").value];
}

const EXPENSES = ["Rent", "Electricity", "Delivery", "Other"];

/** Shows the report: the result, warnings, how it adds up, and the entries that can be removed. */
function drawMoney(r) {
	const news = JSON.stringify(r) + span;
	if (news === moneyShown) return;
	moneyShown = news;
	for (const b of $("spans").children) b.setAttribute("aria-pressed", b.value === span);
	$("report").replaceChildren(
		...[
			...resultLines(r),
			...warnings(r),
			sumTable(r),
			investedTable(r),
			line(
				tr(
					"Money in minus money out in this time: {0}. Below zero is normal after buying stock: that money is in the clothes.",
					costText(r.cash),
				),
				"soft",
			),
		].filter(Boolean),
	);
	const own = (e) => e.kind === "Own use";
	fillList("expenses", r.expenses.filter((e) => !own(e)).map(expenseCard));
	fillList("outs", [...r.expenses.filter(own).map(expenseCard), ...r.outs.map(outCard)]);
}

const fillList = (id, cards) =>
	$(id).replaceChildren(...(cards.length ? cards : [line(tr("None in this time."), "soft")]));
const gainWord = (v) => (v < 0 ? tr("Loss") : tr("Gain"));

/** Gain for every 100 put in. */
const roi = (gain, put) =>
	gain === null || !put
		? tr("not known")
		: `${((gain * 100) / put).toFixed(1).replace("-", "−")}%`;

/** Gain or loss in both moneys, and against what was put in. */
function resultLines({ gain: { kyat, baht: cents }, put_in }) {
	const inBaht =
		cents === null
			? tr("In baht: not known")
			: `${gainWord(cents)} ${baht(Math.abs(cents))}`;
	const back =
		cents !== null && put_in.baht > 0 && Math.round(100 + (cents * 100) / put_in.baht);
	return [
		h(
			"p",
			{
				class: "sum " + (cents === null ? "" : cents < 0 ? "bad" : "good"),
				style: "margin:16px 0 0",
			},
			inBaht,
		),
		h(
			"p",
			{ class: kyat < 0 ? "bad" : "good", style: "font-size:19px" },
			`${gainWord(kyat)} ${ks(Math.abs(kyat))}`,
		),
		(put_in.baht > 0 || put_in.kyat > 0) &&
			h(
				"p",
				{ style: "margin-bottom:16px" },
				h(
					"b",
					{},
					tr(
						"ROI {0} in baht, {1} in kyat",
						roi(cents, put_in.baht),
						roi(kyat, put_in.kyat),
					),
				),
				back !== false &&
					h(
						"span",
						{ class: "soft", style: "display:block" },
						tr(
							"100 baht put into what you sold, and into expenses and losses, came back as {0}.",
							back,
						),
					),
			),
	];
}

/** Why the result may mislead. */
function warnings({ no_cost, gain: { kyat, baht: cents } }) {
	return [
		no_cost > 0 &&
			line(
				tr(
					"{0} pieces have no cost yet, so the real gain is smaller. Open Stock and write what they cost.",
					no_cost,
				),
				"bad",
			),
		cents === null &&
			line(
				tr(
					"Some purchases, sales or expenses have no baht rate. Save the rate in Rate, and write it when you add stock.",
				),
				"bad",
			),
		cents !== null &&
			kyat >= 0 &&
			cents < 0 &&
			line(
				tr(
					"You have more kyat than before, but it buys fewer baht. Your prices may be too low to buy the same stock again.",
				),
				"bad",
			),
	];
}

/** A row with an amount in both moneys; `sign` −1 for what is taken away. */
function moneyRow(name, both, sign = 1, kind = "") {
	const places = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
	const text = (v, options) =>
		(v * sign || 0).toLocaleString("en-US", options).replace("-", "−");
	return h(
		"tr",
		{ class: kind },
		h("td", {}, name),
		h("td", {}, both.baht === null ? "?" : text(both.baht / 100, places)),
		h("td", {}, text(both.kyat)),
	);
}
const moneyTable = (name, ...rows) =>
	h("table", { class: "sheet" }, tableRow("th", [name, tr("Baht"), tr("Ks")]), rows);

const sumTable = (r) =>
	moneyTable(
		tr("How it comes together"),
		moneyRow(tr("{0} pieces sold", r.pieces.toLocaleString("en-US")), r.received),
		moneyRow(tr("What they had cost"), r.cost, -1),
		moneyRow(tr("Delivery fees from customers"), r.fees),
		moneyRow(tr("Shop expenses"), r.spent, -1),
		moneyRow(tr("Damaged or lost"), r.lost, -1),
		moneyRow(gainWord(r.gain.kyat), r.gain, 1, "total"),
		r.own.kyat !== 0 && [
			moneyRow(tr("Own use"), r.own, -1),
			moneyRow(tr("Left after own use"), r.left, 1, "total"),
		],
	);
const investedTable = (r) =>
	moneyTable(
		tr("Invested"),
		moneyRow(tr("New stock bought in this time"), r.bought),
		moneyRow(tr("Stock in the store now, at cost"), r.shelf),
	);

/** An entry with its amount, its day, and a way to remove it. */
function entryCard(name, sum, day, path) {
	return h(
		"div",
		{ class: "card" },
		h("div", { class: "top" }, h("span", {}, name), h("span", {}, sum)),
		h(
			"div",
			{
				class: "actions",
				style: "align-items:center;justify-content:space-between",
			},
			h("span", { class: "soft" }, day),
			path && button(tr("Remove"), (b) => change(b, path, {}), "danger"),
		),
	);
}
const expenseCard = (e) =>
	entryCard(
		e.note ? `${tr(e.kind)}: ${e.note}` : tr(e.kind),
		amount(e.currency, e.cents),
		e.day,
		`expense/${e.id}/remove`,
	);
const outCard = (o) =>
	entryCard(
		tr("{0} × {1}", o.qty, o.name),
		o.baht === null ? ks(o.kyat) : baht(o.baht),
		`${tr(o.reason)}, ${o.day}`,
		o.can_undo === 1 && `out/${o.id}/remove`,
	);

async function loadMoney() {
	if ($("money").hidden) return;
	const [from, to] = days();
	if (!from || !to || from > to) {
		moneyShown = "";
		$("report").replaceChildren(line(tr("Choose the first and the last day."), "bad"));
		return;
	}
	const r = await api(`report?from=${from}&to=${to}`);
	// Another time may have been chosen while the answer was on its way.
	if ($("from").value === from && $("to").value === to) drawMoney(r);
}

/** A shop expense, or money the owner takes. */
function spendDialog(own) {
	const kinds = own ? ["Own use"] : EXPENSES,
		key = newKey();
	const kind = choice(tr("For"), Object.fromEntries(kinds.map((k) => [k, tr(k)])));
	const note = field(tr("Note, if you like"), { maxLength: 100 }),
		cost = field(tr("Amount"), { inputmode: "decimal" });
	const currency = moneyChoice(tr("in"), own ? "THB" : "MMK"),
		day = field(tr("Day"), { type: "date", value: dayText(new Date()) });
	hide(kind, own);
	const meaning = own
		? tr("This is not a loss of the shop. The report shows it after the gain.")
		: tr("Buying stock is not an expense here: use Add stock.");
	dialog(own ? tr("Own use") : tr("Add an expense"), (close) => [
		row(kind),
		row(cost, currency),
		row(day),
		row(note),
		line(meaning, "soft"),
		button(
			tr("Save"),
			async (b) => {
				const cents = number(cost, 100);
				if (!cents) return toast(tr("Write the amount."));
				if (
					await change(b, "expense", {
						key,
						day: day.value,
						kind: kind.value,
						note: note.value,
						currency: currency.value,
						cents,
					})
				)
					close();
			},
			"main",
		),
	]);
}
