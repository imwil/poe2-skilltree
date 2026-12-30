import type { TreeNode } from '../data/types';
import type { NodeState } from './frameForNode';
import { QUEST_NODE_ART } from './questArtData';

/** Sprite frame keys for one quest reward node in one visual state. All keys
 *  belong to the app-owned quest atlas (`QUEST_ATLAS_NAME`). */
export interface QuestSprites {
  /** Icon frame — the node's base art, or the recorded option's art when an
   *  allocated choice hub swaps icons (three of the seven hubs do). */
  iconKey: string;
  /** Bonus disc overlay drawn under the icon. */
  frameKey: string;
  /** GoldenNumber choice badge drawn on top — allocated variant hubs with a
   *  recorded choice only (PoB2 draws it there, 1-based over the option
   *  index). Null for plain rewards, idle/preview, or a missing choice. */
  numberKey: string | null;
}

/** Index of the hub's recorded choice within `variantEffects`, or null when
 *  the node offers no options or no valid choice is recorded. The picker
 *  intercepts every hub commit, so an allocated hub always has one; null is
 *  the defensive fallback (base icon + disc, no badge). */
export function questOptionIndex(node: TreeNode, choice: number | undefined): number | null {
  const effects = node.variantEffects;
  if (!effects || effects.length === 0 || choice === undefined) return null;
  const index = effects.findIndex((effect) => effect.effect === choice);
  return index >= 0 ? index : null;
}

/** Frame keys for a quest reward node in `state`, or null when the generated
 *  art map has no entry for `key` (export drift — `scripts/gen-quest-art.mjs`
 *  validation should catch that before it ships; rendering degrades to no
 *  sprite instead of throwing). */
export function questSpritesForNode(
  key: string,
  state: NodeState,
  optionIndex: number | null,
): QuestSprites | null {
  const art = QUEST_NODE_ART[key];
  if (!art) return null;
  const iconKey = state === 'allocated' && optionIndex !== null && art.optionIcons[optionIndex]
    ? art.optionIcons[optionIndex]
    : art.icon;
  // Only three badge glyphs are packed; a wider hub degrades to no badge.
  const numberKey = state === 'allocated' && optionIndex !== null && optionIndex < 3
    ? `number:GoldenNumber${optionIndex + 1}`
    : null;
  return { iconKey, frameKey: art.frames[state], numberKey };
}