// What every part of the main screen uses: asking the program, short messages, dialogs, fields.
const line = (text, kind = "") => h("p", { class: kind }, text);
const rateText = (milli) => (milli / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 });
const baht = (cents) => amount("THB", Math.round(cents));

/** A field inside its label. */
const field = (name, props) => {
	const input = h("input", { autocomplete: "off", ...props });
	h("label", {}, name, input);
	return input;
};
/** A choice between a few values, inside its label. */
const choice = (name, values, chosen) => {
	const select = h(
		"select",
		{},
		Object.entries(values).map(([value, text]) => h("option", { value }, text)),
	);
	if (chosen) select.value = chosen;
	h("label", {}, name, select);
	return select;
};
const moneyChoice = (name, chosen) => choice(name, { MMK: tr("Kyat"), THB: tr("Baht") }, chosen);
/** Changes the label of a field, or hides both. */
const relabel = (input, text) => {
	input.parentElement.firstChild.textContent = text;
};
const hide = (input, hidden) => {
	input.parentElement.hidden = hidden;
};

async function api(path, body) {
	const file = body instanceof Blob;
	const options = {
		signal: AbortSignal.timeout(
			file || path.startsWith("backup") || path.startsWith("restore")
				? 60000
				: 8000,
		),
	};
	if (file)
		Object.assign(options, {
			method: "POST",
			headers: { "Content-Type": "application/octet-stream" },
			body,
		});
	else if (body)
		Object.assign(options, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
	const answer = await fetch("/api/" + path, options).catch(() => {
		throw new Error(tr("The store program does not answer. Please try again."));
	});
	const data = await answer.json().catch(() => ({ error: tr("Please check the numbers.") }));
	if (!answer.ok) throw new Error(said(data.error));
	return data;
}

let toastTimer;

function toast(text) {
	const box = $("toast") || h("div", { id: "toast", role: "alert" });
	// An open dialog covers the page, so the message goes inside it.
	([...document.querySelectorAll("dialog[open]")].pop() || document.body).append(box);
	box.textContent = text;
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => box.remove(), 5000);
}

/** Sends a change; one tap is one change. Returns the answer, or null after saying what went wrong. */
async function change(button, path, body) {
	button.disabled = true;
	try {
		const answer = await api(path, body);
		await refresh();
		return answer;
	} catch (e) {
		toast(e.message);
		return null;
	} finally {
		button.disabled = false;
	}
}

/** Opens a dialog; `build(close)` returns its contents, where `false` stands for nothing. */
function dialog(title, build, end = tr("Close")) {
	const close = () => box.close();
	const last = h("p", { style: "margin-top:24px" }, button(end, close));
	const box = h("dialog", { onclose: () => box.remove() });
	box.append(h("div", {}, h("h2", {}, title), build(close), last));
	document.body.append(box);
	box.showModal();
	// The first button may be far down; reading starts at the top.
	box.scrollTop = 0;
}
