import type { TreeData, TreeNode, VariantChoices } from '../data/types';
import { stripStatsMarkup } from './statsMarkup';
import { computeConstraintHiddenKeys } from '../data/normalize';
import { displayNode } from '../data/classOverrides';

const NO_CHOICES: VariantChoices = Object.freeze({});

/** Instilling (Delirium anointing) search keywords. Any of these queries
 *  matches every node carrying an instilling recipe — the set the game's own
 *  `CanInstill` tree search highlights (notables instillable onto amulets,
 *  plus the instilling-only anoints, which also carry recipes). `caninstill`
 *  mirrors the in-game search token. */
const INSTILL_KEYWORDS = ['instill', 'instilling', 'anoint', 'delirium', 'caninstill'];

/** Anoint-only keyword: matches only the instilling-only (`isBlighted`) nodes
 *  that instilling is the sole way to obtain. Provisional name — the user may
 *  add more keywords to this category. */
const ANOINT_ONLY_KEYWORDS = ['anointonly'];

/**
 * Search index for a single loaded tree.
 *
 * Each entry is `{ key, haystack }` where `haystack` is the node's name +
 * stripped stats text, lowercased and stripped of combining marks (so an
 * `e`-acute matches `e`). The plain matcher is `haystack.includes(query)`
 * which is sub-ms over ~1500 entries; we don't need a trigram index yet.
 *
 * NOT indexed:
 *   - `flavourText`, `reminderText`, `masteryEffects[].reminderText` (lore/help)
 *   - Mastery nodes themselves (hidden — PoE 1 leftover, see memory)
 *   - Ascendancy nodes belonging to non-playable ascendancies (filtered from render)
 *   - Nodes without world positions (no place to highlight or frame on)
 *
 * The `[Tag|Display]` markup is stripped so typing either the glossary tag
 * (e.g. "CriticalDamageBonus") or the display ("Critical Damage Bonus") works.
 *
 * Instilling keyword aliases extend the haystack: any keyword in
 * `INSTILL_KEYWORDS` matches every recipe-bearing node, and `anointonly`
 * matches only the instilling-only (`isBlighted`) nodes.
 */
export interface SearchEntry {
  key: string;
  haystack: string;
}

export function buildSearchIndex(data: TreeData, resolve?: (key: string, node: TreeNode) => TreeNode): SearchEntry[] {
  const out: SearchEntry[] = [];
  for (const [key, raw] of Object.entries(data.nodes)) {
    if (key === 'root') continue;
    if (raw.isMastery) continue;
    if (raw.x === undefined || raw.y === undefined) continue;
    if (raw.ascendancyId && !data.playableAscendancyIds.has(raw.ascendancyId)) continue;

    // Shared-start classes swap a few nodes one-for-one; index the display
    // node so searching a class's own wording finds its node.
    const node = resolve?.(key, raw) ?? raw;
    const name = node.name ?? '';
    const stats = (node.stats ?? []).map(stripStatsMarkup).join(' ');
    const haystack = normalizeForSearch(`${name} ${stats}`);
    if (haystack.trim().length === 0) continue;
    // Instilling keyword aliases so mechanic vocabulary finds the nodes:
    // recipe-bearing nodes match any instilling keyword; instilling-only
    // nodes additionally match the anoint-only keyword.
    let indexed = haystack;
    if (node.recipe?.length) indexed += ' ' + INSTILL_KEYWORDS.join(' ');
    if (node.isBlighted) indexed += ' ' + ANOINT_ONLY_KEYWORDS.join(' ');
    out.push({ key, haystack: indexed });
  }
  return out;
}

const indices = new WeakMap<TreeData, Map<string, SearchEntry[]>>();

export function visibleSearchMatches(
  query: string, data: TreeData, className: string | null, ascendancyId: string | null, allocated: ReadonlySet<string>,
  variantChoices: VariantChoices = NO_CHOICES,
) {
  const context = `${className ?? ''}|${ascendancyId ?? ''}`;
  let perData = indices.get(data);
  if (!perData) {
    perData = new Map();
    indices.set(data, perData);
  }
  let index = perData.get(context);
  if (!index) {
    index = buildSearchIndex(data, (key, node) => displayNode(data, key, className, ascendancyId) ?? node);
    perData.set(context, index);
  }
  return filterConstraintHidden(findMatches(query, index), data, ascendancyId, allocated, variantChoices);
}

/** Case- and accent-insensitive normalisation. NFD decomposes a base
 *  letter + diacritic, then `[̀-ͯ]` strips the combining marks. */
export function normalizeForSearch(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Substring match over the precomputed haystack. Returns the matched node
 *  keys in index order — stable across re-runs with the same data + query. */
export function findMatches(query: string, index: readonly SearchEntry[]): string[] {
  const q = normalizeForSearch(query.trim());
  if (q.length === 0) return [];
  const matches: string[] = [];
  for (const entry of index) {
    if (entry.haystack.includes(q)) matches.push(entry.key);
  }
  return matches;
}

/** Drop matches from unselected ascendancies or with unsatisfied constraints — those
 *  nodes are invisible in the canvas, so highlighting them with cyan rings
 *  would point at empty space. Allocating "The Unseen Path" makes the gated
 *  matches reappear on the next keystroke / allocation change. Variant effect
 *  gates (Lessons in War) resolve against the recorded skill choices. */
export function filterConstraintHidden(
  matches: readonly string[],
  data: TreeData,
  ascendancyId: string | null,
  allocated: ReadonlySet<string>,
  variantChoices: VariantChoices = NO_CHOICES,
): string[] {
  const hidden = computeConstraintHiddenKeys(data, ascendancyId, allocated, variantChoices);
  return matches.filter((key) => !hidden.has(key) &&
    (!data.nodes[key]?.ascendancyId || data.nodes[key]!.ascendancyId === ascendancyId));
}
