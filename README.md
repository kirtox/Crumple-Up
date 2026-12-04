# Crumple-Up

A LAN multiplayer office brawl. Players spawn at random desks in an office, can walk around and switch seats, and throw paper balls, mugs, staplers and potted plants at each other while seated. A hit stuns the target and pops up a notification. Air conditioners, fans and windows produce wind that bends every throw.

Isometric 2.5D view, up to 20 players at once.

The in-game UI is in Traditional Chinese. Item names below are followed by their in-game Chinese names.

## Requirements

- Node.js 20 or newer (developed on 22)
- npm 10 or newer

## Getting started

```powershell
npm install
npm run dev
```

`npm run dev` starts both services:

| Service | Port | Description |
| --- | --- | --- |
| Game server (Colyseus) | 2567 | Authoritative physics and scoring |
| Web client (Vite) | 5173 | Game view |

- Play alone: open `http://localhost:5173`.
- Other people on the LAN: open `http://<host LAN IP>:5173`. The terminal prints the available URLs on startup.

In dev mode the client connects to `ws://<current page hostname>:2567` automatically, so LAN play needs no extra configuration.

### Firewall

If other machines cannot connect, open PowerShell as administrator and allow both ports:

```powershell
New-NetFirewallRule -DisplayName "Crumple-Up" -Direction Inbound -Protocol TCP -LocalPort 5173,2567 -Action Allow
```

## Controls

| Action | Input |
| --- | --- |
| Move | `W` `A` `S` `D` / arrow keys |
| Sprint | Hold `Shift` (1.6x speed, drains stamina; recovers slowly once released) |
| Sit down / stand up | `E` |
| Select item | `1`-`9` / mouse wheel |
| Throw | Hold left mouse button to charge, release to throw (only while seated) |
| Block | Hold right mouse button or `Space` |
| Crouch | Hold `Ctrl` or `C` (browsers do not allow intercepting `Ctrl+W`, so `C` is recommended) |
| Show / hide wind arrows | `V` |
| Quick messages | `T`, then `1`-`6` to send (`T` / `Esc` to cancel) |
| Mute / unmute | `M` |
| Character settings | `L` (apply with Done / `Esc` / `L`; the game keeps running) |

## Gameplay

The office is the **lobby**: there is no score any more. The player list shows each nickname's login time (this session and total, stored in `data/login-times.json`; time spent in party rooms counts too). Fridge, vending machine and coffee counter in the lounge stand against the wall, leaving a clear walking lane.

### Party mode

Walk through the party archway at the right end of the lounge, or click the **派對** button on the right side of the screen. You can create a new room or join a waiting one.

- Room settings: mode (deathmatch / territory), time (3 / 5 / 10 minutes / unlimited), players (2 / 4 / 6, split into red and blue teams) and arena (3 maps with cover; no wind).
- Pick an animal (cosmetic for now; per-animal stats are planned). Pick a team in the waiting room; the host starts the match once each team has at least one player.
- **Deathmatch**: everyone has 100 HP; hits deal damage depending on the thrown item and impact speed. At 0 HP you are out for 10 s, then respawn with 1 s of invulnerability. The team with the most kills when time runs out wins (first to 20 kills if unlimited).
- **Territory**: throw items onto the enemy territory point to fill your team's energy; heavier items give more. First to 100% wins, otherwise the higher energy at time up.
- After the match the results are shown, then everyone returns to the lobby.

### Throw physics

Heavier items leave the hand slower and travel a shorter distance; lighter items are faster and fly farther. An item's size sets its hit radius.

### Items

| Item | Traits |
| --- | --- |
| Paper ball (紙球) | Lightest, most affected by wind, short stun |
| Mug (馬克杯) | Medium weight |
| Stapler (釘書機) | Heavy and accurate |
| Potted plant (盆栽) | Heaviest, breaks through blocks |
| Rubber band (橡皮筋) | Lightest and fastest, very short cooldown |
| Coffee (咖啡) | On hit, the victim's screen is splattered with coffee for 6 s and their aim jitters randomly |
| Sticky note (便利貼) | Floats slowly; on hit, large sticky notes cover the center of the victim's screen for 7 s. Mash any key or click to peel them off one by one |
| Mouse (滑鼠) | Bounces off the floor and can ricochet into targets |
| Soda (碳酸飲料) | Explodes on contact with a player, furniture or the floor; everyone within 1.8 tiles is stunned and cannot block. 5 s cooldown |

Each item has its own cooldown, shown on the item bar. An item that is cooling down cannot be charged or thrown.

### Furniture and crouching

- Desks, monitors and lounge furniture block players and make items bounce off (a bounced item can still hit someone). Your own desk never blocks your own throws.
- Crouching halves movement speed and shrinks your hitbox, so shots that fly overhead miss you. You cannot throw or block while crouched.
- After a stun ends you get 1 second of invulnerability (the character flickers) and projectiles pass straight through.

### Seat types

| Seat | Effect |
| --- | --- |
| Window (leftmost column) | Thrown items are affected by wind ×1.8 |
| Next to a fan (seats 5 and 11) | Wind effect ×0.4 |
| Boss seat (seat 3) | Range +25% |

Seats are marked with a colored ring and label on the floor, and the seat's effect is shown at the top of the screen once you sit down.

### Reconnecting

After a page refresh or a short disconnect, you automatically return to your original character within 30 seconds, with your position preserved. If the room no longer exists (for example after a server restart), the client returns to the join screen.

### Stun

Stun duration depends on impact energy and falls into three tiers: light, medium and heavy. Each tier has its own facial expression and animation.

### Wind

Air conditioners, fans and windows each create a wind field that continuously pushes airborne items. Lighter items drift more.

Periodically a map-wide gust blows in a single direction. It is announced 2 seconds ahead (direction and countdown shown at the top of the screen) and lasts about 5 seconds.

While charging, only a short aim line is shown and it ignores wind, so you have to judge the landing spot yourself.

### Blocking

- Raising the notepad blocks anything coming from the front 120° arc.
- A block within 0.3 s of raising the notepad is a perfect block: the item is reflected back at its thrower.
- Potted plants break through blocks, drain the blocker's stamina to zero and halve the stun duration.
- Blocking drains stamina, halves movement speed and prevents throwing.

### Character appearance

On the join screen you can pick outfit color, outfit, skin, hairstyle, hair color, accessory and build, with a live preview, or press the dice button for a random look. The choice is remembered in the browser. During the game press `L` to open the same editor; the change is applied when you close it (at most once per second). Appearance is purely cosmetic and never affects hitboxes or any stats.

### Quick messages

Press `T` to open a menu of six preset lines (taunt, apology, "the boss is coming!", and so on). The message pops up as a speech bubble above your head for a few seconds and also appears in the message feed at the top left. There is a short cooldown between messages.

### Boss patrol

Every 70-110 seconds (the first one after about 45 s) the boss walks in through the door on the back wall and sits at the boss desk behind the first row:

1. **Head down (work)**: the boss is busy, so everyone can throw. Don't hit him, though: any hit makes him throw a coin (stun 1 s), banknote (1.8 s) or money bag (3 s) back at the thrower. It never misses, ignores blocking, and several people can be targeted at once. The desk blocks the seats right in front of it, so only some seats can reach him.
2. **Warning (3 s)**: the boss is about to look up. A banner counts down. Get back to a seat before it ends. He looks up at random intervals, at least 5 s apart (the warning counts toward the 5 s).
3. **Inspection (4 s)**: While looking up, the boss has a 120° field of view (shown as a red fan on the floor) and turns his head left and right (±50°, random starting side). You can still throw, but anyone inside his view at the moment of throwing is caught: he throws a coin, banknote or money bag at them. Throwing while he is looking the other way is safe.
4. After each inspection the boss has a 35 % chance to leave the office; otherwise he goes back to work. After he leaves, he comes back 70-110 s later.

### Ambient sound

Air-conditioner hum, keyboard clatter (busier when more people are seated) and the occasional copier. Press `M` to mute everything.

### Getting hit while the tab is in the background

If you are hit while the browser is minimized or on another tab, you hear an alert sound and the tab title flashes. A summary of the hits is shown when you return. System notifications require browser permission and usually do not appear on non-HTTPS LAN addresses.

## Project structure

```
shared/   Shared constants and physics (items, wind, trajectories, layout, block rules, message types)
server/   Colyseus room, state sync, authoritative simulation
client/   Phaser scenes, character and office rendering, audio, input
```

- The server simulates at a fixed 1/60 s step; hits and blocks are decided by the server.
- The client re-simulates trajectories using the server time offset and only handles display.
- Characters, items and the office are drawn procedurally; there are no external image assets.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start server and client together (hot reload) |
| `npm run typecheck` | Type-check server and client |
| `npm run build` | Build the client |
| `npm start` | Start the server only |

## Known limitations

- Party rooms have no reconnect: a dropped connection returns you to the lobby.
- Animals only change appearance for now.
- Run the unit tests with `npm test`.
- Boss patrol timing is a first guess and may need tuning.
- Feel parameters (charge time, wind strength, stun length) are still being tuned.
