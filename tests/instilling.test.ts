import { readFileSync } from 'node:fs';
import { Container, EventBoundary, FederatedPointerEvent } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIQUID_EMOTIONS } from '../src/data/liquidEmotions';
import { normalizeTreeData } from '../src/data/normalize';
import type { RawTreeData } from '../src/data/types';
import { VERSIONS } from '../src/data/versions';
import { proposeNodeEdit } from '../src/interaction/nodeActions';
import { buildSearchIndex, findMatches } from '../src/interaction/search';
import { attachNodeInteraction, computePreviewPathForNode } from '../src/render/tree/nodeInteraction';
import { buildPathingContext } from '../src/interaction/pathingContext';
import { applyJewelOverlay } from '../src/render/tree/radiusOverlays';
import type { MountContext } from '../src/render/tree/types';
import { buildAllocation } from '../src/state/allocation';
import { revalidateAllocation } from '../src/state/buildRules';
import { useStore } from '../src/state/store';
import { makeTree } from './fixtures/tree';

beforeEach(() => { vi.useFakeTimers(); useStore.setState(useStore.getInitialState(), true); });
afterEach(() => vi.useRealTimers());

// Connected on purpose: restrictions must use export metadata, not rely on
// today's disconnected graph or accidentally admit an item node as transit.
const data = makeTree({ '3': { name: 'Anoint', isBlighted: true, recipe: ['LiquidEnvy', 'LiquidEnvy', 'LiquidDespair'] } });

it.each(['shared', 'set1', 'set2'] as const)('rejects anoint edits and traversal in %s without touching history', (mode) => {
  useStore.setState({ className: 'Witch', allocationMode: mode,
    status: { kind: 'ready', version: 'test', data, atlases: {} as never } });
  const before = useStore.getState();
  const pathing = buildPathingContext(data, '1', null, new Set(['1']), before.allocation);
  expect(proposeNodeEdit('3', data, before)).toContain('Instilling only');
  expect(computePreviewPathForNode('3', data, pathing, mode)).toBeNull();
  expect(computePreviewPathForNode('5', data, pathing, mode)).toBeNull();
  before.requestNodeAllocation('3', data);
  expect(useStore.getState().allocation).toBe(before.allocation);
  expect(useStore.getState().past).toBe(before.past);
  expect(useStore.getState().pendingRemoval).toBeNull();
  expect(revalidateAllocation(buildAllocation(['2', '3'], [], []), data, 'Witch', null).shared).toEqual(new Set(['2']));
});

it.each(['mouse', 'pen', 'touch'])('inspects on %s without previewing, allocating, or showing validation on repeated presses', (pointerType) => {
  useStore.setState({ className: 'Witch', status: { kind: 'ready', version: 'test', data, atlases: {} as never } });
  const before = useStore.getState();
  const ctx = { gestureActive: false, lastGestureEndAt: -Infinity, hoverPreviewDependencies: null,
    pathing: buildPathingContext(data, '1', null, new Set(['1']), before.allocation) } as MountContext;
  const wrap = new Container();
  attachNodeInteraction(wrap, '3', data, ctx);
  const event = new FederatedPointerEvent(new EventBoundary());
  event.pointerType = pointerType;
  event.client.set(100, 100);
  wrap.emit('pointerover', event);
  for (const hold of [false, true, false]) {
    wrap.emit('pointerdown', event);
    if (hold) vi.advanceTimersByTime(400);
    wrap.emit('pointertap', event);
    expect(useStore.getState().hovered?.nodeKey).toBe('3');
    expect(useStore.getState().previewPath).toBeNull();
    expect(useStore.getState().validationMessage).toBeNull();
    expect(useStore.getState().allocation).toBe(before.allocation);
    expect(useStore.getState().past).toBe(before.past);
    expect(ctx.activationPreview).toBeNull();
  }
  wrap.destroy();
});

it('clears the radius overlay for Zarokh-style sockets while preserving ordinary socket rings', () => {
  const tree = makeTree({ '3': { isBlighted: true, isJewelSocket: true }, '6': { isJewelSocket: true } });
  const world = new Container(), layer = new Container();
  const socket = new Container();
  world.addChild(socket);
  const wraps = new Map([['3', socket], ['6', socket]]);
  applyJewelOverlay({ nodeKey: '6' }, tree, wraps, layer, world, null);
  expect(layer.children).toHaveLength(3);
  applyJewelOverlay({ nodeKey: '3' }, tree, wraps, layer, world, null);
  expect(layer.children).toHaveLength(0);
  world.destroy({ children: true }); layer.destroy({ children: true });
});

describe('instilling search keywords', () => {
  // '3' is instilling-only (isBlighted + recipe); '4' is an ordinary notable
  // that carries an instilling recipe; '6' carries neither and must never
  // match an instilling keyword. Names deliberately contain no keyword text,
  // so matches can only come from the keyword aliases.
  const searchData = makeTree({
    '3': { name: 'Withered Bargain', isBlighted: true, recipe: ['LiquidEnvy', 'LiquidEnvy', 'LiquidDespair'], x: 10, y: 20 },
    '4': { name: 'Fleet Footwork', recipe: ['LiquidEnvy', 'LiquidDisgust', 'LiquidDespair'], x: 30, y: 40 },
    '6': { name: 'Timber Wisdom', stats: ['10% increased Fire Damage'], x: 50, y: 60 },
  });

  it.each(['instill', 'instilling', 'anoint', 'delirium', 'caninstill'])(
    'each instilling keyword ("%s") matches every recipe node and skips plain nodes', (keyword) => {
      expect([...findMatches(keyword, buildSearchIndex(searchData))].sort()).toEqual(['3', '4']);
    });

  it.each(['anointonly', 'instillonly', 'deliriumonly'])(
    'each anoint-only keyword ("%s") matches only the instilling-only node, not ordinary recipe nodes', (keyword) => {
      expect([...findMatches(keyword, buildSearchIndex(searchData))].sort()).toEqual(['3']);
    });
});

describe.each(VERSIONS)('instilling keyword coverage in %s', (version) => {
  const tree = normalizeTreeData(JSON.parse(readFileSync(`public/trees/${version}/data.json`, 'utf8')) as RawTreeData, version);

  it('each instilling keyword matches exactly the export\'s recipe nodes', () => {
    // Expected set derived from the export metadata itself, not the search index.
    const recipeKeys = Object.entries(tree.nodes).filter(([, n]) => n.recipe?.length).map(([k]) => k);
    const expectedCounts: Record<string, number> = {
      '0.5.0': 848, '0.5.1': 875, '0.5.2': 875, '0.5.5': 875, '1.0.0': 960, '1.0.1': 963,
    };
    expect(recipeKeys).toHaveLength(expectedCounts[version]!);
    for (const keyword of ['instill', 'instilling', 'anoint', 'delirium', 'caninstill']) {
      expect([...findMatches(keyword, buildSearchIndex(tree))].sort()).toEqual([...recipeKeys].sort());
    }
  });

  it.each(['anointonly', 'instillonly', 'deliriumonly'])(
    'each anoint-only keyword ("%s") matches exactly the instilling-only nodes', (keyword) => {
      const anointKeys = Object.entries(tree.nodes).filter(([, n]) => n.isBlighted).map(([k]) => k);
      // Same counts tests/instilling.test.ts pins for allocation restrictions.
      const expectedCount = version === '0.5.0' ? 0 : version.startsWith('1.0') ? 18 : 17;
      expect(anointKeys).toHaveLength(expectedCount);
      expect([...findMatches(keyword, buildSearchIndex(tree))].sort()).toEqual([...anointKeys].sort());
    });
});

describe.each(VERSIONS)('instilling metadata in %s', (version) => {
  const tree = normalizeTreeData(JSON.parse(readFileSync(`public/trees/${version}/data.json`, 'utf8')) as RawTreeData, version);

  it('resolves every available instilling-only recipe to a bundled game icon', () => {
    const anoints = Object.values(tree.nodes).filter((node) => node.isBlighted);
    // 0.5.0 has unnamed placeholders; do not backfill newer recipe data.
    // 1.0.x added one more instilling node (18 total; the five recipe-less
    // Sinister sockets normalize away in every 1.0.x export).
    const expectedCount = version === '0.5.0' ? 0 : version.startsWith('1.0') ? 18 : 17;
    expect(anoints).toHaveLength(expectedCount);
    for (const node of anoints) {
      expect(node.recipe).toHaveLength(3);
      for (const id of node.recipe!) {
        const liquid = LIQUID_EMOTIONS[id];
        expect(liquid, id).toBeDefined();
        const bytes = readFileSync(`public/liquid-emotions/${liquid!.icon}`);
        expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
        expect(bytes.toString('ascii', 8, 12)).toBe('WEBP');
      }
    }
  });

  it('resolves every recipe ingredient of every recipe node to a bundled game icon', () => {
    // Ordinary instillable notables use the full emotion vocabulary (Diluted
    // tier and Liquid Paranoia included), not just the instilling-only subset.
    const recipeNodes = Object.values(tree.nodes).filter((node) => node.recipe?.length);
    expect(recipeNodes.length).toBeGreaterThan(0);
    for (const node of recipeNodes) {
      expect(node.recipe).toHaveLength(3);
      for (const id of node.recipe!) {
        const liquid = LIQUID_EMOTIONS[id];
        expect(liquid, id).toBeDefined();
        const bytes = readFileSync(`public/liquid-emotions/${liquid!.icon}`);
        expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
        expect(bytes.toString('ascii', 8, 12)).toBe('WEBP');
      }
    }
  });
});
