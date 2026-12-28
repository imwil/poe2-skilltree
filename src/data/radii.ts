// Passive-tree radii, made version-aware.
//
// The bundled exports carry neither the distance multiplier nor the radius tier,
// so this module supplies both:
//   * the distance multiplier is keyed by version line (POB2
//     `PassiveTreeJewelDistanceMultiplier`: 1.2 for 0.5.x, 0.84 for 1.0.x);
//   * the Entwined Realities tier is parsed from its stat wording, so a tier
//     change in a future export adapts automatically.
// See docs/passive-tree-effects.md for sources and the geometry cross-checks.

import type { TreeData } from './types';

/** Skill id of the Druid Oracle notable that grants free radius allocation. */
export const ENTWINED_REALITIES_SKILL_ID = 32905;

/** POB2 passive/jewel radius tiers in base world units (before the multiplier). */
export const RADIUS_TIER_BASE = {
  small: 1000,
  medium: 1150,
  large: 1300,
  veryLarge: 1500,
} as const;

export type RadiusTier = keyof typeof RADIUS_TIER_BASE;

// POB2 `PassiveTreeJewelDistanceMultiplier`, keyed by major.minor line. Not
// present in the export, so version-line-keyed. Cross-checked against each
// export's `keystonesInRadius` geometry: the max in-radius distance is 1379 in
// 0.5.5 (≈ Medium × 1.2 = 1380) and 964.7 in 1.0.x (≈ Medium × 0.84 = 966).
const MULTIPLIER_BY_LINE: Readonly<Record<string, number>> = {
  '0.5': 1.2,
  '1.0': 0.84,
};

/** Fallback for version lines without a known multiplier (e.g. synthetic test
 *  trees). The regression suite pins every bundled version to an explicit line,
 *  so a new patch line fails a test here rather than silently using this. */
const FALLBACK_MULTIPLIER = 0.84;

/** Distance multiplier for a version like "1.0.1" (keyed by its "1.0" line). */
export function distanceMultiplier(version: string): number {
  const line = /^(\d+\.\d+)/.exec(version)?.[1];
  return (line !== undefined ? MULTIPLIER_BY_LINE[line] : undefined) ?? FALLBACK_MULTIPLIER;
}

/** Parse the radius tier from Entwined Realities' stat wording
 *  ("… in <Tier> Radius of allocated Keystone Passive Skills …"). Falls back to
 *  Medium, the wording carried by every bundled 0.5.x/1.0.0 export. */
export function entwinedRadiusTier(data: TreeData): RadiusTier {
  const key = data.nodeBySkillId.get(ENTWINED_REALITIES_SKILL_ID);
  const stats = key !== undefined ? data.nodes[key]?.stats ?? [] : [];
  for (const stat of stats) {
    const match = /(Very Large|Small|Medium|Large) Radius/i.exec(stat);
    const word = match?.[1]?.toLowerCase();
    if (!word) continue;
    return word === 'very large' ? 'veryLarge' : (word as RadiusTier);
  }
  return 'medium';
}

/** Effective Entwined Realities radius for the loaded export: tier × multiplier.
 *  0.5.x Medium = 1380; 1.0.0 Medium = 966; 1.0.1 Very Large = 1260. */
export function entwinedRadius(data: TreeData): number {
  return RADIUS_TIER_BASE[entwinedRadiusTier(data)] * distanceMultiplier(data.version);
}

/** Jewel-socket ring radii (Small/Medium/Large tiers × multiplier). The export
 *  doesn't identify the equipped jewel, so the renderer shows all three tiers. */
export function jewelRingRadii(data: TreeData): { small: number; medium: number; large: number } {
  const multiplier = distanceMultiplier(data.version);
  return {
    small: RADIUS_TIER_BASE.small * multiplier,
    medium: RADIUS_TIER_BASE.medium * multiplier,
    large: RADIUS_TIER_BASE.large * multiplier,
  };
}