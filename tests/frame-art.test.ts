import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Container, Texture } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { FRAME_ART_ATLAS_NAME, STATIC_ATLAS_NAMES } from '../src/render/atlas';
import type { AtlasBundle, LoadedAtlas } from '../src/render/atlas';
import { drawMainCircle } from '../src/render/tree/decorations';
import { VERSIONS } from '../src/data/versions';
import { makeTree } from './fixtures/tree';

interface AtlasJson {
  frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }>;
  meta: { image: string; scale: string | number; size: { w: number; h: number } };
}

const RING_FRAME_KEYS = ['startNode:MainCircle', 'startNode:MainCircleActive'];

function readJson(path: string): AtlasJson {
  return JSON.parse(readFileSync(path, 'utf8')) as AtlasJson;
}

/** Bundle carrying the two ring frames (empty textures — drawMainCircle only
 *  needs the keys to resolve; Sprite construction accepts Texture.EMPTY). */
function bundleWithRingFrames(): AtlasBundle {
  const atlas: LoadedAtlas = {
    name: FRAME_ART_ATLAS_NAME,
    textures: new Map(RING_FRAME_KEYS.map((key) => [key, Texture.EMPTY])),
    imageUrl: '',
  };
  return {
    version: 'test',
    atlases: new Map([[FRAME_ART_ATLAS_NAME, atlas]]),
    totalFrames: RING_FRAME_KEYS.length,
    ensure: async () => false,
    ensureQuestArt: async () => false,
    ensureFrameArt: async () => false,
    destroy: () => {},
  };
}

describe('central circle frame atlas (app-owned)', () => {
  const atlasPath = resolve('public/frame-art/frame-art.json');
  const atlas = readJson(atlasPath);

  it('packs exactly the two ring frames the renderer looks up', () => {
    expect(Object.keys(atlas.frames).sort()).toEqual([...RING_FRAME_KEYS].sort());
    expect(Number(atlas.meta.scale)).toBeGreaterThan(0);
    expect(atlas.meta.image).toBe('frame-art.webp');
    expect(existsSync(resolve('public/frame-art', atlas.meta.image))).toBe(true);
  });

  it('keeps frames in-bounds and non-overlapping on the declared canvas', () => {
    const { w, h } = atlas.meta.size;
    expect(atlas.meta.size).toEqual({ w: 4000, h: 2000 });
    const rects = Object.entries(atlas.frames).map(([key, { frame: f }]) => ({ key, ...f }));
    for (const r of rects) {
      expect(r.w, r.key).toBe(2000);
      expect(r.h, r.key).toBe(2000);
      expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h, r.key).toBe(true);
    }
    expect(rects).toHaveLength(2);
    const a = rects[0]!;
    const b = rects[1]!;
    const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    expect(overlap).toBe(false);
  });

  it('backs the JSON with a WebP matching the declared canvas', async () => {
    const meta = await sharp(readFileSync(resolve('public/frame-art', atlas.meta.image))).metadata();
    expect({ w: meta.width, h: meta.height }).toEqual(atlas.meta.size);
    expect(meta.hasAlpha).toBe(true);
  });

  it('replaces the export ring frames like-for-like in every bundled version', () => {
    // The renderer keeps the export's frame keys; each bundled export must pack
    // exactly those two group-background frames so the replacement is 1:1.
    for (const version of VERSIONS) {
      const exportAtlas = readJson(resolve('public/trees', version, 'assets/group-background.json'));
      expect(Object.keys(exportAtlas.frames).sort(), version).toEqual([...RING_FRAME_KEYS].sort());
    }
  });

  it('is loaded outside the version-scoped static atlases', () => {
    // group-background is no longer fetched (~470 KB/version); the central ring
    // comes from the app-owned frame-art atlas instead (App.tsx ensures it).
    expect(STATIC_ATLAS_NAMES).not.toContain('group-background');
    expect(FRAME_ART_ATLAS_NAME).toBe('frame-art');
  });
});

describe('drawMainCircle source atlas', () => {
  const data = makeTree();

  it('draws both ring layers from the frame-art atlas', () => {
    const parent = new Container();
    drawMainCircle(parent, bundleWithRingFrames(), data, 'Witch');
    expect(parent.children).toHaveLength(2);
  });

  it('no longer reads the export group-background atlas', () => {
    const parent = new Container();
    const legacy: AtlasBundle = {
      version: 'test',
      atlases: new Map([['group-background', {
        name: 'group-background',
        textures: new Map(RING_FRAME_KEYS.map((key) => [key, Texture.EMPTY])),
        imageUrl: '',
      }]]),
      totalFrames: 2,
      ensure: async () => false,
      ensureQuestArt: async () => false,
      ensureFrameArt: async () => false,
      destroy: () => {},
    };
    drawMainCircle(parent, legacy, data, 'Witch');
    expect(parent.children).toHaveLength(0);
  });
});