# Code review: «تأجير» (Tageer)

Reviewed at commit `053a475`; line numbers refer to that commit. Every file was read end to end.
"Reproduced" means the defect was triggered against the unmodified code (Chromium, or a running copy of the API). "By reading" means it was not executed.

Severity: **critical** = records lost or exposed, or the product unusable · **high** = a legal document or amount is wrong, or a main path is broken · **medium** = misleads the user or fails in a plausible case · **low** = narrow or cosmetic, but visible.

## Status after this branch

The findings below describe the code **before** the fixes. All critical and high findings, and all medium and low findings except those listed here, are fixed on this branch.

| ID | Status |
|---|---|
| C1 | The app works again, on the device only. `config.js` is empty because no working API address exists. A **shared** register needs a host, which is the owner's decision. |
| C6, H13, H14, M20 | Fixed. C6 was tested with a damaged file, H13 with a real upload after the API returned. The failure paths of H14 and M20 were not triggered in a test. |
| H11 | New references no longer collide. Old device contracts numbered `TGR-YYYY-000001` stay on their device and are not uploaded, because their number may belong to someone else's contract. |
| H17 | The limiter now has a cap that forged headers cannot avoid, and new installs get a longer code. An existing 6-digit code is kept and must be changed by the owner. |
| M16 | Contracts now store the fee at issue. Contracts made on a device before this branch have no stored fee, so they show the current one. |
| M25 | **Not fixed.** The installer now says so; the remedy depends on the server. |
| M26 | Browser behaviour, cannot be prevented. Export and restore of local records was added. |

## Critical

| ID | Where | What goes wrong | Evidence |
|---|---|---|---|
| C1 | `config.js`; `local-api.js` `window.fetch`; `app.js` `boot()` | The configured tunnel no longer exists (DNS answers NXDOMAIN). A device with no saved token gets the access-code screen, and login cannot succeed, so **nobody can document a contract**. A device with a token sees an empty app and every save is refused. The local fallback promised in the file header was never written. | Reproduced |
| C2 | `tageer-api.mjs` `auth()` | A share link given to one tenant contains a token that is also accepted as a full login. Sent as `Authorization: Bearer`, it returned **every contract in the register, national IDs included**, and it can write. The scope of the token is never checked. | Reproduced |
| C3 | `app.js` `docHTML()` (`partyRows`, `propertyRows`, `rooms`, `paymentDay`); `fmt()` in `payments/notices/terminations/admin.js`; `app.js:651` | Names, addresses, building, floor, unit, rooms and dates reach `innerHTML` unescaped. `<img onerror>` typed as a landlord name ran as script when the contract opened. Through the shared register or a share page it runs on other people's devices and can take their saved token. | Reproduced |
| C4 | `tageer-api.mjs` request handler | `new URL(req.url)` sits outside the `try`. One unauthenticated `GET //` **terminates the API process**, and nothing restarts it. | Reproduced |
| C5 | `tageer-api.mjs` storage selection | *Any* SQLite error at start (damaged, locked, full disk) silently opens a new empty JSON register: contracts vanish and numbering restarts at 000001. Upgrading Node 20 → 22 does the same in the other direction, because the JSON file is never migrated. | Reproduced (both) |
| C6 | `tageer-api.mjs` JSON `load()` | A truncated or damaged `contracts.json` is read as "empty", and the next save overwrites it: all records gone. JSON is the normal store on Node 20, which the installer accepts. | By reading |

## High

| ID | Where | What goes wrong | Evidence |
|---|---|---|---|
| H1 | `app.js` `monthsBetween()` | 1 January to 31 December 2026 is written in the contract as «أحد عشر شهرًا» (eleven months). 1–31 January is «غير محددة». Days are ignored completely. | Reproduced |
| H2 | `app.js` `collectForm()`; `docHTML()` | A rent typed `5,000` or `٥٠٠٠` shows correctly in the side panel for the comma form, but the issued contract says **«NaN ج.م (فقط صفر جنيه مصري لا غير)»**. A deposit typed that way produces **«لم يُتفق على مبلغ تأمين»**, a false statement that no deposit exists. | Reproduced |
| H3 | `app.js:952` | The form sends `furnished: true`; the document tests for `'yes'`. Every furnished unit is documented as «غير مؤثث». | Reproduced |
| H4 | `local-api.js` `local()` POST | No validation on the device: a completely empty form is issued a reference number and a contract. | Reproduced |
| H5 | `payments.js` `schedule()`; `overdueOf()` in `notices/terminations/admin.js` | The contract says a quarterly instalment is 3 × monthly rent (15,000), but the payment schedule shows 5,000. Every non-monthly contract is under-billed. | Reproduced |
| H6 | same functions | `due <= endDate` adds an instalment when the end date is the same day as the start, which is the form's **default**: a 12-month contract shows 13 instalments. The last cycle is also billed in full when fewer months remain. | Reproduced |
| H7 | `notices.js`, `terminations.js`, `admin.js` `overdueOf()` | Recorded payments are never read. A tenant who paid everything is still sent a formal demand for all rent since day one, and the handover settlement deducts already-paid rent from the deposit. | By reading |
| H8 | `payments.js`, `overdueOf()` | The contract's latest payment day («أقصى يوم للسداد») is ignored, so an instalment is «متأخرة», and demanded, before it is late under the contract. | By reading |
| H9 | `app.js:643` with `market.js` periods | A yearly or quarterly listing price is copied into the **monthly** rent field: 250,000 a year becomes 250,000 a month. | By reading |
| H10 | `app.js:639` | The first 80 characters of the listing *description* are used as the property **address** in the contract. | By reading |
| H11 | `local-api.js` | Every device numbers from `TGR-YYYY-000001`, and so does the server. Two different contracts carry the same "unique" reference. | By reading; same number seen on fresh devices |
| H12 | `local-api.js` `write()` and every module | Storage errors are swallowed. With storage full or blocked, the user is told «تم إنشاء العقد» and the contract was never saved. | By reading |
| H13 | `local-api.js` | Contracts made on the device disappear from the register as soon as an API address is set, with no way to move them across. | By reading |
| H14 | `payments.js:138`, `notices.js:150`, `terminations.js:203` | A failed save to the server is ignored and success is announced. Other parties see the rent as unpaid. | By reading |
| H15 | `notices.js:139`, `terminations.js:196`; JSON `addNotice/addHandover` | Two notices issued in one visit print the **same serial**. In shared mode the printed serial is not the registered one. In the JSON store every serial is 0001 because the counter is overwritten. | Reproduced (notices, JSON store) |
| H16 | `terminations.js` `logHTML()` | The server returns `net`, but the log recomputes from fields the server does not send, so every shared settlement shows 0. | By reading |
| H17 | `tageer-api.mjs` `throttled()`, code generation | The limiter trusts a header the caller controls: 40 of 40 wrong guesses were accepted for checking. With a 6-digit code the register can be brute-forced. | Reproduced |
| H18 | `tageer-api.mjs` `validContract()`; `app.js` `showErrors()` | The form marks the national ID optional; the server refuses without it. The error list is an array the form cannot map, so no field is highlighted and the user cannot tell what is wrong. | By reading |
| H19 | `sw.js` `SHELL` | Nine scripts are missing from the offline list, `config.js` and `local-api.js` among them. After a first visit the installed app does not work offline. | By reading; tested in the fix |
| H20 | `sw.js` navigate branch | Any page opened on the site, including a 404 or `README.txt`, is saved as `index.html`. The next offline start shows that page instead of the app. | By reading |
| H21 | `app.css` `.panel .table-scroll` | Below 680 px, tables inside panels are hidden, but only two screens have a card alternative. **On a phone the payment schedule, notice log, handover log, broker leads and data checks are invisible**, so rent cannot be recorded. | Reproduced |
| H22 | `print.css`, `notices.js`, `terminations.js` | Printing a notice also prints the form and the log of notices to *other* tenants. The offline warning bar prints on contracts too. | Reproduced (notice) |
| H23 | `install-tageer-api.sh` | `pkill -f "$APP_DIR/api.mjs"` never matches (the process is `node api.mjs`). The old version keeps the port, answers the health check, and the script reports success: **updates never take effect**. | By reading |

## Medium

| ID | Where | What goes wrong |
|---|---|---|
| M1 | `local-api.js` `?api=` | When no address is configured, a crafted link (`?api=https://…`) silently sends the access code and new contracts to someone else's server. |
| M2 | `local-api.js` `remote()` | The abort signal is dropped, so the 8-second limit does nothing. A stalled server leaves «جارٍ إنشاء العقد…» forever, and a retry can create a duplicate contract. |
| M3 | all modules' `fetch('/api/contracts')` | An expired session or server error is shown as «لا توجد عقود بعد», which reads as lost records. |
| M4 | `app.css` `.kv` | The marketplace style `.kv { display:flex }` also hits the contract's tables: labels wrap onto two lines and values lose their column. (Reproduced.) |
| M5 | `app.css` `.btn` | `display:inline-flex` defeats the `hidden` attribute: the share button shows in local mode and does nothing. (Reproduced.) |
| M6 | `app.css` `.doc-ref b` | The notice and handover date is forced left-to-right and prints as «ديسمبر 2026 22». (Reproduced.) |
| M7 | `toLocaleString('ar-EG')` in notices, handovers, payments | Mixed digit sets in one legal document: «٦٠٬٠٠٠ ج.م يمثل 12 دفعة». (Reproduced.) |
| M8 | `tafqeet.js`, `durationText()` | The value in words is always numerically right, but the grammar is not: «خمسة جنيه», «مئتان ألف», «مئة وثلاثة ألف», «خمسة قرشًا», «ثلاثة سنوات». (Reproduced.) |
| M9 | `notices.js:126`, `terminations.js:166` | The app says the other party sees notices and handovers through the contract link. They cannot. A landlord could believe a tenant was notified. |
| M10 | `payments.js:109` | The payment date is looked up with the wrong key and is always blank. (Reproduced.) |
| M11 | `payments.js` | A mistaken «تسجيل سداد» cannot be undone, which matters now that notices depend on it. |
| M12 | `addMonths()` chained | Contracts starting on the 29th–31st drift: 31 Jan, 28 Feb, 28 Mar… |
| M13 | `tageer-api.mjs` | Changing the access code does not end existing 30-day sessions, contrary to the login screen's note. |
| M14 | `tageer-api.mjs` storage | No backups. The data directory and files are readable by other accounts on the server. The contract and its parties are written in separate steps. |
| M15 | `tageer-api.mjs` `readBody()` | An oversized request is cut off without an answer, so the app reports "no connection". (Reproduced.) Dates, types and lengths are not checked. |
| M16 | `decorate()` both sides | Reprinting an old contract shows today's fee table, not the fee at issue. |
| M17 | `docHTML()` dates | The contract date uses the viewer's time zone and the server uses UTC, so the date and weekday can differ between readers or be a day off after midnight in Cairo. |
| M18 | `market.js` `SEED` | Demo listings carry plausible real Egyptian mobile numbers, offered to users to call and pre-filled into contracts as the landlord's phone. |
| M19 | `market.js` visit form | «تم إرسال طلب المعاينة… المعلن هيتواصل معاك»: nothing is sent; the request stays on the visitor's device. |
| M20 | `sw.js` install | A failed download is ignored and the old, working cache is then deleted. It also deletes caches of any other app on the same domain. |
| M21 | `app.js` session expiry | Logging in again after a timeout redraws the page and wipes a half-filled contract. |
| M22 | `app.css` last line | «خروج» is permanently hidden although login now exists: on a shared computer the 30-day session cannot be ended. |
| M23 | `verification.js` `findConflicts()` | Two flats in the same building are reported as a conflict on the same unit. |
| M24 | `specialTerms` | Line breaks are lost: numbered special conditions merge into one paragraph. |
| M25 | `install-tageer-api.sh` | The API does not come back after a server reboot. |
| M26 | browser storage | Safari may delete the storage of a site that is not installed after about a week without a visit. There was no export of local records. |

## Low

| ID | Where | What goes wrong |
|---|---|---|
| L1 | gate link to the guide | «دليل الاستخدام» on the login screen does nothing: the page stays hidden. |
| L2 | public `/api/health` | Discloses the number of contracts, and loads the whole register on each unauthenticated call. |
| L3 | share route | Answers 404 or 403 depending on whether the reference exists. |
| L4 | `terminations.js` amounts | Piastres are rejected in the settlement form. |
| L5 | contract text | Two language errors: «ويُتفق الطرفان», «أدخلاها الطرفان». |
| L6 | `README.txt`, `guide.js` | Describe behaviour the app no longer has. |
| L7 | `brokers.js`, `admin.js` | Annual and monthly rent are divided by the payment cycle; a quarterly contract shows a third of the real commission. |

## Checked and found sound

- **Guessing or incrementing a reference** does not open a contract: without a token the answer is 401, and a share token for another reference is 403. The exposure is C2, not the numbering.
- **Path traversal**: references are matched against a strict pattern and are never used as file names.
- **CORS**: only listed origins are allowed, and no cookies are used.
- **Body size** is limited to 64 KB (but see M15). **Token signatures** are HMAC-SHA256 with constant-time comparison.
- **SQLite writes** are crash-safe, and the JSON store writes to a temporary file then renames. Node handles these synchronously, so concurrent requests do not overwrite each other; the JSON counter bug (H15) is a logic error.
- **New deploys do reach installed apps**: scripts and styles are network-first. The delay is at most GitHub Pages' 10-minute cache. The stale risk is H20, not the cache name.
- **Numeric amount and tafqeet** round identically, and the contract itself uses one digit set throughout.
- **Listing text, listing images, register search and visit requests** are escaped.
