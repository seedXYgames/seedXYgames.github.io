# SeedXY Games

Static GitHub Pages site: the studio home (The Dark Seed, The Hospital Seed, The Traitors) and a page for Detector Mania, in development.

## Run locally

`python3 -m http.server 8080` from this folder. Open http://localhost:8080.

## Content and assets

- `index.html`, `style.css`: responsive English home page.
- `assets/seedxy.svg`, `assets/favicon.svg`, `assets/apple-touch-icon.png`: official SeedXY Games logo and icons. `assets/images/seedxy-card.png` is the preview image shown when a SeedXY link is shared.
- `site.js`: the seed section. "New seed" picks a number the games accept (0 to 1,000,000), recolors the 3D seeds and updates the two play links (`?seed=`).
- `seedxy-auth.js`: the shared SeedXY account and cloud save, used by this site and by every game (see below).
- `auth-loader.js`: loads the retained account system near the Passport or on demand.
- `passport.js`: existing progress binding, retained with the new page.
- `detector-mania/`: the Detector Mania page. Logo, images, pins, gear and finds in `assets/detector/` come from the game.
- `the-traitors/`: the built game The Traitors, copied from `dist/` of its own repository (never edit it by hand). `assets/images/the-traitors.webp` and `the-traitors-logo.webp` are its picture and logo.
- `assets/images/dark-seed.webp`, `hospital-seed.webp`: screenshots of the current games.
- `assets/objects/product-render/specs/choice-seeds.json`: custom seed model, created using the taste rendering system. Three organic shells and branching roots. The color follows from the seed number.

The generated stills provide fallback images on phones, with reduced motion, or without WebGL. The site remains usable without JavaScript; the seed controls require JavaScript.

Deploy by pushing the main branch to the existing GitHub Pages repository.

## Player account and cloud save

Players have one account and sign in with Google or GitHub; guests can play and their progress is added to the account when they sign in. All games live on `seedxygames.github.io`, so one sign-in covers them all.

Firebase project `seedxy-games`, one-time setup in the [console](https://console.firebase.google.com/project/seedxy-games):

1. **Authentication > Get started > Sign-in method**: enable Google and GitHub. GitHub needs an [OAuth app](https://github.com/organizations/seedXYgames/settings/applications/new) with callback URL `https://seedxy-games.firebaseapp.com/__/auth/handler`; paste its Client ID and Client secret in Firebase, never in this repository.
2. **Authentication > Settings > Authorized domains**: add `seedxygames.github.io`.
3. **Firestore Database**: create the database in production mode, then publish the contents of `firestore.rules` in the Rules tab.

Google and GitHub with the same email lead to the same account: Firebase refuses to open a second one, and the script links the two at the next sign-in. Keep **Authentication > Settings > User account linking** on one account per email. With different emails, the player links the second one from the account panel.

At the first sign-in the player must choose a username. It is unique (ignoring upper and lower case), permanent, and the only name other players may see. In a game: `window.SeedXY?.getUser()?.username`, null until it is chosen. A game server verifies the player with the Firebase ID token from `await window.SeedXY.getIdToken()`, then checks that the `uid` in `usernames/{lowercase username}` (publicly readable) is the one in the token.

To add a game:

1. Save its progress as one plain JSON object under one `localStorage` key. Numbers must be counters or records that only grow (the higher value wins when two devices are merged); lists are united.
2. Add a line to `GAMES` in `seedxy-auth.js`.
3. In the game's `index.html`: `<script type="module" src="https://seedxygames.github.io/seedxy-auth.js"></script>`.
4. After writing to `localStorage`, call `window.SeedXY?.syncLocalProgress()`. Set `data-screen` to `menu`, `summary` or `achievements` on the UI root when the account button may show.

The page gets a `seedxy:state-changed` event when the player signs in or out and when progress arrives from the cloud.
- `detector-mania/viewer/`: source of the 3D character and items on that page, built from the game's own code. With the game cloned next to this repository (`npm ci` run there), from this folder run `../../../detector-contest/node_modules/.bin/vite build` to refresh `detector-mania/app/` (never edit it by hand), then `python3 thumbs.py` for the small pictures in `assets/detector/items/`. Names, prices and numbers of items and outfits follow the game; the rest of the page is written by hand.
