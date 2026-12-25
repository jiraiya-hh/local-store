// The stock list of the main screen, and what every part of it counts with.

/** What a purchase costs in all, in kyat and, with a rate, in hundredths of a baht. */
function costOf(b, extra) {
	const inBaht = b.currency === "THB";
	const kyat = Math.round((b.goods_cents * (inBaht ? b.rate_milli : 1000)) / 100000) + extra;
	if (!b.rate_milli) return { kyat, baht: null };
	return {
		kyat,
		baht: inBaht
			? b.goods_cents + (extra * 100000) / b.rate_milli
			: (kyat * 100000) / b.rate_milli,
	};
}
function costText({ kyat, baht: cents }, pieces = 1) {
	const inKyat = ks(Math.round(kyat / pieces));
	return cents === null ? inKyat : `${baht(cents / pieces)} (${inKyat})`;
}
/** What one piece brings at this price, in hundredths of a baht. */
const gainLine = (price, cost) =>
	price < cost
		? line(tr("You lose {0} on each piece.", baht(cost - price)), "bad")
		: line(tr("You gain {0} on each piece.", baht(price - cost)), "good");

/** Today's rate for stock paid in this currency: baht are bought, or sold to get kyat. */
function todayRate(currency) {
	if (!all || !all.rate) return null;
	return (currency === "MMK" && all.rate.sell_milli) || all.rate.buy_milli;
}
const rateField = (currency) => (todayRate(currency) ? String(todayRate(currency) / 1000) : "");
/** Says which rate counts for stock that was paid in this currency. */
const labelRate = (rate, currency) =>
	relabel(
		rate,
		currency === "THB"
			? tr("ကျပ်ရောင်း ဘတ်ဝယ်, when you paid: 1 baht = … Ks")
			: tr("ဘတ်ရောင်း ကျပ်ဝယ်, on the day you bought: 1 baht = … Ks"),
	);

function drawStock() {
	const wanted = $("find").value.trim().toLowerCase();
	const news = JSON.stringify(stock) + wanted;
	if (news === stockShown) return;
	stockShown = news;
	drawWorth();
	// Items that wait for their cost come first.
	const found = stock
		.filter((i) => matches(i, wanted))
		.sort((a, b) => (b.no_cost > 0) - (a.no_cost > 0));
	$("list").replaceChildren(...found.map(itemCard));
	if (!found.length)
		$("list").append(
			line(
				stock.length
					? tr("Nothing found.")
					: tr("No stock yet. Tap Add stock."),
				"soft",
			),
		);
}

/** All pieces in the shop and what they had cost. */
function drawWorth() {
	const sum = (key) => stock.reduce((all, i) => all + (i[key] || 0), 0);
	const known = stock.every((i) => !i.pieces || i.value_thb !== null);
	$("worth").textContent = tr(
		"In stock: {0} pieces, bought for {1}",
		sum("pieces").toLocaleString("en-US"),
		costText({ kyat: sum("value"), baht: known ? sum("value_thb") : null }),
	);
}

function itemCard(i) {
	return h(
		"div",
		{ class: "card" },
		h(
			"div",
			{ class: "top" },
			h("span", {}, fullName(i)),
			h(
				"span",
				{ class: i.pieces ? "" : "bad" },
				i.pieces ? tr("{0} left", i.pieces) : tr("Sold out"),
			),
		),
		i.code && line(tr("Code {0}", i.code), "soft"),
		i.free < i.pieces && line(tr("{0} in open orders", i.pieces - i.free), "soft"),
		priceLine(i),
		i.no_cost > 0 && line(tr("The cost is not written yet."), "bad"),
		i.again !== null && i.price !== null && againLine(i),
		h(
			"div",
			{ class: "actions" },
			button(tr("Open"), () => itemDialog(i.id)),
			i.no_cost > 0 &&
				button(
					tr("Write what it cost"),
					() => costDialog(i, i.batches[0]),
					"main",
				),
		),
	);
}

function priceLine(i) {
	if (i.price === null)
		return line(
			tr(
				"Prices are in baht now. Tap Open and write the price. It was {0}.",
				ks(i.old_price),
			),
			"bad",
		);
	if (!i.pieces || i.no_cost) return line(tr("Selling at {0}", baht(i.price)));
	return line(
		tr(
			"Selling at {0}, cost {1}",
			baht(i.price),
			costText({ kyat: i.value, baht: i.value_thb }, i.pieces),
		),
	);
}

/** What the same piece would cost at today's rate. */
function againLine(i) {
	if (i.again > i.price)
		return line(
			tr("Buying again today: {0}. Your price is too low.", baht(i.again)),
			"bad",
		);
	return line(tr("Buying again today: {0}", baht(i.again)), "soft");
}
