import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { RawTreeData, TreeNode, TreeData } from '../src/data/types';
import { displayNode } from '../src/data/classOverrides';
import { computeConstraintHiddenKeys, frontierKeysFor, normalizeTreeData } from '../src/data/normalize';
import { hubOfOption, optionsOfHub } from '../src/interaction/pathing';
import { VERSIONS } from '../src/data/versions';
import { allAllocated, buildAllocation } from '../src/state/allocation';
import { buildPathingContext } from '../src/interaction/pathingContext';
import { visibleSearchMatches } from '../src/interaction/search';
import { createGggBuild } from '../src/state/gggBuild';
import { reconcileSnapshot } from '../src/state/persistence';
import { useStore, type AppState } from '../src/state/store';
import { variantSkillName, variantGrantedSkill } from '../src/state/variantState';
import { decodeShareHash, encodeShareHash, reconcileShareHash } from '../src/state/shareHash';
import NodeTooltip from '../src/ui/NodeTooltip';
import VariantDialog from '../src/ui/VariantDialog';
import { palette, panelShadow } from '../src/ui/theme';
import { keys, makeTree } from './fixtures/tree';

const url = 'https://poe2planner.app/';

// Render the DOM-overlay components against live store state — the SSR
// renderer would otherwise read useSyncExternalStore's server snapshot.
vi.mock('../src/state/store', async (original) => {
  const actual = await original<typeof import('../src/state/store')>();
  return { ...actual, useStore: Object.assign((select: (s: AppState) => unknown = (s) => s) =>
    select(actual.useStore.getState()), actual.useStore) };
});

beforeEach(() => {
  vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 });
  useStore.setState(useStore.getInitialState(), true);
});
afterEach(() => vi.unstubAllGlobals());

function ready(data: TreeData, className: string, ascendancyId: string | null) {
  useStore.setState({ status: { kind: 'ready', version: 'test', data, atlases: {} as never },
    className, ascendancyId, defaultAttribute: 'strength' });
  return useStore.getState();
}

/** Synthetic tree shaped like the export's variant hubs: a gating hub ('12',
 *  Lessons in War) off the ascendancy start with three granted-skill effects,
 *  twelve support passives gated by its effects — four per skill, matching the
 *  real export's overlapping positions — plus four blank "Warband:" placeholder
 *  dead ends off the hub's out-edges, and `skillOverrides` rows carrying the
 *  display swap. '30' mirrors Defensive Styles: stat-only effects with no
 *  gating, named by their `skillOverrides` rows. '40' is a variant hub offering
 *  no skills, so it stays out of the picker's scope. */
function variantTree(): TreeData {
  const effects = [100, 200, 300];
  const styleEffects = [400, 401];
  const supports: Record<string, Partial<TreeNode>> = {};
  keys(13, 12).forEach((key, i) => {
    supports[key] = {
      name: `Support ${key}`, ascendancyId: 'Witch1', isNotable: true,
      in: [], out: ['12'], unlockConstraint: { nodes: [effects[Math.floor(i / 4)]!] },
      x: 100 + i, y: 0,
    };
  });
  const placeholders: Record<string, Partial<TreeNode>> = {};
  keys(31, 4).forEach((key, i) => {
    placeholders[key] = {
      name: `Warband: ${key}`, ascendancyId: 'Witch1', isNotable: true,
      icon: 'Art/2DArt/SkillIcons/passives/MasteryBlank.png',
      in: ['12'], out: [], x: -i, y: 50,
    };
  });
  return makeTree({
    // '30' and '40' hang off the ascendancy start so they stay reachable
    // without any allocation.
    '10': { out: ['11', '12', '30', '40'] },
    '12': {
      name: 'Lessons in War', ascendancyId: 'Witch1', isNotable: true,
      isMultipleChoiceVariant: true,
      variantEffects: [
        { effect: 100, grantedSkill: { typeLine: 'Skill A' } },
        { effect: 200, grantedSkill: { typeLine: 'Skill B' } },
        { effect: 300, grantedSkill: { typeLine: 'Skill C' } },
      ],
      in: ['10', ...keys(13, 12)], out: keys(31, 4), x: 0, y: 0,
    },
    '30': {
      name: 'Defensive Styles', ascendancyId: 'Witch1', isNotable: true,
      isMultipleChoiceVariant: true,
      variantEffects: styleEffects.map((effect) => ({ effect, stats: [`Style ${effect} stat`] })),
      in: ['10'], x: 200, y: 0,
    },
    '40': {
      name: 'Empty Variant Hub', ascendancyId: 'Witch1',
      isMultipleChoiceVariant: true, variantEffects: [],
      in: ['10'], x: 300, y: 0,
    },
    ...supports,
    ...placeholders,
  }, {
    skillOverrides: {
      ...Object.fromEntries(effects.map((effect, i) => [String(effect), {
        name: `Warband ${String.fromCharCode(65 + i)}`,
        icon: `Art/2DArt/SkillIcons/passives/MasterAtArms/MasterAtArmsWarbandChoice${String.fromCharCode(65 + i)}.png`,
        stats: [`Grants Skill: <underline>{Skill ${String.fromCharCode(65 + i)}}`],
        flavourText: [`Flavour ${String.fromCharCode(65 + i)} first line`, `Flavour ${String.fromCharCode(65 + i)} second line`],
        isNotable: true,
      }])),
      ...Object.fromEntries(styleEffects.map((effect, i) => [String(effect), {
        name: `Style ${String.fromCharCode(65 + i)}`,
        icon: `Art/2DArt/SkillIcons/passives/MasterAtArms/MasterAtArmsStyle${String.fromCharCode(65 + i)}.png`,
        stats: [`Style ${String.fromCharCode(65 + i)} stat`],
        flavourText: [`Style ${String.fromCharCode(65 + i)} flavour`],
        isNotable: true,
      }])),
    },
  });
}

describe('variant-choice derivation', () => {
  it('derives every hub offering skills as a choice hub, gating or not', () => {
    const data = variantTree();
    expect([...data.variantChoiceHubs]).toEqual(['12', '30']);
    expect(data.variantChoiceHubs.has('40')).toBe(false); // offers no skills
    expect(data.variantEffectHubs.get(100)).toBe('12');
    expect(data.variantEffectHubs.get(400)).toBe('30'); // stat-only effect still maps
  });

  it('resolves option names from override rows, falling back to granted skills', () => {
    const data = variantTree();
    // Distinct override names win — they're the in-game option labels and
    // match the display swap; the granted skill is the picker's secondary line.
    expect(variantSkillName(data, '12', 100)).toBe('Warband A');
    expect(variantSkillName(data, '30', 400)).toBe('Style A'); // override name, no grantedSkill
    expect(variantSkillName(data, '30', 999)).toBeNull();      // effect the hub doesn't offer
    expect(variantSkillName(data, '12', undefined)).toBeNull();
    expect(variantGrantedSkill(data, '12', 100)).toBe('Skill A'); // grantedSkill.typeLine
    expect(variantGrantedSkill(data, '30', 400)).toBeNull();      // stat-only effect
    expect(variantGrantedSkill(data, '12', undefined)).toBeNull();
  });

  it('hides every gated support without a choice, then only the chosen skill’s', () => {
    const data = variantTree();
    const hub = allAllocated(buildAllocation(['12'], [], []));
    expect(computeConstraintHiddenKeys(data, 'Witch1', hub).size).toBe(12);
    const hiddenA = [...computeConstraintHiddenKeys(data, 'Witch1', hub, { '12': 100 })].sort();
    // B + C supports hidden, and the placeholders hide with the chosen skill's
    // supports appearing — same trigger, so the two swap in place.
    expect(hiddenA).toEqual([...keys(17, 8), ...keys(31, 4)].sort());
    expect(computeConstraintHiddenKeys(data, 'Witch1', hub, { '12': 100 }).has('13')).toBe(false);
    // A choice without the hub allocated stays unsatisfied (fail closed).
    expect(computeConstraintHiddenKeys(data, 'Witch1', new Set(), { '12': 100 }).size).toBe(12);
  });

  it('derives warband placeholders and hides them once the hub is chosen', () => {
    const data = variantTree();
    expect([...data.variantPlaceholderKeys].sort()).toEqual(keys(31, 4).sort());
    const hub = allAllocated(buildAllocation(['12'], [], []));
    // Visible while unchosen; hidden once the hub is allocated and chosen;
    // visible again when a choice outlives its allocation (fail closed).
    expect(computeConstraintHiddenKeys(data, 'Witch1', hub).has('31')).toBe(false);
    expect(computeConstraintHiddenKeys(data, 'Witch1', hub, { '12': 100 }).has('31')).toBe(true);
    expect(computeConstraintHiddenKeys(data, 'Witch1', new Set(), { '12': 100 }).has('31')).toBe(false);
  });

  it('swaps a chosen hub to its skill display row, keeping position and links', () => {
    const data = variantTree();
    const base = data.nodes['12']!;
    // No choice → the base node itself (identity, so callers can compare).
    expect(displayNode(data, '12', 'Witch', 'Witch1')).toBe(base);
    const chosen = displayNode(data, '12', 'Witch', 'Witch1', { '12': 100 })!;
    expect(chosen.name).toBe('Warband A');
    expect(chosen.icon).toContain('WarbandChoiceA.png');
    expect(chosen.stats).toEqual(['Grants Skill: <underline>{Skill A}']);
    expect(chosen.flavourText).toEqual(['Flavour A first line', 'Flavour A second line']);
    expect(chosen.isNotable).toBe(true);
    // Position, links and allocation identity are untouched.
    expect(chosen.x).toBe(base.x);
    expect(chosen.out).toBe(base.out);
    expect(chosen.skill).toBe(base.skill);
    // An unknown effect keeps the base display; a stat-only hub swaps to its
    // override row just like a granted-skill hub.
    expect(displayNode(data, '12', 'Witch', 'Witch1', { '12': 999 })).toBe(base);
    const style = displayNode(data, '30', 'Witch', 'Witch1', { '30': 400 })!;
    expect(style.name).toBe('Style A');
    expect(style.stats).toEqual(['Style A stat']);
    expect(displayNode(data, '30', 'Witch', 'Witch1', { '30': 999 })).toBe(data.nodes['30']);
  });

  it('blocks unchosen supports from pathing and search', () => {
    const data = variantTree();
    const roots = frontierKeysFor(data, 'Witch', 'Witch1');
    const hub = buildAllocation(['12'], [], []);
    const ctx = buildPathingContext(data, '1', 'Witch1', roots, hub, { '12': 100 });
    expect(ctx.hiddenKeys.has('13')).toBe(false);
    expect(ctx.hiddenKeys.has('17')).toBe(true);
    expect(ctx.blockedByMode.shared.has('13')).toBe(false);
    expect(ctx.blockedByMode.shared.has('17')).toBe(true);
    const all = allAllocated(hub);
    expect(visibleSearchMatches('Support 13', data, 'Witch', 'Witch1', all)).toEqual([]);
    expect(visibleSearchMatches('Support 13', data, 'Witch', 'Witch1', all, { '12': 100 })).toEqual(['13']);
    expect(visibleSearchMatches('Support 17', data, 'Witch', 'Witch1', all, { '12': 100 })).toEqual([]);
    // The chosen hub hides its placeholders too: unpathable and unsearchable.
    expect(ctx.hiddenKeys.has('31')).toBe(true);
    expect(ctx.blockedByMode.shared.has('31')).toBe(true);
    expect(visibleSearchMatches('Warband: 31', data, 'Witch', 'Witch1', all, { '12': 100 })).toEqual([]);
    expect(visibleSearchMatches('Warband: 31', data, 'Witch', 'Witch1', new Set())).toEqual(['31']);
  });
});

describe('variant-choice editing', () => {
  it('opens the picker with the pending path instead of committing the hub', () => {
    const data = variantTree();
    const state = ready(data, 'Witch', 'Witch1');
    expect(state.tryAllocate(buildAllocation(['12'], [], []), data)).toBe(false);
    const editor = useStore.getState().variantEditor;
    expect(editor?.hubKey).toBe('12');
    expect(editor?.pending).toBeDefined();
    expect(useStore.getState().allocation.shared.size).toBe(0);
    expect(useStore.getState().variantChoices).toEqual({});
  });

  it('commits the pending path and the choice together, as one undo unit', () => {
    const data = variantTree();
    const state = ready(data, 'Witch', 'Witch1');
    state.tryAllocate(buildAllocation(['12'], [], []), data);
    state.chooseVariant('12', 100);
    expect(useStore.getState().allocation.shared.has('12')).toBe(true);
    expect(useStore.getState().variantChoices).toEqual({ '12': 100 });
    expect(useStore.getState().variantEditor).toBeNull();
    // Undo restores the pre-choice record: no hub, no choice.
    state.undo();
    expect(useStore.getState().allocation.shared.size).toBe(0);
    expect(useStore.getState().variantChoices).toEqual({});
    state.redo();
    expect(useStore.getState().allocation.shared.has('12')).toBe(true);
    expect(useStore.getState().variantChoices).toEqual({ '12': 100 });
  });

  it('allocates a chosen support, then prunes the old variant when switching', () => {
    const data = variantTree();
    const state = ready(data, 'Witch', 'Witch1');
    state.tryAllocate(buildAllocation(['12'], [], []), data);
    state.chooseVariant('12', 100);
    // The hub is allocated now — further allocations never reopen the picker.
    state.requestNodeAllocation('13', data);
    expect(useStore.getState().variantEditor).toBeNull();
    expect(useStore.getState().allocation.shared.has('13')).toBe(true);
    // Switch to skill B: skill A's allocated support is pruned by the cascade.
    state.chooseVariant('12', 200);
    expect(useStore.getState().allocation.shared.has('13')).toBe(false);
    expect(useStore.getState().variantChoices).toEqual({ '12': 200 });
    // Undo the switch: choice and support come back together.
    state.undo();
    expect(useStore.getState().variantChoices).toEqual({ '12': 100 });
    expect(useStore.getState().allocation.shared.has('13')).toBe(true);
  });

  it('drops the choice and cascades supports when the hub is removed', () => {
    const data = variantTree();
    const state = ready(data, 'Witch', 'Witch1');
    state.tryAllocate(buildAllocation(['12'], [], []), data);
    state.chooseVariant('12', 100);
    state.requestNodeAllocation('13', data);
    state.requestRemoval('12', data);
    expect(useStore.getState().pendingRemoval).not.toBeNull();
    state.confirmRemoval();
    const allocation = useStore.getState().allocation;
    expect(allocation.shared.has('12')).toBe(false);
    expect(allocation.shared.has('13')).toBe(false);
    expect(useStore.getState().variantChoices).toEqual({});
    // Re-allocating the hub asks for the skill again.
    state.tryAllocate(buildAllocation(['12'], [], []), data);
    expect(useStore.getState().variantEditor?.hubKey).toBe('12');
  });

  it('ignores choices for non-hubs, skill-less hubs and invalid effects', () => {
    const data = variantTree();
    const state = ready(data, 'Witch', 'Witch1');
    state.tryAllocate(buildAllocation(['12'], [], []), data);
    state.chooseVariant('13', 100);   // not a variant hub → ignored
    state.chooseVariant('40', 400);   // variant hub offering no skills → ignored
    state.chooseVariant('12', 999);   // effect the hub doesn't offer → ignored
    expect(useStore.getState().variantChoices).toEqual({});
    expect(useStore.getState().allocation.shared.size).toBe(0);
    // The picker stays open for the pending allocation.
    expect(useStore.getState().variantEditor?.hubKey).toBe('12');
    useStore.getState().chooseVariant('12', 300);
    expect(useStore.getState().variantChoices).toEqual({ '12': 300 });
    expect(useStore.getState().allocation.shared.has('12')).toBe(true);
  });

  it('picks, switches and undoes a hub whose effects gate nothing', () => {
    const data = variantTree();
    const state = ready(data, 'Witch', 'Witch1');
    state.tryAllocate(buildAllocation(['30'], [], []), data);
    expect(useStore.getState().variantEditor?.hubKey).toBe('30');
    state.chooseVariant('30', 400);
    expect(useStore.getState().variantChoices).toEqual({ '30': 400 });
    expect(useStore.getState().allocation.shared.has('30')).toBe(true);
    // Switching a non-gating hub just replaces the choice — nothing to prune.
    state.chooseVariant('30', 401);
    expect(useStore.getState().variantChoices).toEqual({ '30': 401 });
    expect(useStore.getState().allocation.shared.has('30')).toBe(true);
    state.undo();
    expect(useStore.getState().variantChoices).toEqual({ '30': 400 });
  });

  it('opens and closes the picker only for choice hubs', () => {
    const data = variantTree();
    ready(data, 'Witch', 'Witch1');
    useStore.getState().openVariantEditor('13'); // not a variant hub
    expect(useStore.getState().variantEditor).toBeNull();
    useStore.getState().openVariantEditor('40'); // offers no skills
    expect(useStore.getState().variantEditor).toBeNull();
    useStore.getState().openVariantEditor('30'); // stat-only hub opens too
    expect(useStore.getState().variantEditor).toEqual({ hubKey: '30' });
    useStore.getState().openVariantEditor('12');
    expect(useStore.getState().variantEditor).toEqual({ hubKey: '12' });
    useStore.getState().closeVariantEditor();
    expect(useStore.getState().variantEditor).toBeNull();
  });
});

describe('variant-choice serialization', () => {
  it('keeps valid choices through reconcileSnapshot and drops invalid ones', () => {
    const data = variantTree();
    const base = { version: 'test', className: 'Witch', ascendancyId: 'Witch1', set1: [], set2: [] };
    expect(reconcileSnapshot({ ...base, shared: ['12', '13'], variantChoices: { '12': 100 } }, data)).toEqual({
      className: 'Witch', ascendancyId: 'Witch1', shared: ['12', '13'], set1: [], set2: [],
      variantChoices: { '12': 100 },
    });
    // Invalid effect: the choice drops, and its support prunes with it.
    expect(reconcileSnapshot({ ...base, shared: ['12', '13'], variantChoices: { '12': 999 } }, data)).toEqual({
      className: 'Witch', ascendancyId: 'Witch1', shared: ['12'], set1: [], set2: [],
    });
    // Choice for an unallocated hub drops.
    expect(reconcileSnapshot({ ...base, shared: [], variantChoices: { '12': 100 } }, data)).toEqual({
      className: 'Witch', ascendancyId: 'Witch1', shared: [], set1: [], set2: [],
    });
    // Choice for a hub offering no skills drops.
    expect(reconcileSnapshot({ ...base, shared: ['12', '40'], variantChoices: { '40': 400 } }, data)).toEqual({
      className: 'Witch', ascendancyId: 'Witch1', shared: ['12', '40'], set1: [], set2: [],
    });
  });

  it('loads a snapshot with the choice recorded before revalidation', () => {
    const data = variantTree();
    ready(data, 'Witch', 'Witch1');
    useStore.getState().loadSnapshot({ className: 'Witch', ascendancyId: 'Witch1',
      shared: ['12', '13'], set1: [], set2: [], variantChoices: { '12': 100 } });
    // The support survives revalidation only because the choice is seen first.
    expect(useStore.getState().allocation.shared.has('13')).toBe(true);
    expect(useStore.getState().variantChoices).toEqual({ '12': 100 });
    useStore.getState().loadSnapshot({ className: 'Witch', ascendancyId: 'Witch1',
      shared: ['12', '13'], set1: [], set2: [], variantChoices: { '12': 999 } });
    expect(useStore.getState().allocation.shared.has('13')).toBe(false);
    expect(useStore.getState().variantChoices).toEqual({});
  });

  it('round-trips the choice through a share link', () => {
    const data = variantTree();
    const raw = { version: 'test', className: 'Witch', ascendancyId: 'Witch1',
      sharedKeys: ['12', '13'], set1Keys: [], set2Keys: [], variantChoices: { '12': 100 } };
    const hash = encodeShareHash(raw);
    expect(hash).toContain('vc_12=100');
    const decoded = decodeShareHash(hash)!;
    expect(decoded.variantChoices).toEqual({ '12': 100 });
    const reconciled = reconcileShareHash(decoded, data)!;
    expect(reconciled.variantChoices).toEqual({ '12': 100 });
    expect(reconciled.shared).toEqual(['12', '13']);
    // Legacy links decode without the field.
    expect(decodeShareHash('#v=test&c=Witch&n=Ag')!.variantChoices).toBeUndefined();
  });
});

describe('Lessons in War in export 1.0.0', () => {
  const data = normalizeTreeData(JSON.parse(readFileSync(resolve('public', 'trees', '1.0.0', 'data.json'), 'utf8')) as RawTreeData, '1.0.0');
  const hub = '635';
  const forge = ['52449', '15479', '29066', '15234'];
  const tempest = ['40578', '26959', '54987', '38214'];
  const storm = ['2349', '5252', '9029', '62321'];
  const placeholders = ['36093', '2714', '56149', '65349'];

  it('derives the hub, its three effects, and the twelve gated supports', () => {
    // Every variant hub offering skills is a choice hub — 15 in 1.0.0.
    expect(data.variantChoiceHubs.size).toBe(15);
    expect(data.variantChoiceHubs.has(hub)).toBe(true);
    expect(data.variantEffectHubs.get(19007)).toBe(hub);
    expect(data.variantEffectHubs.get(19993)).toBe(hub);
    expect(data.variantEffectHubs.get(20051)).toBe(hub);
    const gated = Object.entries(data.nodes).filter(([, n]) =>
      n.unlockConstraint && n.unlockConstraint.nodes.some((id) => data.variantEffectHubs.has(id)));
    expect(gated.map(([key]) => key).sort()).toEqual([...forge, ...tempest, ...storm].sort());
    // The old-style multiple-choice hub keeps its own encoding, unaffected.
    expect(data.nodes['34566']!.isMultipleChoice).toBe(true);
    expect(data.variantChoiceHubs.has('34566')).toBe(false);
  });

  it('hides all twelve supports until a skill is chosen', () => {
    const hidden = computeConstraintHiddenKeys(data, 'Duelist1', new Set([hub]));
    expect(hidden.has('52449')).toBe(true);
    expect(hidden.has('2349')).toBe(true);
    const hiddenForge = computeConstraintHiddenKeys(data, 'Duelist1', new Set([hub]), { '635': 19007 });
    expect(forge.every((key) => !hiddenForge.has(key))).toBe(true);
    expect(hiddenForge.has('5252')).toBe(true); // Storm support stays hidden
  });

  it('derives the four warband placeholders and hides them once chosen', () => {
    expect([...data.variantPlaceholderKeys].sort()).toEqual([...placeholders].sort());
    // 42459 (Attack Speed) is a real dead-end out-neighbour, not a placeholder.
    expect(data.variantPlaceholderKeys.has('42459')).toBe(false);
    const noChoice = computeConstraintHiddenKeys(data, 'Duelist1', new Set([hub]));
    expect(placeholders.every((key) => !noChoice.has(key))).toBe(true);
    const chosen = computeConstraintHiddenKeys(data, 'Duelist1', new Set([hub]), { '635': 19007 });
    expect(placeholders.every((key) => chosen.has(key))).toBe(true);
    // A choice without the hub allocated keeps them visible (fail closed).
    const unallocated = computeConstraintHiddenKeys(data, 'Duelist1', new Set(), { '635': 19007 });
    expect(placeholders.every((key) => !unallocated.has(key))).toBe(true);
  });

  it('swaps the hub display to the chosen warband row', () => {
    expect(displayNode(data, hub, 'Duelist', 'Duelist1')).toBe(data.nodes[hub]);
    const red = displayNode(data, hub, 'Duelist', 'Duelist1', { '635': 19007 })!;
    expect(red.name).toBe('Redblade');
    expect(red.icon).toBe('Art/2DArt/SkillIcons/passives/MasterAtArms/MasterAtArmsWarbandChoiceRedblade.png');
    expect(red.stats?.[0]).toContain('Forge of the Molten One');
    expect(red.flavourText?.[0]).toContain('Redblade caldera');
    expect(displayNode(data, hub, 'Duelist', 'Duelist1', { '635': 19993 })!.name).toBe('Mutewind');
    expect(displayNode(data, hub, 'Duelist', 'Duelist1', { '635': 20051 })!.name).toBe('Brinerot');
    // Position, links and allocation identity are untouched.
    expect(red.x).toBe(data.nodes[hub]!.x);
    expect(red.out).toBe(data.nodes[hub]!.out);
    expect(red.skill).toBe(data.nodes[hub]!.skill);
  });

  it('packs the warband medallion frames in both icon atlases', () => {
    const assets = resolve('public', 'trees', '1.0.0', 'assets');
    const active = JSON.parse(readFileSync(resolve(assets, 'skills.json'), 'utf8')) as { frames: Record<string, unknown> };
    const disabled = JSON.parse(readFileSync(resolve(assets, 'skills-disabled.json'), 'utf8')) as { frames: Record<string, unknown> };
    for (const warband of ['Redblade', 'Mutewind', 'Brinerot']) {
      const key = `notableActive:Art/2DArt/SkillIcons/passives/MasterAtArms/MasterAtArmsWarbandChoice${warband}.png`;
      expect(active.frames[key], key).toBeDefined();
      const offKey = key.replace('notableActive:', 'notableInactive:');
      expect(disabled.frames[offKey], offKey).toBeDefined();
    }
  });

  it('shows the warband name, flavour and skill on the hub tooltip', () => {
    ready(data, 'Duelist', 'Duelist1');
    useStore.setState({ allocation: buildAllocation([hub], [], []), variantChoices: { '635': 19007 } });
    useStore.getState().setHoverState({ nodeKey: hub, clientX: 10, clientY: 10, inputType: 'mouse' }, []);
    const html = renderToStaticMarkup(<NodeTooltip />);
    expect(html).toContain('Redblade');
    expect(html).toContain('Redblade caldera');
    expect(html).toContain('Forge of the Molten One');
  });

  it('runs the full flow: allocate the hub, pick a skill, allocate its support', () => {
    const state = ready(data, 'Duelist', 'Duelist1');
    state.requestNodeAllocation(hub, data);
    // The picker opens with the pending path instead of committing.
    expect(useStore.getState().variantEditor?.hubKey).toBe(hub);
    expect(useStore.getState().allocation.shared.has(hub)).toBe(false);
    state.chooseVariant(hub, 19007);
    expect(useStore.getState().variantChoices).toEqual({ '635': 19007 });
    expect(useStore.getState().allocation.shared.has(hub)).toBe(true);
    // Forge support allocates; Storm support stays unreachable.
    state.requestNodeAllocation('52449', data);
    expect(useStore.getState().allocation.shared.has('52449')).toBe(true);
    state.requestNodeAllocation('5252', data);
    expect(useStore.getState().allocation.shared.has('5252')).toBe(false);
    expect(useStore.getState().validationMessage)
      .toBe('This node is restricted by the current class, ascendancy, unlock requirements, or allocation mode.');
  });

  it('switching the skill prunes the old variant, with undo restoring it', () => {
    const state = ready(data, 'Duelist', 'Duelist1');
    state.requestNodeAllocation(hub, data);
    state.chooseVariant(hub, 19007);
    state.requestNodeAllocation('52449', data);
    state.chooseVariant(hub, 19993); // Tempest
    expect(useStore.getState().allocation.shared.has('52449')).toBe(false);
    expect(useStore.getState().variantChoices).toEqual({ '635': 19993 });
    state.requestNodeAllocation('26959', data); // Avalanche
    expect(useStore.getState().allocation.shared.has('26959')).toBe(true);
    // Undo the Avalanche allocation, then the switch: Forge support returns.
    state.undo();
    expect(useStore.getState().allocation.shared.has('26959')).toBe(false);
    state.undo();
    expect(useStore.getState().variantChoices).toEqual({ '635': 19007 });
    expect(useStore.getState().allocation.shared.has('52449')).toBe(true);
  });

  it('removing the hub drops the choice and cascades its supports', () => {
    const state = ready(data, 'Duelist', 'Duelist1');
    state.requestNodeAllocation(hub, data);
    state.chooseVariant(hub, 19007);
    state.requestNodeAllocation('52449', data);
    state.requestRemoval(hub, data);
    expect(useStore.getState().pendingRemoval).not.toBeNull();
    state.confirmRemoval();
    expect(useStore.getState().allocation.shared.has(hub)).toBe(false);
    expect(useStore.getState().allocation.shared.has('52449')).toBe(false);
    expect(useStore.getState().variantChoices).toEqual({});
  });

  it('exports the choice through the share link but not the .build format', () => {
    const state = ready(data, 'Duelist', 'Duelist1');
    state.requestNodeAllocation(hub, data);
    state.chooseVariant(hub, 19007);
    state.requestNodeAllocation('52449', data);
    const saved = useStore.getState();
    const snapshot = { version: '1.0.0', className: 'Duelist', ascendancyId: 'Duelist1',
      shared: [...saved.allocation.shared], set1: [], set2: [], variantChoices: saved.variantChoices };
    // The share link carries the recorded choice.
    const raw = { version: '1.0.0', className: 'Duelist', ascendancyId: 'Duelist1',
      sharedKeys: snapshot.shared, set1Keys: [], set2Keys: [], variantChoices: snapshot.variantChoices };
    expect(decodeShareHash(encodeShareHash(raw))!.variantChoices).toEqual({ '635': 19007 });
    // The .build export carries the allocated passives; the choice itself has
    // no field in the format, so it survives only in the planner link.
    const build = createGggBuild(snapshot, data, 'My Duelist', url);
    expect(build.passives).toContainEqual(data.nodes['52449']!.id);
    expect(build.passives).toContainEqual(data.nodes[hub]!.id);
    // Without the recorded choice the supports read as locked.
    expect(() => createGggBuild({ ...snapshot, variantChoices: undefined }, data, 'My Duelist', url))
      .toThrow('Some allocated passives are locked. Update your tree before exporting.');
  });
});

describe('Defensive Styles and the shared picker in export 1.0.0', () => {
  const data = normalizeTreeData(JSON.parse(readFileSync(resolve('public', 'trees', '1.0.0', 'data.json'), 'utf8')) as RawTreeData, '1.0.0');
  const hub = '57008';

  it('derives the hub and its three style effects as a choice hub', () => {
    expect(data.variantChoiceHubs.has(hub)).toBe(true);
    expect(data.variantEffectHubs.get(60964)).toBe(hub);
    expect(data.variantEffectHubs.get(14514)).toBe(hub);
    expect(data.variantEffectHubs.get(25284)).toBe(hub);
    // Nothing gates on its effects — no support passives hide behind them.
    const gated = Object.entries(data.nodes).filter(([, n]) =>
      n.unlockConstraint?.nodes.some((id) => id === 60964 || id === 14514 || id === 25284));
    expect(gated).toEqual([]);
    // Lessons in War's four warband placeholders remain the only ones.
    expect(data.variantPlaceholderKeys.size).toBe(4);
  });

  it('names the stat-only options from their override rows', () => {
    expect(variantSkillName(data, hub, 60964)).toBe('Restraint');
    expect(variantSkillName(data, hub, 14514)).toBe('Abundance');
    expect(variantSkillName(data, hub, 25284)).toBe('Bait and Switch');
  });

  it('names grant-style options from their override rows, with the granted skill alongside', () => {
    // Lessons in War: the warbands are the option labels — the same names the
    // display swap shows — not the granted skills' typeLines.
    expect(variantSkillName(data, '635', 19007)).toBe('Redblade');
    expect(variantSkillName(data, '635', 19993)).toBe('Mutewind');
    expect(variantSkillName(data, '635', 20051)).toBe('Brinerot');
    expect(variantGrantedSkill(data, '635', 19007)).toBe('Forge of the Molten One');
    expect(variantGrantedSkill(data, '635', 19993)).toBe('Tempest of the Snowy Peaks');
    // The other grant-style hubs resolve the same way.
    expect(variantSkillName(data, '30726', 19496)).toBe('Blackguard Training');
    expect(variantSkillName(data, '30726', 49529)).toBe('Pit Fighter');
    expect(variantSkillName(data, '36189', 20710)).toBe('Bannerlord of the Maraketh');
    expect(variantSkillName(data, '18158', 60556)).toBe('Surrender to Beidat');
    // Into the Shadows repeats its typeLine on both options — the override
    // names carry the distinction (the picker showed duplicate labels before).
    expect(variantSkillName(data, '11312', 176)).toBe('Veil of Night');
    expect(variantSkillName(data, '11312', 7897)).toBe('Elusive Shade');
    expect(variantGrantedSkill(data, '11312', 176)).toBe('Into The Shadows');
  });

  it('falls back to granted-skill names when the override names don\'t distinguish options', () => {
    // Target: Cadigan's Forge names all four options identically to the hub —
    // the granted-skill typeLines are the only distinguishing labels, and the
    // picker's secondary label would duplicate them, so it stays hidden.
    expect(variantSkillName(data, '15622', 53147)).toBe('Leylines');
    expect(variantSkillName(data, '15622', 51605)).toBe('Remnants of Kalguur');
    expect(variantSkillName(data, '15622', 9043)).toBe('Conductive Runes');
    expect(variantSkillName(data, '15622', 53928)).toBe('Fragments Of The Past');
    expect(variantGrantedSkill(data, '15622', 53147)).toBe('Leylines');
    expect(variantSkillName(data, '15622', 53147)).toBe(variantGrantedSkill(data, '15622', 53147));
  });

  it('renders the pickers with distinct labels and no redundant secondary line', () => {
    ready(data, 'Shadow', 'Shadow1');
    useStore.setState({ allocation: buildAllocation(['11312'], [], []), variantChoices: {} });
    const shadows = renderToStaticMarkup(<VariantDialog data={data} editor={{ hubKey: '11312' }} />);
    expect(shadows).toContain('Veil of Night');
    expect(shadows).toContain('Elusive Shade');
    // The granted skill's typeLine rides along as the secondary label.
    expect(shadows).toContain('attribute-dialog__option-grant');
    expect(shadows).toContain('Into The Shadows');
    // Cadigan's Forge falls back to the typeLines and skips the secondary.
    const forge = renderToStaticMarkup(<VariantDialog data={data} editor={{ hubKey: '15622' }} />);
    expect(forge).toContain('Leylines');
    expect(forge).toContain('Remnants of Kalguur');
    expect(forge).not.toContain('attribute-dialog__option-grant');
  });

  it('runs the full flow: chain through Formative Years, pick, switch, undo', () => {
    const state = ready(data, 'Duelist', 'Duelist1');
    state.requestNodeAllocation(hub, data);
    // The only route to Defensive Styles runs through Formative Years (30726),
    // another variant hub — the picker opens for it first, then chains onward.
    expect(useStore.getState().variantEditor?.hubKey).toBe('30726');
    expect(useStore.getState().allocation.shared.has(hub)).toBe(false);
    state.chooseVariant('30726', 19496); // Blades of the Blackguard
    expect(useStore.getState().variantEditor?.hubKey).toBe(hub); // chains to Defensive Styles
    state.chooseVariant(hub, 60964); // Restraint
    expect(useStore.getState().variantChoices).toEqual({ '30726': 19496, [hub]: 60964 });
    expect(useStore.getState().allocation.shared.has(hub)).toBe(true);
    // The hub displays the chosen style: name, stats and flavour swap in.
    const rest = displayNode(data, hub, 'Duelist', 'Duelist1', { '30726': 19496, [hub]: 60964 })!;
    expect(rest.name).toBe('Restraint');
    expect(rest.flavourText?.[0]).toContain('Anger is a double-edged sword');
    // Switching just replaces the choice — a non-gating hub has no supports
    // to prune, and the hub stays allocated.
    state.chooseVariant(hub, 14514);
    expect(useStore.getState().variantChoices).toEqual({ '30726': 19496, [hub]: 14514 });
    expect(useStore.getState().allocation.shared.has(hub)).toBe(true);
    state.undo();
    expect(useStore.getState().variantChoices).toEqual({ '30726': 19496, [hub]: 60964 });
  });

  it('shows the chosen style on the hub tooltip', () => {
    ready(data, 'Duelist', 'Duelist1');
    useStore.setState({ allocation: buildAllocation([hub], [], []), variantChoices: { [hub]: 60964 } });
    useStore.getState().setHoverState({ nodeKey: hub, clientX: 10, clientY: 10, inputType: 'mouse' }, []);
    const html = renderToStaticMarkup(<NodeTooltip />);
    expect(html).toContain('Restraint');
    expect(html).toContain('Anger is a double-edged sword');
    // Stat-only effects grant no skill — the tooltip drops the redundant
    // "Skill" line the node's own name already covers.
    expect(html).not.toContain('Skill');
  });

  it('covers every variant hub in the export, gating or not', () => {
    expect(data.variantChoiceHubs.size).toBe(15);
    // Stat-only hubs outside Master at Arms resolve their option names too.
    expect(data.variantChoiceHubs.has('16433')).toBe(true); // Path Seeker
    expect(variantSkillName(data, '16433', 12795)).toBe('Path of the Sorceress');
    expect(variantSkillName(data, '16433', 57253)).toBe('Path of the Warrior');
    // The old-style multiple-choice hub keeps its own encoding, unaffected.
    expect(data.variantChoiceHubs.has('34566')).toBe(false);
  });
});

describe('Path Seeker and the new variant hubs in export 1.0.1', () => {
  const data = normalizeTreeData(JSON.parse(readFileSync(resolve('public', 'trees', '1.0.1', 'data.json'), 'utf8')) as RawTreeData, '1.0.1');

  it('keeps Path Seeker an in-tree multiple-choice hub outside the picker scope', () => {
    expect(data.nodes['16433']!.isMultipleChoice).toBe(true);
    expect(data.nodes['16433']!.isMultipleChoiceVariant).toBeUndefined();
    expect(data.variantChoiceHubs.has('16433')).toBe(false);
    expect(data.variantChoiceHubs.has('34566')).toBe(false); // Traditions of Combat
    expect(optionsOfHub(data, '16433').sort()).toEqual(['12795', '57253']);
    expect(hubOfOption(data, '57253')).toBe('16433');
    expect(hubOfOption(data, '12795')).toBe('16433');
    expect(data.nodes['57253']!.isMultipleChoiceOption).toBe(true);
    expect(data.nodes['12795']!.isMultipleChoiceOption).toBe(true);
  });

  it('counts the 21 picker hubs, including the seven 1.0.1 additions', () => {
    expect(data.variantChoiceHubs.size).toBe(21);
    for (const hub of ['635', '30726', '57008', '7855', '22820', '30762', '52660', '61559', '61963', '64768']) {
      expect(data.variantChoiceHubs.has(hub), hub).toBe(true);
    }
  });

  it('commits Path Seeker with its first option and swaps without the picker', () => {
    const state = ready(data, 'Ranger', 'Ranger3');
    // Clicking the hub itself points at its options — the 0.5.x behaviour.
    state.requestNodeAllocation('16433', data);
    expect(useStore.getState().variantEditor).toBeNull();
    expect(useStore.getState().validationMessage).toBe('Select an option connected to this skill.');
    // The option node commits the hub alongside it — no picker anywhere.
    state.requestNodeAllocation('57253', data);
    expect(useStore.getState().variantEditor).toBeNull();
    expect(useStore.getState().allocation.shared.has('16433')).toBe(true);
    expect(useStore.getState().allocation.shared.has('57253')).toBe(true);
    // Choosing the other option evicts the first, mirroring the 0.5.x behaviour.
    // The swap is one removal, so it goes through the removal review.
    state.requestNodeAllocation('12795', data);
    if (useStore.getState().pendingRemoval) useStore.getState().confirmRemoval();
    expect(useStore.getState().allocation.shared.has('57253')).toBe(false);
    expect(useStore.getState().allocation.shared.has('12795')).toBe(true);
  });
});

describe('exports without variant hubs', () => {
  it.each(VERSIONS.filter((version) => version !== '1.0.0' && version !== '1.0.1'))('export %s stays inert', (version) => {
    const data = normalizeTreeData(JSON.parse(readFileSync(resolve('public', 'trees', version, 'data.json'), 'utf8')) as RawTreeData, version);
    expect(data.variantChoiceHubs.size).toBe(0);
    expect(data.variantEffectHubs.size).toBe(0);
    expect(data.variantPlaceholderKeys.size).toBe(0);
    // A 1.0.0-style choice cannot leak in: the hub key does not gate anything here.
    expect(reconcileSnapshot({ version, className: 'Witch', ascendancyId: null,
      shared: [], set1: [], set2: [], variantChoices: { '635': 19007 } }, data)).toEqual({
      className: 'Witch', ascendancyId: null, shared: [], set1: [], set2: [],
    });
  });
});

describe('variant-choice UI', () => {
  it('shows the chosen skill on an allocated hub tooltip', () => {
    const data = variantTree();
    useStore.setState({ status: { kind: 'ready', version: 'test', data, atlases: {} as never },
      className: 'Witch', ascendancyId: 'Witch1',
      allocation: buildAllocation(['12'], [], []), variantChoices: { '12': 100 } });
    useStore.getState().setHoverState({ nodeKey: '12', clientX: 10, clientY: 10, inputType: 'mouse' }, []);
    const html = renderToStaticMarkup(<NodeTooltip />);
    expect(html).toContain('Skill');
    expect(html).toContain('Skill A');
    // The hub swaps to its warband display: name + flavour, skill line kept.
    expect(html).toContain('Warband A');
    expect(html).toContain('Flavour A first line');
    // An unallocated, unchosen hub shows the base display and no choice line.
    // (The allocation/choice change dismisses inspection — re-hover to inspect
    // the same node again.)
    useStore.setState({ allocation: buildAllocation([], [], []), variantChoices: {} });
    useStore.getState().setHoverState({ nodeKey: '12', clientX: 10, clientY: 10, inputType: 'mouse' }, []);
    const plain = renderToStaticMarkup(<NodeTooltip />);
    expect(plain).toContain('Lessons in War');
    expect(plain).not.toContain('Skill A');
    expect(plain).not.toContain('Flavour A first line');
  });

  it('renders the picker with all three skills and the current selection', () => {
    const data = variantTree();
    useStore.setState({ status: { kind: 'ready', version: 'test', data, atlases: {} as never },
      className: 'Witch', ascendancyId: 'Witch1',
      allocation: buildAllocation(['12'], [], []), variantChoices: { '12': 200 } });
    const html = renderToStaticMarkup(<VariantDialog data={data} editor={{ hubKey: '12' }} />);
    // Option labels are the override rows' names; the granted skill rides
    // along as a secondary label under each option.
    expect(html).toContain('Warband A');
    expect(html).toContain('Warband B');
    expect(html).toContain('Warband C');
    expect(html).toContain('attribute-dialog__option-grant');
    expect(html).toContain('Skill A');
    expect(html).toContain('Skill B');
    expect(html).toContain('Skill C');
    expect(html).toContain('Selected: Warband B');
    expect(html).toContain('aria-pressed="true"');
    // Pending mode shows the path cost and cancel wording instead.
    const pending = renderToStaticMarkup(
      <VariantDialog data={data} editor={{ hubKey: '12', pending: buildAllocation(['12'], [], []) }} />);
    expect(pending).toContain('Path cost');
    expect(pending).toContain('Cancel path');
    expect(pending).not.toContain('Selected:');
  });

  it('renders stat-only option names and non-gating wording', () => {
    const data = variantTree();
    useStore.setState({ status: { kind: 'ready', version: 'test', data, atlases: {} as never },
      className: 'Witch', ascendancyId: 'Witch1',
      allocation: buildAllocation(['30'], [], []), variantChoices: { '30': 401 } });
    const html = renderToStaticMarkup(<VariantDialog data={data} editor={{ hubKey: '30' }} />);
    expect(html).toContain('Style A');
    expect(html).toContain('Style B');
    expect(html).toContain('Selected: Style B');
    expect(html).toContain('Choose which skill this node grants');
    // The gating hub keeps its support-passive wording.
    useStore.setState({ allocation: buildAllocation(['12'], [], []), variantChoices: { '12': 100 } });
    const gated = renderToStaticMarkup(<VariantDialog data={data} editor={{ hubKey: '12' }} />);
    expect(gated).toContain('Choose which skill this node supports');
  });

  it('carries the attribute panel tokens on the dialog itself', () => {
    const data = variantTree();
    useStore.setState({ status: { kind: 'ready', version: 'test', data, atlases: {} as never },
      className: 'Witch', ascendancyId: 'Witch1',
      allocation: buildAllocation(['12'], [], []), variantChoices: {} });
    const html = renderToStaticMarkup(<VariantDialog data={data} editor={{ hubKey: '12' }} />);
    // The picker renders outside `.attribute-controls`, so the sheet CSS's
    // var() tokens must ride on the dialog — otherwise the panel background
    // computes to transparent and the picker floats as bare text.
    expect(html).toContain(`--attribute-bg:${palette.panelBgSolid}`);
    expect(html).toContain(`--attribute-shadow:${panelShadow}`);
  });
});
