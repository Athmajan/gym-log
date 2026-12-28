# Gym log

A small workout tracker for the iPhone Home Screen. It is a static web page with no server and no account.
Everything you log stays on your own phone.

## Put it on an iPhone

1. Open the app's address in Safari.
2. Tap Share, then Add to Home Screen.
3. Open it from the new icon and use it only from there. The icon keeps a separate log from Safari.

Each phone has its own log. Save a backup file now and then from the Backup tab, because deleting the icon
deletes the log.

## Change it

There is no build step. `npm start` serves the app at http://localhost:8000.

- `app.js` draws the screens, `data.js` checks and merges logs, `pics.js` keeps the exercise
  pictures, `app.css` is the look.
- `sw.js` keeps the app working offline. After any change run `npm run version`, or phones keep the old version.
- `npm install && npm test` runs the tests. Set `CHROME` to a Chrome path to use that browser.

A phone downloads an update in the background and shows it the next time the app is closed and reopened.

Fonts: Barlow, under the SIL Open Font License in `fonts/LICENSE`.
