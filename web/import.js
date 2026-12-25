// Stock from a spreadsheet: the help, the check before adding, the file.

const tableRow = (tag, cells) =>
	h(
		"tr",
		{},
		cells.map((c) => h(tag, {}, c)),
	);

/** How the table must look. */
function importHelp() {
	const headings = [
		tr("Item"),
		tr("Code"),
		tr("Size"),
		tr("Pieces"),
		tr("Cost"),
		tr("Price"),
	];
	dialog(tr("Add stock from Excel or CSV"), (close) => [
		line(tr("The first row needs these headings. The order does not matter.")),
		h(
			"table",
			{},
			tableRow("th", headings),
			tableRow("td", [tr("Shirt"), "A12", "M", "10", "13000", "150"]),
			tableRow("td", ["", "", "L", "5", "13000", "150"]),
		),
		line(
			tr(
				"Cost is what one piece cost you. If you paid one price for all pieces of a row, call the column Batch price instead. Price is what you sell one piece for, in baht.",
			),
		),
		line(
			tr(
				"If the costs are not all in one currency or at one rate, add these two columns. If not, the app asks once for the whole file.",
			),
		),
		h(
			"table",
			{},
			tableRow("th", [tr("Currency"), tr("Exchange rate")]),
			tableRow("td", [tr("Kyat"), "150"]),
			tableRow("td", [tr("Baht"), "148.5"]),
		),
		line(
			tr(
				"The rate is how many kyat one baht was on the day you bought. Code and Size may be left out, and Colour can be added.",
			),
			"soft",
		),
		button(
			tr("Choose the file"),
			() => {
				close();
				$("file").click();
			},
			"main",
		),
	]);
}

const piecesOf = (lines) => lines.reduce((sum, l) => sum + l.qty, 0);

/** What the lines cost together and each alone, the transport shared by the pieces. */
function importCosts(lines, extra) {
	const pieces = piecesOf(lines),
		each = lines.map((l) => costOf(l, (extra * l.qty) / pieces));
	const known = each.every((c) => c.baht !== null);
	return {
		each,
		kyat: each.reduce((s, c) => s + c.kyat, 0),
		baht: known ? each.reduce((s, c) => s + c.baht, 0) : null,
	};
}

/** The questions a file leaves open; `read` fills the answers into its lines. */
function importFields(found) {
	const currency = moneyChoice(tr("The costs are in"));
	const rate = field(tr("Rate on the day you bought: 1 baht = … Ks"), {
		inputmode: "decimal",
		value: rateField("MMK"),
	});
	const extra = field(tr("Transport and other costs for the whole file, Ks"), {
		inputmode: "numeric",
	});
	const allHave = (key) => found.lines.every((l) => l[key]);
	hide(currency, allHave("currency"));
	hide(rate, allHave("rate_milli"));
	const complete = (l) => ({
		...l,
		currency: l.currency || currency.value,
		rate_milli: l.rate_milli || number(rate, 1000) || null,
	});
	return {
		currency,
		rate,
		extra,
		read: () => ({
			lines: found.lines.map(complete),
			extra: extra.value.trim() ? number(extra) : 0,
		}),
	};
}

/** What the import comes to, and a card for each line. */
function importResult({ lines, extra }) {
	const ready =
		lines.length > 0 &&
		extra !== null &&
		lines.every((l) => l.rate_milli || l.currency === "MMK");
	const costs = ready ? importCosts(lines, extra) : null;
	const missing = lines.length
		? tr("Write the rate of the day you bought.")
		: tr("No row can be used.");
	const cards = lines.map((l, n) => importCard(l, costs && costs.each[n].baht));
	if (ready && costs.baht === null)
		cards.unshift(line(tr("Write the rate to see the gain."), "bad"));
	return {
		ready,
		cards,
		sum: ready
			? line(tr("Together {0}", costText(costs)), "sum")
			: line(missing, "bad"),
	};
}

/** Shows what is in a file and asks for what it does not say. Nothing is saved before the button. */
function importDialog(found) {
	const f = importFields(found),
		key = newKey();
	const result = h("div", { role: "status" }),
		cards = h("div", { style: "margin-top:16px" });
	const save = h("button", { type: "button", class: "main" });
	const count = piecesOf(found.lines).toLocaleString("en-US");
	const show = () => {
		const now = importResult(f.read());
		save.disabled = !now.ready;
		save.textContent = tr("Add {0} pieces", count);
		result.replaceChildren(now.sum);
		cards.replaceChildren(...now.cards);
	};
	f.currency.onchange = () => {
		f.rate.value = rateField(f.currency.value);
		show();
	};
	f.rate.oninput = f.extra.oninput = show;
	show();
	dialog(tr("Check before adding"), (close) => {
		save.onclick = async () => {
			if (!(await change(save, "import", { file: found.file, key, ...f.read() })))
				return;
			close();
			toast(tr("Added {0} pieces.", count));
		};
		return [
			importWarnings(found),
			row(f.currency, f.rate),
			row(f.extra),
			result,
			save,
			cards,
		];
	});
}

/** The file came before, or some of its rows cannot be used. */
function importWarnings({ before, problems }) {
	return [
		before &&
			line(
				tr(
					"This file was already added on {0}. Adding it again counts everything twice.",
					clock(before),
				),
				"bad",
			),
		problems.length > 0 &&
			h(
				"div",
				{ style: "margin-bottom:16px" },
				line(tr("{0} rows will not be added:", problems.length), "bad"),
				problems.map((p) => line(said(p))),
			),
	];
}

// prettier-ignore
const saysOther = (l) => tr("The file says \"{0}\", but the code {1} is {2}. It goes to {2}.", l.called, l.code, l.name);

/** One line of the file; `cost` is what all its pieces cost in hundredths of a baht, if known. */
function importCard(l, cost) {
	const each = cost === null ? null : Math.round(cost / l.qty),
		paid = amount(l.currency, l.goods_cents);
	return h(
		"div",
		{ class: "card" },
		line(tr("{0} × {1}", l.qty, fullName(l))),
		line(
			each === null
				? tr("{0} for all, selling at {1}", paid, baht(l.price))
				: tr(
						"{0} for all, one piece costs {1}, selling at {2}",
						paid,
						baht(each),
						baht(l.price),
					),
			"soft",
		),
		l.called && line(saysOther(l)),
		l.old_price !== null &&
			l.old_price !== l.price &&
			line(tr("The selling price changes: it is {0} now.", baht(l.old_price))),
		each !== null && l.price < each && gainLine(l.price, each),
	);
}

async function readFile() {
	const file = $("file").files[0];
	// Emptied, so that the same file can be chosen again after a correction.
	const bytes = file && new Blob([await file.arrayBuffer()]);
	$("file").value = "";
	if (!bytes) return;
	try {
		importDialog(await api("import/preview", bytes));
	} catch (e) {
		toast(e.message);
	}
}
