import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { normalizeTreeData } from '../src/data/normalize';
import type { RawTreeData } from '../src/data/types';
import { displayNode, overrideForNode } from '../src/data/classOverrides';
import { visibleSearchMatches } from '../src/interaction/search';
import { VERSIONS } from '../src/data/versions';

const load = (version: string) =>
  normalizeTreeData(JSON.parse(readFileSync(`public/trees/${version}/data.json`, 'utf8')) as RawTreeData, version);

// Witch and Sorceress share start node 54447. A few positions near it show
// different passives per class (GGG `overridePairs`): four hops out, the left
// position (55807) is Minion Life for Witch and Mana Regeneration for
// Sorceress, and the right position (29695) swaps the other way.
describe.each(VERSIONS)('class display overrides in %s', (version) => {
  const data = load(version);

  it('swaps the shared Witch/Sorceress start nodes', () => {
    const witchLeft = displayNode(data, '55807', 'Witch', null);
    const sorceressLeft = displayNode(data, '55807', 'Sorceress', null);
    expect(witchLeft?.name).toBe('Minion Life');
    expect(witchLeft?.stats?.[0]).toContain('increased maximum Life');
    expect(sorceressLeft?.name).toBe('Mana Regeneration');
    expect(sorceressLeft?.stats?.[0]).toContain('Mana Regeneration Rate');

    const witchRight = displayNode(data, '29695', 'Witch', null);
    const sorceressRight = displayNode(data, '29695', 'Sorceress', null);
    expect(witchRight?.name).toBe('Mana Regeneration');
    expect(witchRight?.stats?.[0]).toContain('Mana Regeneration Rate');
    expect(sorceressRight?.name).toBe('Energy Shield Delay');
    expect(sorceressRight?.stats?.[0]).toContain('faster start of Energy Shield Recharge');
  });

  it('swaps first-hop nodes too (4739 Spell Damage -> Spell and Minion Damage)', () => {
    expect(displayNode(data, '4739', 'Witch', null)?.name).toBe('Spell and Minion Damage');
    expect(displayNode(data, '4739', 'Sorceress', null)?.name).toBe('Spell Damage');
  });

  it('keeps position, links and skill id on the base node', () => {
    const base = data.nodes['55807']!;
    const witch = displayNode(data, '55807', 'Witch', null)!;
    expect(witch.x).toBe(base.x);
    expect(witch.y).toBe(base.y);
    expect(witch.out).toEqual(base.out);
    expect(witch.in).toEqual(base.in);
    expect(witch.skill).toBe(base.skill);
  });

  it('searches the displayed name per class', () => {
    const asWitch = visibleSearchMatches('minion life', data, 'Witch', null, new Set());
    const asSorceress = visibleSearchMatches('minion life', data, 'Sorceress', null, new Set());
    expect(asWitch).toContain('55807');
    expect(asSorceress).not.toContain('55807');
  });

  it('applies Abyssal Lich ascendancy overrides only under Witch3b', () => {
    expect(displayNode(data, '2516', 'Witch', 'Witch3b')?.name).toBe('Steward of Kulemak');
    expect(displayNode(data, '2516', 'Witch', 'Witch3')?.name).toBe('Price of Power');
    expect(overrideForNode(data, '2516', 'Witch', 'Witch3b')?.stats?.[0]).toBeDefined();
  });

  it('leaves unpaired nodes untouched', () => {
    expect(overrideForNode(data, '44871', 'Witch', null)).toBeNull();
    expect(displayNode(data, '44871', 'Witch', null)?.name).toBe('Energy Shield');
  });
});