// The rate of today: the calculator, and whether it is a good day to change money.
/** The rates to count with: those being written now, or else the last saved ones. */
function ratesNow() {
	const buy = number($("buyrate"), 1000),
		sell = number($("sellrate"), 1000),
		saved = (all && all.rate) || {};
	return buy || sell
		? { buy_milli: buy || saved.buy_milli, sell_milli: sell || null, before: saved }
		: { ...saved, before: saved.before || {} };
}

// Baht are sold at one rate and bought at the other. Either side may be written; the other one follows.
const calculators = ["sellcalc", "buycalc"].map((id) => {
	const inputs = [...$(id).querySelectorAll("input")],
		[bahtSide, kyatSide] = id === "sellcalc" ? inputs : [...inputs].reverse();
	let from = null;
	const show = () => {
		const { buy_milli, sell_milli } = ratesNow(),
			rate = (id === "sellcalc" && sell_milli) || buy_milli || sell_milli;
		$(id).querySelector("p span").textContent = rate
			? tr("1 baht = {0} Ks", rateText(rate))
			: tr("Write today's rate below.");
		if (!from) return;
		const amount = number(from, 100),
			other = from === bahtSide ? kyatSide : bahtSide;
		const text = (n, places) =>
			n.toLocaleString("en-US", { maximumFractionDigits: places });
		other.value =
			amount === null || !rate
				? ""
				: from === bahtSide
					? text((amount * rate) / 100000, 0)
					: text((amount * 10) / rate, 2);
	};
	for (const input of inputs)
		input.oninput = () => {
			from = input;
			show();
		};
	return show;
});

/** One way of changing money: the earlier rate, the one of now, and what that means. */
function rateCard({ title, old, rate, higherIsGood, words, example }) {
	if (!old || !rate) return null;
	const diff = rate - old,
		sign = diff > 0 ? "+" : diff < 0 ? "−" : "",
		good = diff > 0 === higherIsGood;
	const [text, kind] =
		diff === 0 ? [words.same, ""] : good ? [words.good, "good"] : [words.bad, "bad"];
	const percent = Math.abs((diff * 100) / old).toFixed(1);
	return h(
		"div",
		{ class: "card" },
		line(title, "soft"),
		line(text, kind),
		line(
			tr(
				"{0} → {1} ({2} Ks, {3}%)",
				rateText(old),
				rateText(rate),
				sign + rateText(Math.abs(diff)),
				sign + percent,
			),
			"soft",
		),
		line(example, "soft"),
	);
}

/** Baht to kyat: a higher rate gives more kyat. */
const sellCard = (old, rate) =>
	rateCard({
		title: tr("ဘတ်ရောင်း ကျပ်ဝယ် (baht to kyat)"),
		old,
		rate,
		higherIsGood: true,
		words: {
			good: tr("If you have baht, change them now: you get more kyat."),
			bad: tr("If there is no hurry, do not change yet: you get fewer kyat."),
			same: tr("The rate is the same. Changing gives what it gave before."),
		},
		example: tr("10,000 baht: before {0}, now {1}", ks(old * 10), ks(rate * 10)),
	});

/** Kyat to baht: a lower rate makes baht cheaper. */
const buyCard = (old, rate) =>
	rateCard({
		title: tr("ကျပ်ရောင်း ဘတ်ဝယ် (kyat to baht)"),
		old,
		rate,
		higherIsGood: false,
		words: {
			good: tr("A good time to buy baht: fewer kyat for more baht."),
			bad: tr("Think before buying baht: they cost more now."),
			same: tr("The rate is the same. Buying costs what it did before."),
		},
		example: tr("100,000 Ks: before {0}, now {1}", baht(1e10 / old), baht(1e10 / rate)),
	});

/** The calculator, the last saved rate, and whether it is a good day to change money. */
function drawRates() {
	for (const show of calculators) show();
	const now = ratesNow(),
		{ before } = now,
		{ rate } = all || {};
	const cards = [
		sellCard(before.sell_milli, now.sell_milli),
		buyCard(before.buy_milli, now.buy_milli),
	].filter(Boolean);
	$("rateold").textContent = !rate
		? ""
		: rate.sell_milli
			? tr(
					"Last saved {0}: buy {1}, sell {2}",
					clock(rate.at),
					rateText(rate.buy_milli),
					rateText(rate.sell_milli),
				)
			: tr("Last saved {0}: buy {1}", clock(rate.at), rateText(rate.buy_milli));
	$("compare").replaceChildren(
		...[
			now.sell_milli > now.buy_milli &&
				line(
					tr(
						"The rate for selling baht is higher than for buying them. Did you mix up the two?",
					),
					"bad",
				),
			...(cards.length
				? [
						h(
							"h2",
							{ style: "margin-top:32px" },
							tr("Last time and now"),
						),
						before.at &&
							line(
								tr(
									"Last time: {0}",
									clock(before.at),
								),
								"soft",
							),
						...cards,
					]
				: []),
		].filter(Boolean),
	);
}

$("buyrate").oninput = $("sellrate").oninput = drawRates;

$("rates").onsubmit = async (e) => {
	e.preventDefault();
	const buy_milli = number($("buyrate"), 1000),
		sell_milli = $("sellrate").value.trim() ? number($("sellrate"), 1000) : null;
	if (!buy_milli || ($("sellrate").value.trim() && !sell_milli)) {
		toast(tr("Write how many kyat one baht is."));
		return;
	}
	if (await change(e.submitter, "rate", { buy_milli, sell_milli })) {
		$("buyrate").value = $("sellrate").value = "";
		drawRates();
		toast(tr("Rate saved."));
	}
};
