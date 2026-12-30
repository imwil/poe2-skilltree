import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { normalizeTreeData } from '../src/data/normalize';
import { VERSIONS } from '../src/data/versions';
import type { RawTreeData, TreeData } from '../src/data/types';
import { editSummary, proposeNodeEdit } from '../src/interaction/nodeActions';
import { buildPathingContext } from '../src/interaction/pathingContext';
import { computePreviewPathForNode } from '../src/render/tree/nodeInteraction';
import { questOptionIndex, questSpritesForNode } from '../src/render/questArt';
import { QUEST_NODE_ART } from '../src/render/questArtData';
import { buildAllocation } from '../src/state/allocation';
import { revalidateAllocation } from '../src/state/buildRules';
import { reconcileSnapshot } from '../src/state/persistence';
import { useStore } from '../src/state/store';
import { makeTree } from './fixtures/tree';

function loadVersion(version: string): TreeData {
  return normalizeTreeData(
    JSON.parse(readFileSync(`public/trees/${version}/data.json`, 'utf8')) as RawTreeData,
    version,
  );
}

describe.each(VERSIONS)('quest reward derivation for bundled export %s', (version) => {
  const raw = JSON.parse(readFileSync(`public/trees/${version}/data.json`, 'utf8')) as RawTreeData;
  const data = loadVersion(version);
  // The export marks quest rewards by id prefix; the derivation must match it
  // exactly — no misses, no false positives.
  const prefixed = Object.entries(raw.nodes).filter(([, node]) => node.id?.startsWith('QuestFlagRewardPassive'));

  it('derives questRewardKeys from the QuestFlagRewardPassive id prefix', () => {
    expect(data.questRewardKeys.size).toBe(prefixed.length);
    expect(version === '1.0.1' ? data.questRewardKeys.size : 0).toBe(version === '1.0.1' ? 19 : 0);
    for (const key of data.questRewardKeys) expect(data.nodes[key]!.isQuestReward).toBe(true);
  });

  it('marks every quest node floating, free, and positioned', () => {
    for (const key of data.questRewardKeys) {
      const node = data.nodes[key]!;
      expect(node.in).toHaveLength(0);
      expect(node.out).toHaveLength(0);
      expect(node.isFree).toBe(true);
      expect(node.x).toBeDefined();
      expect(node.y).toBeDefined();
    }
  });

  it('splits quest rewards into plain nodes and variant-choice hubs (1.0.1: 12 + 7)', () => {
    const hubs = [...data.questRewardKeys].filter((key) => data.variantChoiceHubs.has(key));
    const plain = [...data.questRewardKeys].filter((key) => !data.variantChoiceHubs.has(key));
    if (version === '1.0.1') {
      expect(hubs).toHaveLength(7);
      expect(plain).toHaveLength(12);
      for (const key of hubs) expect(data.nodes[key]!.variantEffects?.length).toBeGreaterThan(0);
    } else {
      expect(hubs).toHaveLength(0);
      expect(plain).toHaveLength(0);
    }
  });
});

describe('quest art compatibility (1.0.1)', () => {
  const data = loadVersion('1.0.1');
  const atlas = JSON.parse(readFileSync('public/quest-art/quest.json', 'utf8')) as {
    frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }>;
  };

  it('covers exactly the quest reward keys', () => {
    expect(Object.keys(QUEST_NODE_ART).sort()).toEqual([...data.questRewardKeys].sort());
  });

  it('references only frames the quest atlas packs', () => {
    for (const art of Object.values(QUEST_NODE_ART)) {
      for (const key of [art.icon, ...art.optionIcons, art.frames.idle, art.frames.preview, art.frames.allocated]) {
        expect(atlas.frames[key], `missing frame ${key}`).toBeDefined();
      }
    }
    for (const n of [1, 2, 3]) expect(atlas.frames[`number:GoldenNumber${n}`]).toBeDefined();
  });

  it('keeps option icons aligned with variantEffects order', () => {
    for (const key of data.questRewardKeys) {
      const effects = data.nodes[key]!.variantEffects ?? [];
      expect(QUEST_NODE_ART[key]!.optionIcons).toHaveLength(effects.length);
    }
  });
});

describe('quest reward editing', () => {
  beforeEach(() => useStore.setState(useStore.getInitialState(), true));
  const quest = (id: string) => ({ id, isFree: true });

  it('allocates directly in Main with no walk path and no point cost', () => {
    const data = makeTree({ '7': quest('QuestFlagRewardPassiveBoon') });
    useStore.setState({ className: 'Witch', status: { kind: 'ready', version: 'test', data, atlases: {} as never } });
    expect(data.questRewardKeys).toEqual(new Set(['7']));

    const p = proposeNodeEdit('7', data, useStore.getState());
    expect(typeof p).not.toBe('string');
    if (typeof p === 'string') throw Error(p);
    expect(p.path).toEqual(['7']);
    expect(p.added).toEqual(['7']);
    expect(p.next.shared.has('7')).toBe(true);
    expect(editSummary(useStore.getState().allocation, p.next, data, null)).toBe('0 points (free nodes)');
  });

  it.each(['set1', 'set2'] as const)('rejects allocation in weapon-set mode (%s)', (mode) => {
    const data = makeTree({ '7': quest('QuestFlagRewardPassiveBoon') });
    useStore.setState({ className: 'Witch', status: { kind: 'ready', version: 'test', data, atlases: {} as never } });
    useStore.getState().setAllocationMode(mode);
    expect(proposeNodeEdit('7', data, useStore.getState())).toBe('Quest rewards are allocated in Main.');
  });

  it('refunds a quest reward like any free node', () => {
    const data = makeTree({ '7': quest('QuestFlagRewardPassiveBoon') });
    useStore.setState({
      className: 'Witch',
      allocation: buildAllocation(['7'], [], []),
      status: { kind: 'ready', version: 'test', data, atlases: {} as never },
    });
    const p = proposeNodeEdit('7', data, useStore.getState());
    if (typeof p === 'string') throw Error(p);
    expect(p.path).toEqual([]);
    expect(p.removed).toEqual(['7']);
    expect(p.next.shared.has('7')).toBe(false);
    expect(editSummary(useStore.getState().allocation, p.next, data, null)).toBe('0 points (free nodes)');
  });

  it('survives the connectivity cascade instead of being pruned', () => {
    const data = makeTree({ '7': quest('QuestFlagRewardPassiveBoon') });
    // '2' hangs off the implicit class start; '7' floats with no edges. Both
    // must survive — quest roots are additive to the frontier walk.
    const allocation = buildAllocation(['2', '7'], ['3'], []);
    const revalidated = revalidateAllocation(allocation, data, 'Witch', null);
    expect([...revalidated.shared].sort()).toEqual(['2', '7']);
    expect([...revalidated.set1]).toEqual(['3']);
  });

  it('previews the node itself on hover', () => {
    const data = makeTree({ '7': quest('QuestFlagRewardPassiveBoon') });
    const pathing = buildPathingContext(data, '1', null, new Set(['1']), buildAllocation([], [], []));
    expect(computePreviewPathForNode('7', data, pathing, 'shared')).toEqual(['7']);
  });
});

describe('quest hub picker and sprite selection (1.0.1)', () => {
  const data = loadVersion('1.0.1');
  const hubKeys = [...data.questRewardKeys].filter((key) => data.variantChoiceHubs.has(key));
  const plainKey = [...data.questRewardKeys].find((key) => !data.variantChoiceHubs.has(key))!;
  const hubKey = hubKeys[0]!;
  const effects = data.nodes[hubKey]!.variantEffects!;
  const effectId = effects[0]!.effect;

  beforeEach(() => useStore.setState(useStore.getInitialState(), true));

  it('opens the picker on fresh allocation and commits with the recorded choice', () => {
    const className = data.classes.find((_, i) => data.playableClassIndices.includes(i))!.name;
    useStore.setState({ className, status: { kind: 'ready', version: '1.0.1', data, atlases: {} as never } });

    useStore.getState().requestNodeAllocation(hubKey, data);
    const editor = useStore.getState().variantEditor;
    expect(editor?.hubKey).toBe(hubKey);
    expect(editor?.pending?.shared.has(hubKey)).toBe(true);
    expect(useStore.getState().allocation.shared.size).toBe(0); // not committed yet

    useStore.getState().chooseVariant(hubKey, effectId);
    expect(useStore.getState().variantEditor).toBeNull();
    expect(useStore.getState().allocation.shared.has(hubKey)).toBe(true);
    expect(useStore.getState().variantChoices[hubKey]).toBe(effectId);
  });

  it('maps recorded choices to option indices', () => {
    expect(questOptionIndex(data.nodes[hubKey]!, effectId)).toBe(0);
    expect(questOptionIndex(data.nodes[hubKey]!, effects[1]!.effect)).toBe(1);
    expect(questOptionIndex(data.nodes[hubKey]!, undefined)).toBeNull();
    expect(questOptionIndex(data.nodes[hubKey]!, 999999)).toBeNull();
    expect(questOptionIndex(data.nodes[plainKey]!, effectId)).toBeNull(); // plain reward
  });

  it('swaps the icon and adds the GoldenNumber badge for allocated chosen hubs', () => {
    const art = QUEST_NODE_ART[hubKey]!;
    const chosen = questSpritesForNode(hubKey, 'allocated', 0);
    expect(chosen).not.toBeNull();
    expect(chosen!.iconKey).toBe(art.optionIcons[0]);
    expect(chosen!.frameKey).toBe(art.frames.allocated);
    expect(chosen!.numberKey).toBe('number:GoldenNumber1');
  });

  it('draws idle, preview, and unchosen states without a badge', () => {
    const art = QUEST_NODE_ART[hubKey]!;
    for (const state of ['idle', 'preview'] as const) {
      const sprites = questSpritesForNode(hubKey, state, null);
      expect(sprites!.iconKey).toBe(art.icon);
      expect(sprites!.frameKey).toBe(art.frames[state]);
      expect(sprites!.numberKey).toBeNull();
    }
    // Defensive fallback: an allocated hub with no recorded choice keeps the
    // base icon and disc, with no badge.
    const unchosen = questSpritesForNode(hubKey, 'allocated', null);
    expect(unchosen!.iconKey).toBe(art.icon);
    expect(unchosen!.numberKey).toBeNull();
  });

  it('degrades instead of throwing for unknown keys and out-of-range indices', () => {
    expect(questSpritesForNode('999999', 'idle', null)).toBeNull();
    const art = QUEST_NODE_ART[hubKey]!;
    // Past both the option-icon list and the three packed badge glyphs: the
    // icon falls back to the base art and no badge is drawn.
    const wide = questSpritesForNode(hubKey, 'allocated', Math.max(effects.length, 3));
    expect(wide!.iconKey).toBe(art.icon);
    expect(wide!.numberKey).toBeNull();
  });
});

describe('quest rewards in persistence', () => {
  const data = loadVersion('1.0.1');
  const hubKey = [...data.questRewardKeys].find((key) => data.variantChoiceHubs.has(key))!;
  const plainKey = [...data.questRewardKeys].find((key) => !data.variantChoiceHubs.has(key))!;
  const effectId = data.nodes[hubKey]!.variantEffects![0]!.effect;
  const className = data.classes.find((_, i) => data.playableClassIndices.includes(i))!.name;

  it('reconciles a snapshot with allocated quest rewards and a hub choice', () => {
    const restored = reconcileSnapshot(
      { version: '1.0.1', className, ascendancyId: null, shared: [plainKey, hubKey], set1: [], set2: [], variantChoices: { [hubKey]: effectId } },
      data,
    );
    expect(restored).not.toBeNull();
    expect(restored!.shared).toContain(plainKey);
    expect(restored!.shared).toContain(hubKey);
    expect(restored!.variantChoices?.[hubKey]).toBe(effectId);
  });
});