# Shattered Frontier (vr-rts) — AI Handoff Guide

> **Purpose.** A single, self-contained brief so another AI coding assistant can pick up this project cold and continue without losing context. It records the project state, the owner's non-negotiable rules, the approved design, the roadmap, open decisions, and the things that must **not** be changed without the owner's say-so.
>
> **Snapshot date:** Wednesday, Dec 23, 2026 (PT). **`main` at snapshot:** `fa9a9e4` (Phase 1, PR #47). Re-check GitHub before acting; PR and branch state may have moved on since this was written.
>
> **Owner:** Anthony Johnson (GitHub `atj1979`). When this document says "Anthony", it means the owner. Anything marked *awaiting Anthony's decision*, *on hold*, *not approved*, or *open* must be confirmed with him before it is built or merged.

---

## Table of contents

1. [Project overview](#1-project-overview)
2. [Current status (as of Dec 23, 2026)](#2-current-status-as-of-dec-23-2026)
3. [Non-negotiable rules and constraints](#3-non-negotiable-rules-and-constraints)
4. [Approved game design — Shattered Frontier](#4-approved-game-design--shattered-frontier)
5. [Phased roadmap (Phases 1–4)](#5-phased-roadmap-phases-14)
6. [Menu redesign spec (draft — awaiting sign-off)](#6-menu-redesign-spec-draft--awaiting-sign-off)
7. [Architecture, key files, and commands](#7-architecture-key-files-and-commands)
8. [Open decisions and explicitly unapproved changes](#8-open-decisions-and-explicitly-unapproved-changes)
9. [Recommended first steps for the next AI](#9-recommended-first-steps-for-the-next-ai)

---

## 1. Project overview

| Item | Value |
| --- | --- |
| Repository | <https://github.com/atj1979/vr-rts> |
| Live game (GitHub Pages) | <https://atj1979.github.io/vr-rts/> |
| Default branch | `main` — every push to `main` auto-deploys to GitHub Pages via `.github/workflows/pages.yml` |
| Game title | **Shattered Frontier** (formerly **Glassreach**) |
| Genre | Original tabletop VR real-time strategy game, StarCraft-like in spirit, with a strong VR / hands-on twist |
| Stack | Three.js (`three` ^0.187), WebXR, TypeScript (^7), AssemblyScript (^0.28) compiled to WebAssembly for the navigation kernel, Vite (^8, `base: '/vr-rts/'`), Playwright + IWER (`iwer` ^2.8, emulated WebXR) for browser/XR tests |
| Runtime | Node >= 22 |
| Assets | **All procedural / original.** Three.js geometry, canvas textures, WebAudio tones. No third-party models, textures, sounds, or fonts. (Optional `.glb` swap hooks exist in `public/assets/manifest.json`, but everything shipped is generated in the repo.) |

**Concept.** The battlefield is a tabletop diorama you can pick up, turn, lean over, and (later) lean *under*. The player commands the human **Redline Corps** against an AI rival that is either the **Varn Brood** (burrowing alien swarm) or the **Aegis Wardens** (ancient quarantine machines). Matches run on six flat shard maps today; the approved design moves toward stacked, floating shards linked by tether bridges in Phase 3.

**History in one line.** The game began as *Glassreach*, a skirmish between two "foundries" called *Lumen* and *Umbra* that mined *Shardglass*, *Fluxwell*, and *Sunstone*. On Dec 21, 2026 Anthony approved a full theme redesign into Shattered Frontier. Phase 1 (the theme, names, silhouettes, effects, and sounds) is live; the internal simulation ids (`foundry`, `courier`, `dart`, `rampart`, `waystation`, `spire`, `warden`, …) still use the old Glassreach names.

---

## 2. Current status (as of Dec 23, 2026)

### 2.1 Live on `main`: Phase 1 (done)

- `main` HEAD is **`fa9a9e4`** — *"Phase 1: Shattered Frontier theme overhaul (#47)"*, merged Dec 21, 2026, 8:02 PM PT.
- [PR #47](https://github.com/atj1979/vr-rts/pull/47) (`cursor/shattered-frontier-phase1-a477`) delivered:
  - Renamed the game from Glassreach to **Shattered Frontier** across menu, HUD, wrist panel, trials, controls, and docs.
  - Player faction is the **Redline Corps**; the rival is either the **Varn Brood** or the **Aegis Wardens**. Rival temperaments remain Scout / Balanced / Siege. Dormant ruins and claimed sentinels are Aegis.
  - Armory doctrines renamed from Lance / Plate to **Breach** (Rifle Trooper, Railgun Marksman) and **Bulwark** (Bulwark, Siege Mech). One permanent lock per match; a second Armory shares it.
  - Structures and resources renamed: **Command Rig**, **Forward Outpost**, **Auto-Turret**, **Fusion Core**, **Crystal**, **Fuel**, **Alloy**, plus Rail / Siege / Ember Cores.
  - Six biomes renamed as shard types with refreshed palettes; map geometry unchanged (still flat).
  - Procedural faction marks, hull finishes, pads, muzzle flashes, faction tracers, impact debris, and faction combat audio (ballistic/rail for Redline, bio-spit for Varn, harmonic lances for Aegis).
  - Existing controls and the eight Corps workshop jobs were kept.
  - PR checks reported: `npm test`, `npm run build` passed; `npm run playtest:sim` 7/7 matches passed; `npm run test:xr` 52 passed.

### 2.2 Open PR: #48 — Phase 2 tactile VR interactions (awaiting Anthony's decision)

| Field | Value |
| --- | --- |
| PR | [#48 — Phase 2: Shattered Frontier tactile VR interactions](https://github.com/atj1979/vr-rts/pull/48) |
| Branch | `cursor/phase2-tactile-vr-95cb` |
| Head SHA | `d02b8db05220b89d33e908562f6f9503b1793a5a` |
| Base | `main` @ `fa9a9e4` |
| State | **Open**, not draft, not merged. GitHub reports `mergeable: true`, `mergeable_state: clean` |
| Size | 6 commits, 35 files, +1517 / −58 |
| Opened | Dec 21, 2026, 9:18 PM PT; last updated Dec 22, 2026, 3:10 AM PT |
| CI | "Deploy GitHub Pages" workflow run #130 (pull_request event) on `d02b8db`: **build job succeeded** (assets check, `npm test`, sim playtest, build, XR control and gallery proofs, XR video upload all passed); the `deploy` job is skipped on PRs by design |

**What PR #48 adds** (from its description):

1. **Drop-pod reinforcement beacon.** VR: wrist **Beacon**, then aim and toss (parabola preview, planted flare, orbital streak, impact dust, audio thump). Desktop / iPhone: `O` or the **Beacon** button, then one click/tap on the mesa. Needs a finished Armory and a locked doctrine. Breach drops 3 Rifle Troopers; Bulwark drops 2 Bulwarks. Costs 25 Crystal + 20 Fuel, 42 s cooldown, respects the crew cap.
2. **Trench-level zoom.** VR: thumbstick click, both-hand pinch, wrist **Trench**, or `Y`; the table scales up to eye height with no headset roll. Desktop / iPhone: `Y` or **Trench**. The same toggle returns to commander view and keeps yaw. Pan, orbit, and zoom still work at trench height.
3. **Armory doctrine lever.** A glowing lever on a finished Armory. Grip/pull it, click/tap it, press `K`, or use **Lever**. Throws Breach or Bulwark using the existing permanent lock; after the lock the lever clunks and stays.
4. **Drawn attack arcs.** VR: with a squad selected, hold trigger/pinch on a selected unit, sweep, release. Desktop: `U` or **Arc**, then drag and release; Alt+right-drag also sketches. iPhone: tap **Arc**, drag the curve, lift to send. Existing select/command/pan gestures stay intact.
   - Also: placement now aims at the mesa under the cursor so a nearby Rigger cannot steal an Armory pad click.
   - `B` stays Build and `T` stays the workshop job, so the new desktop keys are `O`, `Y`, `U`, `K`.

**Tests listed in the PR description:** `npm test` pass (includes `tests/phase2.spec.ts`), `npm run build` pass, `npm run playtest:sim` pass, `npm run test:xr` 55 passed locally (including `phase2.spec.ts`, `phase2-touch.spec.ts`, `phase2-vr.spec.ts`). New files include `src/sim/phase2.ts`, `src/render/phase2fx.ts`, `tests/phase2.spec.ts`, and `tests/xr/phase2*.spec.ts`.

> ⚠️ **PR #48 is open and awaiting Anthony's decision. Do not merge it without his go-ahead.**
>
> ⚠️ **Video proof is not confirmed.** Anthony's standing rule is that every feature/change needs **simulated-input video proof** (see §3). The PR #48 description lists automated tests but **does not mention or confirm proof videos** for the four Phase 2 features on VR, desktop, and iPhone. CI does upload the XR test recordings as the `xr-control-videos` artifact, but nobody has confirmed that those recordings show each Phase 2 feature working as designed on all three platforms. Before any merge, produce/collect that proof, review it, and show it to Anthony.

A question was put to Anthony about what should happen with Phase 2 and the remaining usage before the weekly reset (merge #48 once proof videos exist and then pause; merge #48 once proof videos exist and continue to Phase 3; or hold #48 and new builds until the reset). As of this snapshot it had no recorded answer.

### 2.3 On hold: menu redesign

Anthony set new menu rules on Dec 21, 2026 (§3.6). A proposed shallow menu tree was drafted (§6) but **has not been approved**, and work on the menu redesign is **on hold until Anthony signs off** on the tree.

### 2.4 Not started

- **Phase 3:** stacked floating shards, lean-under camera, level focus, physical tether bridges, Brood tunneling dust/haptic alerts.
- **Phase 4:** doctrine signature powers, 5-trial campaign rewrite, balance pass, Quest performance/polish.

### 2.5 Features already in the game (from `README.md` on `main`)

- Six 40×40 rotationally symmetric flat shards (README display names: **Fracture**, **Twin Pylon**, **Caldera**, **Rime**, **Mirror**, **Terrace**; internal ids `shattered-mesa`, `twin-spires`, `sun-basin`, `frost-rift`, `mirror-atoll`, `stepped-quarry`), each with a gameplay twist, cliffs, flora, fauna, dormant **Aegis Wardens**, and a contested central **Fusion Core**.
- **Crystal**, **Fuel**, and **Alloy** veins plus one-off contested relics (**Rail Core**, **Siege Core**, **Ember Core**).
- Command Rig trains **Riggers** and casts aimable **Scan Flare**. Forward Outposts drop off cargo and have a 4.8 m repair aura. Auto-Turrets fire on their own. A finished Armory takes one permanent doctrine: **Breach** or **Bulwark**.
- Eight 15–20 second hands-on **Corps workshop jobs** (two per structure) that grant temporary boosts. Desktop, iPhone, controllers, and hands all run them.
- Fog of war, crew cap, queued-unit cancel with refund, placement checks.
- Wasm (AssemblyScript) grid A*, Dijkstra flow fields, pairwise separation, slide-along-walls movement, with a TypeScript fallback.
- Rival AI with three temperaments (Scout, Balanced, Siege) and three challenge levels (Casual, Standard, Commander).
- A five-trial campaign (`src/sim/campaign.ts`), procedural audio, per-hand haptics, 3D hover role cards, and a post-match diorama.

---

## 3. Non-negotiable rules and constraints

These come from Anthony directly and apply to every change.

### 3.1 Original IP and assets
- Original assets and IP only. All art, animation, and audio must be original/procedural. Do not copy StarCraft (or any other game's) names, art, sounds, or UI.

### 3.2 Fun first
- Every part of the game must be **fun, interesting, and intriguing** to the end user **without being too complicated or difficult**.

### 3.3 Three-platform parity
- Every control and feature must work **as designed** on **VR (WebXR, Meta Quest browser)**, **desktop (mouse/keyboard)**, and **iPhone touch** (flat-screen; iPhone Safari has no immersive WebXR).
- VR mechanics should have a one-step desktop/iPhone equivalent (see the parity table in §4.6).

### 3.4 Simulated-input video proof
- **Every feature/change requires simulated-input video proof** — a recording made with simulated headset/controller/hand input, mouse/keyboard, or touch that shows the feature working as designed.
- **Stay true to what is actually built.** Do not claim a feature works, or describe it as done, unless the proof shows it.

### 3.5 Clear, semi-limited, mutually exclusive tech tree
- The tech tree must be clear and semi-limited. The player **cannot** unlock every branch.
- Some branches are **mutually exclusive**, and the exclusion must **make logical sense** in the fiction. Today this is the Armory's single fusion reactor powering either **Breach** or **Bulwark** (§4.4).

### 3.6 Standing menu rules (set Dec 21, 2026)
- The menu tree must be **shallow: 4 levels or fewer**.
- **Fewer buttons and larger buttons** is better.
- **More than 12 lines on screen at any one time is bad.**
- Menus must **not look the same as a different game** Anthony made recently — Shattered Frontier menus need their own distinct look.

### 3.7 Branching, PRs, and deploys
- Ready PRs (green CI **and** reviewed video proof) may be merged to `main`, which auto-deploys to GitHub Pages.
- Bad commits can be reverted.
- Even so, **PR #48 specifically is waiting on Anthony's decision** (§2.2). Do not merge it, start Phase 3, or build the menu redesign until he chooses.

### 3.8 Theme direction
- Anthony wants something StarCraft-like with interesting VR gameplay. He approved **Shattered Frontier**, the hybrid of Redline Frontier and Shattered Dyson (§4). Stay true to it.

---

## 4. Approved game design — Shattered Frontier

Source: the approved design Page *"Redline Frontier, Shattered Dyson, and the hybrid"* (<https://cursor.com/canvas/store-8cea0cd9-fc64-49bd-87e2-24dd35807ddf/4b023dad-a6c0-4a1e-89ea-5313eaca3ffb>). Anthony picked themes #3 (Shattered Dyson) and #1 (Redline Frontier), then approved the hybrid: *"Let's go hybrids and send it."*

**Pitch.** Redline Frontier's three-way war, fought across the broken floating shards of an ancient megastructure. Gritty human marines and mechs, a burrowing swarm and ancient sentinels, with the vertical tabletop feel of Shattered Dyson.

### 4.1 Setting and lore

- The Redline Corps comes to mine fusion crystal from the shards of a shattered orbital megastructure, drifting above a frontier world.
- Deep inside the shards, the Varn Brood has nested for ages, tunneling through the old decks. The mining wakes it.
- The Aegis Wardens, ancient machines built into the megastructure to quarantine the Brood, power back on and treat humans and Brood alike as breaches.
- Shards are linked by old tether anchors. Whoever holds the bridges decides where the war is fought, and the Brood can tunnel up through a deck from below.

### 4.2 Factions

| Aspect | Humans — Redline Corps | Rival 1 — Varn Brood | Rival 2 — Aegis Wardens |
| --- | --- | --- | --- |
| Core fantasy | Armored frontier marines, mechs and drop-pods | A living hive that tunnels through the shards | Ancient machines guarding the megastructure |
| Economy twist | Haulers mine crystal; hall drills boost production | Tenders spread resin that speeds Brood and hides tunnels | Drones draw power from pylons built into the shards |
| Movement and map control | Drop-pods land on any visible deck; builds tether bridges | Tunnels between levels and surfaces behind lines | Pylon network across decks; strong near its anchors |
| Signature unit | Siege Mech with drop-pod support | Burrow Maw: erupts through a deck | Sentinel Colossus: shielded walker |
| Weakness | Exposed on bridges | Fragile in the open | Slow to reposition between shards |

The player commands the human **Redline Corps**. The Brood and the Wardens are the AI rivals, each with a clear look: chitin and resin against cold metal and light.

### 4.3 Five-trial campaign outline (approved design)

| Trial | Map | Arc |
| --- | --- | --- |
| I · First Landing | Shattered Mesa shard | Land the corps, raise the Command Rig, drive off a Brood pack. |
| II · Two Doctrines | Twin Spires stacked shard | Choose Breach or Bulwark. Learn to lean around stacked decks. |
| III · Bridge the Shards | Mirror Atoll linked shards | Build a tether bridge and a forward outpost, and hold the crossing. |
| IV · The Quarantine Wakes | Frost Rift shard | Warden waves and Brood tunnels from below; claim a dormant Warden. |
| V · The Core Shard | Sun Basin core | Three-way fight for the fusion core. |

The design notes that the five trials reuse the campaign already in the repo, with its maps, difficulty steps and objective checks. The campaign currently in `src/sim/campaign.ts` still uses the Phase 1 trial titles (I · First Doctrine, II · Armory Doctrine, III · Forward Supply, IV · Rime Siege, V · Caldera Finale) and Brood-only win objectives; the rewrite to this outline is Phase 4 work.

### 4.4 Mutually exclusive doctrines

The Armory's one permanent choice becomes a corps doctrine, keeping the existing lockout.

| Doctrine | Unlocks | Playstyle |
| --- | --- | --- |
| **Breach Doctrine** (from Lance) | Rifle Troopers, Railgun Marksman, drop-pod raids onto other decks | Fast, long reach, strikes across shards |
| **Bulwark Doctrine** (from Plate) | Bulwarks, Siege Mech, bridge turrets | Holds decks and bridges, cracks enemy rigs |

**Why the lock makes sense:** One fusion reactor powers the Armory. Breach fits drop-racks and railguns; Bulwark fits armor presses and siege frames. It cannot be refitted mid-match, and a second Armory shares the reactor, so the other doctrine stays closed.

Current in-game details (`docs/TECH_TREE.md`): Breach gives Rifle Troopers +15% range/rate of fire and the Railgun Marksman (relic: Rail Core). Bulwark gives Bulwarks +20% HP / 15% armor and the Siege Mech (relic: Siege Core). Riggers still come from the Command Rig either way. The rival also commits its Armory to a readable doctrine (Scout → Breach, Siege → Bulwark, Balanced → seeded).

### 4.5 Migration mapping (Glassreach → Shattered Frontier)

| Before (Glassreach) | Shattered Frontier | Notes |
| --- | --- | --- |
| Foundry | Redline Command Rig | Same base heart |
| Armory | Armory with doctrine lever | Lance/Plate becomes Breach/Bulwark |
| Waystation | Forward Outpost or bridgehead | Drop-off and repair kept |
| Prism Spire | Auto-turret | Same role |
| Sun Obelisk | Fusion Core | Center prize |
| Dormant Relic Warden | Dormant Aegis Warden | Repaired and claimed |
| Shardglass, Fluxwell, Sunstone | Crystal, Fuel, or Crystal + Fuel | Two-resource option stays open (§8) |
| Hall drills | Corps workshop jobs | Kept and reskinned |
| Six biomes | Six shard types, flat first, stacked later | Ship the theme before the vertical maps |
| Umbra AI | Brood or Warden rival | Temperaments kept |

### 4.6 VR-first mechanics and desktop/iPhone parity

| # | VR mechanic | Detail |
| --- | --- | --- |
| 1 | Lean around and under shards | Grab and tilt the shard cluster to see stacked decks and the underside, where tunnels break through. |
| 2 | Drop-pod beacon toss | Toss a beacon onto any visible deck to land a pod with troopers. |
| 3 | Physical tether bridges | Pull a tether from one shard anchor to another to link them. |
| 4 | Tunneling threat alerts | Dust trails and a haptic rumble warn that the Brood is tunneling under a deck. |
| 5 | Trench-level zoom and doctrine lever | Scale down to close-up fights; pull the rim lever to choose a doctrine. |

(Drawn attack arcs are also part of Phase 2; see §5.2.)

| Mechanic | VR | Desktop | iPhone touch |
| --- | --- | --- | --- |
| Lean around and under | Grip-grab and tilt | `[` / `]` tilt, `G` cycle lean | Lean buttons |
| Drop-pod beacon toss | Grab beacon, toss onto deck | Press power key, click target | Tap power button, tap target |
| Build tether bridge | Grab tether, pull anchor to anchor | Press bridge key, click both anchors | Tap bridge button, tap both anchors |
| Read tunneling threat | Dust trails and hand rumble | Dust trails on mesa and minimap | Dust trails on mesa and minimap |
| Trench-level zoom | Two-hand scale | Mouse wheel | Pinch |
| Choose doctrine | Pull the rim lever | Press 1 or 2 with Armory selected | Tap Breach or Bulwark |
| Level focus | Point at a deck | Tab cycles levels | Tap the level pip |

The parity table is the design intent. PR #48 implemented the beacon, trench zoom, and lever with its own bindings (`O`, `Y`, `K`, wrist/side-rail buttons; see §2.2), which differ in places from this table. Treat the implementation's documented controls as what exists, and keep all three platforms working.

**Effort estimate from the design:** Medium first, high later. Phase 1 ships the Redline theme on today's flat mesas; stacked shards and tethers come after, so the wow arrives early without blocking on vertical maps.

---

## 5. Phased roadmap (Phases 1–4)

| Phase | Scope (design Page) | Status |
| --- | --- | --- |
| **Phase 1: Redline theme and silhouettes** | Human, Brood and Warden models, renames, combat effects and sounds on the current maps. | **Done** — merged via PR #47 (`fa9a9e4`). |
| **Phase 2: VR tabletop interactions** | Beacon toss, trench zoom, doctrine lever, attack arcs, with desktop and iPhone parity. | **Open** — PR #48, awaiting Anthony's decision and unconfirmed video proof (§2.2). |
| **Phase 3: Floating shards and tethers** | Stacked shard maps, level focus, lean-under camera, tether bridges, Brood tunneling alerts. | **Not started.** |
| **Phase 4: Doctrines, campaign and polish** | Doctrine powers, five rewritten trials, three-way balance, Quest performance. | **Not started.** |

### 5.1 Phase 1 — Done
See §2.1.

### 5.2 Phase 2 — Open (PR #48)
See §2.2 for the four features and exact controls: drop-pod beacon, trench-level zoom, Armory doctrine lever, drawn attack arcs, each with VR / desktop / iPhone input.

### 5.3 Phase 3 — Next (not started)
- **Floating stacked shards:** multi-level shard maps (vertical geometry and pathfinding between levels).
- **Lean-under camera:** grab and tilt the shard cluster to look under decks.
- **Level focus:** point at a deck in VR; `Tab` cycles levels on desktop; tap the level pip on iPhone.
- **Physical tether bridges:** pull a tether from one shard anchor to another (desktop: bridge key, click both anchors; iPhone: bridge button, tap both anchors).
- **Brood tunneling alerts:** dust trails plus a low haptic rumble in the nearest hand; desktop/iPhone show dust trails on the mesa and minimap.

### 5.4 Phase 4 — After Phase 3 (not started)
- Doctrine **signature powers**.
- **Five-trial campaign rewrite** to the approved outline (§4.3).
- **Balance pass** (three-way balance).
- **Quest performance and polish.**

---

## 6. Menu redesign spec (draft — awaiting sign-off)

> **Status: DRAFT. Not approved by Anthony and not sent for build. The menu redesign is on hold until he signs off.**

### 6.1 Constraints
- At most **4 levels** deep.
- **Fewer, larger buttons.**
- At most **12 lines** on screen at any one time.
- A distinct **command-slate** look: a 2×2 grid of beveled tiles, visually different from Anthony's other recent game.
- **Paged, never scrolling.**
- **One focal primary action** per screen.

### 6.2 Current menu on `main` (for reference)
`src/ui/menu.ts` currently shows a title with **Quick Start**, **Select Map**, and **Settings**. Select Map includes Challenge Level, Rival temperament, Rival faction, Board Rules, and Mesa Seed. Settings lists Sound Effects, Camera Speed, Corps Livery, Training Drills, Pulses, VR Aiming, Table Ergonomics, and Input Bindings (Open Controls), plus a Developer Tools entry. Other menu code lives in `src/ui/settings.ts`, `src/ui/controls-menu.ts`, and `src/ui/dev-menu.ts`.

### 6.3 Proposed tree

**Level 1 — Title Deck** (2×2 tiles)

| | |
| --- | --- |
| **Quick Drop** (primary) | **Campaign** |
| **Skirmish** | **Settings** |

**Level 1 — Pause Deck** (in-match; 2×2 tiles)

| | |
| --- | --- |
| **Resume** (primary) | **Restart** |
| **Settings** | **Exit to Title** |

**Level 2 — Campaign:** 5 trial cards (Trials I–V) + **Back**.

**Level 2 — Skirmish Setup:** steppers for **Shard**, **Difficulty**, and **AI Style**, then **Launch Drop** (primary) + **Back**.

**Level 2 — Settings Hub:** **Audio & Feel**, **Controls**, **VR & Camera**, **Back**, plus a small corner **Dev** icon.

**Level 3:**
- **Audio & Feel**
- **VR & Camera**
- **Controls**

**Level 4 (deepest allowed):** **Remap Keys**, paged at 4 rows per page.

---

## 7. Architecture, key files, and commands

### 7.1 File map (`main` @ `fa9a9e4`)

```
.github/workflows/pages.yml   CI on PRs + build/deploy to GitHub Pages on push to main
README.md                     Overview, run steps, controls for desktop / iPhone / VR, workshop jobs, deploy
index.html, studio.html       App entry and asset studio entry
dev/index.html                Dev page entry
asconfig.json                 AssemblyScript build config
vite.config.ts                Vite config (base '/vr-rts/', main + dev inputs)
tsconfig.json, package.json, package-lock.json
docs/
  CONTROLS.md                 Action/binding/profile/context model and full controls audit
  TECH_TREE.md                Armory doctrine (Breach vs Bulwark) explanation
  DESIGN_RESEARCH.md          Design research notes
  ASSETS.md                   Asset manifest and .glb swap
  ASSET_REVIEW.md             Asset version review / gallery
art/briefs/                   Art briefs (armory, courier, dart, foundry, rampart, waystation)
art/iterations/               Asset iteration contact sheets, critiques, stats
public/
  assets/manifest.json        Asset manifest (procedural by default, optional .glb)
  assets/{buildings,props,resources,units}/…   Asset descriptors (old Glassreach ids)
  favicon.svg, manifest.webmanifest, sw.js
src/
  main.ts, globals.ts, game.ts (~123 KB, main game loop/orchestration), style.css
  assets/                     Procedural mesh builders (approved.ts, catalog.ts, registry.ts,
                              placeholders.ts, rigkit.ts, structkit.ts, per-asset build.ts)
  audio/                      sfx.ts (procedural WebAudio), haptics.ts
  gallery/                    Asset gallery / showroom and reviews
  input/                      actions.ts, router.ts, profiles.ts, desktop.ts, xr.ts, pick.ts,
                              lean.ts, touch-tap.ts, index.ts
  render/                     view.ts (~135 KB, Three.js scene), materials.ts
  sim/                        sim.ts (~102 KB), defs.ts, map.ts, ai.ts, campaign.ts, kernels.ts (JS fallback)
  studio/main.ts              Asset studio
  theme/                      frontier.ts, silhouettes.ts (Shattered Frontier theme layer)
  training/                   Corps workshop jobs (session, rooms, props, carry, catalog, demo, boosts, scenes)
  ui/                         menu.ts, hud.ts, settings.ts, controls-menu.ts, dev-menu.ts,
                              context-commands.ts, coach.ts, role-hints.ts, fps.ts
  wasm/assembly/nav.ts        AssemblyScript navigation kernel → src/wasm/pkg/nav.wasm
  wasm/native.ts              Typed wrapper
tests/
  sim.spec.ts, courier.spec.ts, bindings.spec.ts, touch-tap.spec.ts, ear.spec.ts   (node tests)
  xr/                         Playwright + IWER specs for desktop, touch (iPhone), controllers, hands,
                              wrist, remap, drills, gallery, VR playtest; records WebM per group
tools/
  playtest.ts                 Automated sim playtest
  snap.ts                     Snapshots
  render-asset.ts, iterate-assets.ts   Asset rendering / iteration / check
  capture-drills.ts, capture-pillars.ts
```

PR #48 additionally adds `src/sim/phase2.ts`, `src/render/phase2fx.ts`, `tests/phase2.spec.ts`, `tests/xr/phase2.spec.ts`, `tests/xr/phase2-touch.spec.ts`, and `tests/xr/phase2-vr.spec.ts`.

**Input model** (`docs/CONTROLS.md`): every game function is a named **action**. A key, mouse gesture, controller button, stick axis, or hand gesture is a **binding**; the active **profile** plus **context** (`battlefield`, `placement`, `menu`) decides which action an input runs. New features should be added as actions with bindings for all three platforms.

**Wasm:** pathfinding, flow fields, fog stamps, separation, and movement integration run in AssemblyScript/Wasm; orders, combat, training, placement, and AI stay in TypeScript. If Wasm fails, `src/sim/kernels.ts` runs instead.

### 7.2 Commands (`package.json`)

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Build Wasm, start Vite dev server at `http://localhost:5173/vr-rts/` |
| `npm run build:wasm` | `asc --config asconfig.json --target release` |
| `npm run build` | Build Wasm, `tsc --noEmit`, `vite build` |
| `npm run preview` | Preview the production build |
| `npm test` | Build Wasm, then run `tests/sim`, `courier`, `bindings`, `touch-tap`, `ear` specs |
| `npm run playtest:sim` | Automated simulation playtest (`tools/playtest.ts`) |
| `npm run playtest:vr` | Playwright VR playtest |
| `npm run playtest` | `playtest:sim` + `playtest:vr` |
| `npm run test:smoke` | Playwright desktop, dev, controllers, wrist specs |
| `npm run test:xr` | Full Playwright + IWER suite; records a WebM per group under `tests/xr/artifacts/` |
| `npm run snap` | Snapshot tool |
| `npm run render:asset -- courier --version v4` | Render an asset version |
| `npm run check:assets` / `npm run iterate:assets` | Asset checks / iteration |

### 7.3 CI and deploy
`.github/workflows/pages.yml` runs on pull requests, pushes to `main`, and manual dispatch. Steps: check assets → `npm test` → sim playtest → build → Playwright Chromium → XR control and gallery proofs → upload XR videos (`xr-control-videos`). Only pushes to `main` upload and deploy the Pages artifact. **Do not change the Vite base `/vr-rts/`** unless the Pages URL changes.

### 7.4 Existing docs to read next
- [`README.md`](README.md) — overview, controls for all three platforms, workshop jobs, deploy.
- [`docs/CONTROLS.md`](docs/CONTROLS.md) — full binding model and audit.
- [`docs/TECH_TREE.md`](docs/TECH_TREE.md) — Breach vs Bulwark doctrine.
- [`docs/DESIGN_RESEARCH.md`](docs/DESIGN_RESEARCH.md) — design research.
- [`docs/ASSETS.md`](docs/ASSETS.md) and [`docs/ASSET_REVIEW.md`](docs/ASSET_REVIEW.md) — asset pipeline and review.

Note: some internal ids and asset folder names still use old Glassreach terms (e.g. `courier` = Rigger, `dart` = Rifle Trooper, `rampart` = Bulwark, `foundry` = Command Rig, `waystation` = Forward Outpost, `spire` = Auto-Turret).

---

## 8. Open decisions and explicitly unapproved changes

### 8.1 Open decisions (not yet locked — ask Anthony)
1. **PR #48:** whether to verify/add video proof and merge it, and what comes after (pause, Phase 3, or hold).
2. **Menu redesign:** approve, revise, or reject the draft tree in §6.
3. **Flat maps first vs stacked shards timing:** flat first gets the new theme on screen sooner; shards first delivers the VR wow earlier but takes longer. (The roadmap currently assumes flat first, with stacked shards in Phase 3.)
4. **Two resources or three:** streamlining to two (**Crystal** and **Fuel**) is simpler to read; keeping three (**Crystal**, **Fuel**, **Alloy**) leaves today's economy untouched. The game currently uses three.

### 8.2 Explicitly NOT approved — do not implement unless Anthony asks
Two one-line balance fixes were proposed and **never approved**:
- Delay the enemy's (formerly "Umbra") **first march to about 150 s**.
- Count **queued Couriers** (now Riggers) in the enemy's **Courier train check**.

Leave both alone unless Anthony explicitly asks for them.

---

## 9. Recommended first steps for the next AI

1. **Read** this file, then `README.md`, `docs/CONTROLS.md`, and `docs/TECH_TREE.md`. Check out `main` and run `npm install`, `npm test`, `npm run build`, and `npm run test:xr` to confirm a clean baseline.
2. **Check GitHub** for the current state of `main` and [PR #48](https://github.com/atj1979/vr-rts/pull/48).
3. **Ask Anthony which to do first** — do not decide for him:
   - **(a) PR #48:** verify or produce simulated-input video proof of the four Phase 2 features on VR, desktop, and iPhone; show it to him; merge only if he approves.
   - **(b) Menu redesign:** get his sign-off (or revisions) on the draft tree in §6 before building anything.
   - **(c) Phase 3:** begin stacked shards, lean-under camera, level focus, tether bridges, and Brood tunneling alerts — only after he says so.
4. For any work you do: keep VR / desktop / iPhone parity, record simulated-input video proof, keep the tech tree mutually exclusive in a way that makes sense, follow the menu rules, use only original assets, and describe only what the proof shows.
