import type { Allocation } from './allocation';
import type { AttributeChoices } from './attributes';
import type { VariantChoices } from '../data/types';

export interface BuildEdit {
  allocation: Allocation;
  attributeChoices: AttributeChoices;
  /** Recorded variant skill choices — restored together with the allocation
   *  so undo/redo keep hub choices and their support passives in sync. */
  variantChoices: VariantChoices;
}
const UNDO_LIMIT = 50;

/** Keep immutable build edits only, never the entire Zustand state. */
export function pushHistory(past: BuildEdit[], current: BuildEdit): BuildEdit[] {
  const next = [...past, {
    allocation: current.allocation,
    attributeChoices: current.attributeChoices,
    variantChoices: current.variantChoices,
  }];
  if (next.length > UNDO_LIMIT) next.shift();
  return next;
}
