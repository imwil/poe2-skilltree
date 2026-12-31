# Instill-able node filter — design

## Intent

Make the instillable (Delirium instilling / anointing) passives discoverable in
one query instead of hunting them one-by-one. Typing an instilling keyword into
the passive-tree search rings every matching node and lets the existing search
camera frame the whole set.

Requested 2026-12-28 ("filter work for instilling nodes, all instill-able
nodes"); scope and keywords confirmed 2026-12-31.

## Keyword taxonomy

Two groups, extensible later (more anoint-only keywords planned by the user):

- **Instilling keywords** — `instill`, `instilling`, `anoint`, `delirium`,
  `caninstill`: match **every node carrying a `recipe`** in the loaded export
  (the game's own `CanInstill` tree search highlights the same set). Per
  version: 848 in 0.5.0, 875 in 0.5.1–0.5.5, 960 in 1.0.0, 963 in 1.0.1 —
  ordinary tree notables instillable onto amulets plus the instilling-only
  anoints. `caninstill` mirrors the in-game search token.
- **Anoint-only keywords** — `anointonly`, `instillonly`, `deliriumonly`
  (2026-12-31: the user added the latter two to the category): match **only the
  `isBlighted` nodes** (instilling is the only way to obtain them; they cannot
  be allocated with passive points). 0 in 0.5.0, 17 in 0.5.1–0.5.5, 18 in 1.0.x.

Anoint-only nodes carry recipes too, so they match both groups. Any keyword is
usable alone; matching is the existing case- and accent-insensitive substring
match.

## Approach

Search-keyword aliases in the search index (`src/interaction/search.ts`):
append the keyword list to the haystack of recipe-bearing nodes (`isBlighted`
nodes additionally get the anoint-only keyword). No new UI, no render code —
the existing search rings, stepping, and multi-match camera framing apply
unchanged.

Considered alternatives: a planner-panel highlight toggle (rejected — new UI
and state for one filter) and a render-level category filter (rejected — same
reason, plus it would bypass constraint/ascendancy search filtering).

## Constraints

- Purely informational: instilling stays outside the build model; matched nodes
  keep their existing inspect-only behavior (no path preview, no allocation).
- No tooltip/wording changes in this task. Verified against poe2wiki/GGG
  community sources: "instilling" is the in-game term (Decanter of Madness at
  The Withered Willow), "anoint" is the legacy PoE1 name, "delirium" is the
  source league for Liquid Emotions.
- Per-version behavior derives from the loaded export's own `recipe`/`isBlighted`
  metadata; older versions are not backfilled.

## Verification

- Regression tests: fixture-level keyword sets (hand-derived), per-version
  set equality against the normalized export metadata, pinned counts.
- `npm test`, `npm run build`, `npm run lint`.
- Browser check: keyword search rings the set and frames it; `anointonly`
  isolates the instilling-only nodes.
