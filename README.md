# Slay the Trip: app screens

The screens for the school trip apps, published with GitHub Pages so phones can keep a copy and open them with no signal.

**No student information belongs here.** This repo is meant to be public. Names, rooms, meds and private keys stay in Google Sheets and load only with a person's own key. The server code is in the private `slay-the-trip` repo.

| Folder | What it is |
|---|---|
| chaperone | The chaperone app |
| student | The student app |
| tools, tests | For working on the apps. Not published. |

## How a change goes live

Merge it into `main`. The **Publish** workflow (Actions tab) puts it online within a couple of minutes. There's no `clasp push` or new deployment. Phones download a new version when they open the app with signal, and use it the next time the app opens.

## Setting it up

1. **Settings > General > Danger Zone > Change visibility**: make the repo public. GitHub's free plan needs that for Pages.
2. **Settings > Pages > Source**: choose **GitHub Actions**. Then **Actions > Publish > Run workflow**.
3. Then, for each app: in its `config.js`, put that app's web app address from Apps Script, ending in `/exec`. That deployment's **Who has access** must be **Anyone**.
4. Open `https://<github name>.github.io/slay-the-trip-app/chaperone/?k=<a key>` (or `/student/`) to test it.
5. In that app's script properties, set `APP_URL` to the same address without the `?k=` part. Emails then link to it, and the old address sends people there.

## How it works with no signal

- `sw.js` saves the screens on the phone. `app.js` saves the trip data in the phone's browser storage and refreshes it whenever there's signal.
- Both apps share one web address, so each keeps its saved data under its own names.
- The bottom of the Home screen says **Saved on this phone. Opens without signal.** once both are saved.
- An iPhone keeps a Home Screen app's storage separate from Safari's. After adding the app to the Home Screen, open it from the icon once on wifi.
- Games and the weather need signal.

## Working on it

`npm install` once. `npm test` opens the app in a browser against the real server code (expects `slay-the-trip` in the folder next to this one) and a made-up spreadsheet, and cuts the signal. Run `npm run styles` after using a new Tailwind class.
