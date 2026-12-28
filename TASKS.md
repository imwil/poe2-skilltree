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

## Remaining limitations — planned follow-up passes

Three passes. Pass 3 is done (landed on `import-1.0.1-fix-picker-scope`, since it
depends on the 1.0.1 import). Pass 1 and Pass 2 are not started. Note: Pass 3 is
NOT independent of the 1.0.1 import (it runs against 1.0.1 data), so it rides the
1.0.1 branch rather than a fresh branch off `main`.

### Pass 1 — Version-aware radius (Entwined Realities + jewel rings) — DONE

- **Goal**: Replace the flat `MEDIUM_RADIUS = 1380` with per-version radii so the
  1.0.x trees use the correct radius tier and distance multiplier.
- **Status**: done — implementation, tests, docs complete; browser verification pending.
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
  - Browser verification: **pending** (Vite + in-app preview to confirm rings differ
    across versions).
- **Commit**: `235f27d` on `import-1.0.1-fix-picker-scope` (22 files, +450/-91).

### Pass 2 — Floating / unallocatable node policy

- **Goal**: Decide + implement how graph-disconnected nodes are handled. After the
  existing `voices_jewel_slot` filter, 37 disconnected nodes remain in 1.0.1:
  - **19 `QuestFlagRewardPassive*`** — no icon, non-notable; 7 are `isMultipleChoiceVariant`
    hubs counted among the 21 picker hubs (functionally inert: unreachable → never openable).
  - **10 `DeliriumAnoint_*`** — icon'd notables; may render as unreachable dots. Game
    mechanic (anoint-granted vs tree-allocated) needs a poe2db/GGG check before deciding.
- **Options**:
  - A. Filter at normalization (extend the `voices_jewel_slot` precedent to both groups).
    Consistent render/search/pathing/picker; picker hubs 21→14. Persistence already
    prunes orphaned/missing keys, so legacy builds/shares are safe.
  - B. Keep nodes in data but exclude from `variantChoiceHubs` + render/search (surgical).
  - C. Keep fully inert (current); document only.
- **Recommended**: A, pending user confirmation; treat Delirium anoints separately
  after a mechanics check (they may be intended-visible).
- **Files**: `src/data/normalize.ts` (filter or hub exclusion), `src/data/types.ts`,
  `tests/variant-choice.test.tsx` (hub-count asserts 21→14), persistence/share tests.
- **Risks**: share links / saved builds referencing filtered keys (persistence prunes);
  picker-count assertions; do not regress Lessons in War (connected hub, unaffected).
- **Verification**: normalization tests (keys absent / hub count), share round-trip with
  a legacy build containing a filtered key, picker regression, full suite green.
- **Status**: not started. **Effort**: medium (mostly decision + tests).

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