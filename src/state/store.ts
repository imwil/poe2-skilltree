import { create } from 'zustand';
import { visibleSearchMatches } from '../interaction/search';
import type { TreeData, VariantChoices } from '../data/types';
import type { AtlasBundle } from '../render/atlas';
import { attributeOptions, choicesForAllocation, isAttributeChoice, parseAttributeChoices, reconcileAttributeChoices,
  type AttributeChoice, type AttributeChoices } from './attributes';
import { exclusiveAllocationError, multipleChoiceAllocationError, revalidateAllocation, shareAscendancyAllocation, weaponMasteryAllocationError } from './buildRules';
import { allocationBudgetError } from './budgets';
import { allAllocated, isAllocated, buildAllocation } from './allocation';
import { createAttributeState, type AttributeState } from './attributeState';
export type { AttributeEditor } from './attributeState';
import { createVariantState, type VariantState, findUncchosenVariantHub,
  parseVariantChoices, pruneVariantChoices, reconcileVariantChoices } from './variantState';
export type { VariantEditor } from './variantState';
import { pushHistory, type BuildEdit } from './buildHistory';
import { createNodeActionState, type NodeActionState } from './nodeActionState';
import {
  type Allocation,
  type AllocationMode,
  EMPTY_ALLOCATION,
  isEmptyAllocation,
} from './allocation';

export type LoadStatus =
  | { kind: 'idle' }
  | { kind: 'loading'; version: string }
  | { kind: 'ready'; version: string; data: TreeData; atlases: AtlasBundle }
  | { kind: 'error'; version: string | null; message: string };

/** Hovered node state — populated by the renderer's pointer events, consumed
 *  by the DOM-overlay tooltip. `clientX/Y` are CSS pixels for direct use as
 *  a `getBoundingClientRect`-shaped reference in Floating UI. */
export interface HoveredNode {
  nodeKey: string;
  clientX: number;
  clientY: number;
  inputType?: string;
}

/** Persisted view of the build — used by both localStorage restore
 *  and the URL share-hash. Kept JSON-friendly: the
 *  allocation buckets are arrays, not Sets.
 *
 *  Weapon-set buckets are stored separately (see docs/weapon-set-support.md).
 *  Backward compatibility with pre-weapon-set builds (a single `allocated`
 *  list) is handled in the persistence / share-hash decode layer, which maps
 *  the legacy list onto `shared`. */
export interface BuildSnapshot {
  version: string;
  className: string;
  ascendancyId: string | null;
  /** Main-tree (shared) allocations — active in every weapon set. */
  shared: string[];
  /** Weapon Set 1 branch allocations. */
  set1: string[];
  /** Weapon Set 2 branch allocations. */
  set2: string[];
  /** Weapon Set 3 branch allocations — present once Manifold Master
   *  (1.0.0 Duelist1) is allocated. Absent in older saves. */
  set3?: string[];
  attributeChoices?: AttributeChoices;
  defaultAttribute?: AttributeChoice;
  /** Recorded variant skill choices (hub key → effect id) — present only for
   *  builds using a variant-choice hub like Lessons in War. Absent in older
   *  saves and 0.5.x builds. */
  variantChoices?: VariantChoices;
}

export interface AppState extends AttributeState, NodeActionState, VariantState {
  status: LoadStatus;
  /** Which export version the App is currently loading or has loaded. Distinct
   *  from `status` so the version dropdown can read it independently of
   *  load-progress state. `null` only between app start and the manifest fetch
   *  completing. Changing this re-triggers the data/atlas load effect. */
  activeVersion: string | null;
  /** One-shot snapshot carried by the explicit patch-update flow while the
   *  destination tree data and atlases load. */
  pendingVersionMigration: { version: string; snapshot: Omit<BuildSnapshot, 'version'> } | null;
  className: string | null;        // resolved on data load (first playable class)
  ascendancyId: string | null;     // null = no ascendancy rendered
  hovered: HoveredNode | null;
  /** Transient validation message shown when an action is blocked (cap
   *  reached). Null when nothing to show; the toast auto-dismisses. */
  validationMessage: string | null;
  /** Allocation buckets: main tree (`shared`) + the two weapon-set branches
   *  (`set1` / `set2`). Class and ascendancy starts are implicit — never stored
   *  here, but always part of the allocation frontier (see pathing.ts). */
  allocation: Allocation;
  /** Which tree the user is currently editing — clicks add/remove nodes in this
   *  tree only. `shared` = the main tree. */
  allocationMode: AllocationMode;
  /** User opt-in for the weapon-set UI. Off by default so new users see a plain
   *  single tree. The sets UI is shown when this is true OR the build already
   *  has set allocations (so loading a build never hides points). UI-only — not
   *  persisted; derived back from the allocation on load. */
  weaponSetsEnabled: boolean;
  /** Shortest unallocated path from the active frontier to the currently
   *  hovered unallocated node, as `[firstNew, ..., target]`. */
  previewPath: readonly string[] | null;

  // --- 10a: budgets + undo/redo ---
  /** Immutable allocation + attribute edits, oldest first, capped in buildHistory. */
  past: BuildEdit[];
  /** Redo stack, top = most recently undone. */
  future: BuildEdit[];
  /** Per-budget rejection counters. Increment when an allocation is rejected
   *  against that budget; the matching chip uses the value as a React `key`
   *  to retrigger its CSS shake animation. Per-budget so a rejection on one
   *  chip doesn't remount the others. */
  passiveRejectionTick: number;
  ascendancyRejectionTick: number;
  weaponSet1RejectionTick: number;
  weaponSet2RejectionTick: number;
  weaponSet3RejectionTick: number;

  /** Popover visibility for the reset-confirm prompt. In the store (not local
   *  to ResetButton) so the `R` hotkey can open it and a second `R` can confirm. */
  resetConfirmOpen: boolean;

  // --- 10b: search ---
  /** Raw text in the search input. Empty string = no search active. */
  searchQuery: string;
  /** Invalidates local search drafts even when the committed query is empty. */
  searchResetToken: number;
  /** Matched node keys for the current `searchQuery`. Order is index-stable
   *  so Enter / Shift+Enter step-through is deterministic. */
  searchMatches: readonly string[];
  /** Index into `searchMatches` for the currently-focused result (Enter steps
   *  through). -1 = no specific focus (bbox framing applies); otherwise the
   *  camera frames just `searchMatches[searchCursor]`. */
  searchCursor: number;
  /** Camera state captured the first time the user types into the search input,
   *  restored on Esc-clear so they return to where they were looking. Cleared
   *  again on context switch (class/ascendancy/version). */
  preSearchCamera: { x: number; y: number; scale: number } | null;

  // --- setters ---
  /** Incremented by `retry()` — App's load effect depends on it so a bump
   *  re-runs the loader without a page reload. */
  retryToken: number;

  setStatus: (s: LoadStatus) => void;
  setActiveVersion: (v: string, migration?: Omit<BuildSnapshot, 'version'>) => void;
  clearPendingVersionMigration: () => void;
  retry: () => void;
  setClass: (name: string) => void;
  setAscendancy: (id: string | null) => void;
  setHovered: (h: HoveredNode | null) => void;
  /** Atomically publish a hover target and the path computed for that target. */
  setHoverState: (h: HoveredNode | null, path: readonly string[] | null) => void;
  /** Move the tooltip anchor within its current target without invalidating its preview. */
  updateHoveredPosition: (h: HoveredNode) => void;
  setPreviewPath: (path: readonly string[] | null) => void;
  setValidationMessage: (msg: string | null) => void;

  /** Set which tree the user is editing (Main / Set 1 / Set 2). */
  setAllocationMode: (mode: AllocationMode) => void;
  /** Toggle the weapon-set UI. Turning it off snaps editing back to the main
   *  tree. */
  setWeaponSetsEnabled: (enabled: boolean) => void;

  /** Revalidate and commit an allocation edit, retaining the previous immutable
   *  snapshot in history. Reject edits that lose a needed budget bonus.
   *  `variantChoices` overrides the recorded choices for this commit (a skill
   *  switch); choices for hubs that leave the allocation are pruned. */
  commitAllocation: (next: Allocation, data?: TreeData, variantChoices?: VariantChoices) => void;
  /** Allocation entry point used by the renderer. Returns true if committed,
   *  false if rejected by a budget (bumps the matching rejectionTick) or if a
   *  freshly allocated variant-choice hub opens the skill picker instead
   *  (see `variantEditor` — the pending path commits once the skill is chosen).
   *  `variantChoiceOverride` records a hub choice as part of this commit —
   *  used by the picker's pending flow so undo history keeps the pre-choice
   *  allocation + choices as one unit. */
  tryAllocate: (next: Allocation, data: TreeData, variantChoiceOverride?: VariantChoices) => boolean;
  /** Wipe all allocation buckets. Keeps class/ascendancy and the edit mode.
   *  Pushes the previous allocation to undo. */
  resetAllocation: () => void;

  undo: () => void;
  redo: () => void;

  setResetConfirmOpen: (open: boolean) => void;

  /** Update the query AND the precomputed matches in one transition. Pass an
   *  empty query to clear; the toolbar debounces the input then calls this. */
  setSearch: (query: string, matches: readonly string[]) => void;
  /** Capture the camera state right before the user starts typing. Idempotent
   *  — only stores a value if `preSearchCamera` is currently null. */
  capturePreSearchCamera: (cam: { x: number; y: number; scale: number }) => void;
  clearSearch: () => void;
  /** Move the search cursor by `delta` (wraps at ends). No-op if no matches. */
  stepSearch: (delta: 1 | -1) => void;

  /** Set everything at once from a persisted snapshot (localStorage / share
   *  hash). Clears undo history — the imported build doesn't sit on top of
   *  a phantom history. */
  loadSnapshot: (snap: Omit<BuildSnapshot, 'version'>) => void;
}

export const useStore = create<AppState>()((set, get, api) => ({
  ...createAttributeState(set, get, api),
  ...createNodeActionState(set, get, api),
  ...createVariantState(set, get, api),
  status: { kind: 'idle' },
  activeVersion: null,
  pendingVersionMigration: null,
  retryToken: 0,
  className: null,
  ascendancyId: null,
  hovered: null,
  validationMessage: null,
  allocation: EMPTY_ALLOCATION,
  allocationMode: 'shared',
  weaponSetsEnabled: false,
  previewPath: null,

  past: [],
  future: [],
  passiveRejectionTick: 0,
  ascendancyRejectionTick: 0,
  weaponSet1RejectionTick: 0,
  weaponSet2RejectionTick: 0,
  weaponSet3RejectionTick: 0,
  resetConfirmOpen: false,
  searchQuery: '',
  searchResetToken: 0,
  searchMatches: [],
  searchCursor: -1,
  preSearchCamera: null,

  setStatus: (status) => set((s) => status.kind === 'ready' ? {
    status,
    attributeChoices: reconcileAttributeChoices(s.attributeChoices, s.allocation, status.data, s.ascendancyId),
    defaultAttribute: attributeOptions(status.data, s.allocation, s.ascendancyId)
      .some((option) => option.choice === s.defaultAttribute) ? s.defaultAttribute : null,
    variantChoices: reconcileVariantChoices(s.variantChoices, s.allocation, status.data),
    attributeEditor: null, variantEditor: null, past: [], future: [],
  } : { status, attributeEditor: null, variantEditor: null }),
  setActiveVersion: (v, migration) => set({
    activeVersion: v,
    pendingVersionMigration: migration ? { version: v, snapshot: migration } : null,
    attributeEditor: null, variantEditor: null,
  }),
  clearPendingVersionMigration: () => set({ pendingVersionMigration: null }),
  retry: () => set((s) => ({ retryToken: s.retryToken + 1, status: { kind: 'idle' } })),

  // Context switches reset the allocation AND clear undo history — the user
  // doesn't expect to undo from a fresh class back into a previous class's
  // allocation.
  setClass: (name) => set((s) => {
    if (s.className === name) return s;
    return {
      className: name,
      hovered: null,
      ascendancyId: null,
      allocation: EMPTY_ALLOCATION,
      attributeChoices: {},
      attributeEditor: null,
      variantChoices: {},
      variantEditor: null,
      defaultAttribute: s.defaultAttribute && ['strength', 'dexterity', 'intelligence'].includes(s.defaultAttribute) ? s.defaultAttribute : null,
      past: [],
      future: [],
      previewPath: null,
      // Context switch — search is per-tree-view, clear it.
      searchResetToken: s.searchResetToken + 1,
      searchQuery: '',
      searchMatches: [],
      searchCursor: -1,
      preSearchCamera: null,
    };
  }),
  setAscendancy: (id) => set((s) => {
    if (s.ascendancyId === id) return s;
    const data = s.status.kind === 'ready' ? s.status.data : null;
    if (data && id && !data.classes.find((cls) => cls.name === s.className)?.ascendancies
      .some((asc) => asc.id === id && data.playableAscendancyIds.has(id))) return s;
    const allocation = data ? revalidateAllocation(s.allocation, data, s.className, id, s.variantChoices) : EMPTY_ALLOCATION;
    const error = data ? allocationBudgetError(allocation, id, data) : null;
    if (error) return { validationMessage: error.message, [error.tick]: s[error.tick] + 1 };
    return {
      ascendancyId: id, allocation, hovered: null,
      attributeChoices: data ? reconcileAttributeChoices(s.attributeChoices, allocation, data, id) : {},
      defaultAttribute: data && !attributeOptions(data, allocation, id)
        .some((option) => option.choice === s.defaultAttribute) ? null : s.defaultAttribute,
      variantChoices: data ? pruneVariantChoices(s.variantChoices, allocation, data) : {},
      attributeEditor: null, variantEditor: null, previewPath: null, validationMessage: null,
      past: [], future: [], searchQuery: '', searchMatches: [], searchCursor: -1, preSearchCamera: null,
      searchResetToken: s.searchResetToken + 1,
    };
  }),
  setHovered: (h) => set({ hovered: h, previewPath: null, pendingRemoval: null }),
  setHoverState: (hovered, previewPath) => set((s) => {
    const samePath = s.previewPath === previewPath || (s.previewPath !== null && previewPath !== null &&
      s.previewPath.length === previewPath.length && s.previewPath.every((key, index) => key === previewPath[index]));
    const sameHover = s.hovered === hovered || (hovered !== null && s.hovered?.nodeKey === hovered.nodeKey &&
      s.hovered.clientX === hovered.clientX && s.hovered.clientY === hovered.clientY && s.hovered.inputType === hovered.inputType);
    if (sameHover && samePath) return s;
    return { hovered, previewPath: samePath ? s.previewPath : previewPath,
      pendingRemoval: s.hovered?.nodeKey === hovered?.nodeKey ? s.pendingRemoval : null };
  }),
  updateHoveredPosition: (hovered) => set((s) => {
    if (!s.hovered || s.hovered.nodeKey !== hovered.nodeKey ||
      (s.hovered.clientX === hovered.clientX && s.hovered.clientY === hovered.clientY && s.hovered.inputType === hovered.inputType)) return s;
    return { hovered };
  }),
  setPreviewPath: (path) => set({ previewPath: path }),
  setValidationMessage: (msg) => set({ validationMessage: msg }),

  // Switching the edited tree clears any in-flight preview (it was computed
  // for the old tree's frontier).
  setAllocationMode: (mode) => set({ allocationMode: mode, previewPath: null, attributeEditor: null }),
  // Turning sets off snaps editing back to the main tree so a stale Set 1/2
  // mode can't allocate into a hidden bucket.
  setWeaponSetsEnabled: (enabled) => set(enabled
    ? { weaponSetsEnabled: true }
    : { weaponSetsEnabled: false, allocationMode: 'shared', previewPath: null }),

  commitAllocation: (next, suppliedData, suppliedChoices) => set((s) => {
    const data = suppliedData ?? (s.status.kind === 'ready' ? s.status.data : null);
    const variantChoices = suppliedChoices ?? s.variantChoices;
    if (data) {
      const invalid = exclusiveAllocationError(next, data) ?? weaponMasteryAllocationError(next, data);
      if (invalid) return { validationMessage: invalid };
      next = revalidateAllocation(next, data, s.className, s.ascendancyId, variantChoices);
      const choiceError = multipleChoiceAllocationError(next, data);
      if (choiceError) return { validationMessage: choiceError };
      const error = allocationBudgetError(next, s.ascendancyId, data);
      if (error) return { validationMessage: error.message, [error.tick]: s[error.tick] + 1 };
    }
    const choices = data ? choicesForAllocation(s.attributeChoices, s.allocation, next, data, s.ascendancyId, s.defaultAttribute)
      : Object.fromEntries(Object.entries(s.attributeChoices).filter(([key]) => isAllocated(next, key)));
    const defaultAttribute = data && !attributeOptions(data, next, s.ascendancyId)
      .some((option) => option.choice === s.defaultAttribute) ? null : s.defaultAttribute;
    return {
      allocation: next, attributeChoices: choices, defaultAttribute,
      variantChoices: data ? pruneVariantChoices(variantChoices, next, data) : s.variantChoices,
      past: pushHistory(s.past, s), future: [], previewPath: null,
      attributeEditor: null, variantEditor: null,
      validationMessage: null,
    };
  }),

  tryAllocate: (next, data, variantChoiceOverride) => {
    const s = get();
    const invalid = exclusiveAllocationError(next, data) ?? weaponMasteryAllocationError(next, data);
    if (invalid) { set({ validationMessage: invalid }); return false; }
    // The picker's pending flow commits with its choice already recorded, so
    // the hub must not re-open the picker for this same commit.
    const choices = variantChoiceOverride ? { ...s.variantChoices, ...variantChoiceOverride } : s.variantChoices;
    const pruned = revalidateAllocation(next, data, s.className, s.ascendancyId, choices);
    const choiceError = multipleChoiceAllocationError(pruned, data);
    if (choiceError) { set({ validationMessage: choiceError }); return false; }
    const error = allocationBudgetError(pruned, s.ascendancyId, data);
    if (error) {
      set({ validationMessage: error.message, [error.tick]: s[error.tick] + 1 });
      return false;
    }
    // A freshly allocated variant hub opens the skill picker instead of
    // committing — the pending path commits once the skill is chosen. A path
    // can cross several unchosen hubs (Defensive Styles sits behind Formative
    // Years): the picker chains, so a choice made for an earlier hub must
    // survive until the last one commits, or the next re-entry would reopen
    // for the same hub and drop it. Mirrors the attribute picker's interception.
    const variantHub = findUncchosenVariantHub(data, s.allocation, pruned, choices);
    if (variantHub) {
      set({ variantEditor: { hubKey: variantHub, pending: pruned }, hovered: null, previewPath: null,
        ...(variantChoiceOverride ? { variantChoices: choices } : {}) });
      return false;
    }
    if (!attributeOptions(data, pruned, s.ascendancyId).some((option) => option.choice === s.defaultAttribute) &&
      [...allAllocated(pruned)].some((key) => data.nodes[key]?.isGenericAttribute && !isAllocated(s.allocation, key))) {
      // The picker's retry re-enters tryAllocate without the override, so a
      // pending skill choice must survive this interception — otherwise the
      // variant picker would reopen for the same path.
      set({ attributeEditor: { kind: 'default', pending: pruned }, hovered: null, previewPath: null,
        ...(variantChoiceOverride ? { variantChoices: choices } : {}) });
      return false;
    }
    s.commitAllocation(pruned, data, choices);
    return true;
  },

  resetAllocation: () => set((s) => ({
    allocation: EMPTY_ALLOCATION,
    attributeChoices: {},
    attributeEditor: null,
    variantChoices: {},
    variantEditor: null,
    defaultAttribute: s.defaultAttribute && ['strength', 'dexterity', 'intelligence'].includes(s.defaultAttribute) ? s.defaultAttribute : null,
    past: isEmptyAllocation(s.allocation) ? s.past : pushHistory(s.past, s),
    future: [],
    previewPath: null,
  })),

  undo: () => set((s) => {
    const prev = s.past.at(-1);
    if (prev === undefined) return s;
    return {
      allocation: prev.allocation,
      attributeChoices: prev.attributeChoices,
      defaultAttribute: s.status.kind === 'ready' && !attributeOptions(s.status.data, prev.allocation, s.ascendancyId)
        .some((option) => option.choice === s.defaultAttribute) ? null : s.defaultAttribute,
      variantChoices: prev.variantChoices,
      attributeEditor: null,
      variantEditor: null,
      past: s.past.slice(0, -1),
      future: [...s.future, { allocation: s.allocation, attributeChoices: s.attributeChoices, variantChoices: s.variantChoices }],
      previewPath: null,
    };
  }),

  redo: () => set((s) => {
    const next = s.future.at(-1);
    if (next === undefined) return s;
    return {
      allocation: next.allocation,
      attributeChoices: next.attributeChoices,
      defaultAttribute: s.status.kind === 'ready' && !attributeOptions(s.status.data, next.allocation, s.ascendancyId)
        .some((option) => option.choice === s.defaultAttribute) ? null : s.defaultAttribute,
      variantChoices: next.variantChoices,
      attributeEditor: null,
      variantEditor: null,
      past: pushHistory(s.past, s),
      future: s.future.slice(0, -1),
      previewPath: null,
    };
  }),

  setResetConfirmOpen: (open) => set({ resetConfirmOpen: open }),

  setSearch: (query, matches) => set((s) => ({
    searchQuery: query,
    searchMatches: matches,
    // Reset cursor to "no specific match focused" — Enter sets it to 0 to
    // start step-through. Empty matches → -1.
    searchCursor: query !== s.searchQuery || matches.length === 0 ? -1 : Math.min(s.searchCursor, matches.length - 1),
  })),

  capturePreSearchCamera: (cam) => set((s) => (
    s.preSearchCamera ? s : { preSearchCamera: cam }
  )),

  clearSearch: () => set((s) => ({
    searchResetToken: s.searchResetToken + 1,
    searchQuery: '',
    searchMatches: [],
    searchCursor: -1,
    preSearchCamera: null,
  })),

  stepSearch: (delta) => set((s) => {
    if (s.searchMatches.length === 0) return s;
    // First Enter on a fresh result set → focus the first match (index 0),
    // not "go to the next of -1" which would be index 1.
    const start = s.searchCursor === -1 ? (delta > 0 ? 0 : s.searchMatches.length - 1) : s.searchCursor + delta;
    const wrapped = ((start % s.searchMatches.length) + s.searchMatches.length) % s.searchMatches.length;
    return { searchCursor: wrapped };
  }),

  loadSnapshot: (snap) => set((s) => {
    let allocation = buildAllocation(snap.shared, snap.set1, snap.set2, snap.set3);
    // Parse the choices first: revalidation needs them to keep a variant hub's
    // support passives — their gates only resolve against the recorded choice.
    const parsedChoices = parseVariantChoices(snap.variantChoices);
    if (s.status.kind === 'ready') {
      const data = s.status.data;
      const cls = data.classes.find((entry, index) => entry.name === snap.className && data.playableClassIndices.includes(index));
      if (!cls || (snap.ascendancyId && (!data.playableAscendancyIds.has(snap.ascendancyId) ||
        !cls.ascendancies.some((asc) => asc.id === snap.ascendancyId))))
        return { validationMessage: 'The build class and ascendancy do not match.' };
      allocation = shareAscendancyAllocation(allocation, data);
      const exclusive = exclusiveAllocationError(allocation, data);
      if (exclusive) return { validationMessage: exclusive };
      allocation = revalidateAllocation(allocation, data, snap.className, snap.ascendancyId, parsedChoices);
      const invalid = multipleChoiceAllocationError(allocation, data) ?? weaponMasteryAllocationError(allocation, data) ??
        allocationBudgetError(allocation, snap.ascendancyId, data)?.message;
      if (invalid) return { validationMessage: invalid };
    }
    return {
      hovered: null, allocationMode: 'shared', validationMessage: null,
      searchResetToken: s.searchResetToken + 1,
      searchQuery: '', searchMatches: [], searchCursor: -1, preSearchCamera: null, resetConfirmOpen: false,
      className: snap.className,
      ascendancyId: snap.ascendancyId,
      attributeChoices: s.status.kind === 'ready'
        ? reconcileAttributeChoices(parseAttributeChoices(snap.attributeChoices), allocation, s.status.data, snap.ascendancyId)
        : parseAttributeChoices(snap.attributeChoices),
      defaultAttribute: isAttributeChoice(snap.defaultAttribute) && (s.status.kind !== 'ready' ||
        attributeOptions(s.status.data, allocation, snap.ascendancyId).some((option) => option.choice === snap.defaultAttribute))
        ? snap.defaultAttribute : null,
      variantChoices: s.status.kind === 'ready'
        ? reconcileVariantChoices(parsedChoices, allocation, s.status.data)
        : parsedChoices,
      attributeEditor: null,
      variantEditor: null,
      allocation,
      // Reveal the sets UI only when the loaded build actually uses sets.
      weaponSetsEnabled: allocation.set1.size > 0 || allocation.set2.size > 0 || allocation.set3.size > 0,
      past: [], future: [], previewPath: null,
    };
  }),
}));

// Invalidate inspection synchronously even when edits originate outside the canvas.
useStore.subscribe((s, prev) => {
  if ((s.allocation !== prev.allocation || s.variantChoices !== prev.variantChoices) &&
    s.searchQuery.trim() && s.status.kind === 'ready') {
    const matches = visibleSearchMatches(s.searchQuery, s.status.data, s.className, s.ascendancyId,
      allAllocated(s.allocation), s.variantChoices);
    if (matches.length !== s.searchMatches.length || matches.some((key, i) => key !== s.searchMatches[i])) {
      s.setSearch(s.searchQuery, matches);
    }
  }
  const buildChanged = s.allocation !== prev.allocation || s.allocationMode !== prev.allocationMode ||
    s.className !== prev.className || s.ascendancyId !== prev.ascendancyId ||
    s.activeVersion !== prev.activeVersion || s.status !== prev.status ||
    s.weaponSetsEnabled !== prev.weaponSetsEnabled || s.variantChoices !== prev.variantChoices;
  if (buildChanged || s.attributeChoices !== prev.attributeChoices || s.defaultAttribute !== prev.defaultAttribute ||
    s.searchQuery !== prev.searchQuery || s.searchCursor !== prev.searchCursor) {
    if (s.hovered || s.previewPath || s.pendingRemoval || s.attributeRemovalPreview) s.dismissInspection();
    // Choosing a default inside its picker is intentional. Keep the settings
    // flow available for applying that default to existing unspecified nodes.
    if (buildChanged && s.attributeEditor && s.attributeEditor === prev.attributeEditor) s.openAttributeEditor(null);
    // A skill switch closes its own picker; a build change that drops the hub
    // (cascade, reset) invalidates an open picker for it.
    if (buildChanged && s.variantEditor && s.variantEditor === prev.variantEditor) s.closeVariantEditor();
  }
});
