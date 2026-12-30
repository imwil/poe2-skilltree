import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { addClassDependentLayers } from '../src/render/tree/mount';
import type { MountContext } from '../src/render/tree/types';

/** Minimal context — the helper only touches the three layer slots. */
function makeCtx(): MountContext {
  return {
    backdropLayer: null,
    mainCircleLayer: null,
    ascendancyLayer: null,
  } as unknown as MountContext;
}

describe('scene z-order', () => {
  it('attaches the backdrop disc and central frame below subsequently added tree layers', () => {
    const world = new Container();
    const ctx = makeCtx();

    addClassDependentLayers(world, ctx);

    // Simulate the rest of mount(): masteries / edges / nodes attach after the
    // helper, so both decorative layers must sit under them — PoB2's draw
    // order (BGTree first, passive nodes on top). Regression: a frame above
    // the nodes occludes ~60% of every quest-reward node disc with the PoB2
    // ring art, whose band is radially wider than the export's.
    const treeLayer = new Container();
    world.addChild(treeLayer);

    const backdrop = ctx.backdropLayer as Container;
    const frame = ctx.mainCircleLayer as Container;
    expect(world.children).toContain(backdrop);
    expect(world.children).toContain(frame);
    expect(world.children.indexOf(backdrop)).toBeLessThan(world.children.indexOf(treeLayer));
    expect(world.children.indexOf(frame)).toBeLessThan(world.children.indexOf(treeLayer));
    // Backdrop disc under the frame so the ring ornaments wrap the disc edge.
    expect(world.children.indexOf(backdrop)).toBeLessThan(world.children.indexOf(frame));
    // Dedicated empty containers: swapContext clears contents, never re-attaches.
    expect(backdrop.children).toHaveLength(0);
    expect(frame.children).toHaveLength(0);
  });
});