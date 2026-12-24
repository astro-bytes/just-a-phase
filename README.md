# Just a Phase

A scorekeeper for your phase-by-phase card game. See which phase everyone is on, count the cards left and let the app add it up.

After each hand, players tap whether they made their phase and count the cards they have left. The app moves people up, adds the points and finds the winner.

The host's phone runs the game and saves it. Other phones connect straight to it using WebRTC. PeerJS's free public server introduces them, so everyone needs internet to load the page and join.

- `index.html`: the page
- `game.js`: the rules and scoring
- `app.js`: this game's screens
- `core.js` and `style.css`: the connections, saved games, common screens and styles shared by Astrobytes games
- `peerjs.min.js` and `qrcode.js`: MIT-licensed libraries, listed in `THIRD-PARTY.txt`

There is no build step. Host these files on any static HTTPS site, such as GitHub Pages.

© 2026 Astrobytes. All rights reserved. An unofficial scorekeeper, not affiliated with Phase 10 or Mattel.
