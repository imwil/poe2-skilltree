# Passive effects on tree planning

The bundled GGG exports remain unchanged. Allocation rules and derived tooltip
values use these adapters for 0.5.0 through 1.0.0. The special-case nodes they
key on (Hulking Form, Smith's Masterwork) carry identical stats in the 1.0.0
export, and the radius and free-skill rules are version-independent; tree-structure
differences between versions are recorded in [tree-imports.md](tree-imports.md).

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

## Entwined Realities and radius previews

PoE 2 radius sizes are Small 1000, Medium 1150 and Large 1300, multiplied by
the passive-tree distance multiplier of 1.2. The corresponding rendered world
radii are **1200, 1380 and 1560**. Allocation, cascade retention and the Oracle
keystone hover ring all use the same Medium radius of 1380.

Sources checked on 2026-10-31:

- Path of Building PoE 2's [radius table and conversion](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/dev/src/Modules/Data.lua)
  and [exported game distance multiplier](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/dev/src/Data/Misc.lua).
- Its [Entwined Realities adapter](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/dev/src/Modules/ModParser.lua)
  applies Medium radius to normal and notable passives. Jewel sockets,
  ascendancies, keystones, masteries, class starts, instilling-only skills and
  constraint-hidden nodes are excluded from disconnected allocation.
- The bundled GGG exports' `keystonesInRadius` entries fit inside 1380 world
  units. They list only one keystone per node, even when circles overlap, so
  they are a cross-check rather than a complete allocation lookup.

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
