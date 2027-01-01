# PROJECT: SECTOR ZERO: EXTRACTION (Browser Prototype for GamesUp42)

## 1. TECH STACK & CONSTRAINTS
- Stack: React 19, TypeScript (strict), Vite, Tailwind CSS.
- Zero external heavy assets: use crisp inline SVG icons and procedural Web Audio API sound effects (with a Mute toggle in header).
- All currency and prices must be stored and calculated in integers (whole credits, no floats).
- Persist player progress in `localStorage` with a "New Game / Reset Save" button and a "Quick Demo Boost" debug button (hidden behind a small `[DEV]` toggle in footer) so reviewers can test both early and mid-game quickly.
- Responsive UI: must look sharp at `1440x900` and `1024x768` without horizontal scrollbars.

## 2. CORE GAME LOOP (35–50 MINUTES OF CONTENT)
1. **HIDEOUT (Stash & Loadout)**:
   - Stash grid (`6x6`) + Backpack grid (starts at `4x4`, upgradable to `5x4`, `5x5`, `6x5`).
   - Drag-and-drop or click-to-move/rotate (`R` key or button) items of sizes `1x1`, `1x2`, `2x1`, `2x2`, `1x3`.
   - **Adjacency Synergies** (highlighted with green connector lines when placed adjacent):
     - Ammo next to Weapon -> `+25% Combat Power`
     - Medkit next to Bandage/Splint -> `+35% Healing Efficiency`
     - Scanner next to Battery -> `+20% Rare Loot Chance`
     - Armor Plate next to Vest -> `+15 Max Shield`
   - Trader tab (buy gear, sell extracted loot) + Contracts tab (12 progressive quests unlocking next zones) + Hideout Upgrades (expand Backpack, expand Secure Container `1x1` -> `1x2` -> `2x2`, Medstation).

2. **RAID (Risk-Reward Extraction)**:
   - 4 Zones with increasing difficulty & loot tiers:
     1) Perimeter Outpost (Threat 1)
     2) Industrial Depot (Threat 2)
     3) Flooded Metro (Threat 3)
     4) Lab Sector-0 (Threat 4 — Final Boss & Black Box objective)
   - Each raid has 7 nodes (steps). At each node, player sees 2–3 tactical choices (e.g. "Breach Locked Safe [High Loot / High Noise]", "Sneak Past Patrol [Low Risk]", "Search Medbay", "Call Extraction Flare [Available from Node 3+]").
   - Combat & Hazard resolution: deterministic formula based on Weapon Power + Synergies + Armor vs Enemy Threat, plus consumable usage (Medkits/Stimulants directly from Backpack during raid!) and clear combat log.
   - **Extraction Rule**: If HP reaches 0 during raid, player loses everything in Backpack (keeps only items inside Secure Container). Extracting safely transfers all Backpack loot to Stash.

3. **CONTENT VOLUME**:
   - Define at least 32 distinct items across 5 categories (Weapons, Ammo/Mods, Medical, Tech/Tools, Valuables/Artifacts) in `src/data/items.ts`.
   - Define 12 sequential Contracts in `src/data/contracts.ts` guiding the player from first raid to clearing Lab Sector-0.

## 3. CODE QUALITY & VERIFICATION
- Keep all game balance data clean and typed in `src/data/`.
- Run `npm run build` and `npx tsc --noEmit` after every milestone.
- Write a Node verification script `scripts/verify-game.mjs` that validates: all item dimensions fit grids, no duplicate IDs, all contract reward items exist, and economy prices are positive integers.
