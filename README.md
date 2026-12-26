# 7ladder · 七並べ

[Play 7ladder](https://7ladder.pages.dev/) with 3–6 friends. Build each suit out from the seven, bluff your way into a better hand, and try to pass the bomb before everyone else goes out.

**On the couch** · Play Jackbox-style. Create a room in the TV browser or on a laptop connected to the TV. The big screen shows the shared table. Everyone scans the QR code or enters the four-letter code on their phone to get a private hand.

**Playing remotely** · Join the same room from any browser. Tap **Show board** to see the table alongside your hand, or open the board link from the room menu on a second screen. Both views stay in sync. Local and remote players can share a room.

The lobby works upright. When cards are dealt, hold the phone sideways with the top edge to your left if portrait lock is on. Tap **Hide board** for a full-width hand. The server controls the shuffle, deal, exchanges, scoring and votes.

Open **How to play** for **Setup**, **Basic rules** or **Honest / Bluff**. The **?** next to the mode selector opens the comparison directly.

[Preview the mode guide](videos/mode-guide.png) · [Browse gameplay recordings](videos/)

The recordings show earlier versions of the game. For the current exchange rules, see [How to play](#how-to-play).

## Try it on one computer

Use Node.js 22 or later and npm. The lockfile includes a project-local Node 22 runtime for the build tools.

```sh
npm ci
npm run dev
```

Open [the local table](http://127.0.0.1:8787). Create a room with three seats. Select **Join on this device** and choose a name and avatar. In two other browser profiles, visit the same address and join with the four-letter code. Open the board link on any additional screen. Tabs in one profile share a seat.

When all seats are ready, a five-second countdown starts. In an open lobby the host locks seating once everyone is in. The room menu includes the board link, host handoff, pause and reset controls.

Use the globe in the toolbar or join form to choose English, 日本語 or 简体中文. English is the default. Each browser remembers its own choice. Changing languages during a game keeps your seat, hand order and board view intact.

## Cards, players and sound

Open [the deck](https://7ladder.pages.dev/deck) or use **How to play → View all 53 cards**. Select a card to inspect the artwork. The shared board uses a larger, upright bottom index so each exposed card is readable from the sofa. All four sevens settle straight along the center line. A six slips under the seven and an eight slides over it. Each screen uses the same small offsets and angles for later plays. Reduced motion skips the slide and spin.

The shared board shows the active player in gold, with card counts beside each avatar and the latest play underneath. Presets react to plays, card requests and gifts. The active character looks unsure after 12 seconds without a move. This is a visual cue, with no time limit or forced move. The Mocha tabby is based on the portrait from Zeitklus.

A custom photo is static. The browser center-crops and resizes the photo to a JPEG of at most 160 × 160 pixels and 12 KiB. Anyone with the room link can see it. The Worker stores it separately from the turn state and removes it when the seat or room is discarded. Previously loaded images can remain in a browser cache.

Sound starts enabled on every fresh page, including shared boards. If a browser blocks autoplay on a direct link, press OK on the TV remote or tap **Enable sounds**. Use the speaker button to mute the current tab through room changes and rematches. On small screens it is under **Room options**. Web Audio plays a single local bank of edited paper and wood recordings. Repeated actions cycle through different takes. See [sound sources and formats](src/effects/SOURCES.md).

The [shared board](videos/board-handoff.mp4) plays a double knock when someone asks for a card. The arrow points from the giver in peach to the recipient in mint. Both stay highlighted while the giver chooses. A face-down card slides across and a check mark confirms delivery. Only the two players see the card's face.

When someone asks you for a card, the [**Give a card** banner](videos/giving-lock.png) shows their avatar and name. A [double knock](videos/give-alert.wav) and two short vibrations signal the request. Tap twice or flick up to give the card. On supported devices you can turn off **Vibrate on card requests** in **Room options** independently of sound. Keep your hand open in the foreground. [Safari on iPhone](https://caniuse.com/vibration) supports the visual and sound cues only.

## How to play

1. **Deal.** The 52 regular cards and one joker go out one at a time in clockwise seat order. The first person to join starts the first deal. Later deals start with the previous winner, or the next clockwise player who voted yes if the winner sits out.
2. **Place all four sevens.** The center row is spades, hearts, clubs, diamonds. **Auto 7s** starts on for the room. The host chooses this setting and the mode when creating a room, in the lobby or between rounds. Changes are visible to everyone. With Auto 7s off, each player must place their own sevens. Play waits for all four.
3. **Connect.** Starting with the first recipient, play clockwise. Extend a single suit one rank at a time from its seven up to king or down to ace. Flick a card up, or tap to raise it and tap it again to submit. Tap outside the hand to cancel. Drag to arrange, tap **Sort** to group by suit and then rank with the joker last, or move a focused card with the arrow keys. Enter selects and confirms. Escape cancels.
4. **Joker.** Select the joker and a card two steps from an open end, in either order. Tap either raised card again to submit both, or flick the second one up. The joker occupies the gap. For example, joker plus 5♠ on 7♠ fills 6♠. That slot is marked with a gold star. The real 6♠ becomes the bomb and can only be given away.
5. **Ask.** In **Honest** (the default), **Ask for card** appears only when you cannot play. In **Bluff**, asking with a legal move uses your bluff. You cannot bluff again on your very next turn. A genuine request always works, even after a bluff. A play or a genuine request clears the lock. Only the player who asked sees the bluff status. Play waits for their explicit request.
   - **Give.** The next active player gives one card privately, then takes their turn if still in. In both modes, if you hold several cards and exactly one can be played by itself, keep it and give any other card. Ignore joker pairs when counting playable singles. With zero or multiple playable singles, you can give any card.
   - **Returning cards and going out.** If a card comes back to you, you can give it again under the same rule. You can always give the bomb or your last card. Giving your last card counts as going out.
6. **上がり.** Empty your hand to place. Play skips finished players and continues until one person remains. Each player gets one point per opponent beaten. Only completed rounds count toward the room total. The results name the round winner and show each player's portrait and cumulative score in rank order. Tied players share a rank and all leaders get a trophy.
7. **Vote.** Everyone votes yes or no. The last vote starts a five-second countdown. Changing a vote or a room setting restarts the countdown without clearing other votes. With three or more yes votes, those players get a new deal and everyone who voted no can watch. A seated host who opts out passes control to the next starter. The host can return everyone to the lobby if someone has disconnected.
   - **Shuffle seats.** After the countdown, all screens show the new seats for 4.6 seconds before the next deal. Only the immediately preceding round counts. The crown marks who starts. If the winner sits out, the next returning player clockwise at the old table gets the crown.
   - **Clockwise order.** With three returning players, a random pair swaps seats. This reverses who follows whom, even when a larger table drops to three. With four or more, everyone changes seats and the clockwise order changes too. Play always follows the new seats clockwise.
8. **Final scores.** With fewer than three yes votes, the game ends when the countdown finishes. The highest cumulative score wins, including points earned by players who sat out a later round. Tied winners share the celebration. Each screen can return home independently.

### Why exchanges cannot repeat forever

With at least two players still in, at least two of the 53 cards are in their hands. That leaves at least one of the 52 board slots empty. Each suit already has its seven, so some run has an open end. Whoever holds the matching card can play it by itself.

Until someone plays or goes out, the board stays the same and that player keeps at least one playable single. They can give one away only if they have another or go out. In Honest they must play on their next turn. In Bluff they can ask once but must play by their second turn.

Assuming everyone acts, someone plays or goes out within two trips around the table. Each play fills at least one slot and each player can go out only once, so the round ends. The [full-deal tests](tests/termination.test.ts) explore every legal continuation of several endgames in both modes.

## Play on home Wi-Fi

Run `npm run dev:lan` on the computer. The script prints a private network URL on port 8788. Open **that URL on the computer first** and create a room there. Use the QR code on phones connected to the same network. If several network adapters are present, the terminal lists other addresses you can select. Stop the process with Ctrl+C.

This mode uses a separate local room store and plain HTTP. Use it only on a trusted home network. The computer must stay on. A guest Wi-Fi network with device isolation or a firewall blocking inbound connections can prevent joining. For remote play use the deployed HTTPS site. A localhost room cannot be joined from a phone, so localhost hides the QR code.

## How the parts fit

- React and TypeScript handle the controls. `src/table` contains the card drawings, 3D geometry, shadows and movement. The opening deal uses individual card layers. TV browsers, low-core devices and software renderers keep that path so settled cards need no repainting during slides. On capable devices Three.js loads after the opening slides settle. Both paths use the same layout, faces and motion. No external asset server is required.
- Cloudflare Pages serves the Vite build. Only `/api/*` runs a Pages Function, which passes the original HTTP or WebSocket request to the private `7ladder` Worker through the `GAME` service binding. Players, boards and QR codes use one public origin. The Worker also has an assets binding so `npm run dev` and `npm run dev:lan` can run the entire game locally.
- `server/index.ts` validates and routes requests. Each room lives in a SQLite-backed Durable Object in `server/game-room.ts`. WebSockets can hibernate. Countdown deadlines and seat changes survive reconnects. The room and its stored avatars expire one hour after creation, the last join or the last player or host action that changed room state. A connected TV, page refresh or keepalive does not extend the deadline.
- `server/room.ts` controls membership, permissions, votes, totals and public and private views. `server/rules.ts` deals the deck and validates each move. The wire format lives in `shared/protocol.ts`. The private hand receives its legal selections in `me.moves`. Only public placements reach the board renderer.
- A shared `/board/CODE` URL carries no authority. A browser holding the creator credential can manage the room there. The board requests no hand. `/join/CODE` reserves a seat by name and `/play/CODE` reconnects using a random credential stored in that browser. Neither name nor room code can recover private cards. Clearing site storage loses these credentials. Before changing devices, transfer host controls to a connected player.
- A disconnected seat stays reserved. If someone cannot return, the host can end the round and remove them in the lobby. A TV can open **Watch a room** or the board link.
- Room codes are for a small trusted group. Anyone who knows a code can watch and can join an open seat. There are per-socket limits, but no account system or public matchmaking. Consider edge rate limits on room creation before advertising the URL widely.

## Development and verification

`npm run dev` builds the client once and starts Wrangler. For client hot reload run `npm run ui` in a second terminal and use the Vite address for all devices in that session. Rebuild the bundled client with `npm run build`.

| Command | Purpose |
| --- | --- |
| `npm run check` | Type-check the client, browser suite and Worker |
| `npm test` | Run the HTTP validation, rules and room unit tests |
| `npm run test:rooms` | Verify actual WebSockets, view privacy, reconnect, host transfer and rematches against running Wrangler |
| `npm run test:four` | Play three four-player rounds and a three-player rematch in the same room and verify scores and votes |
| `npm run test:e2e` | Play through two rounds in four browser contexts with two shared boards, then check a sit-out |
| `npx wrangler deploy --dry-run` | Validate the Worker bundle and bindings after building |

The room and browser test suites use port 8787 unless `ROOMS_ORIGIN` is set. Browser tests default to Microsoft Edge on Windows. Elsewhere install Chromium with `npx playwright install chromium`. Set `BROWSER_CHANNEL` to override the browser channel.

## Deploy on Cloudflare

The deployment commands use Wrangler's named `7ladder` profile. To authorize a new computer or renew access, run `npm run auth:cloudflare` and approve the Workers and Pages permissions in the browser. Wrangler stores the profile outside this repository and leaves the default login available for other projects. On a new computer, bind the project directory with `npx wrangler auth activate 7ladder .` and check the account with `npx wrangler whoami`.

The Pages project and private Worker already exist in the same account. Their public address is [7ladder.pages.dev](https://7ladder.pages.dev/). Keep the Worker private and use Pages for the public address.

The repository uses `main`. The existing Pages project uses `master` as its production deployment label, which the deploy script sets explicitly.

Run `npm run deploy` to type-check, test, build and publish. The private Worker deploys first, then Pages uploads `dist` with the service binding in `pages/wrangler.jsonc`. Keep existing Durable Object migrations in the root `wrangler.jsonc` when adding new ones. Local practice rooms stay on the local server.

Share the stable production address from Cloudflare Pages. A deployment-specific preview address has separate browser storage, so switching addresses can lose access to a seat or host controls. To verify production, set `ROOMS_ORIGIN` to the production HTTPS origin and run `npm run test:rooms` and `npm run test:e2e`. These checks create temporary rooms which expire automatically.
