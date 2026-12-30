# Tree export imports

## 1.0.1

- Source: GGG export commit [`1a72b08b75823aae3110523a81f164a99511e7e7`](https://github.com/grindinggear/poe2-skilltree-export/commit/1a72b08b75823aae3110523a81f164a99511e7e7) (2026-12-23T21:32:56Z).
- Commit: `1a72b08b75823aae3110523a81f164a99511e7e7` (2026-12-23).
- Tag: none. GitHub's latest published release/tag still points to `1.0.0` (`73854d1`); this commit was pushed without a matching release. The live 1.0.1 patch (released 2026-12-23) is corroborated by multiple mirrors (game8, dsogaming, dadsofexile, mgn.gg); the official GGG forum thread could not be located — the Early Access forum listing appears cached as of mid-December. (Forum thread 606867 is PoE 1's 1.0.1 notes from 2013, not PoE 2.)
- Imported on: 2026-12-26.
- Destination: `public/trees/1.0.1/`, copied from the immutable commit's source archive.
- `data.json` SHA-256: `568b170cc9eccdefd9a83aef051d8e047eafca1badd6016e0e77e22a839e4e9b`.
- All 42 files (data.json, 40 assets, README) are preserved unmodified and verified byte-for-byte against the staged archive (`diff -r` clean).

The 1.0.1 export becomes the default version. 1.0.0, 0.5.5, 0.5.2, 0.5.1, and
0.5.0 remain available for existing shared builds and saved configurations.

Compared with 1.0.0, the export has 5,630 nodes (38 added, 1 removed) and 6,638
edges (26 additional). Classes and ascendancies are unchanged (same 10 classes /
22 ascendancies, including Duelist and Shadow).

### Tree-modifying mechanics changes vs 1.0.0

- **Path Seeker restored** (16433, Ranger3). It returns to the old-style
  `isMultipleChoice` encoding with real in-tree option nodes: `out` is
  `["36676", "57253", "12795"]` (Passive Points, Path of the Warrior, Path of the
  Sorceress), the two +4-passive option clusters return (groups 2012 / 2007), and
  downstream nodes 38646 / 3936 / 4739 / 44871 are rewired through the options.
  This reverses the 1.0.0 removal, which the 1.0.0c hotfix (2026-12-17, upstream
  `c3f507b`) addressed as "Path Seeker not functioning". The old-style
  direct-pick flow in `src/interaction/pathing.ts` handles it; the options route
  into other regions. See [passive tree effects](passive-tree-effects.md).
- **Shaper of Winter removed** (18849) — the only removed node. Shaper of Storms
  (39640) now connects `out: ["29398"]`, matching the 1.0.1 Shaper merge.
- **19 floating campaign-reward nodes added**, all with `QuestFlagRewardPassive*`
  ids, no icon, no edges, and `isFree` (12 plain + 7 variant hubs: Tattoo of
  Ngamahu 7855, Clan Relics 22820, Tattoo of Tawhoa 30762, Venom Draught 52660,
  Tattoo of Tasalio 61559, Karui Lesson 61963, Goddess of Justice 64768). These
  are granted outside the tree by quest flags. **Implemented on this branch**
  (2026-12-30): normalization derives `TreeData.questRewardKeys` from the id
  prefix; allocation is direct (no path) and Main-only; the 7 variant hubs use
  the existing picker; each allocated quest key seeds the connectivity cascade
  as its own walk root so it is never pruned. Rendering uses app-owned art in
  `public/quest-art/` (icons, bonus discs, GoldenNumber 1/2/3 badges extracted
  from GGG game files via the PoB2 project — see `public/quest-art/ATTRIBUTION.md`
  and `scripts/gen-quest-art.mjs`), because the export's quest `skillOverrides`
  rows carry blank icons and the GGG release ships no tree art for them. The
  deployed cvenzin/poe2-skilltree app excludes them in `normalize.ts`; this
  branch does not. See [passive tree effects](passive-tree-effects.md).
- **Entwined Realities radius text changed** (32905, Druid1): "Medium Radius" →
  "Very Large Radius". The app originally kept version-independent radii (flat
  Medium 1380 for every version) and left the gap documented per a 2026-12-28
  decision, but that decision was **superseded the same day**: Pass 1 now derives
  version-aware radii (`src/data/radii.ts` — multiplier keyed by version line,
  tier parsed from the stat wording). Data evidence: the maximum node-to-keystone
  `keystonesInRadius` distance is 1379 in 0.5.5 but only 965 in 1.0.0/1.0.1,
  within identical world coordinates — a 0.7× ratio. This matches POB2's radius
  tiers (Small 1000, Medium 1150, Large 1300, Very Large 1500) under the distance
  multiplier: 1.2 for 0.5.x (Medium 1380) versus 0.84 for 1.0.x
  (`PassiveTreeJewelDistanceMultiplier = 0.84` in the current GameConstants
  export; Medium 1150 × 0.84 = 966, matching the data). The 1.0.1 Very Large
  Entwined radius is therefore 1500 × 0.84 ≈ 1260 world units. See
  [passive tree effects](passive-tree-effects.md).
- **72 existing nodes changed**: 49 stat changes, 17 name changes, 4
  `variantEffects` wording-only, 3 `grantedSkill` text, 9 in-edge / 6 out-edge
  changes, and 2 position changes. Cross-checked against the 1.0.1 patch notes
  (Explosives Expert 27417, Infinite Incantation 64037, Harmony of Elements
  16395, Prospero's Pact moved to 9609, and the trap changes).
- **Jewel-socket artwork dropped.** 1.0.1 `frame.json` packs 31 frames (down 9
  from 1.0.0's 40): all six `JewelSocketClusterAlt*` and three `JewelSocketAlt*`
  frames are removed, while the three `JewelFrame*` bezels remain. The 67
  jewel-socket nodes still exist.

Counts: `isFree` 10 → 29, old-style `isMultipleChoice` hubs 1 → 2,
`isMultipleChoiceVariant` hubs 15 → 21, `isMultipleChoiceOption` nodes 3 → 5,
`skillOverrides` 324 → 337.

### Compatibility changes

- `src/data/versions.ts`: `VERSIONS` and `DEFAULT_VERSION` updated to include
  1.0.1 as the default.
- `src/render/frameForNode.ts`: `spritesForNode(node, state, frames?)` lets jewel
  sockets fall back to the `JewelFrame*` bezel when `JewelSocketAltNormal` is
  absent from the atlas. 0.5.x and 1.0.0 keep their original `JewelSocketAlt*`
  artwork (the fallback only triggers when the keys are missing).
- `src/render/tree/nodes.ts`: `frameAvailability` wires the atlas frame set into
  `spritesForNode` so the fallback can test key presence.
- No top-level or node schema fields were added; the 1.0.0 structure is unchanged.

### Test updates

- `tests/variant-choice.test.tsx`: new 1.0.1 suite — Path Seeker old-style outside
  picker scope (direct pick), 21 picker hubs, direct-pick commit + option-swap
  flow.
- `tests/export-compatibility.test.ts`: resolves every rendered frame key against
  the packed atlas (validates the JewelFrame fallback for 1.0.1).
- `tests/build-rules.test.ts`: weapon-Master far target includes 1.0.1;
  severed-Oracle refund skipped for 1.0.0 and 1.0.1.
- `tests/passive-effects.test.ts`: radius-dependent node `4914` for 1.0.x.
- `tests/instilling.test.ts`: expected Blighted count 18 for `1.0*`.
- `tests/variant-choice.test.tsx` and `tests/weapon-masteries.test.ts`: inert
  filters exclude 1.0.0 and 1.0.1.
- The 7 skipped tests are the 1.0.0-only Path Seeker/Pathfinder scenarios (5) plus
  severed-Oracle refunds for 1.0.0 and 1.0.1 (2); those scenarios are dead in
  1.0.x because the Flail cluster moved.

### Verification status

- **`npm test`: passed** — 541 passed, 7 skipped (548 total) across 35 files.
- **`npm run build`: passed** (tsc + vite).
- **`npm run lint`: passed** (oxlint, no findings).
- Data checks: 5,630 nodes / 6,638 edges reconstruct from `out` arrays; all 42
  files byte-identical to the staged archive; SHA-256 recorded above.

**Browser verification: passed** (Vite dev server, in-app preview browser; no
console errors and no failed requests):
- 1.0.1 loads as the default on a clean state (no saved build or share hash):
  Game patch = 1.0.1, the version selector lists all six versions, the default
  class (Witch) loads, and the tree renders.
- Every 1.0.1 atlas request succeeds: 100 requests, 0 failures (frame.json,
  skills.json, skills-disabled.json, class backgrounds, data.json).
- Version switching round-trips: 1.0.1 → 0.5.5 (10 requests to 0.5.5 assets, 0
  errors) → back to 1.0.1 (0 errors, 0 failed requests).
- A leftover autosaved 1.0.0 draft correctly shows "Patch 1.0.1 available /
  Update a copy", confirming `DEFAULT_VERSION` is 1.0.1.
- Not covered in-browser: canvas node interactions (Path Seeker direct pick,
  variant picker, jewel-socket frames) — the Pixi canvas is not DOM-addressable
  for coordinate clicks; these are covered by the regression suite
  (`variant-choice`, `export-compatibility`). Mobile pan/zoom is unchanged.

**Remaining limitations** (the Entwined Realities radius gap was resolved by
Pass 1 — version-aware radii; see the mechanics diff above and
[passive tree effects](passive-tree-effects.md)):
- **37 disconnected nodes** (kept visible per the 2026-12-28 decision; the vision
  is a fully passive tree planner where players can see all nodes for information):
  - **19 `QuestFlagRewardPassive*`**: **implemented** — free allocation in Main,
    choice picking for the 7 variant hubs, real in-game art (see the mechanics
    diff above). Players still do not technically "finish quests"; allocation is
    a planner convenience, mirroring the in-game refund/reselect flow.
  - **10 `DeliriumAnoint_*`**: disconnected in export, but players allocate via
    **anoint feature** on equipment (mostly amulets). Future: show what could
    potentially be anointed in game (user will decide when to implement).
- **Project vision**: full planner including passive tree + equipment + skills, to
  become a web-based Path of Building (PoB) replacement for theory build crafting.
  Anointing support is future work (user will decide when to implement).
- The 7 skipped scenarios have no direct 1.0.x coverage; the underlying mechanics
  remain covered by older-version runs and synthetic-tree unit tests.

## 1.0.0

- Source: [GGG release 1.0.0 "Conqueror's of Wraeclast"](https://github.com/grindinggear/poe2-skilltree-export/releases/tag/1.0.0).
- Commit: `73854d1d3484e99dac5a4f82f3b6e0ab9ee45c18` (2026-12-11).
- Tag: `1.0.0`.
- This is the full-release export for Path of Exile 2: Conqueror's of Wraeclast,
  documented in [GGG's 1.0.0 patch notes](https://www.pathofexile.com/forum/view-thread/4023062).
- Imported on: 2026-12-11.
- Destination: `public/trees/1.0.0/`, copied from the release tag's source archive.
- `data.json` SHA-256: `765bcfa6f95d7361d8f0dbd820a38b32fe0a02ecf616bfbac75eba4b8e0f5966`.
- All 40 upstream asset files, data, and README are preserved unmodified.

The 1.0.0 export becomes the default version. Versions 0.5.5, 0.5.2, 0.5.1, and
0.5.0 remain available for existing shared builds and saved configurations.

Compared with 0.5.5, the export has 5,593 nodes (440 additional) and 6,612 edges
(536 additional). Two new playable classes are introduced: **Duelist** (Master at
Arms, Knight) and **Shadow** (Assassin, Infiltrator), bringing the total to 10
playable classes with 22 ascendancies. The export adds `background-duelist` and
`background-shadow` atlas files.

### Schema changes

The 1.0.0 export introduces a significant structural change:

1. **Top-level `edges` array removed**: The export no longer includes a top-level
   `edges` array. Edges are now represented per-node via the `connections` field
   and the `out`/`in` arrays.

2. **Node `connections` field added**: 1,786 nodes include a `connections` array
   with edge data (`to`, `orbit`, `orbitX`, `orbitY`). This replaces the subset of
   top-level edges previously referenced by `node.edges`.

3. **Node `edges` field removed**: Nodes no longer carry an `edges` field with
   indices into a top-level array.

4. **Node `out`/`in` arrays retained**: The `out` and `in` arrays remain as the
   authoritative list of outgoing and incoming node connections.

5. **`isMultipleChoiceVariant` / `variantEffects` added**: 15 ascendancy
   notables carry a new variant-selection encoding — `isMultipleChoiceVariant:
   true` plus a `variantEffects[]` array (an `effect` id and the full
   `grantedSkill` record). Distinct from the old `isMultipleChoice` + option-node
   hubs (34566). Only "Lessons in War" (635) has effects that gate other nodes;
   see [passive tree effects](passive-tree-effects.md).

### Compatibility changes

The application adapters were updated to handle the new structure:

- `src/data/types.ts`: Made `edges` optional in `RawTreeData` and `TreeNode`; added
  `connections` field to `TreeNode`.
- `src/data/loader.ts`: Made `edges` optional in the sanity check; validates it only
  when present.
- `src/data/normalize.ts`: Reconstructs edges from node `out` arrays when the
  top-level `edges` array is absent, enriched with orbit data from `connections`
  when available.

### Tree-modifying mechanics changes vs 0.5.5

The 1.0.0 export changes several mechanics that the regression tests encode. These
are legitimate game changes, not adapter bugs:

- **Path Seeker is no longer multiple-choice.** In 0.5.5 the Ranger3 "Path Seeker"
  hub (16433) offered three options: Path of the Sorceress (12795, +4 passives),
  Path of the Warrior (57253, +4 passives), and Passive Points (36676, +1). In
  1.0.0, 12795 and 57253 are **removed**; the hub keeps only 36676 and is no longer
  flagged `isMultipleChoice`. The "Can Allocate Passive Skills from …" mechanic is
  gone from the export entirely. The only remaining multiple-choice hub is
  Duelist1's "Traditions of Combat" (34566).
- **Largest `grantedPassivePoints` is now +1.** The +4 Path Seeker options were the
  only sources above +1; 1.0.0's granted-passive nodes (11335, 47190, 34463, 12183,
  36676) each grant +1.
- **Oasis (25100) moved.** Shock Chance (4) is now 2341 world units from Oasis,
  outside the 1380 medium radius, so it is no longer a radius-allocatable dependent.
- **Oracle Flail Damage cluster moved.** Flail Damage (33393) and Ball and Chain
  (42914) shifted out of keystone 61942's radius (`keystonesInRadius` cleared).
- **Instilling (Blighted) node count** rose from 17 to 18.
- **Weapon Master** (8272, `weaponPassivePointsGranted: 100`) is unchanged, but the
  shortest Mercenary path to Bond of the Ape (712) is now 20 nodes (was 25), so the
  >24-specialization regression needs a farther target.
- **Manifold Master (50042, Duelist1) grants an additional weapon set.** The
  notable (`AscendancyDuelist1ThreeWeaponSetsNode_`) reads "Gain an additional
  Weapon Set / Select 1 free Weapon Mastery for each Weapon Set" and converts 6
  passive points into weapon-set points. It connects out to seven free Weapon
  Mastery nodes (`isFree`, `hideConnection`, Duelist1). Normalization derives the
  anchor and mastery keys from the table ID; Weapon Set 3 is a full weapon set
  holding ordinary passives plus one free mastery, and exists only while the
  notable is allocated. The mechanic is absent from 0.5.x exports. See
  [weapon-set support](weapon-set-support.md) and
  [passive tree effects](passive-tree-effects.md); regressions live in
  `tests/weapon-masteries.test.ts`.
- **Lessons in War (635, Duelist1) grants a choice of three warband skills.**
  The notable carries `isMultipleChoiceVariant` with three `variantEffects`
  (effects 19007/19993/20051 → "Forge of the Molten One", "Tempest of the
  Snowy Peaks", "Conduit of the Stormy Seas"; display name is
  `grantedSkill.typeLine`). Each effect gates four support passives through
  `unlockConstraint` (twelve Duelist1 notables connecting back to the hub);
  effect ids are not node keys, so the gates fail closed until a skill is
  chosen. The hub's out-edges also carry four blank "Warband:" placeholder
  notables (36093/2714/56149/65349, "Select a Warband to reveal new Passive
  Skills"), derived structurally as `variantPlaceholderKeys` and hidden once
  the hub is chosen; and `skillOverrides` keyed by the effect ids carry the
  chosen-state display swap (warband name, medallion icon, "Grants Skill"
  stat, flavour). 1.0.0 has fifteen `isMultipleChoiceVariant` hubs, but only
  this hub's effects gate nodes — normalization derives `variantChoiceHubs` /
  `variantEffectHubs` and the rest stay ordinary notables. The mechanic is
  absent from 0.5.x exports. See
  [passive tree effects](passive-tree-effects.md); regressions live in
  `tests/variant-choice.test.tsx`.

Implemented across every bundled version (the mechanic exists in 0.5.x too):
**class/ascendancy display overrides**. Shared-start classes show different
passives at a few positions — e.g. Witch and Sorceress swap "Minion Life" and
"Mana Regeneration Rate" four hops from their shared start, one-for-one. The
export encodes this via `classes[].overridePairs` / `ascendancies[].overridePairs`
(1.0.0: 223 class + 13 ascendancy pairs; 0.5.x: 61 + 13). The planner resolves
those display swaps for tooltip, inspector, search and canvas sprites; base node
keys remain the allocation identity. See `docs/passive-tree-effects.md`.

### Test updates

Regression tests were made version-aware so older exports keep their original
assertions while 1.0.0 reflects the new tree:

- `tests/instilling.test.ts`: expected Blighted count is 18 for 1.0.0 (17 otherwise).
- `tests/build-rules.test.ts`:
  - Weapon Master uses target `15083` (Power Conduction, 40-node path) for 1.0.0;
    `712` for older versions.
  - Passive-bonus test uses Ranger3 node `12183` (+1 → cap 124) for 1.0.0; `12795`
    (≥127) for older versions.
  - Skipped for 1.0.0 only (scenario removed/restructured): Pathfinder option
    round-trip, Path Seeker backwards-route recovery, Path Seeker option pruning,
    Path Seeker set1/set2 isolation, and severed-Oracle-keystone refund.
- `tests/passive-effects.test.ts`: radius-dependent node is Deep Chalice (`4914`,
  inside Oasis's 1.0.0 radius) for 1.0.0; Shock Chance (`4`) for older versions.

### Verification status

Verification ran with Node.js 22.21.0 / npm 10.9.4 (prebuilt binary staged under
`/tmp/opencode/`).

- **`npm test`: passed** — 417 passed, 6 skipped (423 total) across 32 files. The 6
  skips are the 1.0.0 instances of the removed Path Seeker/Pathfinder/Oracle
  scenarios above; they still run against 0.5.x.
- **`npm run build`: passed** (tsc + vite, ~316ms).
- **`npm run lint`: passed** (oxlint, no findings).
- Data checks: 5,593 nodes and 6,612 edges reconstruct correctly from `out` arrays;
  1,786 nodes carry `connections`; 10 playable classes / 22 ascendancies incl. new
  Duelist and Shadow; all 40 asset files present.

**Browser verification: passed** (Vite dev server, in-app preview browser; no
console errors and no failed HTTP requests in any step):
- 1.0.0 loads as the default; the full tree renders on first load (100 requests,
  zero failures).
- The version selector lists 1.0.0 and all 0.5.x; switching to 0.5.5 and back to
  1.0.0 reloads each export cleanly.
- The new classes Duelist and Shadow select and load their `background-<class>`
  atlases; ascendancy dropdowns populate.
- Search → Alt+Enter inspector → "Allocate path" opened the attribute picker for
  a path containing 14 attribute nodes (17 points); committing with Strength set
  the counter to 17/123 and the attribute default; undo returned 0 and redo
  restored 17.
- Sharing produced `#v=1.0.0&c=Shadow&n=…&at_strength=…&ad=strength`; reloading
  that URL restored the same build (17 passives, Shadow, 1.0.0).
- A saved 0.5.5 build restores its own version, class and allocations.
- Not covered: mobile pan/zoom and hover tooltips on canvas nodes (canvas
  interaction is unchanged by this import).

**Remaining limitations**:
- The 460 nodes whose `connections` targets differ from their `out` arrays were
  resolved by treating `out` as the authoritative edge source and using
  `connections` only to enrich orbit/position data. The ~4,385 edges without
  orbit data render with default geometry (visually verified in the browser).
- The six skipped 1.0.0 scenarios have no direct 1.0.0 regression coverage; the
  underlying mechanics (multiple-choice pruning, radius cascade, weapon-set
  isolation) remain covered by the older-version runs and by the synthetic-tree
  unit tests.
- Class/ascendancy `overridePairs` display swaps are applied in the UI, but the
  in-game `.build` skill-id convention for switchable nodes is unverified, so the
  GGG export/import path still uses base node keys.

## 0.5.5

- Source: [GGG export commit 0.5.5](https://github.com/grindinggear/poe2-skilltree-export/commit/bd87e6512c92b868542eddfb1ba4ea8b6dc2da36).
- Commit: `bd87e6512c92b868542eddfb1ba4ea8b6dc2da36` (2026-09-04).
- This export was committed to `main` without a matching release or tag;
  GitHub's latest published release still points to 0.5.2. The live patch is
  documented in [GGG's 0.5.5 patch notes](https://www.pathofexile.com/forum/view-thread/4000864).
- Imported on: 2026-10-09.
- Destination: `public/trees/0.5.5/`, copied from the immutable commit's source archive.
- `data.json` SHA-256: `b52be9c4f17e4114064255ef1b8c58292e9db0e395d95af235a8d3fef0d44642`.
- All 38 upstream files, including data, matching assets, and README, are
  preserved unmodified and verified byte-for-byte against the staged archive.

The previously bundled 0.5.2 data matches its own release; it was not already
0.5.5 with an outdated label. This import adds 0.5.5 as a separate version and
sets it as the default, preserving 0.5.2, 0.5.1, and 0.5.0 for existing builds.
The version selector and share links derive their version from that selection.

Compared with 0.5.2, the export has 5,153 nodes and 6,076 edges (two additional
icon-less Huntress ascendancy connectors). There are 287 changed existing node
records, mostly Hit stat markup, plus node/group/edge updates, passive names,
and granted-skill metadata. Staunch Deflection gains Deflection Rating equal to
8% of Evasion Rating. Dominus' Providence replaces
`Unaffected by Elemental Weakness` with `30% reduced effect of Curses on you`.
These stats were cross-checked against
[PoE2DB's Staunch Deflection](https://poe2db.tw/us/Staunch_Deflection) and
[Dominus' Providence](https://poe2db.tw/us/Dominus_Providence) pages; those pages
do not expose a patch label, so the pinned GGG export remains authoritative.
The relevant PoE 2 Wiki page could not be read (HTTP 403).

No top-level or node fields were added. Classes, playable ascendancies,
multiple-choice rules, and unlock constraints remain compatible with the
existing adapters. Both skills atlases and their WebP images changed; other
assets are identical to 0.5.2. No application adapter or budget changes were
needed.

Validation: all 87 tests pass across all four bundled exports, including
data/atlas compatibility, allocation/pathing, weapon-set branches, history,
persistence, sharing, attributes, and in-game build export. Production build
and lint pass. The updated import skill passes its frontmatter validator.

## 0.5.2

- Source: [GGG release 0.5.2](https://github.com/grindinggear/poe2-skilltree-export/releases/tag/0.5.2).
- Commit: `1e9eb2d8c1946398c3aaaacfbaead5c75c0d1fa6`.
- Imported on: 2026-10-09.
- Destination: `public/trees/0.5.2/`, copied from the release commit's source
  archive. The release had no separately uploaded export assets.
- `data.json` SHA-256: `f83c94ce7b09f2bfc5b3b1d63523c2ab3d2582d0e964f6aeec34b8b0390abcfe`.
- Upstream data, atlas JSON, WebP images, and README are preserved unmodified.

Compared with the bundled 0.5.1 export, 0.5.2 has the same 5,151 node keys and
6,074 edges, with eight changed node records. Changes include infusion stat
wording, Ice Storm / Lightning Storm stats, and Zarokh's Gift socket wording.
No new top-level or node fields were introduced, and edge topology is unchanged.
Atlas JSON metadata changed; frame definitions and WebP images did not.
Required images, frame keys for all rendered node
states, scales, bounds, playable class starts, and class backgrounds were
checked against the existing adapters.

The new export becomes the default. Versions 0.5.1 and 0.5.0 remain available
for existing shared builds. No application compatibility changes or budget
changes were needed.

Validation: all 38 imported files match the release commit byte-for-byte.
Production build and lint pass. Browser checks covered all eight playable
classes and 22 ascendancies, updated Ice Storm tooltip stats, search/path
preview, click allocation, undo/redo, saved-build reload, shared links with
both weapon sets, all version switches, and an older-version shared link.
Mobile checks covered toolbar/search, long-press suppression, quick-tap
allocation, and touch pan/pinch without unintended allocations. No browser
errors or failed HTTP responses were observed in these checks.

Focused checks against all three bundled versions covered graph endpoints,
weapon-set isolation, dependent-branch cascade pruning, passive and weapon-set
budget rejection, immutable undo/redo snapshots, share round-trips, legacy
saved builds, and unlock constraints. Verification also exposed an existing
renderer lint issue: updating `propsRef` during render. Its update now runs in
the existing class/ascendancy effect, and switching was rechecked in the browser.

