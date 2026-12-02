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
| Sit down / stand up | `E` |
| Select item | `1`-`9` / mouse wheel |
| Throw | Hold left mouse button to charge, release to throw (only while seated) |
| Block | Hold right mouse button or `Space` |
| Crouch | Hold `Ctrl` or `C` (browsers do not allow intercepting `Ctrl+W`, so `C` is recommended) |
| Show / hide wind arrows | `V` |

## Gameplay

### Items

| Item | Traits |
| --- | --- |
| Paper ball (紙球) | Lightest, most affected by wind, short stun |
| Mug (馬克杯) | Medium weight, score ×1.5 |
| Stapler (釘書機) | Heavy and accurate, score ×2 |
| Potted plant (盆栽) | Heaviest, score ×3, breaks through blocks |
| Rubber band (橡皮筋) | Lightest and fastest, very short cooldown, score ×0.6 |
| Coffee (咖啡) | On hit, the victim's screen is splattered with coffee for 6 s and their aim jitters randomly; score ×1.5 |
| Sticky note (便利貼) | Floats slowly; on hit, large sticky notes cover the center of the victim's screen for 7 s. Mash any key or click to peel them off one by one |
| Mouse (滑鼠) | Bounces off the floor and can ricochet into targets, score ×1.2 |
| Soda (碳酸飲料) | Explodes on contact with a player, furniture or the floor; everyone within 1.8 tiles is stunned and cannot block. 5 s cooldown |

Each item has its own cooldown, shown on the item bar. An item that is cooling down cannot be charged or thrown.

### Furniture and crouching

- Desks, monitors and lounge furniture block players and make items bounce off (a bounced item can still hit someone). Your own desk never blocks your own throws.
- Crouching halves movement speed and shrinks your hitbox, so shots that fly overhead miss you. You cannot throw or block while crouched.
- After a stun ends you get 1 second of invulnerability (the character flickers) and projectiles pass straight through.

### Seat types

| Seat | Effect |
| --- | --- |
| Window (leftmost column) | Thrown items are affected by wind ×1.8; hits score +30% |
| Next to a fan (seats 5 and 11) | Wind effect ×0.4 |
| Boss seat (seat 3) | Range +25% |

Seats are marked with a colored ring and label on the floor, and the seat's effect is shown at the top of the screen once you sit down.

### Reconnecting

After a page refresh or a short disconnect, you automatically return to your original character within 30 seconds, with score and position preserved. If the room no longer exists (for example after a server restart), the client returns to the join screen.

### Stun

Stun duration depends on impact energy and falls into three tiers: light, medium and heavy. Each tier has its own facial expression and animation.

### Wind

Air conditioners, fans and windows each create a wind field that continuously pushes airborne items. Lighter items drift more.

Periodically a map-wide gust blows in a single direction. It is announced 2 seconds ahead (direction and countdown shown at the top of the screen) and lasts about 5 seconds.

While charging, only a short aim line is shown and it ignores wind, so you have to judge the landing spot yourself.

### Blocking

- Raising the notepad blocks anything coming from the front 120° arc, worth 3 points per block.
- A block within 0.3 s of raising the notepad is a perfect block: the item is reflected back at its thrower, worth 8 points, and the reflected item scores ×1.5 if it hits.
- Potted plants break through blocks, drain the blocker's stamina to zero and halve the stun duration.
- Blocking drains stamina, halves movement speed and prevents throwing.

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

- No rounds or end-of-match results; scores simply keep accumulating.
- Feel parameters (charge time, wind strength, stun length) are still being tuned.
