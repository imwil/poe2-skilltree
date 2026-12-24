import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { RawTreeData, TreeNode, TreeData } from '../src/data/types';
import { computeConstraintHiddenKeys, frontierKeysFor, normalizeTreeData } from '../src/data/normalize';
import { VERSIONS } from '../src/data/versions';
import { allAllocated, buildAllocation } from '../src/state/allocation';
import { buildPathingContext } from '../src/interaction/pathingContext';
import { visibleSearchMatches } from '../src/interaction/search';
import { createGggBuild } from '../src/state/gggBuild';
import { reconcileSnapshot } from '../src/state/persistence';
import { useStore, type AppState } from '../src/state/store';
import { decodeShareHash, encodeShareHash, reconcileShareHash } from '../src/state/shareHash';
import NodeTooltip from '../src/ui/NodeTooltip';
import VariantDialog from '../src/ui/VariantDialog';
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

/** Synthetic tree shaped like the Lessons in War export: a variant hub
 *  ('12') off the ascendancy start with three skills, and twelve support
 *  passives gated by the hub's variant effects — four per skill, matching the
 *  real export's overlapping positions. '30' is a variant hub whose effects
 *  gate nothing, so it must stay out of the picker's scope. */
function variantTree(): TreeData {
  const effects = [100, 200, 300];
  const supports: Record<string, Partial<TreeNode>> = {};
  keys(13, 12).forEach((key, i) => {
    supports[key] = {
      name: `Support ${key}`, ascendancyId: 'Witch1', isNotable: true,
      in: [], out: ['12'], unlockConstraint: { nodes: [effects[Math.floor(i / 4)]!] },
      x: 100 + i, y: 0,
    };
  });
  return makeTree({
    // '30' hangs off the ascendancy start so it stays reachable without any
    // allocation — it only exercises the derivation / reconcile drops.
    '10': { out: ['11', '12', '30'] },
    '12': {
      name: 'Lessons in War', ascendancyId: 'Witch1', isNotable: true,
      isMultipleChoiceVariant: true,
      variantEffects: [
        { effect: 100, grantedSkill: { typeLine: 'Skill A' } },
        { effect: 200, grantedSkill: { typeLine: 'Skill B' } },
        { effect: 300, grantedSkill: { typeLine: 'Skill C' } },
      ],
      in: ['10', ...keys(13, 12)], out: [], x: 0, y: 0,
    },
    '30': {
      name: 'Inert Variant Hub', ascendancyId: 'Witch1',
      isMultipleChoiceVariant: true,
      variantEffects: [{ effect: 400, grantedSkill: { typeLine: 'Inert Skill' } }],
      in: ['10'], x: 200, y: 0,
    },
    ...supports,
  });
}

describe('variant-choice derivation', () => {
  it('derives choice hubs only where variant effects gate nodes', () => {
    const data = variantTree();
    expect([...data.variantChoiceHubs]).toEqual(['12']);
    expect(data.variantEffectHubs.get(100)).toBe('12');
    expect(data.variantEffectHubs.get(400)).toBe('30'); // mapped, but not a picker hub
  });

  it('hides every gated support without a choice, then only the chosen skill’s', () => {
    const data = variantTree();
    const hub = allAllocated(buildAllocation(['12'], [], []));
    expect(computeConstraintHiddenKeys(data, 'Witch1', hub).size).toBe(12);
    const hiddenA = [...computeConstraintHiddenKeys(data, 'Witch1', hub, { '12': 100 })].sort();
    expect(hiddenA).toEqual(keys(17, 8).sort()); // B + C supports hidden
    expect(computeConstraintHiddenKeys(data, 'Witch1', hub, { '12': 100 }).has('13')).toBe(false);
    // A choice without the hub allocated stays unsatisfied (fail closed).
    expect(computeConstraintHiddenKeys(data, 'Witch1', new Set(), { '12': 100 }).size).toBe(12);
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

  it('ignores choices for unknown hubs, invalid effects, and inert hubs', () => {
    const data = variantTree();
    const state = ready(data, 'Witch', 'Witch1');
    state.tryAllocate(buildAllocation(['12'], [], []), data);
    state.chooseVariant('30', 400);   // not a choice hub → ignored
    state.chooseVariant('12', 999);   // effect the hub doesn't offer → ignored
    expect(useStore.getState().variantChoices).toEqual({});
    expect(useStore.getState().allocation.shared.size).toBe(0);
    // The picker stays open for the pending allocation.
    expect(useStore.getState().variantEditor?.hubKey).toBe('12');
    useStore.getState().chooseVariant('12', 300);
    expect(useStore.getState().variantChoices).toEqual({ '12': 300 });
    expect(useStore.getState().allocation.shared.has('12')).toBe(true);
  });

  it('opens and closes the picker only for choice hubs', () => {
    const data = variantTree();
    ready(data, 'Witch', 'Witch1');
    useStore.getState().openVariantEditor('30');
    expect(useStore.getState().variantEditor).toBeNull();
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
    // Choice for a hub that needs none drops.
    expect(reconcileSnapshot({ ...base, shared: ['12', '30'], variantChoices: { '30': 400 } }, data)).toEqual({
      className: 'Witch', ascendancyId: 'Witch1', shared: ['12', '30'], set1: [], set2: [],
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
  const data = normalizeTreeData(JSON.parse(readFileSync(resolve('public', 'trees', '1.0.0', 'data.json'), 'utf8')) as RawTreeData);
  const hub = '635';
  const forge = ['52449', '15479', '29066', '15234'];
  const tempest = ['40578', '26959', '54987', '38214'];
  const storm = ['2349', '5252', '9029', '62321'];

  it('derives the hub, its three effects, and the twelve gated supports', () => {
    expect([...data.variantChoiceHubs]).toEqual([hub]);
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

describe('exports without variant hubs', () => {
  it.each(VERSIONS.filter((version) => version !== '1.0.0'))('export %s stays inert', (version) => {
    const data = normalizeTreeData(JSON.parse(readFileSync(resolve('public', 'trees', version, 'data.json'), 'utf8')) as RawTreeData);
    expect(data.variantChoiceHubs.size).toBe(0);
    expect(data.variantEffectHubs.size).toBe(0);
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
    // An unallocated hub shows no choice line.
    useStore.setState({ allocation: buildAllocation([], [], []) });
    const plain = renderToStaticMarkup(<NodeTooltip />);
    expect(plain).not.toContain('Skill A');
  });

  it('renders the picker with all three skills and the current selection', () => {
    const data = variantTree();
    useStore.setState({ status: { kind: 'ready', version: 'test', data, atlases: {} as never },
      className: 'Witch', ascendancyId: 'Witch1',
      allocation: buildAllocation(['12'], [], []), variantChoices: { '12': 200 } });
    const html = renderToStaticMarkup(<VariantDialog data={data} editor={{ hubKey: '12' }} />);
    expect(html).toContain('Skill A');
    expect(html).toContain('Skill B');
    expect(html).toContain('Skill C');
    expect(html).toContain('Selected: Skill B');
    expect(html).toContain('aria-pressed="true"');
    // Pending mode shows the path cost and cancel wording instead.
    const pending = renderToStaticMarkup(
      <VariantDialog data={data} editor={{ hubKey: '12', pending: buildAllocation(['12'], [], []) }} />);
    expect(pending).toContain('Path cost');
    expect(pending).toContain('Cancel path');
    expect(pending).not.toContain('Selected:');
  });
});
