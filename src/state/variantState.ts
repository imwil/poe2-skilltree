import type { StateCreator } from 'zustand';
import type { AppState } from './store';
import type { TreeData, VariantChoices } from '../data/types';
import { isAllocated, type Allocation } from './allocation';

/** The skill picker for one variant-choice hub. `pending` is the allocation
 *  a fresh hub allocation would commit once the choice is made — mirroring the
 *  attribute editor's pending flow; absent when re-opening an allocated hub to
 *  switch its skill. */
export interface VariantEditor {
  hubKey: string;
  pending?: Allocation;
}

export interface VariantState {
  /** Recorded skill choices: hub node key → variant effect id. Only hubs in
   *  `TreeData.variantChoiceHubs` take a choice; a choice lives exactly while
   *  its hub is allocated (commit-time pruning drops the rest). */
  variantChoices: VariantChoices;
  variantEditor: VariantEditor | null;
  openVariantEditor: (hubKey: string) => void;
  closeVariantEditor: () => void;
  /** Record the hub's skill choice. With a pending allocation (fresh hub
   *  allocation) it commits that path through the normal flow; otherwise it
   *  revalidates under the new choice — the previous variant's allocated
   *  support passives are pruned by the constraint cascade (Undo restores). */
  chooseVariant: (hubKey: string, effectId: number) => void;
}

/** Effect ids offered by the hub, in export order. */
export function variantEffectIds(data: TreeData, hubKey: string): number[] {
  return (data.nodes[hubKey]?.variantEffects ?? []).map((effect) => effect.effect);
}

/** Display name for a hub's offered (or recorded) skill. The option's own
 *  `skillOverrides` row name is the in-game label — it matches the display
 *  swap ("Redblade", not "Forge of the Molten One") — but only when it tells
 *  the hub's options apart: Target: Cadigan's Forge names all four options
 *  identically to the hub, so there the embedded `grantedSkill` (its
 *  `typeLine`; `name` is empty for these rows) carries the distinction.
 *  Null when the hub offers no such effect. */
export function variantSkillName(data: TreeData, hubKey: string, effectId: number | undefined): string | null {
  if (effectId === undefined) return null;
  const effect = data.nodes[hubKey]?.variantEffects?.find((entry) => entry.effect === effectId);
  if (!effect) return null;
  const overrideName = data.skillOverrides?.[String(effectId)]?.name;
  if (overrideName && variantOverrideNamesDistinguish(data, hubKey)) return overrideName;
  return effect.grantedSkill?.typeLine || effect.grantedSkill?.name || overrideName || null;
}

/** The skill a variant effect grants — its embedded `grantedSkill` typeLine —
 *  null for stat-only effects. The picker shows it as a secondary label under
 *  the option name; the hub tooltip keeps its "Skill" line for it. */
export function variantGrantedSkill(data: TreeData, hubKey: string, effectId: number | undefined): string | null {
  if (effectId === undefined) return null;
  const effect = data.nodes[hubKey]?.variantEffects?.find((entry) => entry.effect === effectId);
  return effect?.grantedSkill?.typeLine || effect?.grantedSkill?.name || null;
}

/** True when the hub's override names distinguish its options. A hub whose
 *  options all share one override name (Target: Cadigan's Forge) needs the
 *  granted-skill typeLine as the distinguishing label instead. */
function variantOverrideNamesDistinguish(data: TreeData, hubKey: string): boolean {
  const effects = data.nodes[hubKey]?.variantEffects ?? [];
  if (effects.length < 2) return true;
  const names = new Set<string>();
  for (const effect of effects) {
    const name = data.skillOverrides?.[String(effect.effect)]?.name;
    if (name) names.add(name);
  }
  return names.size > 1;
}

/** The first variant-choice hub allocated by `next` but not by `previous`,
 *  without a recorded choice — the picker's subject after a fresh allocation.
 *  Hubs already allocated keep their choice and never intercept. */
export function findUncchosenVariantHub(
  data: TreeData, previous: Allocation, next: Allocation, choices: VariantChoices,
): string | null {
  if (data.variantChoiceHubs.size === 0) return null;
  for (const hub of data.variantChoiceHubs) {
    if (isAllocated(next, hub) && !isAllocated(previous, hub) && choices[hub] === undefined) return hub;
  }
  return null;
}

/** Keep only choices whose hub is a choice hub, still allocated, and whose
 *  effect the hub offers. Returns the same instance when nothing drops, so
 *  Zustand change-detection stays cheap. */
export function pruneVariantChoices(choices: VariantChoices, allocation: Allocation, data: TreeData): VariantChoices {
  let kept = 0;
  for (const [hub, effect] of Object.entries(choices)) {
    if (data.variantChoiceHubs.has(hub) && isAllocated(allocation, hub) && variantEffectIds(data, hub).includes(effect)) kept++;
  }
  if (kept === Object.keys(choices).length) return choices;
  const out: Record<string, number> = {};
  for (const [hub, effect] of Object.entries(choices)) {
    if (data.variantChoiceHubs.has(hub) && isAllocated(allocation, hub) && variantEffectIds(data, hub).includes(effect)) out[hub] = effect;
  }
  return out;
}

/** Validate a persisted choices record (shape only) — no data or allocation. */
export function parseVariantChoices(value: unknown): VariantChoices {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .filter(([key, effect]) => /^\d+$/.test(key) && typeof effect === 'number' && Number.isInteger(effect) && effect >= 0)
    .map(([key, effect]) => [key, effect as number]));
}

/** Validate persisted choices against the live data + allocation: unknown hubs,
 *  effects the hub doesn't offer, and hubs that aren't allocated all drop. */
export function reconcileVariantChoices(raw: unknown, allocation: Allocation, data: TreeData): VariantChoices {
  return pruneVariantChoices(parseVariantChoices(raw), allocation, data);
}

/** Variant skill editing shares the allocation history, but never changes budgets. */
export const createVariantState: StateCreator<AppState, [], [], VariantState> = (set, get) => ({
  variantChoices: {},
  variantEditor: null,
  openVariantEditor: (hubKey) => set((s) => (
    s.status.kind !== 'ready' || !s.status.data.variantChoiceHubs.has(hubKey)
      ? s
      : { variantEditor: { hubKey }, hovered: null, previewPath: null, pendingRemoval: null }
  )),
  // Closing also drops choices the picker persisted for hubs its pending path
  // never committed (a chained picker cancelled mid-way); valid choices —
  // committed or on an allocated hub — are untouched.
  closeVariantEditor: () => set((s) => ({
    variantEditor: null,
    ...(s.status.kind === 'ready'
      ? { variantChoices: pruneVariantChoices(s.variantChoices, s.allocation, s.status.data) }
      : {}),
  })),
  chooseVariant: (hubKey, effectId) => {
    const s = get();
    if (s.status.kind !== 'ready') return;
    const data = s.status.data;
    if (!data.variantChoiceHubs.has(hubKey) || !variantEffectIds(data, hubKey).includes(effectId)) return;
    const pending = s.variantEditor?.hubKey === hubKey ? s.variantEditor.pending : undefined;
    const choices: VariantChoices = { ...s.variantChoices, [hubKey]: effectId };
    if (pending) {
      // Fresh allocation: run the pending path through the normal commit with
      // the choice recorded as part of it — budgets and attribute gates are
      // re-checked, and undo history keeps the pre-choice state as one unit.
      set({ variantEditor: null });
      get().tryAllocate(pending, data, { [hubKey]: effectId });
      return;
    }
    if (!isAllocated(s.allocation, hubKey)) return;
    if (s.variantChoices[hubKey] === effectId) {
      set({ variantEditor: null });
      return;
    }
    // Change flow: commit the allocation under the new choice — revalidation
    // prunes the old variant's support passives (their gates no longer
    // resolve) and history records the pre-change allocation + choices.
    get().commitAllocation(s.allocation, data, choices);
  },
});
