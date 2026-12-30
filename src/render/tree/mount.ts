import type { TreeData, VariantChoices } from '../../data/types';
import type { AtlasBundle } from '../atlas';
import type { MountContext } from './types';
import { createPixiApp, createViewport, computeFitScale, configureViewport, setInitialCamera, attachResizeObserver } from './viewport';
import { computeWorldBounds, computeMainTreeBounds } from './geometry';
import { Container, Graphics } from 'pixi.js';
import { attachTouchTargets } from './touchTargets';
import { attachCanvasInputGuard } from './canvasInputGuard';
import { drawRemovalPreview, removalPreviewKeys } from './removalPreview';
import { drawBackground } from './decorations';
import { drawMasteries } from '../drawMasteries';
import { drawEdges } from './edges';
import { drawNodes, applyNodeStates, applyHoverScale } from './nodes';
import { refreshSearchRingUniforms, applySearchHighlight, createSearchMatchLayer, updateSearchHighlightPulse } from './searchHighlight';
import { allAllocated } from '../../state/allocation';
import type { Allocation } from '../../state/allocation';
import { refreshConstraintState, applyConstraintVisibility } from './constraintState';
import { applyUnlockHighlight, applyJewelOverlay } from './radiusOverlays';
import { swapContext } from './classContext';
import { useStore } from '../../state/store';
import { handleSearchCameraTransition } from './searchCamera';
import { attachGestureSuppression } from './nodeInteraction';
import { subscribeSceneState } from './storeSubscription';
import { startRenderLoop } from './renderLoop';

export async function mount(
  host: HTMLDivElement,
  data: TreeData,
  atlases: AtlasBundle,
  propsRef: { readonly current: { className: string; ascendancyId: string | null } },
  ctx: MountContext,
  savedCamera: { x: number; y: number; scale: number } | null,
): Promise<void> {
  const app = await createPixiApp(host);
  if (ctx.cancelled) { app.destroy(true, { children: true }); return; }
  ctx.app = app;
  host.appendChild(app.canvas);
  ctx.removeCanvasInputGuard = attachCanvasInputGuard(app.canvas, app.renderer.events.rootBoundary);

  const world = computeWorldBounds(data);

  const viewport = createViewport(app, world);
  ctx.viewport = viewport;

  // pixi-viewport expects world coords starting at (0, 0). The export's
  // coordinate space is centred on the tree (min ≈ -22k, max ≈ +22k), so we
  // wrap everything in a Container offset by (-minX, -minY) and render in
  // the original world coordinates.
  const worldContainer = new Container();
  worldContainer.position.set(-world.minX, -world.minY);
  viewport.addChild(worldContainer);

  // Z-order (back → front):
  //   tile background  →  ascendancy backdrop disc  →  main circle frame  →
  //   masteries  →  main-tree edges  →  main-tree nodes  →
  //   ascendancy edges + nodes (overlay)  →  jewel overlay  →  search rings
  // The class/ascendancy-dependent layers (backdrop, main circle, ascendancy
  // overlay) live in dedicated empty containers so swapContext can clear and
  // re-populate them without rebuilding the rest of the scene.
  drawBackground(worldContainer, atlases, world);

  // Attached before the tree is drawn so the central frame renders under the
  // nodes — PoB2's draw order (BGTree first, passive nodes on top).
  addClassDependentLayers(worldContainer, ctx);

  ctx.redrawMasteries = drawMasteries(worldContainer, atlases, data);
  ctx.redrawMainEdges = drawEdges(worldContainer, data, ctx);
  const drawn = drawNodes(worldContainer, atlases, data, ctx);

  // Ascendancy edges + nodes overlay — attached after the main-tree layers so
  // it paints on top of them. Populated by swapContext.
  const ascendancyLayer = new Container();
  worldContainer.addChild(ascendancyLayer);
  ctx.ascendancyLayer = ascendancyLayer;

  // Unlock-highlight overlay — violet rings around the active gate and the
  // nodes it unlocks. Sits above the ascendancy overlay so the gate (an
  // ascendancy notable) is highlighted too, and below jewel/search so those
  // transient overlays paint on top.
  const unlockHighlightLayer = new Container();
  unlockHighlightLayer.eventMode = 'none';
  worldContainer.addChild(unlockHighlightLayer);
  ctx.unlockHighlightLayer = unlockHighlightLayer;

  // Jewel-radius overlay sits below the search-match layer but above nodes.
  // Redrawn whenever the hovered node changes (transient; cleared on hover-out).
  const jewelOverlay = new Container();
  jewelOverlay.eventMode = 'none'; // pure decoration
  worldContainer.addChild(jewelOverlay);
  ctx.jewelOverlay = jewelOverlay;

  // Search-match overlay sits on top of everything: cyan rings around matched
  // nodes, pulsed via the ticker. Built per match-set change in
  // {@link applySearchHighlight}.
  const searchMatchLayer = createSearchMatchLayer();
  worldContainer.addChild(searchMatchLayer);
  ctx.searchMatchLayer = searchMatchLayer;
  ctx.worldContainer = worldContainer;
  const removalLayer = new Graphics();
  removalLayer.eventMode = 'none';
  worldContainer.addChild(removalLayer);
  ctx.fitScale = computeFitScale(app, world);

  let searchPulsing = false;
  let lastRingScale = viewport.scale.x;
  let lastRemovalScale = viewport.scale.x;
  let removalKeys: readonly string[] = [];
  const tickerCb = () => {
    searchPulsing = updateSearchHighlightPulse(searchMatchLayer, ctx.reduceMotion);
    const scale = viewport.scale.x;
    if (scale !== lastRemovalScale) {
      lastRemovalScale = scale;
      if (removalKeys.length) drawRemovalPreview(removalLayer, removalKeys, ctx, worldContainer);
    }
    if (!searchMatchLayer.children[0]?.visible) return;
    // Keep the ring stroke a constant *screen* width across zoom. Doing this
    // in the ticker covers every path that can change scale (wheel/pinch,
    // search framing animation, initial fit, resize) without per-event hooks.
    if (scale !== lastRingScale) {
      refreshSearchRingUniforms(searchMatchLayer, scale);
      lastRingScale = scale;
    }
  };
  app.ticker.add(tickerCb);
  ctx.removeTickerCallback = () => { app.ticker.remove(tickerCb); };

  // Repaint nodes (texture swap) and edges (five state-coloured stroke layers)
  // whenever allocation or preview changes. Subscribe AFTER the draws so
  // every wrap and edge layer is registered. The subscription unsubs in the
  // useEffect cleanup via `ctx.unsubscribeStore`.
  let pathingAllocation: Allocation | null = null;
  let pathingChoices: VariantChoices | null = null;
  const applyAll = (allocation: Allocation, previewPath: readonly string[] | null) => {
    // Pathing and constraint sets depend on the allocation AND the recorded
    // skill choices (variant-effect gates), not on which node is currently
    // previewed. Keep preview-only paints from rebuilding them.
    const choices = useStore.getState().variantChoices;
    if (pathingAllocation !== allocation || pathingChoices !== choices) {
      refreshConstraintState(ctx, data, allocation, choices);
      pathingAllocation = allocation;
      pathingChoices = choices;
    }
    // Both weapon-set trees are always shown: every allocated node paints as
    // allocated, and the edges carry the set colour (gold/green/red).
    const all = ctx.pathing?.allAllocated ?? allAllocated(allocation);
    const state = useStore.getState();
    applyNodeStates(data, atlases, ctx.nodeWraps, ctx.nodeStates, all, previewPath, state.className, state.ascendancyId, state.attributeChoices, state.defaultAttribute, choices);
    applyConstraintVisibility(ctx);
    ctx.redrawMainEdges?.(allocation, previewPath);
    ctx.redrawOverlayEdges?.(allocation, previewPath);
    ctx.redrawMasteries?.(all);
    applyUnlockHighlight(ctx, data, all, choices);
  };
  ctx.applyAll = applyAll;
  ctx.swapContext = (nextClassName, nextAscendancyId) => {
    swapContext(ctx, data, atlases, nextClassName, nextAscendancyId);
  };

  // Initial paint: derive pathing + populate class/ascendancy-dependent
  // layers via the same path that future swaps will take. Read the latest
  // props from the ref — they may have changed while createPixiApp was in
  // flight (the second effect skipped any swaps because swapContext was
  // still null at that point).
  ctx.swapContext(propsRef.current.className, propsRef.current.ascendancyId);

  // Initial search highlight + camera framing (handles restoring an in-flight
  // search state on remount — e.g. localStorage carried a search query forward).
  applySearchHighlight(
    useStore.getState().searchMatches,
    useStore.getState().searchCursor,
    ctx.nodeWraps,
    searchMatchLayer,
    worldContainer,
    viewport.scale.x,
  );

  // Initial jewel overlay (nothing hovered yet — clears the layer).
  applyJewelOverlay(useStore.getState().hovered, data, ctx.nodeWraps, jewelOverlay, worldContainer, ctx.pathing);

  ctx.unsubscribeStore = subscribeSceneState((s, prev) => {
    if (s.pendingRemoval !== prev.pendingRemoval || s.attributeRemovalPreview !== prev.attributeRemovalPreview ||
      s.allocation !== prev.allocation || s.allocationMode !== prev.allocationMode ||
      s.hovered?.nodeKey !== prev.hovered?.nodeKey || s.hovered?.inputType !== prev.hovered?.inputType) {
      removalKeys = removalPreviewKeys(s, data);
      drawRemovalPreview(removalLayer, removalKeys, ctx, worldContainer);
    }
    const allocationChanged = s.allocation !== prev.allocation;
    const choicesChanged = s.variantChoices !== prev.variantChoices;
    const modeChanged = s.allocationMode !== prev.allocationMode;
    if (allocationChanged || modeChanged || s.previewPath === null) ctx.activationPreview = null;
    if (allocationChanged || modeChanged) ctx.hoverPreviewDependencies = null;
    if ((allocationChanged || choicesChanged) &&
      (pathingAllocation !== s.allocation || pathingChoices !== s.variantChoices)) {
      refreshConstraintState(ctx, data, s.allocation, s.variantChoices);
      pathingAllocation = s.allocation;
      pathingChoices = s.variantChoices;
    }

    if (allocationChanged || choicesChanged || s.previewPath !== prev.previewPath ||
      s.attributeChoices !== prev.attributeChoices || s.defaultAttribute !== prev.defaultAttribute) {
      applyAll(s.allocation, s.previewPath);
    }
    if (s.searchMatches !== prev.searchMatches || s.searchCursor !== prev.searchCursor) {
      applySearchHighlight(s.searchMatches, s.searchCursor, ctx.nodeWraps, searchMatchLayer, worldContainer, viewport.scale.x);
    }
    // Redraw the radius overlay when either the hovered node OR the Entwined-
    // active flag flips. The pathing context is already refreshed by applyAll
    // above, so `ctx.pathing.entwinedActive` is current.
    if (s.hovered?.nodeKey !== prev.hovered?.nodeKey || allocationChanged || choicesChanged) {
      applyJewelOverlay(s.hovered, data, ctx.nodeWraps, jewelOverlay, worldContainer, ctx.pathing);
    }
    if (s.hovered?.nodeKey !== prev.hovered?.nodeKey) {
      ctx.hoverScaledWrap = applyHoverScale(ctx.nodeWraps, ctx.hoverScaledWrap, s.hovered?.nodeKey ?? null);
    }
    handleSearchCameraTransition(viewport, world, ctx.fitScale, ctx.nodeWraps, worldContainer, ctx.reduceMotion, prev, s);
    // Tooltip coordinates and unrelated toolbar state do not change the canvas.
    if (allocationChanged || choicesChanged || modeChanged || s.previewPath !== prev.previewPath ||
      s.attributeChoices !== prev.attributeChoices || s.defaultAttribute !== prev.defaultAttribute ||
      s.pendingRemoval !== prev.pendingRemoval || s.attributeRemovalPreview !== prev.attributeRemovalPreview ||
      s.hovered?.nodeKey !== prev.hovered?.nodeKey || s.hovered?.inputType !== prev.hovered?.inputType ||
      s.searchQuery !== prev.searchQuery || s.searchMatches !== prev.searchMatches || s.searchCursor !== prev.searchCursor) {
      ctx.requestRender?.();
    }
  });
  console.log(`[TreeCanvas] drew ${drawn} main-tree nodes, ${data.edges.length} edges; initial ascendancy=${propsRef.current.ascendancyId ?? '(none)'}`);

  configureViewport(viewport, app, world, ctx.reduceMotion);
  attachGestureSuppression(viewport, ctx);
  ctx.removeTouchTargets = attachTouchTargets(app.canvas, ctx);
  const mainTree = computeMainTreeBounds(data);
  setInitialCamera(viewport, app, world, mainTree, null);
  ctx.edgeReferenceScale = viewport.scale.x;
  if (savedCamera) setInitialCamera(viewport, app, world, mainTree, savedCamera);
  ctx.observer = attachResizeObserver(host, app, viewport, world, ctx);
  const loop = startRenderLoop(app, viewport, () => searchPulsing);
  ctx.requestRender = loop.requestRender;
  ctx.removeRenderLoop = loop.destroy;
}

/**
 * Creates and attaches the class-dependent decorative layers — the backdrop
 * disc and the central circle frame — into dedicated empty containers so
 * {@link swapContext} can clear and re-populate them without rebuilding the
 * scene. Attached *before* the tree layers (masteries/edges/nodes) so the
 * frame renders under the nodes: PoB2's draw order (BGTree first, passive
 * nodes on top). That keeps quest-reward nodes and their choice badges fully
 * visible over the frame's ornamental band, and lets the class-start discs
 * sit on top of the ring ornaments — the same composition PoB2 shows.
 */
export function addClassDependentLayers(worldContainer: Container, ctx: MountContext): void {
  const backdropLayer = new Container();
  worldContainer.addChild(backdropLayer);
  ctx.backdropLayer = backdropLayer;

  const mainCircleLayer = new Container();
  worldContainer.addChild(mainCircleLayer);
  ctx.mainCircleLayer = mainCircleLayer;
}
