# Local Store

**[Download for Android](https://github.com/jiraiya-hh/local-store/releases/latest/download/local-store.apk)** · **[အသုံးပြုနည်း](https://jiraiya-hh.github.io/local-store/)**

Stock, orders and payment for a small shop. One device holds the database: an Android phone
or tablet (the APK), or a laptop (the program itself). Other phones join by scanning a QR
picture and use their browser. No internet needed.

Works now: stock in (baht or kyat, for one piece or the whole batch, each purchase with its own rate), orders, payment with
change and an agreed price, in kyat or baht, deliveries paid at the order, returns, stock from Excel or CSV
(see `examples/stock-example.xlsx`), an optional short code for each item, pieces lost or damaged, and what buying again would cost
at today's rate. The oldest pieces are counted as sold first. Backups are encrypted with
the owner's password (Argon2id, XChaCha20-Poly1305) and saved by the order phone or to a file; the
last 14 days also stay on the device.
Selling prices and delivery fees are in baht; stock is bought in kyat or baht, and the rate of each day
turns one into the other. A customer may still pay in kyat.
**Money** takes shop expenses and pieces that were damaged or lost. What the owner takes, in cash or clothes, is shown after the gain. It shows gain or loss and ROI for any dates, in baht and kyat, with shop expenses.

An item nobody had entered yet can be added and sold in one go, also on an order phone. Its cost is
written later on the main device; until then the report says that the gain is too high.
**Rate** has a calculator for baht and kyat, and compares today's rate with the last one, as in
[baht-kyat](https://github.com/jiraiya-hh/baht-kyat).

The Android app looks for a new version on GitHub (twice a day, when there is internet) and asks whether to update;
nothing about the shop is sent. Android checks the signature and asks before it installs. For a release, the tag must be
`v` and the version, with `local-store.apk` attached.

Every device can switch between English and Burmese: Set-up on the main device, at the top on an order phone.
At first it follows the language of the device. All Burmese words are in `web/words.js`; to correct one,
change only its right side. The few Android notification texts are in `android/res/values-my/texts.xml`.

**[Manual in Burmese / အသုံးပြုနည်း](https://jiraiya-hh.github.io/local-store/)**: a mind map, and short steps with pictures for each topic. It is a
plain web page without any outside parts, in `docs/`; GitHub Pages shows it after every push. After a change of the screens, take the pictures again.

    node tests/manual-pictures.mjs            # new pictures from the real app, with made-up goods
    node tests/manual-check.mjs               # every button named in the manual is in the app
    android/build.sh                          # out/local-store.apk, open-source tools only
    cargo run -- --folder ~/local-store-data  # on a laptop: http://localhost:8090/main
    cargo test
    cargo build && node tests/shop.mjs        # orders in a real browser (needs Chromium)
    node tests/dialogs.mjs                    # corrections, removals, copies (after shop.mjs: same ports)
    node tests/words.mjs                      # finds texts without Burmese

The code follows the spirit of the Linux kernel style: tabs of 8, lines up to 100, short functions that
do one thing, little nesting, comments that say why, and no error that is dropped in silence. Before a commit:
`cargo fmt`, `cargo clippy --all-targets` without warnings, `npx prettier@3 --write web/*.js docs/map.js tests/*.mjs`.

Tools are in `~/.local/share/android-open-tools`. The signing key and its password are in
`~/.local/share/local-store-key` and exist only there: copy that folder to a safe disk. Without
them no update can be installed over the app; people would have to remove it and bring back a backup.

## Licence

MIT, see [LICENSE](LICENSE). Free to use, change and share. The parts it is built from: [THIRD-PARTY.txt](THIRD-PARTY.txt).

Made by [Hein Htet Linn Nyan](https://www.linkedin.com/in/hein-htet-linn-nyan).
