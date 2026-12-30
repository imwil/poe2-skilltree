#!/usr/bin/env node
// One-shot generator for the central circle frame atlas (all bundled versions).
//
// The tree's central ring is drawn from PoB2's BGTree/BGTreeActive frames —
// GGG game art that PoB2 extracts from the game files — replacing the ring art
// in the GGG tree export's `group-background` atlas (which stays byte-intact
// under public/trees/). This atlas is app-owned, lives outside public/trees/,
// and is NOT version-scoped. Image data (c) Grinding Gear Games — see
// public/frame-art/ATTRIBUTION.md.
//
// Inputs (--src <dir> with PoB2 tree data, pinned at
// PathOfBuildingCommunity/PathOfBuilding-PoE2 @
// 1c42e596f2306aa6a456bae393bdf51070f0472b, src/TreeData/1_0/):
//   tree.json
//   ascendancy-background_4008_4008_BC7.dds   (BGTree + BGTreeActive layers)
//
//   curl -sL https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/1c42e596f2306aa6a456bae393bdf51070f0472b/src/TreeData/1_0/tree.json -o tree.json
//   curl -sL https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/1c42e596f2306aa6a456bae393bdf51070f0472b/src/TreeData/1_0/ascendancy-background_4008_4008_BC7.dds.zst -o arr.dds.zst
//   zstd -d -f arr.dds.zst -o ascendancy-background_4008_4008_BC7.dds
//
// Requires: ImageMagick 7 with BC7/DDX10 decoding on PATH (`magick -version`).
// Usage: node scripts/gen-frame-art.mjs --src <pob2-tree-data-dir> [--out public/frame-art]

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const srcDir = arg('src', null);
const outDir = join(repoRoot, arg('out', 'public/frame-art'));
if (!srcDir) {
  console.error('usage: node scripts/gen-frame-art.mjs --src <pob2-tree-data-dir>');
  process.exit(1);
}

/** Design frame size — mirrors the export's group-background frames (2000 px
 *  at atlas scale 0.5). PoB2 draws BGTree at 2000×2000 over a 1500×1500 class
 *  disc; our FRAME_TO_RING_RATIO (1.36 ≈ 2000/1500) reproduces that ratio, so
 *  the geometry needs no change — only the art. */
const FRAME_PX = 2000;
const ATLAS_WIDTH = FRAME_PX * 2;
const ATLAS_HEIGHT = FRAME_PX;

/** WebP quality. The decoded BC7 art is high-frequency block noise: lossless
 *  keeps every block and lands at ~1.75 MB, while quality 85 smooths the noise
 *  for ~800 KB — visually indistinguishable side-by-side (verified 2026-12-30)
 *  and close to the 473 KB export atlas being replaced. Quality ≥ 90 jumps back
 *  to ~1.7 MB, so 85 is the size knee. GGG's own export encodes this art
 *  lossily as well. */
const WEBP_QUALITY = 85;

const magick = spawnSync('magick', ['-version'], { encoding: 'utf8' });
if (magick.error || magick.status !== 0) {
  throw new Error('ImageMagick 7 (`magick`) is required on PATH to decode BC7 DDS arrays');
}

// --- PoB2 tree data ----------------------------------------------------------

const tree = JSON.parse(await readFile(join(srcDir, 'tree.json'), 'utf8'));
const coords = tree.ddsCoords ?? {};

// BGTree/BGTreeActive live in the 4008 ascendancy-background DDS array.
const atlasZst = Object.keys(coords).find((k) => k.includes('ascendancy-background_4008_4008'));
if (!atlasZst) throw new Error('tree.json has no ascendancy-background_4008_4008 ddsCoords entry');
const ddsName = atlasZst.replace(/\.zst$/, '');
const ddsPath = join(srcDir, ddsName);
if (!existsSync(ddsPath)) throw new Error(`missing DDS array: ${ddsPath} (see header for download steps)`);

// ddsCoords layer numbers are 1-based (same convention as gen-quest-art.mjs).
function locate(name) {
  const entry = coords[atlasZst]?.[name];
  if (!entry) throw new Error(`ddsCoords has no ${name} entry`);
  const [x, y, w, h, layer1] = entry;
  return { rect: [x, y, w, h], layer: layer1 - 1 };
}

// Frame keys and packing layout mirror the export's group-background atlas, so
// the renderer swap is like-for-like: Active first at (0,0), frame at (2000,0).
const entries = [
  { key: 'startNode:MainCircleActive', name: 'BGTreeActive' },
  { key: 'startNode:MainCircle', name: 'BGTree' },
].map((e) => ({ ...e, ...locate(e.name) }));

// --- Validate against the export contract ------------------------------------

const exportAtlas = JSON.parse(
  readFileSync(join(repoRoot, 'public/trees/1.0.1/assets/group-background.json'), 'utf8'),
);
const exportKeys = Object.keys(exportAtlas.frames).sort();
const ourKeys = entries.map((e) => e.key).sort();
if (exportKeys.join(',') !== ourKeys.join(',')) {
  throw new Error(`frame key drift vs export: [${exportKeys}] vs [${ourKeys}]`);
}
for (const e of entries) {
  // Current PoB2 data crops the full 3999×3999 image out of the 4008×4008 array.
  if (e.rect.join(',') !== '0,0,3999,3999') {
    throw new Error(`${e.name} rect [${e.rect}] — expected [0,0,3999,3999]`);
  }
}

// --- DDS layer split + BC7 decode ---------------------------------------------

const workDir = await mkdtemp(join(tmpdir(), 'frame-art-'));
try {
  const d = await readFile(ddsPath);
  // Custom PoB2/GGG DDS array header: u32@20 = total data bytes, u32@140 =
  // layer count, 148-byte header. Standard DDS offsets are unreliable here
  // (same parsing as gen-quest-art.mjs).
  const total = d.readUInt32LE(20);
  const layers = d.readUInt32LE(140);
  const per = total / layers;
  if (!Number.isInteger(per) || d.length !== 148 + per * layers) {
    throw new Error(`${ddsName}: unexpected DDS layout (total=${total} layers=${layers} len=${d.length})`);
  }

  const converted = new Map(); // frame key → PNG path
  for (const e of entries) {
    if (e.layer < 0 || e.layer >= layers) throw new Error(`${ddsName}: layer ${e.layer} out of range`);
    const wrapperPath = join(workDir, `${e.name}.dds`);
    await writeFile(
      wrapperPath,
      Buffer.concat([d.subarray(0, 148), d.subarray(148 + e.layer * per, 148 + (e.layer + 1) * per)]),
    );
    const [x, y, w, h] = e.rect;
    const pngPath = join(workDir, `${e.name}.png`);
    const r = spawnSync('magick', [wrapperPath, '-crop', `${w}x${h}+${x}+${y}`, '+repage', '-resize', `${FRAME_PX}x${FRAME_PX}`, pngPath]);
    if (r.status !== 0) throw new Error(`magick failed on ${e.name}: ${r.stderr}`);
    // Sanity: the decoded layer must not be blank (catches a wrong layer index).
    const alpha = spawnSync('magick', [pngPath, '-format', '%[fx:mean.a]', 'info:'], { encoding: 'utf8' });
    const meanAlpha = Number(alpha.stdout);
    if (!(meanAlpha > 0.001)) throw new Error(`${e.name} decoded blank (mean alpha ${alpha.stdout}) — wrong layer?`);
    console.log(`${e.name}: layer ${e.layer}, mean alpha ${meanAlpha.toFixed(4)}`);
    converted.set(e.key, pngPath);
  }

  // --- Shelf-pack onto one canvas (mirrors the export layout) -----------------

  await mkdir(outDir, { recursive: true });
  const webpPath = join(outDir, 'frame-art.webp');
  // One magick pass: transparent canvas, then each layer composited at its
  // shelf position. Quality 85 — see WEBP_QUALITY above for why not lossless.
  const canvasArgs = ['-size', `${ATLAS_WIDTH}x${ATLAS_HEIGHT}`, 'xc:none'];
  let cx = 0;
  for (const e of entries) {
    canvasArgs.push(converted.get(e.key), '-geometry', `+${cx}+0`, '-composite');
    cx += FRAME_PX;
  }
  canvasArgs.push('-define', 'webp:method=6', '-define', `webp:quality=${WEBP_QUALITY}`, webpPath);
  const c = spawnSync('magick', canvasArgs);
  if (c.status !== 0) throw new Error(`magick atlas composite failed: ${c.stderr}`);

  const frames = {};
  cx = 0;
  for (const e of entries) {
    frames[e.key] = { frame: { x: cx, y: 0, w: FRAME_PX, h: FRAME_PX } };
    cx += FRAME_PX;
  }
  const atlasJson = {
    frames,
    meta: { image: 'frame-art.webp', scale: '0.5', size: { w: ATLAS_WIDTH, h: ATLAS_HEIGHT } },
  };
  await writeFile(join(outDir, 'frame-art.json'), JSON.stringify(atlasJson, null, 1) + '\n');

  await writeFile(join(outDir, 'ATTRIBUTION.md'), `# Central circle frame art attribution

The central tree ring frames in \`frame-art.webp\` are Path of Exile 2 game art,
extracted from Grinding Gear Games' game files by the Path of Building community
project (PoE 2). They replace the ring art in the GGG tree export's
\`group-background\` atlas (\`startNode:MainCircle\` / \`startNode:MainCircleActive\`)
with the \`BGTree\` / \`BGTreeActive\` frames PoB2 renders at the tree centre.

- Image data: (c) Grinding Gear Games. Path of Exile 2 artwork, bundled here as
  an app-owned replacement for the export's central-circle frames (the export
  files under \`public/trees/\` stay byte-intact).
- Extraction source: PathOfBuildingCommunity/PathOfBuilding-PoE2,
  \`src/TreeData/1_0/\` at commit
  1c42e596f2306aa6a456bae393bdf51070f0472b — \`tree.json\` (ddsCoords) plus the
  BC7 DDS array \`ascendancy-background_4008_4008\` (BGTree layer 2, BGTreeActive
  layer 1, 1-based).
- Conversion: \`scripts/gen-frame-art.mjs\` splits the DDS array, crops each
  3999×3999 layer, downscales to 2000×2000 (matching the export frame size),
  and shelf-packs one WebP atlas (quality 85) at scale 0.5. Lossless would
  roughly double the file for imperceptible BC7 block noise; quality 85 is
  visually indistinguishable and close to the replaced atlas's weight.

Not part of any GGG export release; see \`public/trees/\` for the export bundles.
`);

  const webpBytes = (await readFile(webpPath)).length;
  console.log(`frame atlas: ${entries.length} frames, canvas ${ATLAS_WIDTH}x${ATLAS_HEIGHT}, webp ${webpBytes} bytes`);
  console.log(`wrote ${outDir}/frame-art.json + frame-art.webp + ATTRIBUTION.md`);
} finally {
  await rm(workDir, { recursive: true, force: true });
}