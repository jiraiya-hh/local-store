// Backups: the password, saving, and bringing one back.

const passwordField = (name) =>
	field(name, { maxLength: 100, autocapitalize: "off", spellcheck: false });

/** Asks for a new backup password; `then` goes on with what needed it. */
function passwordDialog(then) {
	const word = passwordField(tr("At least 8 letters or numbers"));
	dialog(tr("Backup password"), (close) => [
		line(
			tr(
				"Every backup is locked with this password, so a lost phone or a seller cannot read your costs.",
			),
		),
		line(
			tr(
				"Write it on paper and keep it at home. Without it nobody can open a backup, not even the maker of this app.",
			),
			"bad",
		),
		row(word),
		button(
			tr("Use this password"),
			async (b) => {
				if (!(await change(b, "backup/password", { password: word.value })))
					return;
				close();
				if (then) then();
				else
					toast(
						tr(
							"Password saved. It counts for new backups; older files keep the old one.",
						),
					);
			},
			"main",
		),
	]);
}

async function saveBackup() {
	if (!all) return;
	if (!all.backup.ready) {
		passwordDialog(saveBackup);
		return;
	}
	// In the Android app, Android asks where to put the file and backupDone() follows.
	if (window.LocalStoreApp) {
		window.LocalStoreApp.saveBackup();
		return;
	}
	$("save").disabled = true;
	try {
		const answer = await fetch("/api/backup", { signal: AbortSignal.timeout(60000) });
		if (!answer.ok) throw new Error(said((await answer.json()).error));
		saveFile(await answer.blob(), nameOf(answer));
		await api("backup/saved", {});
		window.backupDone("");
	} catch (e) {
		window.backupDone(e.message);
	} finally {
		$("save").disabled = false;
	}
}

/** Called when the file is written; `problem` is empty when all went well. */
window.backupDone = (problem) => {
	toast(
		problem
			? tr("The backup was not saved: {0}", said(problem))
			: tr("Backup saved. Keep it somewhere other than this device."),
	);
	refresh();
};

/** Says what is in the backup before it replaces anything. */
function restoreDialog(found) {
	dialog(tr("Bring this back?"), (close) => [
		line(
			tr("State of {0}", found.until ? clock(found.until) : tr("an unknown day")),
			"sum",
		),
		line(
			tr(
				"{0} items, {1} pieces in stock, {2} paid sales",
				found.items,
				found.pieces.toLocaleString("en-US"),
				found.sales,
			),
		),
		line(
			tr(
				"Everything on this device is replaced. What is here now stays as a copy, so you can go back.",
			),
		),
		button(
			tr("Replace everything here"),
			async (b) => {
				if (!(await change(b, "restore", {}))) return;
				close();
				stockShown = shown = "";
				toast(
					tr(
						"The backup is back. Order phones may need to scan the picture again.",
					),
				);
				refresh();
			},
			"danger",
		),
	]);
}

/** A file from elsewhere, or one of the copies on this device. */
async function restoreChoice() {
	let names = [],
		problem = "";
	try {
		names = await api("copies");
	} catch (e) {
		problem = e.message;
	}
	dialog(tr("Bring back a backup"), (close) => [
		line(tr("From a backup file, for example after a lost or broken device:")),
		button(
			tr("Choose the file"),
			() => {
				close();
				$("backupfile").click();
			},
			"main",
		),
		h(
			"p",
			{ style: "margin-top:24px" },
			names.length ? tr("Or a copy on this device, after a mistake:") : "",
		),
		problem && line(problem, "bad"),
		...names.map((name) => copyButton(name, close)),
	]);
}

function copyButton(name, close) {
	const text = name.endsWith("before restoring")
		? tr("{0}, before bringing back", name.slice(0, 16))
		: name;
	const el = button(text, async (b) => {
		const found = await change(b, "restore/copy", { name });
		if (!found) return;
		close();
		restoreDialog(found);
	});
	el.style.cssText = "display:block;width:100%;margin-bottom:8px";
	return el;
}

async function readBackup() {
	const file = $("backupfile").files[0],
		bytes = file && (await file.arrayBuffer());
	$("backupfile").value = "";
	if (!bytes) return;
	const word = passwordField(tr("Password"));
	dialog(tr("Password of this backup"), (close) => [
		row(word),
		button(
			tr("Open the backup"),
			async (b) => {
				const found = await change(
					b,
					"restore/file",
					new Blob([JSON.stringify(word.value) + "\n", bytes]),
				);
				if (!found) return;
				close();
				restoreDialog(found);
			},
			"main",
		),
	]);
}
