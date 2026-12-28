import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { RawTreeData, TreeData } from '../src/data/types';
import { normalizeTreeData } from '../src/data/normalize';
import { VERSIONS } from '../src/data/versions';
import { buildAllocation } from '../src/state/allocation';
import { countBudgets, WEAPON_SET_CAP } from '../src/state/budgets';
import { exclusiveAllocationError, revalidateAllocation, shareAscendancyAllocation, weaponMasteryAllocationError } from '../src/state/buildRules';
import { createGggBuild } from '../src/state/gggBuild';
import { reconcileSnapshot } from '../src/state/persistence';
import { useStore } from '../src/state/store';
import { decodeShareHash, encodeShareHash, reconcileShareHash } from '../src/state/shareHash';
import { keys, makeTree } from './fixtures/tree';

const url = 'https://poe2planner.app/';

beforeEach(() => useStore.setState(useStore.getInitialState(), true));

function ready(data: TreeData, className: string, ascendancyId: string | null) {
  useStore.setState({ status: { kind: 'ready', version: 'test', data, atlases: {} as never },
    className, ascendancyId, defaultAttribute: 'strength' });
  return useStore.getState();
}

/** Synthetic tree shaped like the Manifold Master export: the anchor notable
 *  (matched by its table ID, like the real derivation) connected out to free
 *  Weapon Mastery nodes (ascendancy-gated, isFree). */
function masteryTree(): TreeData {
  return makeTree({
    // The anchor hangs off the ascendancy start so the reachability walk can
    // seed from the implicit root ('10'.out is extended; the fixture's edge
    // push re-adds '11', which BFS dedupes).
    '10': { out: ['11', '20'] },
    '20': { id: 'AscendancyDuelist1ThreeWeaponSetsNode_', ascendancyId: 'Witch1', in: ['10'], out: ['21', '22'] },
    '21': { id: 'MasteryA', isFree: true, ascendancyId: 'Witch1', in: ['20'] },
    '22': { id: 'MasteryB', isFree: true, ascendancyId: 'Witch1', in: ['20'] },
  });
}

describe('Weapon Mastery rules', () => {
  it('derives the anchor and mastery keys from the export shape', () => {
    const data = masteryTree();
    expect(data.weaponMasteryAnchorKey).toBe('20');
    expect([...data.weaponMasteryKeys].sort()).toEqual(['21', '22']);
  });

  it('rejects Masteries in Main, two in one set, and any Set 3 use without the anchor', () => {
    const data = masteryTree();
    expect(weaponMasteryAllocationError(buildAllocation(['21'], [], []), data))
      .toBe('Weapon Masteries are allocated per weapon set. Switch Editing to a weapon set.');
    expect(weaponMasteryAllocationError(buildAllocation([], ['21', '22'], []), data))
      .toBe('Only one Weapon Mastery per weapon set.');
    expect(weaponMasteryAllocationError(buildAllocation([], ['21'], []), data))
      .toBe('Weapon Masteries require Manifold Master.');
    // Ordinary passives in Set 3 also require the anchor — the set does not exist without it.
    expect(weaponMasteryAllocationError(buildAllocation([], [], [], ['2']), data))
      .toBe('Weapon Set 3 requires Manifold Master.');
  });

  it('accepts one Mastery per set with the anchor allocated, plus ordinary passives in every set', () => {
    const data = masteryTree();
    // Set 1 holds an ordinary passive and its Mastery; Set 2 an ordinary passive; Set 3 its Mastery.
    expect(weaponMasteryAllocationError(buildAllocation(['20'], ['2', '21'], ['3'], ['22']), data)).toBeNull();
    // Set 3 holds ordinary passives just like Sets 1 and 2.
    expect(weaponMasteryAllocationError(buildAllocation(['20'], ['2'], ['3'], ['4']), data)).toBeNull();
  });

  it('exempts Masteries from the exclusive-node rule and never migrates them to shared', () => {
    const data = masteryTree();
    expect(exclusiveAllocationError(buildAllocation([], ['21'], []), data)).toBeNull();
    const moved = shareAscendancyAllocation(buildAllocation([], ['21'], []), data);
    expect([...moved.set1]).toEqual(['21']);
    expect(moved.shared.size).toBe(0);
  });

  it('counts Masteries as free, ordinary Set 3 passives as specialization, and reports Set 3 totals', () => {
    const data = masteryTree();
    expect(countBudgets(buildAllocation(['20'], ['21'], [], ['2', '22']), 'Witch1', data)).toEqual({
      shared: 0, set1: 0, set2: 0, set3: 1, activeIn1: 0, activeIn2: 0, activeIn3: 1, ascendancy: 1,
    });
  });

  it('rejects Set 3 over the specialization cap like the other sets, then accepts the cap', () => {
    const passives = keys(100, WEAPON_SET_CAP + 6);
    const data = makeTree({
      '10': { out: ['11', '20'] },
      '20': { id: 'AscendancyDuelist1ThreeWeaponSetsNode_', ascendancyId: 'Witch1', in: ['10'], out: ['21'] },
      '21': { id: 'MasteryA', isFree: true, ascendancyId: 'Witch1', in: ['20'] },
      ...Object.fromEntries(passives.map((key) => [key, { in: ['1'] }])),
    });
    data.nodes['1']!.out.push(...passives);
    const state = ready(data, 'Witch', 'Witch1');
    expect(state.tryAllocate(buildAllocation(['20'], [], [], passives.slice(0, WEAPON_SET_CAP + 1)), data)).toBe(false);
    expect(useStore.getState().validationMessage)
      .toBe(`Weapon Set 3 would exceed the weapon set point limit (${WEAPON_SET_CAP}). Refund weapon set points first.`);
    expect(useStore.getState().weaponSet3RejectionTick).toBe(1);
    expect(state.tryAllocate(buildAllocation(['20'], [], [], passives.slice(0, WEAPON_SET_CAP)), data)).toBe(true);
    expect(useStore.getState().allocation.set3.size).toBe(WEAPON_SET_CAP);
  });

  it('drops the Set 3 branch when Manifold Master leaves the build', () => {
    const data = masteryTree();
    const state = ready(data, 'Witch', 'Witch1');
    expect(state.tryAllocate(buildAllocation(['20'], [], [], ['2']), data)).toBe(true);
    expect(useStore.getState().allocation.set3.has('2')).toBe(true);
    // Revalidation drops the whole Set 3 branch even though its passives stay
    // reachable from the main tree — the set ceases with the anchor.
    expect(revalidateAllocation(buildAllocation(['20'], [], [], ['2']), data, 'Witch', 'Witch1').set3.size).toBe(1);
    expect(revalidateAllocation(buildAllocation([], [], [], ['2']), data, 'Witch', 'Witch1').set3.size).toBe(0);
    state.requestRemoval('20', data);
    expect(useStore.getState().pendingRemoval).not.toBeNull();
    state.confirmRemoval();
    const allocation = useStore.getState().allocation;
    expect(allocation.shared.has('20')).toBe(false);
    expect(allocation.set3.size).toBe(0);
  });

  it('rejects committing and loading a snapshot with a Mastery in Main', () => {
    const data = masteryTree();
    const state = ready(data, 'Witch', 'Witch1');
    expect(state.tryAllocate(buildAllocation(['20', '21'], [], []), data)).toBe(false);
    expect(useStore.getState().validationMessage)
      .toBe('Weapon Masteries are allocated per weapon set. Switch Editing to a weapon set.');
    expect(useStore.getState().allocation.shared.size).toBe(0);
    useStore.getState().loadSnapshot({ className: 'Witch', ascendancyId: 'Witch1',
      shared: ['20', '21'], set1: [], set2: [] });
    expect(useStore.getState().validationMessage)
      .toBe('Weapon Masteries are allocated per weapon set. Switch Editing to a weapon set.');
  });

  it('imports Masteries only with the anchor; orphans cascade like unreachable branches', () => {
    const data = masteryTree();
    // An orphaned Mastery (no anchor) is pruned by the import cascade, like any
    // unreachable branch — the snapshot still opens without it.
    expect(reconcileSnapshot({ version: 'test', className: 'Witch', ascendancyId: 'Witch1',
      shared: [], set1: ['21'], set2: [] }, data)).toEqual({
      className: 'Witch', ascendancyId: 'Witch1', shared: [], set1: [], set2: [],
    });
    // The same snapshot with the anchor allocated reconciles and keeps the Mastery.
    expect(reconcileSnapshot({ version: 'test', className: 'Witch', ascendancyId: 'Witch1',
      shared: ['20'], set1: ['21'], set2: [] }, data)).toEqual({
      className: 'Witch', ascendancyId: 'Witch1', shared: ['20'], set1: ['21'], set2: [],
    });
    // A conflicting double Mastery in one set is rejected outright.
    expect(reconcileSnapshot({ version: 'test', className: 'Witch', ascendancyId: 'Witch1',
      shared: ['20'], set1: ['21', '22'], set2: [] }, data)).toBeNull();
    // Set 3 without the anchor is dropped like a locked branch; with it, kept.
    expect(reconcileSnapshot({ version: 'test', className: 'Witch', ascendancyId: 'Witch1',
      shared: [], set1: [], set2: [], set3: ['2'] }, data)).toEqual({
      className: 'Witch', ascendancyId: 'Witch1', shared: [], set1: [], set2: [],
    });
    expect(reconcileSnapshot({ version: 'test', className: 'Witch', ascendancyId: 'Witch1',
      shared: ['20'], set1: [], set2: [], set3: ['2'] }, data)).toEqual({
      className: 'Witch', ascendancyId: 'Witch1', shared: ['20'], set1: [], set2: [], set3: ['2'],
    });
  });
});

describe('Manifold Master in export 1.0.0', () => {
  const data = normalizeTreeData(JSON.parse(readFileSync(resolve('public', 'trees', '1.0.0', 'data.json'), 'utf8')) as RawTreeData, '1.0.0');
  const anchor = '50042';
  const masteries = ['32805', '46444', '18262', '49122', '13437', '18378', '8478'];

  it('derives the anchor and all seven Mastery keys from the export', () => {
    expect(data.weaponMasteryAnchorKey).toBe(anchor);
    expect([...data.weaponMasteryKeys].sort()).toEqual([...masteries].sort());
  });

  it('allocates Manifold Master in Main, then one Mastery per weapon set, and rejects Main Masteries', () => {
    const state = ready(data, 'Duelist', 'Duelist1');
    expect(state.tryAllocate(buildAllocation(['34463', anchor], [], []), data)).toBe(true);
    state.setAllocationMode('set1');
    state.requestNodeAllocation('32805', data);
    expect(useStore.getState().allocation.set1.has('32805')).toBe(true);
    state.setAllocationMode('set3');
    state.requestNodeAllocation('46444', data);
    expect(useStore.getState().allocation.set3.has('46444')).toBe(true);
    state.setAllocationMode('shared');
    state.requestNodeAllocation('18262', data);
    expect(useStore.getState().validationMessage)
      .toBe('Weapon Masteries are allocated per weapon set. Switch Editing to a weapon set.');
    expect(useStore.getState().allocation.shared.has('18262')).toBe(false);
    // Set 3 without the anchor cannot be committed even when hand-built.
    expect(useStore.getState().tryAllocate(buildAllocation([], [], [], ['15083']), data)).toBe(false);
    expect(useStore.getState().validationMessage).toBe('Weapon Set 3 requires Manifold Master.');
  });

  it('replaces the second Mastery in the same set through the removal review, with undo', () => {
    const state = ready(data, 'Duelist', 'Duelist1');
    state.tryAllocate(buildAllocation(['34463', anchor], [], []), data);
    state.setAllocationMode('set1');
    state.requestNodeAllocation('32805', data);
    state.requestNodeAllocation('46444', data);
    expect(useStore.getState().pendingRemoval?.key).toBe('46444');
    state.confirmRemoval();
    expect(useStore.getState().allocation.set1.has('46444')).toBe(true);
    expect(useStore.getState().allocation.set1.has('32805')).toBe(false);
    state.undo();
    expect(useStore.getState().allocation.set1.has('32805')).toBe(true);
    expect(useStore.getState().allocation.set1.has('46444')).toBe(false);
  });

  it('cascades Masteries out of every set when Manifold Master is removed', () => {
    const state = ready(data, 'Duelist', 'Duelist1');
    state.tryAllocate(buildAllocation(['34463', anchor], [], []), data);
    state.setAllocationMode('set1');
    state.requestNodeAllocation('32805', data);
    state.setAllocationMode('set3');
    state.requestNodeAllocation('46444', data);
    state.setAllocationMode('shared');
    state.requestRemoval(anchor, data);
    expect(useStore.getState().pendingRemoval).not.toBeNull();
    state.confirmRemoval();
    const allocation = useStore.getState().allocation;
    expect(allocation.shared.has(anchor)).toBe(false);
    expect(allocation.set1.size).toBe(0);
    expect(allocation.set3.size).toBe(0);
  });

  it('round-trips Set 3 through a share link and exports weapon_set 3', () => {
    const state = ready(data, 'Duelist', 'Duelist1');
    state.tryAllocate(buildAllocation(['34463', anchor], [], []), data);
    state.setAllocationMode('set1');
    state.requestNodeAllocation('46444', data);
    state.setAllocationMode('set3');
    state.requestNodeAllocation('32805', data);
    const saved = useStore.getState();
    expect(saved.allocation.set3.has('32805')).toBe(true);
    const raw = { version: '1.0.0', className: 'Duelist', ascendancyId: 'Duelist1',
      sharedKeys: [...saved.allocation.shared], set1Keys: [...saved.allocation.set1],
      set2Keys: [], set3Keys: [...saved.allocation.set3] };
    const hash = encodeShareHash(raw);
    expect(hash).toContain('w3=');
    const decoded = decodeShareHash(hash)!;
    expect(decoded.set3Keys).toEqual(['32805']);
    const reconciled = reconcileShareHash(decoded, data)!;
    expect(reconciled.set3).toEqual(['32805']);
    expect(reconciled.set1).toEqual(['46444']);
    // Legacy links without w3 decode without the field.
    expect(decodeShareHash('#v=1.0.0&c=Duelist&n=Ag')!.set3Keys).toBeUndefined();
    // GGG export: each set's Mastery carries that set's weapon_set value.
    const build = createGggBuild({ version: '1.0.0', className: 'Duelist', ascendancyId: 'Duelist1',
      shared: [...raw.sharedKeys], set1: raw.set1Keys, set2: [], set3: raw.set3Keys! }, data, 'Duelist', url);
    expect(build.passives).toContainEqual({ id: data.nodes['46444']!.id, weapon_set: 1 });
    expect(build.passives).toContainEqual({ id: data.nodes['32805']!.id, weapon_set: 3 });
  });

  it('rejects loading a 1.0.0 snapshot with a Mastery in Main', () => {
    ready(data, 'Duelist', 'Duelist1');
    useStore.getState().loadSnapshot({ className: 'Duelist', ascendancyId: 'Duelist1',
      shared: ['34463', anchor, '32805'], set1: [], set2: [] });
    expect(useStore.getState().validationMessage)
      .toBe('Weapon Masteries are allocated per weapon set. Switch Editing to a weapon set.');
  });
});

describe('exports without Manifold Master', () => {
  it.each(VERSIONS.filter((version) => version !== '1.0.0' && version !== '1.0.1'))('export %s derives no Mastery keys and stays inert', (version) => {
    const data = normalizeTreeData(JSON.parse(readFileSync(resolve('public', 'trees', version, 'data.json'), 'utf8')) as RawTreeData, version);
    expect(data.weaponMasteryAnchorKey).toBeNull();
    expect(data.weaponMasteryKeys.size).toBe(0);
    expect(weaponMasteryAllocationError(buildAllocation(['x'], ['y'], ['z']), data)).toBeNull();
    // Set 3 cannot exist at all in these exports.
    expect(weaponMasteryAllocationError(buildAllocation(['x'], ['y'], ['z'], ['w']), data))
      .toBe('Weapon Set 3 requires Manifold Master.');
    // A 1.0.0-style Set 3 snapshot cannot leak in: the anchor key does not exist here.
    expect(reconcileSnapshot({ version, className: 'Witch', ascendancyId: null,
      shared: [], set1: [], set2: [], set3: ['50042'] }, data)).toEqual({
      className: 'Witch', ascendancyId: null, shared: [], set1: [], set2: [],
    });
  });
});
