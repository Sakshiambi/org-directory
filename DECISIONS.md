# DECISIONS

Short notes for each significant decision: what was chosen, what was rejected, and why.

## Assumptions (the brief was ambiguous here)

- **API shape.** `GET api/organisations?page=N&pageSize≤25` returns `{ data, page, pageSize, total }`. `POST api/organisations` returns the created record, or `409` for a duplicate name.
- **The 5 req/min limit and the ~15% failures apply to the list call only.** The brief mentions both in the context of listing. Create is not limited. If it ever returns 429, the form shows a specific "service is busy" message and keeps the user's input.
- **Dataset size.** The API note says 137 total, so the fixture has exactly 137 records, not "roughly 140".
- **"See R3 below".** R3 is not defined anywhere in the brief. I read it as "test what is risky, no coverage target". There are unit tests for the normaliser, rate limiter, store, URL/query logic and the create form (33 tests, `npm run test:ci`).
- **Search runs on the client.** The API has no search parameter, so search, filter and sort run over the records loaded so far.

## Conflict 1: "one page, no pagination" vs. 25 per request and 5 requests a minute

**Chosen: one scrolling page, filled progressively in the background, paced to the rate limit.**

- 137 ÷ 25 = 6 requests, and only 5 fit in a minute. Pages 1–5 (125 rows) arrive within a few seconds. Page 6 (the last 12) goes out when the oldest request leaves the 60-second window. A client-side sliding-window limiter mirrors the API, so we never spend a request we know will get a 429. If the server still sends a 429, we honour `Retry-After`, and it does not count as a failure.
- Rows appear as soon as page 1 arrives. A notice shows "Loaded 100 of 137", a live countdown to the next batch, and a line saying search, filters and sorting apply only to what has loaded so far.
- Each page is retried once automatically, because failures are common. After that:
  - If page 1 failed, the full **error** state shows a retry button.
  - If a later page failed, the rows already loaded stay, and a warning says "N organisations couldn't be loaded" with a "Load the rest" button that resumes from the missing page.
- The store is a root singleton, so going to the form and back does not spend more of the budget.

**What we gave up**
- The complete list is not available immediately. The last 12 rows can take up to about a minute on first load. While loading, sort and search work on partial data. This is labelled, never silent.
- A retry costs budget, so a bad run can push the last page to roughly two minutes.

**Rejected**
- *Pagination or "load more"*: this is exactly what ops said they hate.
- *Infinite scroll*: still hides data, breaks Ctrl+F, and sorting only covers what you have scrolled past.
- *Firing all 6 requests at once*: the 6th is guaranteed a 429, and failures burn the budget even faster.
- *localStorage cache across reloads*: risks showing stale statuses, which is the main thing ops check. A short-lived sessionStorage cache is on the "two more days" list.
- **The real fix is outside the front end.** Ask the API team for a larger page size or an exemption for this screen. With 137 records, one request should do.

## Conflict 2: "coloured dot only" vs. "never convey information by colour alone"

**Chosen: keep the dot, always add a short visible text label next to it.** Accessibility is a standard, and the designer's request is a preference. WCAG 1.4.1 is not negotiable.

- The designer's goal (a clean table) is respected: small dot, single word, small text, no pill background or border.
- The dot is `aria-hidden`, so screen readers just read "Active".
- **Unknown** status also changes shape: a hollow ring and italic text. It stays distinguishable in greyscale and for colour-blind users. If the stored value was unrecognised, it is shown, e.g. *Unknown ("actve")*.

**Rejected**
- *Dot + tooltip/`title`*: hover only. It doesn't work on touch or keyboard, and colour-blind sighted users still can't read the dot at a glance.
- *Dot + `aria-label` only*: fixes screen readers but not colour-blind sighted users, so it still fails 1.4.1.
- *Shapes per status without text*: needs a legend and is still decoding work for ops.

## Data handling (the fixture is loaded raw and cleaned at runtime)

One pure function, `normaliseOrganisations()` in `src/app/organisations/normalise.ts`, is the only place raw data is interpreted. The rule: **apply a fix only if it is lossless. Otherwise set the value to null or `unknown` and flag the record.** Records are never dropped, because ops need to see broken rows to fix them. The "Data quality" column lists each record's issues.

| Quirk | Handling |
|---|---|
| Duplicate `id` (42 twice) | Both kept. The `@for` track key is `id#occurrence`, never `id`. Both rows flagged, and the ID is shown under the name so they can be told apart. |
| `name` is `""`, `null` or whitespace | Shown as *Unnamed organisation* (muted). Sorted last in both directions. Flagged. |
| Names that collide case-insensitively | Flagged as "duplicate name", using the same rule the create form enforces. |
| `status` is `ACTIVE`, `Active` or ` active ` | Trimmed and lower-cased to `active`. This is lossless. |
| `status` is `actve` or `suspnded` | **Not** auto-corrected. Shown as *Unknown ("actve")* and flagged. Guessing "active" for what might be a suspended account is worse than saying "unknown". The status filter has an "Unknown" option so ops can find these rows. |
| `status` is `null` | *Unknown*, flagged. |
| `memberCount` is `"12"` | Parsed to 12 (digits only, lossless). |
| `memberCount` is `-1`, `12.5` or `"n/a"` | Becomes `null` (*Not recorded*), flagged as invalid. |
| `memberCount` is `null` | *Not recorded*, not flagged (the field is optional). |
| Missing `owner` or email | *No owner*, flagged. |
| `not-an-email` | Raw value shown with a wavy underline, flagged. Same regex as the form validator. |
| `createdAt` as epoch ms | Accepted. |
| `createdAt` is `"not a date"` or `03/04/2024` | Rejected rather than guessed (only ISO 8601 strings and numbers are accepted). Shown as *No valid date*, sorted last, flagged. |
| Arabic name + emoji | `dir="auto"` isolates RTL text. Search normalises (NFKD, strips marks, lower-cases), so "cafe" finds "Café". |
| Very long name | Wraps (`overflow-wrap: anywhere`) inside a max column width. It is never truncated, so nothing is hidden. |

**Messiest thing:** `status`. It mixes casing noise (safe to fix), typos (unsafe to fix) and nulls. It also drives both the filter and the colour, so a wrong guess would mislead twice.

## Architecture

- **The URL is the single source of truth for view state** (`q`, `status`, `sort`, `dir`). Invalid values fall back to defaults, and defaults are left out of the URL. Search is debounced by 300 ms and uses `replaceUrl`, so typing doesn't flood browser history.
- **Hash routing** (`#/?q=globex`): the app runs on any static host without rewrite rules, and filtered views are still shareable links. The cost is less pretty URLs.
- **Mock API as an HTTP interceptor**: the app code uses real `HttpClient` calls. Removing one interceptor switches to a real backend, with no fake service to unwind.
- **Signals for all view state**, with `computed` for filtering and sorting. RxJS is used only where it fits better: HTTP calls and the search debounce. Zoneless (the Angular 22 default) and `OnPush` throughout.
- **Translations**: a small custom service plus a pure `t` pipe. It loads `public/i18n/en.json` before bootstrap and supports `{param}` placeholders and `Intl.PluralRules` plurals. Rejected: `@angular/localize`, which needs a build per locale and is heavy for this scope, and ngx-translate, an extra dependency for about 40 lines of code. The trade-off: switching language at runtime would need an impure pipe or a reload.
- **Design tokens**: `src/styles/tokens.css` is the only file with raw colours or sizes. The hover and tint variants are derived from `--color-brand` with `color-mix`, so changing one line rebrands the app.
- **Guard script**: `npm run check:hardcoded` fails the build (locally and in CI) on raw colours or sizes outside the tokens file, visible text in templates, literal `aria-label`/`title`/`placeholder`/`alt` attributes, and template translation keys missing from `en.json`.

## Create form

- **Errors show on blur, not on every keystroke.** Values update on each keystroke (the default `updateOn: 'change'`). A field's errors are copied into a signal when it loses focus, and for all fields on submit.
  - Rejected `updateOn: 'blur'`: Angular only flushes pending values on submit for `updateOn: 'submit'`, so pressing Enter in the last field submitted its old value. Browser testing caught this; a regression test now covers it.
- **The submit button is never disabled.** A disabled button explains nothing. Submitting an invalid form shows an error summary (`role="alert"`, focus moves to it). Each item in the summary is a button that focuses its field. Fields carry `aria-invalid` and `aria-describedby`.
- **Uniqueness** (trimmed, whitespace collapsed, case-insensitive) is checked against loaded names as you type. Not every page may have loaded yet, so the form says so, and the server checks again. A `409` becomes a field error and is remembered, so blurring the field again doesn't clear it.
- **Name** is validated on the trimmed value and saved trimmed. **Email** uses the same regex as the normaliser, so a value the form accepts is never flagged in the list. **Member count** must be an integer ≥ 0.
- Known gap: the browser reports junk like `"e"` in a number input as empty, so it passes as "not provided".

## AI tool declaration

- **Claude Code (Anthropic, model Claude Opus 5.5)** was used throughout, in an agentic session working from the assessment brief. It wrote:
  - the project scaffold commands
  - the fixture generator
  - the normaliser, mock API, rate limiter, store, components, styles and translation file
  - the unit tests, the guard script, the CI workflow and this document
- It also ran the app in headless Chrome to check the loading, error, empty, list, mobile and form states. That surfaced two bugs, both fixed in separate commits:
  - a blank page: `inject()` was called after an `await` in the app initializer
  - the `updateOn: 'blur'` submit bug described above
- The commit history shows the order the work happened in.
