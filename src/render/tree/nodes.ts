import type { TreeData, TreeNode, VariantChoices } from '../../data/types';
import { getFrame, QUEST_ATLAS_NAME } from '../atlas';
import type { AtlasBundle } from '../atlas';
import { Container, Rectangle, Graphics, Sprite } from 'pixi.js';
import { spritesForNode } from '../frameForNode';
import type { NodeState } from '../frameForNode';
import { questOptionIndex, questSpritesForNode } from '../questArt';
import { displayNode } from '../../data/classOverrides';
import type { ClusterInfo } from './geometry';
import type { MountContext } from './types';
import { attachNodeInteraction } from './nodeInteraction';
import { attributeNode, type AttributeChoices, type AttributeChoice } from '../../state/attributes';

/**
 * For each registered wrap, compute its desired visual state from the store
 * (allocated > preview > idle) and rebuild its sprite contents with the
 * appropriate atlas variant — but only when the state actually changed.
 *
 * Texture swapping (not tinting) is what gives PoE's correct look: the
 * allocated frames are pre-rendered bright gold, the can-allocate frames
 * are pre-rendered intense blue, the idle frames are dim. The change is
 * lightweight in practice — only the path nodes near the cursor flip on
 * hover, ~10-30 rebuilds at most.
 */
export function applyNodeStates(
  data: TreeData,
  atlases: AtlasBundle,
  wraps: ReadonlyMap<string, Container>,
  prevStates: Map<string, string>,
  allocated: ReadonlySet<string>,
  previewPath: readonly string[] | null,
  className: string | null,
  ascendancyId: string | null,
  choices: AttributeChoices = {},
  defaultChoice: AttributeChoice | null = null,
  variantChoices: VariantChoices = {},
): void {
  const previewSet = previewPath ? new Set(previewPath) : null;
  for (const [key, wrap] of wraps) {
    const next = computeNodeState(key, allocated, previewSet);
    const original = data.nodes[key];
    if (!original) continue;
    if (original.isQuestReward) {
      // Quest rewards draw from the app-owned quest atlas (disc under icon,
      // icon above, GoldenNumber badge on top for allocated choice hubs).
      // The class/ascendancy display swap is bypassed — the export's quest
      // override rows carry blank icons, and the badge depends on the
      // recorded choice, which only the quest path resolves.
      const optionIndex = questOptionIndex(original, variantChoices[key]);
      const visualKey = `quest:${next}:${optionIndex ?? ''}`;
      if (prevStates.get(key) === visualKey) continue;
      rebuildQuestContents(wrap, key, atlases, next, optionIndex);
      prevStates.set(key, visualKey);
      continue;
    }
    const node = attributeNode(spriteNode(data, atlases, key, className, ascendancyId, next, variantChoices),
      choices[key] ?? (next === 'preview' ? defaultChoice ?? undefined : undefined), data);
    const visualKey = `${next}:${node.icon ?? ''}`;
    if (prevStates.get(key) === visualKey) continue;
    rebuildSpriteContents(wrap, node, atlases, next);
    prevStates.set(key, visualKey);
  }
}

/** The class/ascendancy display node for `key`, falling back to the base node
 *  when the atlas packs no frame for the override icon. A couple of 1.0.0
 *  override icons exist only under a different node kind than the display rule
 *  picks; drawing the placeholder dot for them would be worse than keeping the
 *  base sprite. */
function spriteNode(
  data: TreeData,
  atlases: AtlasBundle,
  key: string,
  className: string | null,
  ascendancyId: string | null,
  state: NodeState,
  variantChoices: VariantChoices,
): TreeNode {
  const base = data.nodes[key]!;
  const displayed = displayNode(data, key, className, ascendancyId, variantChoices);
  if (!displayed || displayed === base) return base;
  const icon = spritesForNode(displayed, state).icon;
  if (!icon) return displayed;
  const atlas = atlases.atlases.get(icon.atlas);
  if (atlas && !atlas.textures.has(icon.key)) return base;
  return displayed;
}

function computeNodeState(
  key: string,
  allocated: ReadonlySet<string>,
  preview: ReadonlySet<string> | null
): NodeState {
  if (allocated.has(key)) return 'allocated';
  if (preview?.has(key)) return 'preview';
  return 'idle';
}

/** Distance from a node's centre to where its cyan search-match ring should
 *  sit. Uses the wrap's local bounds (frame + icon) and adds a fixed visible
 *  gap so the ring clears the frame ornaments. */
const SEARCH_RING_GAP = 10;

export function ringRadiusForWrap(wrap: Container): number {
  const b = wrap.getLocalBounds();
  // Half-diagonal of the bbox approximates the worst-case node radius —
  // works whether the frame is square (normal) or wider (notable/keystone).
  const halfMax = Math.max(b.width, b.height) / 2;
  return halfMax + SEARCH_RING_GAP;
}

/** Scale applied to the wrap currently under the cursor (the hover target).
 *  Subtle enough to read as "this is the click target"
 *  without making nearby nodes look misplaced. */
const HOVER_TARGET_SCALE = 1.08;

/** Toggle the 1.08× scale-up on the hovered wrap. Resets the previously
 *  hovered wrap back to 1.0 so we don't leave stale-scaled nodes behind.
 *  Returns the new "currently scaled" wrap (or null if no node is hovered).
 *  Snap (not tweened) for v1 — animating would need ticker bookkeeping. */
export function applyHoverScale(
  wraps: ReadonlyMap<string, Container>,
  prevScaled: Container | null,
  nextKey: string | null,
): Container | null {
  if (prevScaled && !prevScaled.destroyed) prevScaled.scale.set(1);
  if (!nextKey) return null;
  const wrap = wraps.get(nextKey);
  if (!wrap || wrap.destroyed) return null;
  wrap.scale.set(HOVER_TARGET_SCALE);
  return wrap;
}

function rebuildSpriteContents(
  wrap: Container,
  node: TreeNode,
  atlases: AtlasBundle,
  state: NodeState
): void {
  destroyChildren(wrap);
  const sprites = spritesForNode(node, state, frameAvailability(atlases));
  if (sprites.icon) addSprite(wrap, atlases, sprites.icon.atlas, sprites.icon.key, placeholderDot());
  if (sprites.frame) addSprite(wrap, atlases, sprites.frame.atlas, sprites.frame.key, null);
}

/** Tint applied to quest reward disc + icon while unallocated. The game ships
 *  only three near-identical bonus discs (unalloc 27 / preview 42 / alloc 49
 *  mean luminance), so allocated quest rewards read almost the same as
 *  unallocated — unlike normal frames, which jump 31 → 86. Dimming the idle
 *  art reproduces the main tree's language (idle dark, preview/allocated
 *  bright) without inventing art the game never shipped. */
const QUEST_IDLE_TINT = 0x808080;

/** Quest reward contents: bonus disc (bottom), icon above it, and the
 *  GoldenNumber choice badge on top for allocated hubs — the same z-order
 *  PoB2 uses. Missing frames drop individually (`addSprite` catches), so a
 *  partial atlas degrades to fewer sprites instead of throwing. */
function rebuildQuestContents(
  wrap: Container,
  key: string,
  atlases: AtlasBundle,
  state: NodeState,
  optionIndex: number | null
): void {
  destroyChildren(wrap);
  const sprites = questSpritesForNode(key, state, optionIndex);
  if (!sprites) return;
  // Idle art dims; preview and allocated keep the full game art. The choice
  // badge only exists in allocated state, so it is never tinted.
  const tint = state === 'idle' ? QUEST_IDLE_TINT : undefined;
  addSprite(wrap, atlases, QUEST_ATLAS_NAME, sprites.frameKey, null, tint);
  addSprite(wrap, atlases, QUEST_ATLAS_NAME, sprites.iconKey, placeholderDot(), tint);
  if (sprites.numberKey) addSprite(wrap, atlases, QUEST_ATLAS_NAME, sprites.numberKey, null);
}

/** The frame atlas's packed keys, so {@link spritesForNode} can fall back for
 *  sockets when an export drops the alternate socket artwork. Null before the
 *  frame atlas loads (boot) — the sprite layer degrades to the icon alone. */
function frameAvailability(atlases: AtlasBundle): { has(key: string): boolean } | undefined {
  const atlas = atlases.atlases.get('frame');
  return atlas ? atlas.textures : undefined;
}

export function destroyChildren(layer: Container | null): void {
  if (!layer) return;
  for (const child of [...layer.children]) child.destroy({ children: true });
  layer.removeChildren();
}

export function drawOverlayNodes(
  overlay: Container,
  atlases: AtlasBundle,
  data: TreeData,
  cluster: ClusterInfo,
  ctx: MountContext,
): void {
  for (const entry of cluster.nodes) {
    const wrap = buildNodeSprite(entry.node, atlases, entry.key);
    if (!wrap) continue;
    wrap.position.set(entry.x - cluster.cx, entry.y - cluster.cy);
    attachNodeInteraction(wrap, entry.key, data, ctx);
    ctx.nodeWraps.set(entry.key, wrap);
    ctx.ascendancyNodeKeys.add(entry.key);
    // Warband placeholders join the constraint-visibility set: they hide
    // (with their edges) once the hub's skill is chosen.
    if (entry.node.unlockConstraint || data.variantPlaceholderKeys.has(entry.key)) ctx.constrainedWraps.add(entry.key);
    overlay.addChild(wrap);
  }
}

/** Main-tree nodes only. Ascendancy nodes are drawn by {@link drawAscendancyOverlay}. */
export function drawNodes(
  parent: Container,
  atlases: AtlasBundle,
  data: TreeData,
  ctx: MountContext,
): number {
  const layer = new Container();
  parent.addChild(layer);
  let drawn = 0;
  for (const [key, node] of Object.entries(data.nodes)) {
    if (key === 'root') continue;
    if (node.x === undefined || node.y === undefined) continue;
    if (node.ascendancyId) continue; // main tree only

    const wrap = buildNodeSprite(node, atlases, key);
    if (!wrap) continue;
    wrap.position.set(node.x, node.y);
    attachNodeInteraction(wrap, key, data, ctx);
    ctx.nodeWraps.set(key, wrap);
    if (node.unlockConstraint || data.variantPlaceholderKeys.has(key)) ctx.constrainedWraps.add(key);
    layer.addChild(wrap);
    drawn++;
  }
  return drawn;
}

function buildNodeSprite(node: TreeNode, atlases: AtlasBundle, key: string): Container | null {
  const wrap = new Container();

  if (node.isQuestReward) {
    // Idle build: disc + base icon from the quest atlas. The GoldenNumber
    // badge only appears once the hub is allocated with a recorded choice —
    // `applyNodeStates` adds it on the state swap.
    const sprites = questSpritesForNode(key, 'idle', null);
    if (!sprites) return null;
    // Boot build is the idle state — dim like `rebuildQuestContents` idle.
    addSprite(wrap, atlases, QUEST_ATLAS_NAME, sprites.frameKey, null, QUEST_IDLE_TINT);
    addSprite(wrap, atlases, QUEST_ATLAS_NAME, sprites.iconKey, placeholderDot(), QUEST_IDLE_TINT);
  } else {
    // Z-order: icon (square 34×34 art) goes UNDER the frame ring so the frame
    // masks the icon's square corners. Reversed = icon corners stick out and
    // the node looks like a rectangle. Each texture already encodes design-time
    // size via its `orig` rect (atlas loader applies `meta.scale`), so no extra
    // scale is needed here.
    const sprites = spritesForNode(node, 'idle', frameAvailability(atlases));
    if (sprites.icon) addSprite(wrap, atlases, sprites.icon.atlas, sprites.icon.key, placeholderDot());
    if (sprites.frame) addSprite(wrap, atlases, sprites.frame.atlas, sprites.frame.key, null);
  }

  if (wrap.children.length === 0) return null;

  // Pin a stable hit area at idle-state size. Without this, swapping textures
  // on state change (via `wrap.removeChildren()` + re-add) briefly empties
  // the auto-computed bounds and Pixi fires pointerout → flicker loop.
  // The Allocated and CanAllocate variants are the same dimensions as the
  // Unallocated ones, so this rect stays correct across state swaps.
  const b = wrap.getLocalBounds();
  wrap.hitArea = new Rectangle(b.x, b.y, b.width, b.height);

  return wrap;
}

function addSprite(
  parent: Container,
  atlases: AtlasBundle,
  atlasName: string,
  frameKey: string,
  fallback: Graphics | null,
  tint?: number
): void {
  try {
    const tex = getFrame(atlases, atlasName, frameKey);
    fallback?.destroy();
    const s = new Sprite(tex);
    s.anchor.set(0.5);
    if (tint !== undefined) s.tint = tint;
    parent.addChild(s);
  } catch {
    if (fallback) parent.addChild(fallback);
  }
}

function placeholderDot(): Graphics {
  return new Graphics().circle(0, 0, 12).fill({ color: 0x666666 });
}
