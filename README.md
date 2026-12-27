# Monumental Trip: app screens

The screens for the school trip apps, published with GitHub Pages so phones can keep a copy and open them with no signal.

**No student information belongs here.** This repo is meant to be public. 

| Folder | What it is |
|---|---|
| chaperone | The chaperone app |
| student | The student app |
| shared | `ticker.js`: what the tickers on both Home screens say, and when. `health.js`: what each phone tells the dashboard. |
| tools, tests | For working on the apps. Not published. |

## How it works with no signal

- `sw.js` saves the screens on the phone. `app.js` saves the trip data in the phone's browser storage and refreshes it whenever there's signal.
- Both apps share one web address, so each keeps its saved data under its own names.
- The bottom of the Home screen says **Saved on this phone. Opens without signal.** once both are saved.
- An iPhone keeps a Home Screen app's storage separate from Safari's. After adding the app to the Home Screen, open it from the icon once on wifi.
- Games and the weather need signal.

## Working on it

`npm install` once. `npm test` opens the app in a browser against the real server code (expects `slay-the-trip` in the folder next to this one) and a made-up spreadsheet, and cuts the signal. Run `npm run styles` after using a new Tailwind class. The app names, logo and icons come from `tools/build-brand.js`: change them there and run `npm run brand`.
