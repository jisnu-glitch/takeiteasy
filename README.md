# takeiteasy

A calm, phone-friendly call sheet for a film shoot. One editor can plan the day; everyone else can open a read-only shared link.

The app is plain HTML, CSS and JavaScript. There is no build step, backend or database.

## What it does

- Capture the movie/production title, shoot date, location and general call time.
- Add and delete scenes and cast members.
- See Scenes and Cast as two independent sections, each sorted chronologically. Untimed entries go last.
- Print or save the same two-section layout as a clean black-and-white sheet.
- Long call sheets automatically continue across multiple PDF pages when printed.
- Paste a scene list such as `12 | Kitchen argument | 9:30am` (pipes, tabs or commas).
- Share the whole sheet as a URL, with no server involved.
- Open shared links in read-only viewer mode.
- Print a clean black-and-white sheet.
- Use a warm coral, mint and navy visual system in the browser and in print.

## Files

```text
.
├── index.html
├── styles.css
├── assets/
│   └── takeiteasy-logo.png
├── core.js            # pure parsers, sorting, validation and hash encoding
├── app.js             # DOM, rendering, storage and events
├── tests/core.test.js
├── package.json
└── README.md
```

## Run locally

From this folder, either:

```sh
python -m http.server 4173
```

Then open <http://localhost:4173>.

Or, if `serve` is available:

```sh
npx serve .
```

Tests use Node's built-in test runner (Node 18+):

```sh
node --test
# or: npm test
```

## Deploy

Everything is static and paths are relative, so no build command or output directory rewrite is needed.

GitHub Pages: push the folder to a repository, then open **Settings → Pages**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`.

```sh
git init
git add .
git commit -m "Add call sheet"
git branch -M main
git remote add origin https://github.com/<user>/<repo>.git
git push -u origin main
```

Netlify:

```sh
npx netlify-cli login
npx netlify-cli deploy --prod --dir .
```

Vercel (choose “Other”, leave the build command empty, and set the output directory to `.`):

```sh
npx vercel login
npx vercel --prod
```

## How storage works

Every editor change is saved to `localStorage` under `callsheet.v1`. On load, saved data is sanitized and restored. If storage is unavailable, the app still works for the current visit.

Viewer mode never writes to `localStorage`. It renders only the state decoded from the URL.

## How sharing works

`Share link` serializes the whole state to JSON, UTF-8 encodes it, then base64url-encodes it into `#s=...`. The link is a snapshot of the sheet at that moment.

Sharing uses:

1. the Web Share API when available,
2. the clipboard when available,
3. a `prompt()` with the link as the final fallback.

Opening a link with `#s=...` enters read-only viewer mode: the editor, Edit and Share controls are hidden, and a **View only** label is shown. Decoded data is type-checked, sanitized, and rebuilt into a clean state; unknown fields are ignored. An invalid or corrupted hash falls back to normal editor mode.

## Printing and multi-page PDFs

Use **Print / save PDF** and choose **Save as PDF** in the browser's print dialog. The browser automatically creates additional pages when the scenes or cast list becomes longer than one page. Individual entries are kept together where possible, while Scenes and Cast remain separate sections.

## Known limits

- Shared links are **snapshots**. They do not update when the editor changes the sheet.
- A viewer who needs to edit would need a new link. Real owner-only editing and access control require a backend and accounts.
- The sheet lives in one browser's `localStorage`; clearing site data removes it.
- Very large sheets make long URLs. Some chat apps may truncate them.
- Times are local to the shoot; there is no timezone conversion.
- Print-to-PDF depends on the browser's print dialog; there is no generated PDF file.

## What was cut

- Accounts, server-side permissions and live collaboration.
- Multiple shoot days or reusable templates.
- A separate PDF generation pipeline.
- Drag-to-reorder, recurring calls and richer scene metadata.

## Next

Add a small backend with authentication and revisioned share links so the editor can revoke or update a sheet without sending a new snapshot. After that: multi-day schedules, crew departments, exports, and a proper PDF endpoint.
