import type { TreeData, VariantChoices } from '../data/types';
import { frontierKeysFor, isPassivePlaceholder } from '../data/normalize';
import { hubOfOption, resolveCascade } from '../interaction/pathing';
import { addKeysToBucket, allAllocated, buildAllocation, exclusiveFor, isAllocated, pruneAllocation, type Allocation } from './allocation';

const NO_CHOICES: VariantChoices = Object.freeze({});

/** Older serializers accepted ascendancy skills in a set bucket. Their
 * ascendancy connection is independent of that set, so safely restore shared.
 * Weapon Masteries are the exception: the game assigns them per weapon set. */
export function shareAscendancyAllocation(allocation: Allocation, data: TreeData): Allocation {
  const keys = [...allocation.set1, ...allocation.set2].filter((key) =>
    data.nodes[key]?.ascendancyId && !data.weaponMasteryKeys.has(key));
  return keys.length ? addKeysToBucket(allocation, keys, 'shared') : allocation;
}

/** Structural validity shared by edits and imports. Reject exclusive special
 * nodes rather than moving them: their connecting path may exist only in a set.
 * Weapon Masteries are exempt — Manifold Master assigns them per weapon set. */
export function exclusiveAllocationError(allocation: Allocation, data: TreeData): string | null {
  for (const key of [...allocation.set1, ...allocation.set2, ...allocation.set3]) {
    if (data.weaponMasteryKeys.has(key)) continue;
    const node = data.nodes[key];
    if (node?.isKeystone || node?.isJewelSocket || node?.ascendancyId) {
      return 'Keystones, jewel sockets, and ascendancy skills must be allocated in Main.';
    }
  }
  return null;
}

/** Weapon Mastery and Weapon Set 3 rules shared by edits and imports (see
 * docs/weapon-set-support.md): Weapon Set 3 is a full weapon set that exists
 * only while Manifold Master is allocated, and each set holds at most one free
 * Weapon Mastery — Masteries never sit in Main. Edits resolve a second Mastery
 * by replacing the first in the same bucket; imports reject the conflict
 * instead. */
export function weaponMasteryAllocationError(allocation: Allocation, data: TreeData): string | null {
  if (data.weaponMasteryKeys.size === 0 && allocation.set3.size === 0) return null;
  for (const key of allocation.shared) {
    if (data.weaponMasteryKeys.has(key))
      return 'Weapon Masteries are allocated per weapon set. Switch Editing to a weapon set.';
  }
  let anyMastery = false;
  for (const set of [1, 2, 3] as const) {
    let count = 0;
    for (const key of exclusiveFor(allocation, set)) {
      if (data.weaponMasteryKeys.has(key)) count++;
    }
    if (count > 1) return 'Only one Weapon Mastery per weapon set.';
    if (count > 0) anyMastery = true;
  }
  if (!isAllocated(allocation, data.weaponMasteryAnchorKey ?? '')) {
    if (anyMastery) return 'Weapon Masteries require Manifold Master.';
    if (allocation.set3.size > 0) return 'Weapon Set 3 requires Manifold Master.';
  }
  return null;
}

/** Imports have no last-clicked option to resolve an ambiguous choice. */
export function multipleChoiceAllocationError(allocation: Allocation, data: TreeData): string | null {
  const hubs = new Set<string>();
  for (const key of allAllocated(allocation)) {
    const hub = hubOfOption(data, key);
    if (!hub) continue;
    if (!isAllocated(allocation, hub)) return 'Multiple-choice options require their skill to be allocated.';
    if (hubs.has(hub)) return 'Only one option per multiple-choice skill can be allocated.';
    hubs.add(hub);
  }
  return null;
}

/** Constraint gates and radius anchors may themselves disappear in a cascade.
 * Alternate both validations until no more nodes are removed. `variantChoices`
 * let variant-effect gates resolve against the recorded skill choices —
 * switching a hub's choice prunes the old variant's support passives here. */
export function revalidateAllocation(
  allocation: Allocation, data: TreeData, className: string | null, ascendancyId: string | null,
  variantChoices: VariantChoices = NO_CHOICES,
): Allocation {
  const keep = (bucket: ReadonlySet<string>) => [...bucket].filter((key) => {
    const node = data.nodes[key];
    return node && key !== 'root' && !node.classStartIndex?.length && !node.isAscendancyStart &&
      !node.isMastery && !node.isBlighted && !isPassivePlaceholder(node) &&
      (!node.ascendancyId || node.ascendancyId === ascendancyId);
  });
  let current = buildAllocation(keep(allocation.shared), keep(allocation.set1), keep(allocation.set2), keep(allocation.set3));
  const roots = className ? frontierKeysFor(data, className, ascendancyId) : null;
  for (;;) {
    const pruned = pruneAllocation(current, ascendancyId, data, variantChoices);
    const next = roots ? resolveCascade(data, pruned, roots, ascendancyId) : pruned;
    if (next.shared.size === current.shared.size && next.set1.size === current.set1.size &&
      next.set2.size === current.set2.size && next.set3.size === current.set3.size) {
      const settled = next.shared.size === allocation.shared.size && next.set1.size === allocation.set1.size &&
        next.set2.size === allocation.set2.size && next.set3.size === allocation.set3.size ? allocation : next;
      return dropAbsentThirdSet(settled, data);
    }
    current = next;
  }
}

/** Weapon Set 3 ceases to exist when Manifold Master is not allocated, so its
 *  branch is dropped like any orphaned allocation — including ordinary
 *  passives, which a connectivity cascade alone would keep (they hang off the
 *  main tree, not the anchor). */
function dropAbsentThirdSet(allocation: Allocation, data: TreeData): Allocation {
  if (allocation.set3.size === 0 || isAllocated(allocation, data.weaponMasteryAnchorKey ?? '')) return allocation;
  return { ...allocation, set3: new Set<string>() };
}
