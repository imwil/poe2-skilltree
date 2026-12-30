# Passive effects on tree planning

The bundled GGG exports remain unchanged. Allocation rules and derived tooltip
values use these adapters for 0.5.0 through 1.0.1. The special-case nodes they
key on (Hulking Form, Smith's Masterwork) carry identical stats across the
bundled exports, and the free-skill rules are version-independent. The app's
radius rules are version-aware — a per-version distance multiplier plus the
Entwined Realities tier parsed from its stat wording; see the section below.
Tree-structure differences between versions are recorded in
[tree-imports.md](tree-imports.md).

## Free ascendancy skills and unlocks

`TreeNode.isFree` makes a skill cost zero points while retaining its normal
connectivity and prerequisite checks. This applies to Sanguimancy, Smith's
Masterwork and Sacred Unity. The same budget counter validates edits, imports
and in-game exports, allowing eight paid ascendancy points alongside a free skill.

Sacred Unity requires Vivid Stampede, Wild Protector and Primal Bounty. Locked
ascendancy nodes use the same visibility, search and allocation gates as locked
main-tree nodes. Overlay registrations are removed when switching ascendancy.

## Manifold Master and Weapon Masteries

1.0.0's Duelist1 notable "Manifold Master" (50042,
`AscendancyDuelist1ThreeWeaponSetsNode_`) reads "Gain an additional Weapon Set /
Select 1 free Weapon Mastery for each Weapon Set" and converts 6 passive points
into weapon-set points. It connects out to seven Weapon Mastery nodes, each
flagged `isFree`, `hideConnection` and `ascendancyId: Duelist1` in the export.
Normalization derives `weaponMasteryAnchorKey` and `weaponMasteryKeys` from the
table ID; exports without the node (all 0.5.x) leave both empty and the mechanic
stays inert.

Weapon Masteries are allocated per weapon set — never in Main, at most one per
set. Weapon Set 3 is a full weapon set (ordinary passives plus its free
mastery) that exists only while Manifold Master is allocated; removing the
notable drops its whole branch. Choosing a second mastery in a set replaces the
first. The free masteries never count toward the passive or specialization
budgets, and their `hideConnection` edges are never drawn. See
[weapon-set support](weapon-set-support.md) for the full allocation rules.

The mechanic was verified against the bundled 1.0.0 export (node 50042 and its
seven `out` targets) and community references carrying the same per-set wording
(exiledb, PoE2 wiki, mobalytics) on 2026-12-23.

## Lessons in War and variant skill choices

1.0.0's Duelist1 notable "Lessons in War" (635,
`AscendancyDuelist1StyleSelection2`) carries `isMultipleChoiceVariant: true`
with three `variantEffects`: effect ids 19007 / 19993 / 20051 grant "Forge of
the Molten One", "Tempest of the Snowy Peaks" and "Conduit of the Stormy Seas".
The display name is `grantedSkill.typeLine` — `name` is empty and the icon is a
blank gem. Each effect gates four support passives (twelve Duelist1 notables,
connecting back to the hub, sharing four positions) through an
`unlockConstraint` that references the effect id. Effect ids are not node keys,
so those gates fail closed until a skill is chosen: all twelve supports stay
hidden, unsearchable and unallocatable.

The export also places four blank "Warband:" placeholder notables
(36093 / 2714 / 56149 / 65349) on the hub's out-edges, each reading "Select a
Warband to reveal new Passive Skills". Normalization derives them structurally
as `variantPlaceholderKeys` — notable dead ends with the blank icon off a
choice hub's out-edges — so the wording can change without breaking the
derivation; the hub's other out-neighbour (42459, Attack Speed) is a real
passive and stays visible. Placeholders show while no skill is chosen and hide
— with their edges, search hits and pathing — once the hub is allocated and
its choice is recorded: the same trigger that reveals the chosen skill's
supports, so the two swap in place. A choice without its hub allocated keeps
them visible, matching the supports' fail-closed gates.

Once chosen, the hub swaps to its skill's `skillOverrides` row (keyed by the
effect id): the warband name ("Redblade", "Mutewind", "Brinerot"), the
medallion icon (`MasterAtArmsWarbandChoice<Warband>.png`, packed in both icon
atlases under the notable kind), the "Grants Skill" stat and the warband's
flavour text. `displayNode` in `src/data/classOverrides.ts` resolves this next
to the class/ascendancy pairs; the canvas sprite, pointer tooltip and keyboard
inspector share it, and the tooltip keeps its "Skill" line under the flavour —
the granted skill's `typeLine` ("Forge of the Molten One"). Stat-only effects
grant no skill, so stat-only hubs show no "Skill" line (the node's own name
already covers it).
Position, links, skill id and allocation identity stay the hub's base ones, so
builds and share links are unaffected.

Defensive Styles (57008) shows the second effect shape: its three rows
(60964 / 14514 / 25284) carry `stats` instead of `grantedSkill` and gate
nothing — they grant Restraint, Abundance and Bait and Switch, named by their
`skillOverrides` rows ("Anger is a double-edged sword…"). The picker, the
display swap and the tooltip work the same way; the style icons are packed
only under the normal node kind, so the canvas falls back to the hub's base
sprite (`MasterAtArmsDefence.png`) while the dialog and tooltip show the
chosen style's name, stats and flavour.

1.0.0 has fifteen `isMultipleChoiceVariant` hubs, and the picker's scope is
data-driven: normalization derives `variantChoiceHubs` — every hub offering at
least one skill — and `variantEffectHubs` (effect id → hub). Whether the
effects also gate support nodes is optional: only Lessons in War's three gate
anything (its twelve Duelist1 supports); the rest (Defensive Styles, Path
Seeker, Bannerlord, Formative Years, …) just swap the hub's display. 0.5.x
has no variant hubs, so the system stays inert there. The older
`isMultipleChoice` + option-node hub (Traditions of Combat) keeps its own
encoding and rules.

1.0.1 raises the variant-hub count to twenty-one (fourteen connected — including
every ascendancy hub — plus seven floating campaign-reward hubs, see the quest
section below) and restores Path Seeker (16433) as a second old-style
option-node hub next to Traditions of Combat. See [tree-imports.md](tree-imports.md).

Allocating the hub opens the skill picker with the pending path; choosing a
skill commits hub and choice as one undoable edit. A path can cross several
unchosen hubs — Defensive Styles (57008) sits behind Formative Years (30726) —
and the picker chains: each choice folds into the same pending allocation, so
the hub and every choice still land as one undoable edit. Option names resolve
from the `skillOverrides` row's name — the in-game label, the same name the
display swap shows ("Redblade", not "Forge of the Molten One") — falling back
to the embedded `grantedSkill` `typeLine` when the override names don't
distinguish the options (Target: Cadigan's Forge names all four identically,
so its granted-skill names carry the distinction). The picker also shows the
granted skill as a secondary label under each option name, skipped when it
would duplicate the name. Clicking the allocated hub re-opens the picker (keyboard
inspector: "Change skill"); switching a gating hub prunes the previous
variant's allocated supports through the constraint cascade, while switching a
non-gating hub just replaces the choice — Undo restores either as one unit.
A satisfied choice rings the hub and its supports like other unlock gates.
The choice lives exactly while its hub is
allocated (commits and loads prune the rest), persists through localStorage
builds and share links (`vc_<hub>=<effect>` params, snapshots'
`variantChoices`), and shows on the hub's tooltip once chosen. The GGG
`.build` format has no field for the choice — allocated supports export by id
and imply it, while the choice itself survives only in the planner link.

Verified against the bundled 1.0.0 export (hub 635, its three variant effects,
the twelve gated support nodes, the four warband placeholders, hub 57008's
three stat-only style effects, and all fifteen picker hubs) on 2026-12-25;
regressions live in `tests/variant-choice.test.tsx`.

## Quest reward passives (1.0.1)

The 1.0.1 export adds nineteen floating campaign-reward nodes
(`QuestFlagRewardPassive*` ids: 12 plain, 7 variant-choice hubs) with no edges,
no icon, and `isFree`. Normalization derives `TreeData.questRewardKeys` from
the id prefix; ≤1.0.0 exports have none and every quest branch stays inert.

Allocation is a planner convenience mirroring the in-game grant/refund flow —
players do not technically finish quests:

- **Direct allocation, Main only.** `proposeNodeEdit` skips pathing for quest
  keys (`path = [key]`, shared bucket); weapon-set modes are rejected with
  "Quest rewards are allocated in Main." `isFree` keeps them point-free, and
  the PASSIVE_CAP 123 figure already includes quest rewards.
- **Never pruned.** Each allocated quest key seeds `pruneTreeToReachable` as
  its own walk root, so the connectivity cascade (edits, revalidation,
  snapshot reconcile) keeps them alongside connected passives.
- **Choice picking.** The seven hubs are variant-choice hubs like the
  connected ones: clicking allocates and opens the picker; the recorded choice
  drives the icon swap (three hubs — Clan Relics, Venom Draught, Goddess of
  Justice — have distinct per-option art) and the GoldenNumber badge. Refunding
  a plain node uses the normal `requestRemoval` flow.

Rendering bypasses the class/ascendancy display swap (the export's quest
`skillOverrides` rows carry blank icons) and draws from the app-owned atlas at
`public/quest-art/` — icons, bonus discs, and GoldenNumber 1/2/3 badges
extracted from GGG game files via the PoB2 project (attribution in
`public/quest-art/ATTRIBUTION.md`, generator `scripts/gen-quest-art.mjs`).
Draw order matches PoB2: disc under icon, icon above, badge on top for an
allocated hub with a recorded choice. The atlas loads at boot only when
`questRewardKeys` is non-empty, and load failures propagate like the static
atlases. Regressions live in `tests/quest-rewards.test.ts`.

## Entwined Realities and radius previews

PoE 2 radius sizes are Small 1000, Medium 1150, Large 1300 and Very Large 1500
(base units, per POB2's `data.jewelRadii`). The exports apply a passive-tree
distance multiplier that changed between version lines — 1.2 for 0.5.x, 0.84 for
1.0.x (POB2's `PassiveTreeJewelDistanceMultiplier`) — so the rendered world radii
are **1200, 1380, 1560 and 1800** in 0.5.x but **840, 966, 1092 and 1260** in
1.0.x. `src/data/radii.ts` supplies both inputs the export lacks: the multiplier
is keyed by version line, and the Entwined Realities tier is parsed from the
notable's stat wording, so a tier change adapts automatically. Allocation, cascade
retention and the Oracle keystone hover ring all use the resulting version-aware
radius.

Sources checked on 2026-10-31, re-verified on 2026-12-28:

- Path of Building PoE 2's [radius table and conversion](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/dev/src/Modules/Data.lua)
  and [exported game distance multiplier](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/dev/src/Data/Misc.lua).
- Its [Entwined Realities adapter](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/dev/src/Modules/ModParser.lua)
  applies Medium radius to normal and notable passives. Jewel sockets,
  ascendancies, keystones, masteries, class starts, instilling-only skills and
  constraint-hidden nodes are excluded from disconnected allocation.
- The bundled GGG exports' `keystonesInRadius` entries cross-check the multiplier
  in both directions: the maximum node-to-keystone distance is 1379.4 in 0.5.x
  (≈ Medium 1380) and 964.7 in 1.0.x (≈ Medium 966), within identical world
  coordinates. They list only one keystone per node, even when circles overlap,
  so they are a cross-check rather than a complete allocation lookup.

Entwined Realities' tier widened in 1.0.1: its stat text (32905, Druid1) changed
from "Medium Radius" to "Very Large Radius". The parsed tier × multiplier gives
an effective radius of 1380 in 0.5.x, 966 in 1.0.0 and 1260 in 1.0.1. The
2026-12-28 decision to keep a flat 1380 was superseded the same day: the app now
derives version-aware radii, and `tests/radii.test.ts` pins the multiplier, the
tier per bundled version, and the `keystonesInRadius` geometry band.

Only keystones connected to the class tree grant radius access. Disconnected
radius allocations survive individually and cannot act as starting points for
paths beyond the radius or sustain their own keystone.

Removing an anchor or Entwined Realities revalidates shared and both weapon-set
branches. Ordinary paths can preserve nodes that have an independent connection.

## Class and ascendancy display overrides

Six physical start nodes each serve two classes, and a few positions near them
(and inside some ascendancies) show different passives per class — in the game
those nodes swap one-for-one when the class changes. The export encodes the
swap with `classes[].overridePairs` and `ascendancies[].overridePairs`: a base
node key mapped to a `skillOverrides` entry. The base node keeps its position,
links, skill id and allocation identity; the selected class — or its
ascendancy — displays the override's name, icon and stats in its place. PoB2
applies the same rule for `isSwitchable` nodes with per-class options.

`src/data/classOverrides.ts` resolves the display node; the pointer tooltip,
keyboard inspector, search index and canvas sprites consume it. The canvas
falls back to the base sprite when the atlas packs no frame for the override
icon (two 1.0.0 pairs pack their icon under a different node kind). Replacement
ascendancies like Abyssal Lich play on Lich's nodes without carrying their
`ascendancyId`, so ascendancy pairs key on the selected ascendancy alone.

Variant-choice hubs extend the same adapter: a recorded choice applies the
effect's `skillOverrides` row on top (warband name, medallion icon, granted-skill
stat, flavour) — see [Lessons in War](#lessons-in-war-and-variant-skill-choices).
The search index keeps the base display there, since choices are dynamic state
and the index is cached per class/ascendancy.

Allocation, budgets, pathing and serialization keep using base keys, so builds
and share links stay class-independent. 1.0.0 ships 223 class and 13 ascendancy
pairs; 0.5.x ships 61 and 13 (Witch, Huntress, Druid).

## Derived tooltip values

`src/interaction/passiveEffects.ts` derives tooltip values without changing
upstream data, allocation, IDs or build serialization.

- Allocated Titan Hulking Form scales small main-tree passive magnitudes by
  1.5. Attribute travel nodes, ascendancy skills, notables and keystones are
  excluded. Integer magnitudes truncate; life regeneration percentages retain
  two decimals. Damage ranges scale both endpoints; condition distances and
  additional-projectile counts are unchanged. The adapter handles the stat
  forms present in the bundled exports and needs review when new forms arrive.
- Allocated Smith's Masterwork shows its current +200 Armour bonus per
  allocated adjacent notable, alongside the original rule text.

See the wiki's [Hulking Form mechanics](https://www.poe2wiki.net/wiki/Hulking_Form)
and Path of Building PoE 2's [passive scaling](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/dev/src/Modules/CalcSetup.lua)
and [rounding](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/dev/src/Classes/ModStore.lua).
These are passive tooltip adjustments; gear effects and character-wide stat
totals remain outside the planner's scope.
