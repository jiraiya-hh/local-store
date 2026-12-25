"""Collects the licence texts of everything that is packed into the app: THIRD-PARTY.txt."""
import glob, json, os, subprocess, sys

tools = sys.argv[1]
target = "aarch64-unknown-linux-musl"
packages = json.loads(subprocess.check_output(["cargo", "metadata", "--format-version", "1", "--locked", "--filter-platform", target]))["packages"]
tree = subprocess.check_output(["cargo", "tree", "--locked", "--target", target, "-e", "normal", "--prefix", "none", "--format", "{p}"], text=True)
used = {tuple(line.split()[:2]) for line in tree.splitlines() if line}
texts, missing = {}, []
for p in sorted(packages, key=lambda p: p["name"]):
	if (p["name"], "v" + p["version"]) not in used or p["name"] == "local-store":
		continue
	folder = os.path.dirname(p["manifest_path"])
	files = sorted(f for f in glob.glob(folder + "/*") if os.path.isfile(f) and os.path.basename(f).upper().startswith(("LICENSE", "LICENCE", "COPYING", "COPYRIGHT", "NOTICE", "UNLICENSE")))
	title = f"{p['name']} {p['version']} ({p['license']})"
	if not files:
		missing.append(f"{title}  {p['repository'] or ''}")
	for f in files:
		texts.setdefault(open(f, encoding="utf-8", errors="replace").read().strip(), []).append(title)
texts.setdefault(open(tools + "/zig/ziglang/lib/libc/musl/COPYRIGHT", encoding="utf-8").read().strip(), []).append("musl, the C library (MIT)")
for f in sorted(glob.glob(tools + "/rustup/toolchains/*/share/doc/rust/licenses/*")):
	if os.path.basename(f) in ("MIT.txt", "Apache-2.0.txt"):
		texts.setdefault(open(f, encoding="utf-8").read().strip(), []).append("The Rust standard library (MIT OR Apache-2.0), the Rust project developers")
with open("THIRD-PARTY.txt", "w", encoding="utf-8") as out:
	out.write("Local Store contains these open-source parts. SQLite, also inside, is in the public domain.\n")
	if missing:
		out.write("\nThese parts name their licence but bring no text of their own; the texts are below:\n" + "".join(f"  {m}\n" for m in missing))
	for text, names in texts.items():
		out.write("\n" + "=" * 78 + "\n" + "\n".join(dict.fromkeys(names)) + "\n" + "-" * 78 + "\n" + text + "\n")
print(len(used) - 1, "parts,", len(texts), "texts, without a text of their own:", missing)
