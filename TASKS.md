# Task log

## 1.0.1 tree import + variant-picker scope

- **Goal**: Bundle the GGG 1.0.1 skill-tree export as the default version, scoped to
  supporting the new ascendency classes' passive trees (Knight, Master at Arms,
  Infiltrator, Assassin), and ensure variant-choice hubs use the right interaction:
  old-style in-tree-option hubs (Path Seeker, Traditions of Combat) use direct node
  picking; variant hubs keep the picker popup. Lessons in War behavior is
  user-verified and must not regress.
- **Status**: done — implementation, tests, docs and browser verification complete;
  committing on branch `import-1.0.1-fix-picker-scope` (off `main`@`51d900a`).
- **Done**:
  - Imported 1.0.1 byte-identical into `public/trees/1.0.1/` (upstream commit
    `1a72b08`, data SHA-256 `568b170cc9eccdefd9a83aef051d8e047eafca1badd6016e0e77e22a839e4e9b`;
    `diff -r` clean vs staged archive). 42 files: data.json + 40 assets + README.
  - `src/data/versions.ts`: VERSIONS `['1.0.1','1.0.0','0.5.5','0.5.2','0.5.1','0.5.0']`,
    DEFAULT_VERSION `'1.0.1'`. Older versions stay bundled for saved builds/shares.
  - Jewel-frame fallback (`src/render/frameForNode.ts`, `src/render/tree/nodes.ts`):
    jewel sockets fall back to `JewelFrame*` bezels when `JewelSocketAlt*` is absent
    from the atlas. 1.0.1 drops 9 `JewelSocket*` frames (keeps 3 `JewelFrame*`);
    0.5.x/1.0.0 keep original `JewelSocketAlt*` artwork (fallback only triggers on
    missing keys). `tests/export-compatibility.test.ts` resolves keys vs packed frames.
  - Picker scope verified data-native, no reduction needed: old-style `isMultipleChoice`
    hubs with real `isMultipleChoiceOption` children (Path Seeker 16433, ToC 34566)
    → direct pick; `isMultipleChoiceVariant` hubs (21 in 1.0.1 = 14 connected incl.
    all ascendancy hubs + 7 floating campaign-reward) → picker popup.
  - New 1.0.1 regressions in `tests/variant-choice.test.tsx`: Path Seeker old-style
    outside picker scope, 21 picker hubs, direct-pick commit + option-swap flow.
  - Version-conditional test branches fixed: `build-rules` (farTarget incl 1.0.1;
    severed-Oracle skip 1.0.0+1.0.1), `passive-effects` (radiusNode 4914 for 1.0.x),
    `instilling` (18 anoints for 1.0*), `weapon-masteries` + `variant-choice` inert
    filters exclude 1.0.0/1.0.1.
  - Docs: `docs/tree-imports.md` 1.0.1 provenance + mechanics diff (Path Seeker
    restoration, Shaper merge, 19 floating quest-reward nodes, jewel artwork, 72
    changed nodes, radius gap); `docs/passive-tree-effects.md` radius caveat (Very
    Large tier, 1.0.x 0.84 multiplier, flat-1380 limitation) + 1.0.1 hub counts.
  - User decisions (2026-12-28): radius left flat 1380 with the gap documented (not
    adapted); campaign-reward nodes kept inert (no filter; picker stays 21 hubs).
- **Verification**:
  - `npm test`: **passed** — 541 passed / 7 skipped (548 total), 35 files.
  - `npm run build`: **passed**. `npm run lint`: **passed**.
  - Browser (Vite `--port 5188` + in-app preview): **passed** — 1.0.1 loads as default
    on clean state (0 console errors, 0 failed of 100 requests); version switching
    round-trips 1.0.1↔0.5.5 (0 errors); leftover autosaved 1.0.0 draft correctly shows
    "Patch 1.0.1 available". Vite stopped after. Canvas node interactions (Path Seeker
    direct pick, variant picker, jewel frames) are covered by the regression suite —
    the Pixi canvas is not DOM-addressable for coordinate clicks.
  - GitNexus graph analysis: **blocked** — index storage-version mismatch (written by
    build 43, current build 42; pre-existing tooling). Relied on the test suite.
- **Commit**: task files (docs×2, src×3, tests×6, `public/trees/1.0.1/`) committed on
  `import-1.0.1-fix-picker-scope`. Left uncommitted (pre-existing, not from task):
  `AGENTS.md` gitnexus section, `.agents/`, `.claude/`, `CLAUDE.md`,
  `resume-poe2-skilltree-session-questions.json`, and this `TASKS.md` (local handoff
  log); tooling changes also in `stash@{0}`.
- **Remaining limitations**:
  - Entwined Realities radius: app keeps flat 1380 for all versions; 1.0.x packs ~0.7×
    (Medium 966, Very Large/Entwined 1260 in 1.0.x coords). Documented, not adapted
    (per 2026-12-28 decision); deployed cvenzin app adapts it.
  - 19 floating campaign-reward nodes are inert (kept per decision); 7 are variant hubs
    counted among the 21 picker hubs but cannot be allocated or rendered.
  - 7 skipped scenarios (1.0.0-only Path Seeker/Pathfinder ×5 + severed-Oracle for
    1.0.0/1.0.1 ×2) have no direct 1.0.x coverage; mechanics remain covered by
    older-version runs and synthetic-tree unit tests.
- **References**:
  - Upstream export commits: `1a72b08` (1.0.1, 2026-12-23), `c3f507b` (1.0.0c,
    2026-12-17), `73854d1` (1.0.0, 2026-12-11, latest tag). No release for 1.0.0c/1.0.1.
  - `docs/tree-imports.md`, `docs/passive-tree-effects.md` (provenance + mechanics).
  - `src/interaction/pathing.ts` (old-style direct pick), `src/data/normalize.ts`
    (`variantChoiceHubs`), `src/state/variantState.ts` + `src/state/store.ts` (picker),
    `src/render/frameForNode.ts` + `src/render/tree/nodes.ts` (jewel fallback).
  - Skill: `.agents/skills/update-poe2-tree/SKILL.md` (import procedure).

## Quest Reward Passives (1.0.1) — implementation

- **Goal**: Make the 19 floating `QuestFlagRewardPassive*` nodes in 1.0.1 fully usable —
  free allocation in Main, choice picking for the 7 variant hubs — rendered with the real
  in-game art (icons, bonus discs, GoldenNumber 1/2/3 badges). Replaces the Pass 2
  "inert/deferred" placeholder; rides `import-1.0.1-fix-picker-scope`.
- **Status**: done — implementation, tests, docs, and browser verification complete;
  committed on `import-1.0.1-fix-picker-scope`.
- **Done**:
  - Investigation: 19 nodes = 12 plain rewards + 7 variant-choice hubs (already in
    `variantChoiceHubs`, so the picker intercept works); export rows carry `icon: ""`,
    `isFree: true`, no edges; `skillOverrides` rows for quest effects have `icon: ""`
    (display swap can't provide art). Option effect ids match PoB2's `options[].effectId`
    order exactly (generator enforces this).
  - Settled design (2026-12-30): derive `questRewardKeys` in `normalize.ts` via the
    `QuestFlagRewardPassive` id prefix (empty set on ≤1.0.0 → graceful degradation);
    direct allocation in `proposeNodeEdit` (`path=[key]`, shared bucket, Main-only);
    allocated quest keys seed `pruneTreeToReachable` as independent walk roots; hover
    preview `[key]`; `isFree` already budget-free. PoB2 PR #2970 rendering semantics:
    disc below icon, icon above, GoldenNumber on top only for allocated hubs with a
    recorded choice (1-based); pathing rule `isFreeAllocate and no links → path={node}`.
  - Core edits (uncommitted): `types.ts` (`isQuestReward`, `TreeData.questRewardKeys`),
    `normalize.ts` (derivation + spread-copy), `nodeActions.ts` (direct-allocation branch),
    `pathing.ts` (`walkRoots` seeding), `nodeInteraction.ts` (hover preview).
  - Art extraction (PoB2 repo @ `1c42e596f2306aa6a456bae393bdf51070f0472b`,
    `src/TreeData/1_0/`): `tree.json` node→art mapping for all 19 nodes; BC7 DDS arrays
    `skills(-disabled)_168_168` (24 icon layers), `group-background_188_188` (3 discs),
    `group-background_108_108` (GoldenNumber 1-3). Custom DDS array header decoded:
    u32@20 = total data bytes, u32@140 = layer count, 148-byte header; per-layer =
    data/layers; wrapper = unpatched header + layer bytes (ImageMagick decodes fine).
    `ddsCoords` rects: icon 159², disc 179², number 99² (all +0+0; content top-left).
  - `scripts/gen-quest-art.mjs`: validates PoB2↔export (counts, ids, isFree, option
    order, overlay key set, GoldenNumber set), splits+decodes layers via magick, crops
    with `ddsCoords`, resizes to pack sizes (icon 67, disc 74, number 43; atlas scale
    0.5 → 134/148/86 design units ≈ PoB2 targets 72/80/46 × the ~1.85 world factor),
    shelf-packs one magick-composited lossless WebP (pixel-exact — sharp's premultiplied
    composite rounds ±1 on soft edges, so magick does the composite), writes
    `public/quest-art/{quest.json,quest.webp,ATTRIBUTION.md}` + generated
    `src/render/questArtData.ts` (per-node icon, per-option icons in `variantEffects`
    order, per-state disc frames baked from PoB2 `nodeOverlay`: unalloc→idle,
    path→preview, alloc→allocated; plain rewards idle on `bonusbg`, hubs on
    `bonusbgbuttonnormal`).
  - Atlas output verified: 30 frames, 512×318 canvas, 98 KB lossless WebP; 12 spot-check
    frames across all kinds/positions compare **AE 0** (pixel-exact) against the
    visually-verified per-layer PNGs; whole-atlas contact sheet reviewed.
- **Done (cont.)**:
  - Wiring complete: `atlas.ts` (`QUEST_ATLAS_NAME`, `loadQuestAtlas`, bundle
    `ensureQuestArt` via shared `attach` helper keeping dedupe/destroyed semantics),
    `App.tsx` (awaits quest atlas when `data.questRewardKeys.size > 0`, failures
    propagate), `src/render/questArt.ts` (`questOptionIndex`, `questSpritesForNode`),
    `nodes.ts` (quest branch in `applyNodeStates` + `buildNodeSprite(key)`; disc under
    icon, number on top; `visualKey = quest:<state>:<optionIndex>`), `frameForNode.ts`
    (`nodeHasVisual` true for quest nodes).
  - `tests/quest-rewards.test.ts` (33 tests): per-version derivation vs raw id-prefix
    count (19 in 1.0.1, 0 elsewhere; floating/free/positioned; 12+7 split), art-map
    compatibility (keys match, frames packed, option order), direct allocation + free
    budget, Main-only rejection (set1/set2), refund, cascade survival, hover preview,
    store-level picker flow on a real 1.0.1 hub (pending → chooseVariant → commit),
    sprite selection (icon swap, badge, defensive fallbacks), reconcileSnapshot
    round-trip with quest keys + choice.
  - Docs: `tree-imports.md` (1.0.1 mechanics diff + remaining limitations updated),
    `passive-tree-effects.md` (new "Quest reward passives (1.0.1)" section; stale
    "cannot be allocated" line in Lessons in War fixed).
- **Verification**: `tsc` clean; `npm test` **passed** — 607 passed / 7 skipped
  (614 total, +33 from the new file); `npm run build` **passed** (dist includes
  `quest-art/`); `npm run lint` **passed**. GitNexus still blocked (index storage
  version); test suite is the gate.
- **Browser check (2026-12-30, Vite 5188 + in-app preview, Druid 1.0.1)**: **passed** —
  `quest.json` fetched 200, 0 console errors throughout. Clan Relics hub (22820) renders
  with real art (disc + relic icon); search rings + frames it. Canvas click → picker
  (Kabala/Sun Clan Relic) → chose Kabala → GoldenNumber "1" badge, Passives 0/123, undo
  enabled; re-click reopens picker with the choice pressed; switched to Sun → badge "2",
  tooltip "No points refunded". Gemcrust Skull (55625, plain) via Alt+Enter inspector →
  "Allocate path" → shared bucket, 0 points; inspector again → "Remove node" → refunded.
  Weapon Sets + Set 1 → inspector shows "Quest rewards are allocated in Main." localStorage
  snapshot round-trips shared + `variantChoices {22820: …}`. Legacy 0.5.5 renders cleanly
  (no quest nodes, no errors, no quest-art requests); the version-switch copy dialog is
  pre-existing behavior. Test-created build copies deleted; user's saved builds restored
  to the pre-check state. Vite stopped after. Note: coordinate clicks on small floating
  nodes were unreliable (ring-position estimation); the Alt+Enter inspector drove the
  plain-node checks instead.
- **Commit**: quest files (`src/`×11, `tests/quest-rewards.test.ts`,
  `scripts/gen-quest-art.mjs`, `public/quest-art/`, docs×2, this `TASKS.md`) on
  `import-1.0.1-fix-picker-scope`. Left uncommitted as before: `AGENTS.md` gitnexus
  section (tooling, also in `stash@{0}`), `.agents/`, `.claude/`, `CLAUDE.md`.
  GitNexus index rebuilt (`analyze --force`, was storage-version-blocked); pre-commit
  `detect-changes --scope all`: 20 files / 126 symbols / 87 flows, risk **critical** —
  expected breadth (data + interaction + render + load), mitigated by the green suite.
- **Blockers / open questions**: none. GitNexus graph analysis still blocked by the
  pre-existing index storage-version mismatch (build 43 vs 42); test suite is the gate.
- **References**: `/tmp/opencode/pob2/` (tree.json, DDS arrays, per-layer wrappers,
  `quest-art-map-raw.json`, `final2/` verified PNGs); `/tmp/opencode/pob2-2970.diff`
  (PoB2 PR #2970 rendering/pathing semantics); `public/quest-art/ATTRIBUTION.md`;
  Pass 2 section above (policy history).

## Central circle frame — replace with PoB2's BGTree art (2026-12-30)

- **Goal**: The tree's central circle frame looks different from PoB2; user asked to
  replace ours with PoB2's frame art (PoB2 extracts `BGTree`/`BGTreeActive` from GGG
  game files; our ring came from the GGG export's `group-background` atlas).
  User then flagged quest-reward nodes rendering wrong over the new band — root cause:
  the new art's band covers ~56–66% of quest-node discs when drawn above nodes (old
  art: 0–14%), so the frame moved below the nodes (PoB2's draw order).
- **Status**: done — art, wiring, z-order fix, tests, docs, browser verification
  complete; committed on `import-1.0.1-fix-picker-scope`.
- **Done**:
  - `scripts/gen-frame-art.mjs`: splits PoB2's `ascendancy-background_4008_4008_BC7.dds`
    array (BGTree = layer 2, BGTreeActive = layer 1, 1-based per `ddsCoords`), crops the
    3999×3999 layers, downscales to 2000×2000, shelf-packs one WebP at scale 0.5 with
    the export's frame keys (`startNode:MainCircle` / `startNode:MainCircleActive`) and
    layout — like-for-like replacement. WebP quality 85 (~745 KB): lossless lands at
    ~1.75 MB for imperceptible BC7 block noise (verified side-by-side 2026-12-30);
    quality ≥90 jumps back to ~1.7 MB. Replaces the 473 KB export atlas weight-wise.
  - `public/frame-art/` (app-owned, outside `public/trees/` — exports stay byte-intact):
    `frame-art.json`, `frame-art.webp`, `ATTRIBUTION.md`. PoB2 pinned at `1c42e596`.
  - `src/render/atlas.ts`: `FRAME_ART_ATLAS_NAME` / `loadFrameArtAtlas` /
    `AtlasBundle.ensureFrameArt`; `group-background` removed from `STATIC_ATLAS_NAMES`
    (no longer fetched, ~470 KB/version; files stay bundled).
  - `src/render/tree/decorations.ts`: `addRingSprite` reads the frame-art atlas; geometry
    unchanged (`FRAME_TO_RING_RATIO` 1.36 ≈ PoB2's 2000-frame over 1500-disc; PoB2 draw
    code confirmed: disc 1500², BGTreeActive 2000² rotated, BGTree 2000² on top).
  - `src/App.tsx`: `ensureFrameArt()` joins `staticReady` (every version draws the ring).
  - `tests/frame-art.test.ts` (7 tests): atlas integrity (keys/size/bounds/WebP canvas via
    sharp), like-for-like export contract across all versions, static-list exclusion,
    `drawMainCircle` wiring (frame-art draws 2 layers; group-background draws none).
  - GitNexus impact pre-edit: `drawMainCircle` + `buildAtlasBundle` both **LOW** risk.
  - Z-order fix (user report: quest nodes wrong over the new band): `src/render/tree/
    mount.ts` attaches the backdrop + main-circle frame via a new exported
    `addClassDependentLayers(worldContainer, ctx)` *before* masteries/edges/nodes —
    PoB2's draw order (BGTree first, passive nodes on top); `ascendancyLayer` stays
    after the main-tree layers. Rationale: the new band covers ~56–66% of quest-node
    discs when drawn above nodes (old art: 0–14%); with frame below, the 95.5%-opaque
    quest disc (center alpha 255) fully covers the band like the PoB2 reference.
    `tests/scene-zorder.test.ts` (1 test) pins the attachment order.
  - Root cause of the "still wrong" report: Vite HMR re-rendered `TreeCanvas` but the
    already-mounted Pixi scene kept the old child order — render-module changes need
    a full page reload. After reload both idle and allocated quest hubs render over
    the band correctly (verified against the user's PoB2 reference image).
- **Verification**:
  - `npm test`: **passed** — 615 passed / 7 skipped (622 total), 39 files (+8: 7
    frame-art + 1 scene-zorder). `npm run build`: **passed**. `npm run lint`: **passed**.
  - Browser (Vite 5188 + in-app preview, Sorceress 1.0.1): **passed** — frame-art atlas
    fetched 200, ring sprites draw (atlas present, textures OK, 2 children); idle Venom
    Draught hub (three vials) renders opaque over the band, matching the PoB2 reference;
    allocated hub shows the chosen icon + GoldenNumber badge fully visible over the
    band; class disc + ornaments render at deep zoom (rotation geometry unchanged,
    wiring pinned by tests); zero console errors throughout. Witch 1.0.0 saved build
    also renders the new band (art is version-independent). Vite stopped after; test
    build copies deleted, user's build (`fe7d21c3` "My build" Witch) restored as active.
  - Note: at tree-wide zoom the thin dark band is subtle; judged at deep zoom.
- **Commit**: pre-commit `detect-changes --scope all`: 7 files / 22 symbols / 2 flows,
  risk **medium** — affected flows (`DrawMainCircle → GetFrame`, `DrawMainCircle →
  ClassStartAngle`) are pinned by `frame-art.test.ts` + `scene-zorder.test.ts`, both
  green. Commit "Replace central circle frame with PoB2's BGTree art, drawn under
  the nodes" (12 files, +565/−18) on `import-1.0.1-fix-picker-scope`. GitNexus
  index rebuilt (`analyze --force`: 3,217 nodes / 8,002 edges / 98 clusters / 266
  flows). `frame-compare-tmp/` scratch deleted. All six branch commits merged to local
  `main` (fast-forward to `a033aa9`, 2026-12-31; tests re-run green on the merged
  result); feature branch deleted. `main` pushed to `origin/main` 2026-12-31
  (`51d900a..91a3c90`, 8 commits incl. task-log + gitnexus-tooling commits;
  GitHub Pages serves `main`).
- **References**: `/tmp/opencode/pob2/` (tree.json, `ab4008.dds` → canonical DDS name,
  quality comparison PNGs); PoB2 draw code: `src/Classes/PassiveTreeView.lua` lines
  699–727 at `1c42e596` (BGTree at ~693–727, node loops after at 976/1027).

## Quest-reward allocated visibility — dim unallocated art (2026-12-31)

- **Goal**: Allocated quest-reward passives read almost the same as unallocated ones —
  the game ships only three near-identical bonus discs (unalloc 27 / preview 42 /
  alloc 49 mean luminance in `group-background_188_188`), while normal frames jump
  31 → 86 (~2.8×). User picked approach A (of A/B/C): dim the idle disc + icon with
  a Pixi tint, keep preview/allocated at full art brightness — reproducing the main
  tree's idle-dark / preview-allocated-bright language without inventing art the
  game never shipped (tint can only darken; no brighter quest disc art exists).
- **Status**: done — implementation, tests, browser verification complete; committed
  on `main`.
- **Done**:
  - `src/render/tree/nodes.ts`: `QUEST_IDLE_TINT = 0x808080` applied to disc + icon
    in `rebuildQuestContents` (idle state only) and `buildNodeSprite` (boot idle
    build); `addSprite` gained an optional `tint` param (default unchanged — every
    other node type untouched). The GoldenNumber badge is never tinted (it only
    exists in allocated state). Inert on ≤1.0.0 (empty `questRewardKeys`).
  - `tests/quest-node-tint.test.ts` (4 tests, TDD): idle dims disc+icon to
    0x808080; allocated keeps full art; preview (hover) keeps full art; allocated
    hub adds the untinted GoldenNumber badge on top. A fake atlas bundle
    (`Texture.EMPTY` stand-ins) drives `applyNodeStates` headless.
  - GitNexus impact pre-edit (index fresh, 3,217 nodes / 8,002 edges):
    `rebuildQuestContents` **LOW**; `buildNodeSprite` **HIGH** and `addSprite`
    **CRITICAL** — shared sprite path for all node types (9 symbols / 6 flows:
    drawNodes, drawOverlayNodes, drawAscendancyOverlay, applyNodeStates,
    rebuildSpriteContents, applyAll). Mitigated: additive optional param with
    unchanged default, covered by the suite + browser check.
- **Verification**:
  - TDD: RED confirmed first — idle-tint assertion failed (0xffffff vs 0x808080);
    the hub test initially failed for the wrong reason (fake atlas lacked
    `GoldenNumber2`; fixed the test to recorded choice 111 → index 0).
  - `npm test`: **passed** — 619 passed / 7 skipped (626 total), 40 files (+4).
    `npm run build`: **passed**. `npm run lint`: **passed**. `tsc` clean.
  - Browser (Vite 5188 + in-app preview, Druid 1.0.1, plain reward Mysterious
    Vial 48343): search framed the node; idle screenshot measured mean luminance
    **22.4** at the disc center; a synthetic pointer tap allocated it (quest
    rewards are budget-free, so Passives stayed 0/123 but `draft.shared` gained
    48343); allocated screenshot measured **69.6** → **3.1× contrast**, matching
    the normal frames' idle→allocated language. 0 console errors. Preview state
    and the hub badge are pinned by the unit tests (preview swaps to a distinct
    texture; hub allocated rendering was browser-verified in the quest-reward
    entry above). Cleanup: build library restored to the pre-check state
    (activeId `fe7d21c3`, draft null), hash cleared, Vite stopped, tab closed.
- **Commit**: `nodes.ts` + `tests/quest-node-tint.test.ts` + this `TASKS.md` on
  `main` (small follow-up; direct commit, not pushed — push on user's word).
- **References**: `/tmp/opencode/quest-state-compare.png` (normal-vs-quest art
  sheet); luminance measurements from the PoB2 atlases and normal frames; approach
  comparison (A dim-idle / B glow-allocated / C both) in this session's history.

## Remaining limitations — planned follow-up passes

Three passes. Pass 3 is done (landed on `import-1.0.1-fix-picker-scope`, since it
depends on the 1.0.1 import). Pass 1 and Pass 2 are not started. Note: Pass 3 is
NOT independent of the 1.0.1 import (it runs against 1.0.1 data), so it rides the
1.0.1 branch rather than a fresh branch off `main`.

### Pass 1 — Version-aware radius (Entwined Realities + jewel rings) — DONE

- **Goal**: Replace the flat `MEDIUM_RADIUS = 1380` with per-version radii so the
  1.0.x trees use the correct radius tier and distance multiplier.
- **Status**: done — implementation, tests, docs, and browser verification complete.
- **Done**:
  - Created `src/data/radii.ts` with `RADIUS_TIER_BASE` (POB2 constants: Small 1000,
    Medium 1150, Large 1300, Very Large 1500), `distanceMultiplier` (version-keyed:
    1.2 for 0.5.x, 0.84 for 1.0.x), `entwinedRadiusTier` (parses 32905 stat text),
    `entwinedRadius`, `jewelRingRadii`, and `ENTWINED_REALITIES_SKILL_ID`.
  - Threaded `version` through `TreeData` (types.ts adds `version: string`, normalize.ts
    signature `normalizeTreeData(raw, version)` + returns `version`, loader.ts passes it).
  - Updated `src/interaction/pathing.ts`: imports from radii, removes `MEDIUM_RADIUS`,
    `computeEntwinedAllocatableKeys` computes `radiusSq = entwinedRadius(data) ** 2`,
    `isWithinAnyRadius` takes `radiusSq` param.
  - Updated `src/render/tree/radiusOverlays.ts`: uses `entwinedRadius(data)` +
    `jewelRingRadii(data)`, drops flat `JEWEL_RADIUS_*` constants.
  - Updated 10 test files to pass version to `normalizeTreeData` (passive-effects,
    search-camera, build-rules, class-overrides, ggg-build, version-changes, attributes,
    weapon-masteries, export-compatibility, instilling).
  - Redesigned `tests/passive-effects.test.ts` boundary test: derives `const r =
    entwinedRadius(makeTree())` (fixture pins 1.0.0 → 966) and places nodes at r-80, r, r+1.
  - Created `tests/radii.test.ts`: pins multiplier per line + unknown-line fallback,
    tier per bundled version (1.0.1→veryLarge else medium), effective radii (0.5.x 1380 /
    1.0.0 966 / 1.0.1 1260), jewel rings = tiers×multiplier, `data.version` threading,
    two-sided `keystonesInRadius` band [0.9×medium, medium+2], tier fallback when 32905 absent.
  - Fixed `tests/build-rules.test.ts` Oracle radius cascade test: 1.0.0 skipped (2672 at
    1102 exceeds 1.0.0's 966 radius), matching Pass 3's severed-Oracle precedent.
  - Updated `docs/passive-tree-effects.md`: radius rules now version-aware, documents
    multiplier + tier parsing, supersedes the 2026-12-28 flat-1380 decision.
  - Updated `docs/tree-imports.md`: Entwined Realities radius gap resolved by Pass 1,
    mechanics diff updated, remaining limitations list updated.
- **Verification**:
  - `npm test`: **passed** — 574 passed / 7 skipped (581 total), 36 files. Count rose by
    exactly 33 (new `tests/radii.test.ts` = 2 multiplier + 1 tier-fallback + 5×6 per-version;
    the 7th skip is the new 1.0.0 Oracle radius cascade skip).
  - `npm run build`: **passed**. `npm run lint`: **passed** (exit 0).
  - `tsc` passed as part of the test run.
  - GitNexus graph analysis: **blocked** — index storage-version mismatch (written by
    build 43, current build 42; pre-existing tooling). Relied on the test suite.
  - Browser verification (2026-12-31, Vite 5188 + in-app preview): **passed** — rings
    differ across versions at runtime. Per version (boot `#v=<version>&c=Druid&a=Druid1`,
    allocate 32905 into shared via the store, hover keystone 52 "Zealot's Oath" → violet
    ring on `jewelOverlay`): 1.0.1 bounds width 2524 → radius **1260** (Very Large 1500 ×
    0.84, stat text confirms "Very Large"); 1.0.0 1936 → **966** (Medium 1150 × 0.84);
    0.5.5 2764 → **1380** (Medium 1150 × 1.2). Ring centers match the keystone world
    position exactly; `entwinedActive` true in all three. Pixel scan of screenshots
    (sharp): violet pixels on the expected screen circle at 204/205/201 of 360 angles
    (remainder hidden behind the Build Planner panel), 0 at ±60 px controls. Jewel-socket
    tier rings verified on 0.5.5: hovering socket 26725 draws 3 rings at [1200, 1380,
    1560] = Small/Medium/Large × 1.2; 1.0.x jewel radii share the same verified
    `distanceMultiplier` path (code-reviewed, not re-run). Method note: the check drove
    the store directly (setState allocation + setHoverState) through a temporary
    `window.__poe2Debug` mount hook in `TreeCanvas.tsx` (dev-only), removed afterwards —
    `git checkout` restored the file; no pointer-event simulation needed. Camera
    centering quirk: `vp.moveCenter` takes viewport coords (world minus `world.min`),
    and a `setZoom` in the same evaluate desyncs it — a measure→moveCenter loop converges.
    Build library restored to the pre-check state (activeId `fe7d21c3`, draft null;
    the first backup was taken post-hash-boot so it had to be corrected by hand).
    Vite stopped after; 0 console errors throughout.
- **Commit**: `1ab111b` on `import-1.0.1-fix-picker-scope` (22 files, +450/-91),
  merged to `main` (see frame entry).

### Pass 2 — Floating / unallocatable node policy — DOCUMENTATION ONLY

- **Goal**: Document how graph-disconnected nodes are handled and plan future implementation.
- **Status**: done — documentation updated; implementation deferred to future passes.
- **Current state** (37 disconnected nodes in 1.0.1 after `voices_jewel_slot` filter):
  - **19 `QuestFlagRewardPassive*`**: disconnected in export, but players interact via
    **refund feature** to reselect choices. Future: allow players to freely allocate these
    19 nodes and pick their choices (not technically finishing quests).
  - **18 `DeliriumAnoint_*`**: disconnected in export, but players allocate via **anoint
    feature** on equipment (mostly amulets). Future: show what could potentially be anointed.
- **Decision** (2026-12-28): **Keep all nodes visible** — the vision is a fully passive
  tree planner where players can see all nodes for information. No filtering.
- **Project vision**: full planner including passive tree + equipment + skills, to become
  a web-based Path of Building (PoB) replacement for theory build crafting.
- **Future implementation plans** (user will decide when):
  - **Quest rewards**: implement allocation support — allow players to freely allocate the
    19 nodes and pick their choices (refund reselection).
  - **Delirium anoints**: implement anointing support — show what could potentially be
    anointed in game.
- **Documentation**: nodes kept in data, visible in render/search, but inert (no allocation).
  Documented as future work.
- **Status**: documentation complete. Implementation deferred.

### Pass 3 — 1.0.x severed-Oracle test coverage — DONE

- **Goal**: Close the only genuine coverage gap. The severed-Oracle keystone-refund
  scenario (`tests/build-rules.test.ts`) was skipped for 1.0.0 **and** 1.0.1
  ("1.0.x moved the Flail Damage / Ball and Chain cluster out of its keystone radius");
  only 0.5.x exercised it.
- **Done**: Parameterized the radius-dependant node by version — 0.5.x keeps Flail
  Damage (33393, ~1302 from keystone 52); 1.0.1 uses Spell Critical Damage (2672,
  ~1102 — in radius). Keystone 52 (Zealot's Oath) and severing connector 50084 are
  unchanged across versions (verified: `proposeNodeEdit(50084)` still removes 52 + 2672
  in 1.0.1). Test now runs for 1.0.1 and all 0.5.x; skips only 1.0.0.
- **1.0.0 left skipped**: 2672 (1102) exceeds 1.0.0's Medium radius (966) once
  version-aware radii land (Pass 1), so it only holds against the current flat 1380.
  Documented in the test comment.
- **Note on the other 5 skips** (Path Seeker/Pathfinder, `build-rules.test.ts:101/120/133/151×2`):
  **version-correct** — they run for 0.5.x and 1.0.1 and skip only 1.0.0, where node
  12795 / the Path Seeker hub was removed. Not a real gap; left as-is.
- **Verification**: `npm test` **passed** — 542 passed / 6 skipped (was 541/7); severed-Oracle
  confirmed passing for 1.0.1 + all 0.5.x via verbose run. `npm run build` + `npm run lint`
  **passed**. GitNexus graph analysis still **blocked** (pre-existing index storage-version
  mismatch); relied on the test suite.
- **Browser check (2026-12-28, user-requested visual walkthrough)**: **passed** — Vite on
  port 5188 + in-app preview browser, Druid/Oracle on 1.0.1. Allocated Entwined Realities
  (32905) + Zealot's Oath keystone (52, shared) + Spell Critical Damage (2672, set1 via
  Entwined radius); searched "Zealot's Oath" to frame the camera; removed connector 50084
  → confirmation dialog "Remove 14 nodes? … 13 passive points refunded · 1 Set 1 point
  refunded" with red rings on canvas; clicked real Remove button → allocation back to
  ascendancy-only (shared 4 / set1 empty, keystone dim); clicked real Undo → keystone +
  radius node restored to correct buckets (shared 17 / set1 {2672}); clicked real Redo →
  severed again. Note: store's `defaultAttribute` starts null, which makes `tryAllocate`
  silently open the attribute editor for paths crossing generic attribute nodes — set
  `defaultAttribute: 'strength'` (as tests do) before driving allocations programmatically.
  Vite stopped after (port 5188 free).
- **Commit**: test-only change on `import-1.0.1-fix-picker-scope` (rides the 1.0.1 branch
  because it runs against 1.0.1 data).

## Instill-able node filter (requested 2026-12-28, built 2026-12-31)

- **Goal**: make instillable (Delirium instilling / anointing) passives discoverable in one
  query instead of hunting them one-by-one. User request 2026-12-28: "filter work for
  instilling nodes, all instill-able nodes."
- **Status**: done — implemented test-first, docs updated, browser-verified; committed on `main`.
- **Done**:
  - Scope confirmed with user 2026-12-31: instilling keywords match **every node carrying a
    `recipe`** (the set the game's own `CanInstill` tree search highlights) — 848 in 0.5.0,
    875 in 0.5.1–0.5.5, 960 in 1.0.0, 963 in 1.0.1; not just the 17/18 `isBlighted`
    anoint-only nodes. The instilling-only keyword group was extended 2026-12-31 per user
    request ("add `instillonly` and `deliriumonly` keywords to filter instilling only nodes").
  - Keywords: `instill`, `instilling`, `anoint`, `delirium`, `caninstill` (mirrors the in-game
    token) → recipe nodes; `anointonly`, `instillonly`, `deliriumonly` → instilling-only nodes.
    Instilling-only nodes carry recipes, so they match both groups.
  - Implementation: `src/interaction/search.ts` — `INSTILL_KEYWORDS` / `ANOINT_ONLY_KEYWORDS`
    constants appended to the search haystack in `buildSearchIndex`; no new UI, no render code.
    Existing search rings, stepping, and multi-match camera framing apply unchanged; matched
    nodes stay inspect-only (no allocation).
  - Tests: `tests/instilling.test.ts` — fixture-level keyword sets (hand-derived names, watched
    RED before implementation) + per-version set equality against export metadata + pinned
    counts (848/875/875/875/960/963 recipe; 0/17/17/17/18/18 anoint-only). 18 new tests.
  - Docs: `docs/node-interaction.md` instilling-keyword bullet; design doc
    `docs/superpowers/specs/2026-12-31-instillable-node-filter-design.md`.
  - Mechanic verified per standing rule (poe2wiki + community sources): "instilling" is the
    in-game term (Decanter of Madness at The Withered Willow), "anoint" is the legacy PoE1
    name, "delirium" is the source league; the game's tree search has a `CanInstill` token.
- **Verification**: `npm test` 637 passed / 7 skipped (40 files); `npm run build` and
  `npm run lint` clean; GitNexus pre-edit impact MEDIUM (direct caller `visibleSearchMatches`,
  SearchInput flow), pre-commit detect-changes run; browser check on Vite 5188 (1.0.1, Witch):
  `delirium` → "Result 1 of 963", rings + camera framing; `anointonly` → "Result 1 of 18"
  (Kaom's Blessing); 0 console errors; Vite stopped (port free), tab closed.
- **Keyword extension (2026-12-31, done)**: `instillonly` + `deliriumonly` added to
  `ANOINT_ONLY_KEYWORDS`; tests converted to `it.each` over all three keywords (fixture +
  per-version, watched RED: 12 failures → green); docs and design doc updated. Verified with
  `npm test` 658 passed / 7 skipped, build + lint clean, browser check on 1.0.1.

## Instillable recipe display on all recipe nodes (2026-12-31)

- **Goal**: show the Liquid Emotion recipe info on every recipe-bearing passive (963 in 1.0.1),
  not only the 18 instilling-only nodes. User: "we need to display liquid emotions info to all
  of 963 nodes, not just 18 instill only node."
- **Status**: done — implemented test-first, docs updated, browser-verified; committed on `main`.
- **Done**:
  - `src/ui/NodeTooltip.tsx`: tooltip gate widened from `node.isBlighted` to
    `node.isBlighted || recipe?.length` — same surfaces as before (mouse tooltip, touch,
    keyboard inspector via `KeyboardNodeInspector` wrapping). Ordinary recipe nodes stay
    allocatable (keyboard "Allocate path" action unchanged); instilling-only nodes stay
    inspection-only.
  - `src/ui/InstillingInfo.tsx`: two wordings — instilling-only keeps "Instilling only /
    Granted by an item instilment. Cannot be allocated with passive points."; ordinary
    recipe nodes get "Instillable / Can be granted by instilling this recipe onto an amulet
    or Raven-Touched item." Ordered "Liquid Emotions · in order" list and unknown-ingredient
    text fallback unchanged.
  - Tests: `tests/node-tooltip.test.tsx` — superseded "keeps recipes off ordinary notables"
    replaced by "shows the instillable recipe on ordinary notables and keeps them allocatable"
    (watched RED) + separate unknown-ingredient fallback test; instilling-only wording test
    untouched. Docs: `docs/node-interaction.md` instilling bullet rewritten for both groups.
- **Verification**: `npm test` 638 passed / 7 skipped (40 files); `npm run build`,
  `npm run lint` clean; GitNexus detect-changes before commit; browser check on Vite 5188
  (1.0.1): ordinary recipe node shows "Instillable" + ordered recipe; instilling-only node
  keeps "Instilling only"; 0 console errors; Vite stopped, tab closed.

## Liquid Emotion icons for the full vocabulary (2026-12-31)

- **Goal**: every recipe ingredient shows its icon. User spotted Diluted Liquid Ire without
  one on *Reaving*: `LIQUID_EMOTIONS` only mapped the 9 emotions the instilling-only recipes
  needed; ordinary recipes also use Diluted Liquid Ire/Guilt/Greed and Liquid Paranoia.
- **Status**: done — committed on `main`.
- **Done**:
  - Downloaded the four missing icons unchanged from the same PoE2DB source directory the
    README documents (paths from each item's PoE2DB page): `DilutedDistilledIre.webp`,
    `DilutedDistilledGuilt.webp`, `DilutedDistilledGreed.webp`, `DistilledParanoia.webp`;
    verified RIFF/WEBP magic bytes.
  - `src/data/liquidEmotions.ts`: four new entries (full 12-emotion vocabulary);
    `public/liquid-emotions/README.md`: four table rows + provenance/date note.
  - Tests: `tests/instilling.test.ts` new per-version test — every recipe ingredient of every
    recipe node (not just instilling-only) resolves to a mapped emotion + bundled RIFF/WEBP
    icon; watched RED (`LiquidParanoia: expected undefined to be defined`) before adding data.
- **Verification**: `npm test` 644 passed / 7 skipped; `npm run build`, `npm run lint` clean;
  browser check on Vite 5188 (1.0.1): *Reaving* shows all three ingredient icons, no failed
  asset requests; Vite stopped, tab closed.