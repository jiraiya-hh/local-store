// The map opens its branches, draws its lines and shows the steps of one topic at a time.
// Without this script the page still shows every topic, one below the other.
const map = document.getElementById("map"),
	svg = map.querySelector("svg"),
	root = document.getElementById("root");
const branches = [...map.querySelectorAll(".branch")],
	links = [...map.querySelectorAll(".branch a")];
const topics = [...document.querySelectorAll("article")];
const wide = matchMedia("(min-width: 860px)");

function drawLines() {
	const zero = map.getBoundingClientRect();
	const box = (el) => {
		const r = el.getBoundingClientRect();
		return {
			left: r.left - zero.left,
			right: r.right - zero.left,
			x: r.left - zero.left + r.width / 2,
			y: r.top - zero.top + r.height / 2,
			bottom: r.bottom - zero.top,
		};
	};
	const lines = [];
	const line = (d, el) =>
		lines.push(
			`<path d="${d}" stroke="${getComputedStyle(el).getPropertyValue("--c")}"/>`,
		);
	const middle = box(root);
	for (const branch of branches) {
		const button = branch.querySelector("button"),
			b = box(button),
			left = b.x < middle.x;
		if (wide.matches) {
			const end = left ? b.right : b.left,
				half = (middle.x + end) / 2;
			line(
				`M${middle.x} ${middle.y}C${half} ${middle.y} ${half} ${b.y} ${end} ${b.y}`,
				branch,
			);
		} else line(`M24 ${b.y - 16}Q24 ${b.y} 40 ${b.y}H${b.left}`, branch);
		for (const a of branch.querySelectorAll("a")) {
			if (!a.offsetParent) continue;
			const l = box(a);
			if (wide.matches) {
				const from = left ? b.left : b.right,
					to = left ? l.right : l.left,
					half = (from + to) / 2;
				line(
					`M${from} ${b.y}C${half} ${b.y} ${half} ${l.y} ${to} ${l.y}`,
					branch,
				);
			} else
				line(
					`M${b.left + 20} ${b.bottom}V${l.y - 12}Q${b.left + 20} ${l.y} ${b.left + 32} ${l.y}H${l.left}`,
					branch,
				);
		}
	}
	// On a phone one trunk runs down to the last branch.
	if (!wide.matches)
		lines.unshift(
			`<path d="M24 ${middle.bottom}V${box(branches.at(-1).querySelector("button")).y - 16}" stroke="#2a1012"/>`,
		);
	svg.innerHTML = lines.join("");
}

const open = (branch, yes) => branch.querySelector("button").setAttribute("aria-expanded", yes);
for (const branch of branches) {
	open(branch, false);
	branch.querySelector("button").onclick = (e) => {
		if (wide.matches) {
			location.hash = branch.querySelector("a").hash;
			return;
		}
		open(branch, e.currentTarget.getAttribute("aria-expanded") === "false");
		drawLines();
	};
}

/** Shows the topic named in the address, so a link to one topic can be sent to somebody. */
function show() {
	const at = topics.findIndex((t) => "#" + t.id === location.hash);
	topics.forEach((t, n) => {
		t.hidden = n !== at;
	});
	document.getElementById("move").hidden = at < 0;
	links.forEach((a, n) => {
		if (n === at) a.setAttribute("aria-current", "true");
		else a.removeAttribute("aria-current");
	});
	if (at >= 0) {
		open(links[at].closest(".branch"), true);
		for (const [id, other, arrow] of [
			["before", topics[at - 1], "←"],
			["after", topics[at + 1], "→"],
		]) {
			const a = document.getElementById(id);
			if (other) {
				a.href = "#" + other.id;
				a.textContent = arrow;
				a.setAttribute("aria-label", other.querySelector("h2").textContent);
			} else {
				a.removeAttribute("href");
				a.textContent = "";
			}
		}
	}
	drawLines();
	if (at >= 0) {
		topics[at].scrollIntoView();
		topics[at].querySelector("h2").focus({ preventScroll: true });
	}
}
addEventListener("hashchange", () => {
	// Another part of the page: the open topic stays, only its buttons go.
	if (topics.some((t) => "#" + t.id === location.hash)) show();
	else document.getElementById("move").hidden = true;
});
addEventListener("resize", drawLines);
document.fonts?.ready.then(drawLines);
show();
