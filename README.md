# Monumental Trip: app screens

The screens for the school trip apps, published with GitHub Pages so phones can keep a copy and open them with no signal.

**No student information belongs here.** This repo is meant to be public. 

| Folder | What it is |
|---|---|
| chaperone | The chaperone app |
| student | The student app |
| games | The five games, opened from either app |
| shared | `ticker.js`: what the tickers on both Home screens say, and when. `health.js`: what each phone tells the dashboard. `games.js`: saves the games on the phone and sends the scores. `portal.js`: the games screen and leaderboards in both apps. |
| tools, tests | For working on the apps. Not published. |

## How it works with no signal

- `sw.js` saves the screens on the phone. `app.js` saves the trip data in the phone's browser storage and refreshes it whenever there's signal.
- Both apps share one web address, so each keeps its saved data under its own names.
- The bottom of the Home screen says **Saved on this phone.** once both are saved.
- An iPhone keeps a Home Screen app's storage separate from Safari's. After adding the app to the Home Screen, open it from the icon once on wifi.
- The apps save the games on the phone too, a minute or so after opening on wifi. Scores wait on the phone and send themselves when there's signal.
- A game that isn't saved on the phone yet gets itself ready when someone opens it. That needs a signal.
- The games are only open on the trip's dates, or any day while **Trip on** is Yes on the Trip Roster's **Settings** tab. The apps tell the phone, so this works with no signal too.
- A game paused from the dashboard stays paused with no signal, once the phone has heard about it. A phone with no signal hears the next time it opens an app or the game with signal.
- The weather, other players' art in Artsy Idler, and a leaderboard's newest scores need signal.

## Working on it

`npm install` once. `npm test` opens the app in a browser against the real server code (expects `slay-the-trip` in the folder next to this one) and a made-up spreadsheet, and cuts the signal. GitHub runs the same tests before it publishes (`checks.yml`), and publishes nothing if one fails. For that it needs a secret, `SERVER_TOKEN`: a fine-grained token that can only read the contents of `slay-the-trip`. Without the secret, only the quick checks run. Logs here are public, so they show only the names of the checks. When a change touches both repos, merge `slay-the-trip` first. Run `npm run styles` after using a new Tailwind class, or `npm run styles:artsy` for a new class or icon in Artsy Idler. `games/play.js` and `games/play.css` are the start and result screens all five games share. Games share the apps' storage, so they must never load code from another website. The app names, Monumental logo and icons come from `tools/build-brand.js`: change them there and run `npm run brand`. The hawk wings at the top of both apps are `hawk.png`, from the school's website.
