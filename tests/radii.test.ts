import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizeTreeData } from '../src/data/normalize';
import {
  distanceMultiplier,
  entwinedRadius,
  entwinedRadiusTier,
  jewelRingRadii,
  RADIUS_TIER_BASE,
} from '../src/data/radii';
import type { RawTreeData } from '../src/data/types';
import { VERSIONS } from '../src/data/versions';
import { makeTree } from './fixtures/tree';

describe('distance multiplier (POB2 PassiveTreeJewelDistanceMultiplier)', () => {
  it('keys by version line: 1.2 for 0.5.x, 0.84 for 1.0.x', () => {
    for (const version of ['0.5.0', '0.5.1', '0.5.2', '0.5.5']) {
      expect(distanceMultiplier(version)).toBe(1.2);
    }
    for (const version of ['1.0.0', '1.0.1']) {
      expect(distanceMultiplier(version)).toBe(0.84);
    }
  });

  it('falls back to the 1.0.x multiplier for unknown lines', () => {
    expect(distanceMultiplier('2.0.0')).toBe(0.84);
    expect(distanceMultiplier('test')).toBe(0.84);
  });
});

it('falls back to the Medium tier when the Entwined Realities notable is absent', () => {
  expect(entwinedRadiusTier(makeTree())).toBe('medium');
});

describe.each(VERSIONS)('radii for bundled export %s', (version) => {
  const data = normalizeTreeData(
    JSON.parse(readFileSync(`public/trees/${version}/data.json`, 'utf8')) as RawTreeData,
    version,
  );
  const multiplier = distanceMultiplier(version);
  // 1.0.1 widened Entwined Realities (32905) from "Medium Radius" to "Very Large Radius".
  const veryLarge = version === '1.0.1';

  it('carries the loader-supplied version', () => {
    expect(data.version).toBe(version);
  });

  it('parses the Entwined Realities tier from stat wording', () => {
    expect(entwinedRadiusTier(data)).toBe(veryLarge ? 'veryLarge' : 'medium');
  });

  it('computes effective radii as tier × multiplier', () => {
    // 0.5.x Medium = 1380; 1.0.0 Medium = 966; 1.0.1 Very Large = 1260.
    expect(entwinedRadius(data)).toBe((veryLarge ? 1500 : 1150) * multiplier);
  });

  it('scales all jewel ring tiers by the multiplier', () => {
    expect(jewelRingRadii(data)).toEqual({
      small: RADIUS_TIER_BASE.small * multiplier,
      medium: RADIUS_TIER_BASE.medium * multiplier,
      large: RADIUS_TIER_BASE.large * multiplier,
    });
  });

  it('keeps keystonesInRadius geometry inside the Medium radius band', () => {
    // Cross-checks the multiplier against export geometry in both directions:
    // nothing may exceed Medium radius, and the farthest pair must sit close to
    // it — a wrong multiplier would leave the band. Observed maxima: 1379.4 in
    // 0.5.x, 964.7 in 1.0.x.
    const medium = RADIUS_TIER_BASE.medium * multiplier;
    let max = 0;
    for (const node of Object.values(data.nodes)) {
      if (!node.keystonesInRadius || node.x === undefined || node.y === undefined) continue;
      for (const skillId of node.keystonesInRadius) {
        const key = data.nodeBySkillId.get(skillId);
        const keystone = key !== undefined ? data.nodes[key] : undefined;
        if (keystone?.x === undefined || keystone?.y === undefined) continue;
        max = Math.max(max, Math.hypot(node.x - keystone.x, node.y - keystone.y));
      }
    }
    expect(max).toBeGreaterThan(0);
    expect(max).toBeLessThanOrEqual(medium + 2);
    expect(max).toBeGreaterThanOrEqual(medium * 0.9);
  });
});