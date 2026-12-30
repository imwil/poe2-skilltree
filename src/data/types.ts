// Shape of `data.json` as found in `poe2-skilltree-export-*/data.json`.
// Defined permissively for fields we don't use yet;
// strictly for fields the app relies on.

export interface AscendancyFlavourRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Ascendancy {
  id: string;
  /** Can be JSON `null` in the export for unreleased / placeholder
   *  ascendancies (e.g. Ranger2 and Druid3 in 0.5.0). Filtered out at
   *  normalize time — see {@link TreeData.playableAscendancyIds}. */
  name: string | null;
  image: string;
  offsetX: number;
  offsetY: number;
  /** Base node key → `skillOverrides` id. Nodes whose display swaps for this
   *  ascendancy (e.g. Abyssal Lich replacing a few Lich nodes); resolved by
   *  `displayNode` in src/data/classOverrides.ts. */
  overridePairs?: Record<string, number> | unknown[];
  flavourText?: string;
  flavourTextColour?: string;
  flavourTextSize?: number;
  flavourTextRect?: AscendancyFlavourRect;
}

export interface ClassEntry {
  name: string;
  base_str: number;
  base_dex: number;
  base_int: number;
  image: string;
  image_offset_x: number;
  image_offset_y: number;
  ascendancies: Ascendancy[];
  overridePairs?: Record<string, number> | unknown[];
}

export interface Group {
  x: number;
  y: number;
  orbits: number[];
  nodes: string[];
}

export interface MasteryEffect {
  effect: number;
  stats: string[];
  reminderText?: string[];
}

export interface UnlockConstraint {
  nodes: number[];
  ascendancy?: string;
}

/** One skill offered by a variant-choice hub (1.0.0+ `variantEffects`).
 *  Two shapes: grant-style rows embed `grantedSkill` (Lessons in War,
 *  Bannerlord, …) whose `typeLine` carries the display name — the export's
 *  `name` is empty and its icon a blank gem; stat-only rows (Defensive
 *  Styles, Path Seeker, …) carry `stats` instead and take their display
 *  name from the `skillOverrides` row keyed by the effect id. */
export interface VariantEffect {
  effect: number;
  grantedSkill?: {
    name?: string;
    typeLine?: string;
    icon?: string;
    /** The export embeds the full granted-skill record; only the fields
     *  above are modelled, the rest passes through untouched. */
    [key: string]: unknown;
  };
  /** The option's stat lines (stat-only rows). */
  stats?: string[];
}

/** Per-hub recorded skill choices: hub node key → variant effect id.
 *  Only hubs in `TreeData.variantChoiceHubs` take a choice; persisted in
 *  snapshots and share hashes — see docs/passive-tree-effects.md. */
export type VariantChoices = Readonly<Record<string, number>>;

// One entry in the top-level `nodes` map. The synthetic "root" node only has
// `group/orbit/orbitIndex/out/in/edges` — every other field is optional from
// its perspective. We keep them all optional to avoid runtime narrowing pain.
export interface TreeNode {
  id?: string | null;
  skill?: number;
  name?: string;
  icon?: string;
  stats?: string[];
  ascendancyId?: string;
  isAscendancyStart?: boolean;
  isKeystone?: boolean;
  isNotable?: boolean;
  isMastery?: boolean;
  isJewelSocket?: boolean;
  isGenericAttribute?: boolean;
  /** Allocatable without spending a point (e.g. Sanguimancy / Smith's Masterwork). */
  isFree?: boolean;
  /** Instilling-only skills are inspectable but cannot be allocated with points. */
  isBlighted?: boolean;
  /** Liquid Emotion IDs in instilling order, supplied by the selected export. */
  recipe?: string[];
  grantedPassivePoints?: number;
  weaponPassivePointsGranted?: number;
  /** Multiple-choice hub: a stat-less ascendancy notable whose options are
   *  mutually-exclusive. The hub itself doesn't cost a point; the chosen
   *  option does. 5 such hubs in 0.5.0 — Path Seeker, Projectile Proximity
   *  Specialisation, Lucid Dreaming, Brew Concoction, Implanted Gems. */
  isMultipleChoice?: boolean;
  /** Option of a multiple-choice hub. Source of truth for the "pick one"
   *  rule — the option may or may not have additional graph connections
   *  (Path Seeker's Path of the Warrior/Sorceress connect onward to other
   *  tree regions; Brew Concoction's elemental options are dead-ends),
   *  so the flag is set explicitly in the data rather than inferred. */
  isMultipleChoiceOption?: boolean;
  /** Variant-choice hub (1.0.0+): an ascendancy notable granting a choice
   *  between several skills. Every hub offering skills opens the picker and
   *  records its choice in the store (`variantChoices`); whether its
   *  `variantEffects[].effect` ids also gate support nodes through
   *  `unlockConstraint` is optional — 1.0.0 has 15 hubs, only Lessons in
   *  War gates. See `TreeData.variantChoiceHubs`. */
  isMultipleChoiceVariant?: boolean;
  /** The skills a variant hub offers, in export order. */
  variantEffects?: VariantEffect[];
  /** Quest reward passive (1.0.1): a floating node granted by a quest flag —
   *  graph-disconnected, allocated free and only in Main. Seven of them are
   *  variant-choice hubs. Derived from the `QuestFlagRewardPassive*` id prefix
   *  in normalization; see `TreeData.questRewardKeys`. */
  isQuestReward?: boolean;
  group: number;
  orbit: number;
  orbitIndex: number;
  x?: number;
  y?: number;
  in: string[];
  out: string[];
  /** Optional in 1.0.0+ exports; the node's outgoing edge indices. */
  edges?: number[];
  /** 1.0.0+ format: per-node connection data replacing the top-level edges array. */
  connections?: Array<{ to: string | number; orbit?: number; orbitX?: number; orbitY?: number }>;
  reminderText?: string[];
  flavourText?: string[];
  masteryEffects?: MasteryEffect[];
  activeEffectImage?: string;
  unlockConstraint?: UnlockConstraint;
  keystonesInRadius?: number[];
  classStartIndex?: number[];
  /** ~12 nodes carry this flag (Internal Layer, Dedication to Kitava, etc.).
   *  Skip drawing edges that touch them — they're special "tribute" / cluster
   *  jewel nodes that PoE renders without connection lines. */
  hideConnection?: boolean;
}

// A raw edge as it appears in data.json — `from`/`to` may be strings ("root")
// or numbers (skill ids). The normalizer rewrites both to strings.
export interface RawEdge {
  from: string | number;
  to: string | number;
  orbit?: number;
  orbitX?: number;
  orbitY?: number;
}

export interface Edge {
  from: string;
  to: string;
  orbit?: number;
  orbitX?: number;
  orbitY?: number;
}

export interface SkillOverride {
  id?: string;
  name: string;
  icon: string;
  stats: string[];
  /** Lore lines shown with the override's display (1.0.0 variant-choice rows
   *  carry the warband flavour; class pairs don't). */
  flavourText?: string[];
  /** Node kind of the override row when the export carries it. Canvas icon
   *  frames are keyed by kind, so `displayNode` in src/data/classOverrides.ts
   *  prefers these over the base node's flags. */
  isNotable?: boolean;
  isKeystone?: boolean;
  grantedStrength?: number;
  grantedDexterity?: number;
  grantedIntelligence?: number;
}

export interface RawTreeData {
  tree: string;
  classes: ClassEntry[];
  groups: Record<string, Group>;
  nodes: Record<string, TreeNode>;
  /** Optional in 1.0.0+ exports; reconstructed from node `out` arrays when absent. */
  edges?: RawEdge[];
  skillOverrides?: Record<string, SkillOverride>;
  jewelSlots: number[];
  min_x: number;
  min_y: number;
  max_x: number;
  max_y: number;
}

// Post-normalization. Same data + derived lookups, edges with string endpoints,
// playable-classes filter, and a few O(1) helpers attached.
export interface TreeData extends Omit<RawTreeData, 'edges'> {
  /** Version folder the export was loaded from (e.g. `"1.0.1"`). Not a field of
   *  data.json — the loader supplies it so version-dependent rules (radii) can
   *  key off it. See src/data/radii.ts. */
  version: string;
  edges: Edge[];
  // Reverse lookups
  nodeBySkillId: Map<number, string>;          // skill (number) → node key
  startNodeByClassIndex: Map<number, string>;  // classes[i] → start node key
  playableClassIndices: number[];              // classes with ascendancies.length > 0
  /** Set of ascendancy IDs (e.g. "Witch1") that belong to a playable class. Used to
   *  filter PoE 1 placeholder ascendancy nodes (Templar1, Marauder1…) whose parent
   *  class is hidden but whose nodes still exist in the data. */
  playableAscendancyIds: Set<string>;
  /** Keys of nodes with allocation/visibility prerequisites. In bundled exports
   *  197 main-tree nodes gate on Oracle's "The Unseen Path" (skill 5571);
   *  other gates require combinations of allocated passives.
   *  Iterated on every allocation change to recompute hidden/blocked sets. */
  constrainedNodeKeys: Set<string>;
  /** Key of the notable granting an additional weapon set plus one free
   *  Weapon Mastery per set (1.0.0 Duelist1 "Manifold Master"), or null in
   *  exports without such a node. */
  weaponMasteryAnchorKey: string | null;
  /** Keys of the free Weapon Mastery nodes connected to
   *  {@link weaponMasteryAnchorKey}. At most one per weapon set, and never in
   *  Main — see docs/weapon-set-support.md. */
  weaponMasteryKeys: Set<string>;
  /** Variant-choice hubs — every `isMultipleChoiceVariant` node offering at
    *  least one skill opens the skill picker. 1.0.0: 15 hubs (Lessons in War,
    *  Defensive Styles, Path Seeker, …); only Lessons in War's effects also
    *  gate support nodes. Empty in 0.5.x. */
  variantChoiceHubs: ReadonlySet<string>;
  /** Variant effect id → the hub offering it. Constraint gates reference the
    *  effect id (not a node key); satisfaction is that hub's recorded choice. */
  variantEffectHubs: ReadonlyMap<number, string>;
  /** Keys of the blank "Warband:" placeholder notables hanging off a choice
   *  hub's out-edges (1.0.0: four under Lessons in War). They stand in for
   *  the gated supports and hide — with their edges, search hits and
   *  pathing — once the hub is allocated and its choice recorded. Derived
   *  structurally in normalization, so stat wording can change safely. */
  variantPlaceholderKeys: ReadonlySet<string>;
  /** Keys of the quest reward passives (1.0.1): floating, graph-disconnected
   *  nodes granted by completing quests. Allocated free and only in Main;
   *  the connectivity cascade treats each as its own walk root so they are
   *  never pruned. Seven are variant-choice hubs. Empty in ≤1.0.0. */
  questRewardKeys: ReadonlySet<string>;
}
