# SeedXY Games

Static GitHub Pages home for The Dark Seed and The Hospital Seed.

## Run locally

`python3 -m http.server 8080` from this folder. Open http://localhost:8080.

## Content and assets

- `index.html`, `style.css`: responsive English home page.
- `site.js`: seed illustration and the two impulse controls. The combination is an illustration, not a claim about specific game events. Only the supported `?seed=` number is sent to games.
- `seedxy-auth.js`: the shared SeedXY account and cloud save, used by this site and by every game (see below).
- `auth-loader.js`: loads the retained account system near the Passport or on demand.
- `passport.js`: existing progress binding, retained with the new page.
- `assets/images/forest-hero.webp`: original The Dark Seed `docs/screenshots/env-dusk-vista.png`.
- `assets/images/dark-seed.webp`: original The Dark Seed `docs/screenshots/game-03-night-torch-cabin.png`.
- `assets/images/hospital-seed.webp`: original Hospital Seed menu environment, captured from the local game with UI hidden. No plot events or patient data.
- `assets/objects/product-render/specs/choice-seeds.json`: custom seed model, created using the taste rendering system. Three organic shells and branching roots. Material and seed code change with impulse combinations.

The supplied taste motion, layout, rendering and moment modules are copied without modifications. The generated stills provide fallback images on phones, with reduced motion, or without WebGL. The site remains usable without JavaScript; the seed controls require JavaScript.

Deploy by pushing the main branch to the existing GitHub Pages repository.

## Player account and cloud save

Players sign in with Google; guests can play and their progress is added to the account when they sign in. All games live on `seedxygames.github.io`, so one sign-in covers them all.

Firebase project `seedxy-games`, one-time setup in the [console](https://console.firebase.google.com/project/seedxy-games):

1. **Authentication > Get started > Sign-in method**: enable Google.
2. **Authentication > Settings > Authorized domains**: add `seedxygames.github.io`.
3. **Firestore Database**: create the database in production mode, then publish the contents of `firestore.rules` in the Rules tab.

To add a game:

1. Save its progress as one plain JSON object under one `localStorage` key. Numbers must be counters or records that only grow (the higher value wins when two devices are merged); lists are united.
2. Add a line to `GAMES` in `seedxy-auth.js`.
3. In the game's `index.html`: `<script type="module" src="https://seedxygames.github.io/seedxy-auth.js"></script>`.
4. After writing to `localStorage`, call `window.SeedXY?.syncLocalProgress()`. Set `data-screen` to `menu`, `summary` or `achievements` on the UI root when the account button may show.

The page gets a `seedxy:state-changed` event when the player signs in or out and when progress arrives from the cloud.
