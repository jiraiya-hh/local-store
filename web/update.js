// A new version of the app. Only the Android app can update itself; on a laptop nothing is shown.
const LATER = 24 * 3600 * 1000;
let updateProblem = "";

const updateState = () =>
	window.LocalStoreApp?.updateState && JSON.parse(window.LocalStoreApp.updateState());
/** After "Later" nobody is asked for a day, but only for this version. */
const isPutOff = (version) =>
	localStorage.getItem("later") === version &&
	Date.now() - Number(localStorage.getItem("laterat")) < LATER;

/** What the update does at the moment, in words. */
function updateText({ latest, looked, step, percent }) {
	if (step === "looking") return tr("Looking…");
	if (step === "loading") return tr("Loading the new version: {0}%", percent);
	if (latest) return tr("Version {0} is ready.", latest);
	return looked ? tr("This is the newest version.") : "";
}

function drawUpdate() {
	const state = updateState();
	$("update").hidden = !state;
	if (!state) return;
	const { version, latest, step, problem } = state,
		text = updateText(state);
	$("version").textContent = tr("This is version {0}.", version);
	$("updatestate").textContent = text;
	$("look").hidden = !!latest;
	$("updatenow").hidden = !latest;
	$("look").disabled = $("updatenow").disabled = !!step;
	$("newversion").hidden = step !== "loading";
	$("newversion").textContent = text;
	// Said once, not at every look at the state.
	if (problem && problem !== updateProblem) toast(said(problem));
	updateProblem = problem;
	askToUpdate(state);
}

/** Shows how far it is, also between two looks at the shop. */
async function followUpdate() {
	do {
		drawUpdate();
		await new Promise((r) => setTimeout(r, 300));
	} while (updateState().step);
	drawUpdate();
}

/** Asks whether to update. Any answer but "Update now" means later: Set-up still has the button. */
function updateDialog() {
	const { latest } = updateState();
	localStorage.setItem("later", latest);
	localStorage.setItem("laterat", Date.now());
	const update = (close) => {
		close();
		window.LocalStoreApp.update();
		followUpdate();
	};
	const build = (close) => [
		line(tr("Save a backup first. Your stock and sales stay on this device.")),
		line(
			tr(
				"It needs internet, about 5 MB. Then Android asks whether to install it. The shop stops for a moment; open the app again afterwards.",
			),
			"soft",
		),
		row(
			button(tr("Save a backup"), saveBackup),
			button(tr("Update now"), () => update(close), "main"),
		),
	];
	dialog(tr("Version {0} is ready. Update?", latest), build, tr("Later"));
}

/** Nobody is asked in the middle of something: no dialog is open and no field is in use. */
const isBusy = () =>
	document.hidden ||
	!!document.querySelector("dialog") ||
	document.activeElement.matches("input, select");

/** Asks by itself about a new version, once a day at most. */
function askToUpdate({ latest, step }) {
	if (latest && !step && !isPutOff(latest) && !isBusy()) updateDialog();
}

$("updatenow").onclick = updateDialog;
$("look").onclick = () => {
	window.LocalStoreApp.lookForUpdate();
	followUpdate();
};
