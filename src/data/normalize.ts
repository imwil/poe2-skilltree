import { runExportDiagnostics } from './exportDiagnostics';
import type { RawTreeData, TreeData, TreeNode, Edge, UnlockConstraint, VariantChoices } from './types';

/** Shared empty default so optional choice parameters don't allocate per call. */
const NO_CHOICES: VariantChoices = Object.freeze({});

/** Some exports retain linked records for skills unavailable in that version. */
export function isPassivePlaceholder(node: TreeNode): boolean {
  return node.id === null && !node.name && !node.icon && !node.stats?.length &&
    !node.isAscendancyStart && !node.classStartIndex?.length && !node.isJewelSocket;
}

// data.json arrives with mixed-type edge endpoints ("root" string, otherwise
// numeric). The renderer + pathing code only deals in node *keys*, which are
// always strings. Stringify everything once at load.
// 1.0.0+ exports omit the top-level `edges` array; reconstruct from node `out` arrays,
// enriched with orbit data from `connections` when available.
export function normalizeTreeData(raw: RawTreeData, version: string): TreeData {
  let edges: Edge[];
  if (raw.edges) {
    edges = raw.edges.map((e) => ({
      from: String(e.from),
      to: String(e.to),
      orbit: e.orbit,
      orbitX: e.orbitX,
      orbitY: e.orbitY,
    }));
  } else {
    // Reconstruct edges from node `out` arrays (1.0.0+ format).
    // Use `connections` to enrich with orbit/position data when available.
    edges = [];
    for (const [key, node] of Object.entries(raw.nodes)) {
      if (!node.out) continue;

      // Build a map of connection data for quick lookup
      const connMap = new Map<string, { orbit?: number; orbitX?: number; orbitY?: number }>();
      if (node.connections) {
        for (const conn of node.connections) {
          connMap.set(String(conn.to), conn);
        }
      }

      for (const outKey of node.out) {
        const target = String(outKey);
        const conn = connMap.get(target);
        edges.push({
          from: key,
          to: target,
          orbit: conn?.orbit,
          orbitX: conn?.orbitX,
          orbitY: conn?.orbitY,
        });
      }
    }
  }

  // Drop the "Voices" Sinister Jewel Sockets (ids `voices_jewel_slot1..5`).
  // They're placed on the tree but graph-disconnected (no in/out/edges): in
  // game they only activate when the Voices unique jewel is socketed (it
  // "Allocates 2-4 Sinister Jewel sockets"). This planner doesn't model
  // jewels/items, so they can never be pathed to or filled — leaving them in
  // would render five unreachable sockets, pollute search ("Sinister Jewel
  // Socket"), and show empty radius rings on hover. Removing them here keeps
  // render / search / pathing / hover consistent from one place. Safe because
  // nothing connects to them (no edge references their keys).
  const nodes = Object.fromEntries(
    Object.entries(raw.nodes).filter(([, n]) => !n.id?.startsWith('voices_jewel_slot'))
  );

  // skill (numeric) → node key. The key is often the same string, but not
  // guaranteed — always look up via this map when you only have the skill id.
  const nodeBySkillId = new Map<number, string>();
  for (const [key, node] of Object.entries(nodes)) {
    if (typeof node.skill === 'number') {
      nodeBySkillId.set(node.skill, key);
    }
  }

  // class index (into raw.classes[]) → start node key.
  // The six start nodes carry `classStartIndex: [a, b]` (PoE 1 + PoE 2 share).
  const startNodeByClassIndex = new Map<number, string>();
  for (const [key, node] of Object.entries(nodes)) {
    if (node.classStartIndex) {
      for (const idx of node.classStartIndex) startNodeByClassIndex.set(idx, key);
    }
  }

  // Which ascendancyIds have at least one node in the data? Used to filter
  // empty-tree ascendancies like Witch3b (Abyssal Lich in 0.5.0).
  const ascIdsWithNodes = new Set<string>();
  for (const node of Object.values(nodes)) {
    if (node.ascendancyId) ascIdsWithNodes.add(node.ascendancyId);
  }

  // Nodes whose visibility/allocation gates on `unlockConstraint`. Oracle's
  // "The Unseen Path" (skill 5571) gates 197 main-tree nodes. Iterated whenever
  // allocation changes — keep the set hot so we don't re-scan ~5000 nodes.
  // Combination gates also unlock The Hollowkeeper, Path of the Renegade
  // and Spirit Walker's Sacred Unity.
  const constrainedNodeKeys = new Set<string>();
  for (const [key, node] of Object.entries(nodes)) {
    if (node.unlockConstraint) constrainedNodeKeys.add(key);
  }

  // Playable = classes with at least one *valid* ascendancy:
  //   - PoE 1 placeholder classes (Marauder, Duelist, Shadow, Templar) have
  //     empty `ascendancies` and are filtered out at the class level.
  //   - Unreleased/unfinished ascendancies show as `name === 'None'`
  //     (Ranger2, Druid3 in 0.5.0) — drop those.
  //   - Ascendancies with no nodes (Witch3b in 0.5.0) — drop those.
  const playableClassIndices: number[] = [];
  const playableAscendancyIds = new Set<string>();
  raw.classes.forEach((c, i) => {
    if (!c.ascendancies || c.ascendancies.length === 0) return;
    let anyValid = false;
    for (const asc of c.ascendancies) {
      if (!isValidAscendancy(asc, ascIdsWithNodes)) continue;
      playableAscendancyIds.add(asc.id);
      anyValid = true;
    }
    if (anyValid) playableClassIndices.push(i);
  });

  // Manifold Master (1.0.0 Duelist1 notable) grants an additional weapon set
  // and lets the player pick one free Weapon Mastery per set from the nodes it
  // connects out to. Keyed by table ID, like the other special cases; exports
  // without the node leave both fields empty.
  let weaponMasteryAnchorKey: string | null = null;
  const weaponMasteryKeys = new Set<string>();
  for (const [key, node] of Object.entries(nodes)) {
    if (node.id !== 'AscendancyDuelist1ThreeWeaponSetsNode_') continue;
    weaponMasteryAnchorKey = key;
    for (const outKey of node.out ?? []) {
      const target = String(outKey);
      if (nodes[target]) weaponMasteryKeys.add(target);
    }
    break;
  }

  // Variant-choice hubs (1.0.0+ `isMultipleChoiceVariant`): a notable that
  // grants a choice between several skills. Every hub offering skills opens
  // the picker and records its choice; whether its effect ids also gate
  // support nodes via `unlockConstraint` is optional — 1.0.0 has 15 hubs,
  // only "Lessons in War" (635) gates (its 3 effects gate its 12 supports),
  // the rest (Defensive Styles, Path Seeker, Bannerlord, …) just swap the
  // hub's display to the chosen skill. 0.5.x has no such hubs.
  const variantEffectHubs = new Map<number, string>();
  const variantChoiceHubs = new Set<string>();
  for (const [key, node] of Object.entries(nodes)) {
    if (!node.isMultipleChoiceVariant || !node.variantEffects?.length) continue;
    variantChoiceHubs.add(key);
    for (const effect of node.variantEffects) variantEffectHubs.set(effect.effect, key);
  }

  // Warband placeholder notables: the blank "Warband: …" dead ends hanging off
  // a choice hub's out-edges (1.0.0: four under Lessons in War, reading
  // "Select a Warband to reveal new Passive Skills"). In game they stand in
  // for the gated supports until the hub's skill is chosen, then vanish.
  // Derived structurally — out-neighbour of a choice hub, notable, no
  // outgoing edges, blank icon — so the stat wording can change without
  // breaking the derivation. Hub 635's other out-neighbour (42459, Attack
  // Speed) is a non-notable with a real icon and stays visible.
  const variantPlaceholderKeys = new Set<string>();
  for (const hub of variantChoiceHubs) {
    for (const outKey of nodes[hub]?.out ?? []) {
      const target = nodes[String(outKey)];
      if (!target || (target.out ?? []).length > 0 || !target.isNotable) continue;
      if (!target.icon?.endsWith('MasteryBlank.png')) continue;
      variantPlaceholderKeys.add(String(outKey));
    }
  }

  // Quest reward passives (1.0.1): floating nodes granted by quest flags —
  // placed on the tree but graph-disconnected (no in/out edges), allocated
  // free and only in Main. The export marks them with a `QuestFlagRewardPassive*`
  // id prefix (all 19 in 1.0.1; 7 of them are variant-choice hubs, so their
  // picker flow reuses the ascendancy hub machinery). ≤1.0.0 exports have none —
  // the empty set keeps every quest branch inert.
  const questRewardKeys = new Set<string>();
  for (const [key, node] of Object.entries(nodes)) {
    if (!node.id?.startsWith('QuestFlagRewardPassive')) continue;
    questRewardKeys.add(key);
    // Spread-copy rather than mutate: `nodes` shares references with `raw`.
    nodes[key] = { ...node, isQuestReward: true };
  }

  if (import.meta.env.DEV && import.meta.env.VITE_TREE_DIAGNOSTICS === 'true') {
    runExportDiagnostics(raw, edges, startNodeByClassIndex);
  }

  return {
    ...raw,
    version,
    nodes,
    edges,
    nodeBySkillId,
    startNodeByClassIndex,
    playableClassIndices,
    playableAscendancyIds,
    constrainedNodeKeys,
    weaponMasteryAnchorKey,
    weaponMasteryKeys,
    variantChoiceHubs,
    variantEffectHubs,
    variantPlaceholderKeys,
    questRewardKeys,
  };
}

/** Evaluate an `unlockConstraint` against the current ascendancy + allocation.
 *  Satisfied = (constraint's ascendancy, if set, matches the selected one) AND
 *  every skill in `constraint.nodes` is currently allocated.
 *
 *  Resolves skill ids → node keys via `data.nodeBySkillId`; an id with no node
 *  fails closed (constraint unsatisfiable). Variant effect ids (Lessons in
 *  War) are not nodes — they resolve to the hub offering them via
 *  `data.variantEffectHubs` and are satisfied only by that hub's recorded
 *  choice while the hub is allocated. */
export function isUnlockConstraintSatisfied(
  constraint: UnlockConstraint,
  ascendancyId: string | null,
  allocated: ReadonlySet<string>,
  data: Pick<TreeData, 'nodeBySkillId' | 'variantEffectHubs'>,
  variantChoices: VariantChoices = NO_CHOICES,
): boolean {
  if (constraint.ascendancy && constraint.ascendancy !== ascendancyId) return false;
  for (const skillId of constraint.nodes) {
    const key = data.nodeBySkillId.get(skillId);
    if (key) {
      if (!allocated.has(key)) return false;
      continue;
    }
    const hub = data.variantEffectHubs.get(skillId);
    if (!hub || !allocated.has(hub) || variantChoices[hub] !== skillId) return false;
  }
  return true;
}

/** True when any of a variant hub's offered skills gates support nodes through
 *  an `unlockConstraint` (1.0.0: only Lessons in War). The picker uses it to
 *  word its prompt — a gating hub's choice unlocks support passives (and
 *  switching prunes them), a non-gating hub's choice just swaps its display. */
export function variantHubGatesSupports(
  data: Pick<TreeData, 'nodes' | 'constrainedNodeKeys'>,
  hubKey: string,
): boolean {
  const effects = new Set((data.nodes[hubKey]?.variantEffects ?? []).map((effect) => effect.effect));
  if (effects.size === 0) return false;
  for (const key of data.constrainedNodeKeys) {
    if (data.nodes[key]?.unlockConstraint?.nodes.some((id) => effects.has(id))) return true;
  }
  return false;
}

/** Return the set of constraint-locked node keys that are currently hidden
 *  (constraint unsatisfied), plus warband placeholders whose hub is allocated
 *  and chosen. Empty when no constraints exist and nothing is chosen. */
export function computeConstraintHiddenKeys(
  data: Pick<TreeData, 'nodes' | 'nodeBySkillId' | 'constrainedNodeKeys' | 'variantEffectHubs' | 'variantChoiceHubs' | 'variantPlaceholderKeys'>,
  ascendancyId: string | null,
  allocated: ReadonlySet<string>,
  variantChoices: VariantChoices = NO_CHOICES,
): Set<string> {
  const hidden = new Set<string>();
  for (const key of data.constrainedNodeKeys) {
    const constraint = data.nodes[key]?.unlockConstraint;
    if (!constraint) continue;
    if (!isUnlockConstraintSatisfied(constraint, ascendancyId, allocated, data, variantChoices)) {
      hidden.add(key);
    }
  }
  // Warband placeholders hide exactly when the chosen skill's supports appear:
  // same trigger (hub allocated + choice recorded), so the two swap in place.
  for (const hub of data.variantChoiceHubs) {
    if (variantChoices[hub] === undefined || !allocated.has(hub)) continue;
    for (const outKey of data.nodes[hub]?.out ?? []) {
      const key = String(outKey);
      if (data.variantPlaceholderKeys.has(key)) hidden.add(key);
    }
  }
  return hidden;
}

/**
 * Drop nodes from `allocated` whose `unlockConstraint` is no longer satisfied
 * by the current `(ascendancyId, allocated)` state. Runs to a fixed point so a
 * cascade (e.g. unallocating a gate that itself enables a deeper gate) settles
 * in one call.
 *
 * In 0.5.0 every constraint references Druid Oracle's "The Unseen Path"
 * (skill 5571), so this almost always converges in one pass — but the loop
 * costs nothing and shields against future chained constraints.
 *
 * Returns the *same* set instance when nothing was pruned, so callers can
 * cheaply compare identity to decide whether to push undo history.
 */
export function pruneConstraintLocked(
  allocated: ReadonlySet<string>,
  ascendancyId: string | null,
  data: Pick<TreeData, 'nodes' | 'nodeBySkillId' | 'constrainedNodeKeys' | 'variantEffectHubs'>,
  variantChoices: VariantChoices = NO_CHOICES,
): ReadonlySet<string> {
  if (data.constrainedNodeKeys.size === 0) return allocated;
  let current = allocated;
  let next = prunePass(current, ascendancyId, data, variantChoices);
  while (next !== current) {
    current = next;
    next = prunePass(current, ascendancyId, data, variantChoices);
  }
  return current;
}

function prunePass(
  allocated: ReadonlySet<string>,
  ascendancyId: string | null,
  data: Pick<TreeData, 'nodes' | 'nodeBySkillId' | 'variantEffectHubs'>,
  variantChoices: VariantChoices = NO_CHOICES,
): ReadonlySet<string> {
  let pruned: Set<string> | null = null;
  for (const key of allocated) {
    const constraint = data.nodes[key]?.unlockConstraint;
    if (!constraint) continue;
    if (isUnlockConstraintSatisfied(constraint, ascendancyId, allocated, data, variantChoices)) continue;
    pruned ??= new Set(allocated);
    pruned.delete(key);
  }
  return pruned ?? allocated;
}

function isValidAscendancy(
  asc: { id: string; name: string | null },
  ascIdsWithNodes: ReadonlySet<string>
): boolean {
  // `name` is JSON `null` for unreleased ascendancies (Ranger2, Druid3 in 0.5.0).
  if (!asc.name) return false;
  if (!ascIdsWithNodes.has(asc.id)) return false; // no tree (Witch3b in 0.5.0)
  return true;
}

// Resolve a class name → start node key. Throws on unknown class / missing
// start node, since these are programmer errors, not user input.
export function startNodeKeyForClass(className: string, data: TreeData): string {
  const idx = data.classes.findIndex((c) => c.name === className);
  if (idx < 0) throw new Error(`Unknown class: ${className}`);
  const key = data.startNodeByClassIndex.get(idx);
  if (!key) throw new Error(`No start node for class index ${idx} (${className})`);
  return key;
}

/** Node key of the start node for the given ascendancy, or null if none
 *  matches (or no ascendancy is selected). */
export function ascendancyStartKey(data: Pick<TreeData, 'nodes'>, ascendancyId: string | null): string | null {
  if (!ascendancyId) return null;
  for (const [key, node] of Object.entries(data.nodes)) {
    if (node.isAscendancyStart && node.ascendancyId === ascendancyId) return key;
  }
  return null;
}

/** Implicit allocation roots for a build: the class start plus the selected
 *  ascendancy start (if any). These are never stored in the allocation but seed
 *  every reachability walk (see pathing.ts). */
export function frontierKeysFor(data: TreeData, className: string, ascendancyId: string | null): Set<string> {
  const frontier = new Set<string>([startNodeKeyForClass(className, data)]);
  const ascStart = ascendancyStartKey(data, ascendancyId);
  if (ascStart) frontier.add(ascStart);
  return frontier;
}
