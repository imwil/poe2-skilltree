import type { SkillOverride, TreeData, TreeNode, VariantChoices } from './types';

/** Shared empty default so the optional choice parameter doesn't allocate. */
const NO_CHOICES: VariantChoices = Object.freeze({});

/**
 * Per-class and per-ascendancy display overrides from the GGG export.
 *
 * Six physical start nodes each serve two classes, and a few positions near
 * them (and inside some ascendancies) show different passives per class: in
 * the game those nodes swap one-for-one when the class changes. The export
 * encodes the swap with `classes[].overridePairs` and `ascendancies[].
 * overridePairs` — a base node key mapped to a `skillOverrides` entry. The
 * base node keeps its position, links, skill id and allocation identity; the
 * selected class (or its ascendancy) displays the override's name, icon and
 * stats in its place. PoB2 applies the same rule (`isSwitchable` nodes with
 * per-class options).
 */

type OverrideMap = Record<string, SkillOverride> | null;

function toOverrideMap(data: TreeData, pairs: Record<string, number> | unknown[] | undefined): OverrideMap {
  if (!pairs || Array.isArray(pairs)) return null;
  const out: Record<string, SkillOverride> = {};
  for (const [key, id] of Object.entries(pairs)) {
    const override = data.skillOverrides?.[String(id)];
    if (override) out[key] = override;
  }
  return Object.keys(out).length > 0 ? out : null;
}

interface OverrideMaps {
  byClass: Map<string, OverrideMap>;
  byAscendancy: Map<string, OverrideMap>;
}

const cache = new WeakMap<TreeData, OverrideMaps>();

function mapsFor(data: TreeData): OverrideMaps {
  const cached = cache.get(data);
  if (cached) return cached;
  const byClass = new Map<string, OverrideMap>();
  const byAscendancy = new Map<string, OverrideMap>();
  for (const cls of data.classes) {
    byClass.set(cls.name, toOverrideMap(data, cls.overridePairs));
    for (const asc of cls.ascendancies ?? []) {
      byAscendancy.set(asc.id, toOverrideMap(data, asc.overridePairs));
    }
  }
  const maps = { byClass, byAscendancy };
  cache.set(data, maps);
  return maps;
}

/** The display override for `key` under the selected class/ascendancy, or
 *  null when the node shows its base display there. The selected ascendancy's
 *  pairs win first — including replacement ascendancies like Abyssal Lich,
 *  which play on Lich's nodes without carrying their `ascendancyId` — then
 *  the class pairs apply. */
export function overrideForNode(
  data: TreeData, key: string, className: string | null, ascendancyId: string | null,
): SkillOverride | null {
  const node = data.nodes[key];
  if (!node) return null;
  const maps = mapsFor(data);
  if (ascendancyId) {
    const hit = maps.byAscendancy.get(ascendancyId)?.[key];
    if (hit) return hit;
  }
  return className ? maps.byClass.get(className)?.[key] ?? null : null;
}

/** `data.nodes[key]` with the selected class/ascendancy's display override
 *  applied, then — for a variant-choice hub with a recorded choice — its
 *  skill's display override on top. Position, links and allocation identity
 *  are untouched, so pathing, budgets and serialization keep using the base
 *  key. Returns the base node unchanged when no override applies. */
export function displayNode(
  data: TreeData, key: string, className: string | null, ascendancyId: string | null,
  variantChoices: VariantChoices = NO_CHOICES,
): TreeNode | undefined {
  const node = data.nodes[key];
  if (!node) return undefined;
  let displayed = node;
  const classOverride = overrideForNode(data, key, className, ascendancyId);
  if (classOverride) displayed = withOverride(displayed, classOverride);
  // A chosen variant hub swaps to its skill's `skillOverrides` row — 1.0.0
  // Lessons in War: warband name, medallion icon, "Grants Skill" stat and
  // flavour. The recorded choice wins over class pairs: it's the player's own
  // state, and the two encodings never share a node in the bundled exports.
  if (data.variantChoiceHubs.has(key)) {
    const variant = variantOverrideForChoice(data, variantChoices[key]);
    if (variant) displayed = withOverride(displayed, variant);
  }
  return displayed === node ? node : displayed;
}

/** The display override row for a variant hub's recorded choice: the export's
 *  `skillOverrides` entry keyed by the variant effect id. Null when the export
 *  carries no row for the effect (synthetic trees, inert hubs). */
export function variantOverrideForChoice(data: TreeData, effectId: number | undefined): SkillOverride | null {
  if (effectId === undefined) return null;
  return data.skillOverrides?.[String(effectId)] ?? null;
}

function withOverride(node: TreeNode, override: SkillOverride): TreeNode {
  return {
    ...node,
    name: override.name || node.name,
    icon: override.icon || node.icon,
    stats: override.stats ?? node.stats,
    flavourText: override.flavourText ?? node.flavourText,
    isNotable: override.isNotable ?? node.isNotable,
    isKeystone: override.isKeystone ?? node.isKeystone,
  };
}