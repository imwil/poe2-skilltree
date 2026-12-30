#!/usr/bin/env node
// One-shot generator for the quest reward passive atlas (1.0.1+).
//
// The GGG export ships no icon/frame art for the 19 floating quest reward
// nodes (their `icon` is ""), so we bundle the real game art extracted from
// GGG's game files via the PoB2 project's tree data. Image data
// (c) Grinding Gear Games — see public/quest-art/ATTRIBUTION.md.
//
// Inputs (a directory with the decompressed PoB2 tree data, pinned at
// PathOfBuildingCommunity/PathOfBuilding-PoE2 @
// 1c42e596f2306aa6a456bae393bdf51070f0472b, src/TreeData/1_0/):
//   tree.json
//   skills-disabled_168_168_BC7.dds   (quest icons; byte-identical to skills_)
//   group-background_188_188_BC7.dds  (bonus disc overlays)
//   group-background_108_108_BC7.dds  (GoldenNumber 1-3)
//
//   curl -sL https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/<sha>/src/TreeData/1_0/tree.json -o tree.json
//   for f in skills-disabled_168_168_BC7 group-background_188_188_BC7 group-background_108_108_BC7; do
//     curl -sL .../$f.dds.zst -o $f.dds.zst && zstd -d -f $f.dds.zst -o $f.dds
//   done
//
// Requires: ImageMagick 7 with BC7/DDX10 + lossless-WebP support (`magick`
// on PATH, libwebp backend). Everything — DDS slicing, crop/resize, atlas
// composite, WebP encode — goes through magick so the output is pixel-exact
// (sharp's premultiplied composite rounds ±1 on semi-transparent edges).
//
// Usage: node scripts/gen-quest-art.mjs --src <dir> [--out public/quest-art]
//        [--data public/trees/1.0.1/data.json] [--ts src/render/questArtData.ts]
//
// Sizes: packed at atlas scale 0.5 → design units 2× packed. Icon 67 (134),
// disc 74 (148), number 43 (86) mirror PoB2's quest target sizes (72/80/46)
// scaled by the same ~1.85 world-unit factor our atlases use (normal icon
// 68/37, notable frame 152/80, keystone 222/120).

import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const srcDir = arg('src', null);
const outDir = join(repoRoot, arg('out', 'public/quest-art'));
const dataPath = join(repoRoot, arg('data', 'public/trees/1.0.1/data.json'));
const tsPath = join(repoRoot, arg('ts', 'src/render/questArtData.ts'));
if (!srcDir) {
  console.error('usage: node scripts/gen-quest-art.mjs --src <pob2-tree-data-dir>');
  process.exit(1);
}

const ICON_PX = 67;
const DISC_PX = 74;
const NUMBER_PX = 43;
const ATLAS_WIDTH = 512;
const DISC_BASENAMES = new Set(['bonusbg', 'bonusbgbuttonnormal', 'bonusbgbuttonhover']);

// --- PoB2 tree data -------------------------------------------------------

const tree = JSON.parse(await readFile(join(srcDir, 'tree.json'), 'utf8'));
const coords = tree.ddsCoords ?? {};

/** art path → { ddsFile, layer (0-based), rect [x,y,w,h] } via ddsCoords. */
function locate(path) {
  if (!path) return null;
  for (const [atlasZst, entries] of Object.entries(coords)) {
    const entry = entries[path];
    if (entry) {
      const [x, y, w, h, layer1] = entry;
      return { ddsFile: atlasZst.replace(/\.zst$/, ''), layer: layer1 - 1, rect: [x, y, w, h] };
    }
  }
  throw new Error(`ddsCoords has no entry for "${path}"`);
}

const questNodes = Object.entries(tree.nodes).filter(([, n]) => n?.isQuestReward);
if (questNodes.length === 0) throw new Error('tree.json contains no quest reward nodes');

// Resolve a referenced DDS array to a file on disk, tolerating the
// skills/skills-disabled duplication (byte-identical; ddsCoords names the
// disabled copy, which may not be downloaded).
function ddsFileFor(ddsName) {
  const canonical = join(srcDir, ddsName);
  if (existsSync(canonical)) return canonical;
  if (ddsName.startsWith('skills-disabled_')) {
    const twin = join(srcDir, ddsName.replace('skills-disabled_', 'skills_'));
    if (existsSync(twin)) return twin;
  }
  throw new Error(`missing DDS array: ${ddsName} (see header for download steps)`);
}

// --- Validate against our export ------------------------------------------

const ours = JSON.parse(await readFile(dataPath, 'utf8'));
const oursQuestKeys = Object.entries(ours.nodes)
  .filter(([, n]) => typeof n.id === 'string' && n.id.startsWith('QuestFlagRewardPassive'))
  .map(([k]) => k);
if (oursQuestKeys.length !== questNodes.length) {
  throw new Error(`quest node count drift: PoB2 ${questNodes.length} vs export ${oursQuestKeys.length}`);
}
for (const [key, node] of questNodes) {
  const mine = ours.nodes[key];
  if (!mine) throw new Error(`export has no node ${key} (${node.name})`);
  if (!String(mine.id).startsWith('QuestFlagRewardPassive')) throw new Error(`${key} id drift`);
  if (mine.isFree !== true) throw new Error(`${key} is not free in the export`);
  const options = node.options ?? [];
  if (options.length > 0) {
    const mineEffects = (mine.variantEffects ?? []).map((e) => e.effect);
    if (mineEffects.join(',') !== options.map((o) => o.effectId).join(',')) {
      throw new Error(`${key} option order drift: export [${mineEffects}] vs PoB2 [${options.map((o) => o.effectId)}]`);
    }
  }
}

// --- Collect the art entries -----------------------------------------------

/** key → { kind, ddsFile, layer, rect, targetPx } ; kind: icon | frame | number */
const entries = new Map();

function addFrameKey(frameKey, path, kind, targetPx) {
  if (entries.has(frameKey)) return;
  const loc = locate(path);
  entries.set(frameKey, { kind, ...loc, targetPx });
}

for (const [key, node] of questNodes) {
  addFrameKey(`icon:${baseName(node.icon)}`, node.icon, 'icon', ICON_PX);
  const overlay = node.nodeOverlay ?? {};
  const overlayKeys = Object.keys(overlay).sort();
  if (overlayKeys.join(',') !== 'alloc,path,unalloc') {
    throw new Error(`${key} (${node.name}) nodeOverlay keys [${overlayKeys}] — expected alloc,path,unalloc`);
  }
  for (const path of Object.values(overlay)) {
    const base = baseName(path);
    if (!DISC_BASENAMES.has(base)) throw new Error(`unexpected overlay "${base}" on ${key}`);
    addFrameKey(`frame:${base}`, path, 'frame', DISC_PX);
  }
  for (const option of node.options ?? []) {
    addFrameKey(`icon:${baseName(option.icon)}`, option.icon, 'icon', ICON_PX);
  }
}

// GoldenNumber overlays live in the 108 group-background atlas.
for (const [atlasZst, fileEntries] of Object.entries(coords)) {
  if (!atlasZst.includes('group-background_108_108')) continue;
  for (const [name, entry] of Object.entries(fileEntries)) {
    if (!/^GoldenNumber\d+$/.test(name)) continue;
    const [x, y, w, h, layer1] = entry;
    entries.set(`number:${name}`, {
      kind: 'number',
      ddsFile: atlasZst.replace(/\.zst$/, ''),
      layer: layer1 - 1,
      rect: [x, y, w, h],
      targetPx: NUMBER_PX,
    });
  }
}
const numberKeys = [...entries.keys()].filter((k) => k.startsWith('number:')).sort();
if (numberKeys.join(',') !== 'number:GoldenNumber1,number:GoldenNumber2,number:GoldenNumber3') {
  throw new Error(`GoldenNumber set drift: ${numberKeys.join(',')}`);
}

function baseName(path) {
  return path.split('/').pop().replace(/\.dds$/, '');
}

// --- DDS layer split + BC7 decode ------------------------------------------

const magick = spawnSync('magick', ['-version'], { encoding: 'utf8' });
if (magick.error || magick.status !== 0) {
  throw new Error('ImageMagick 7 (`magick`) is required on PATH to decode BC7 DDS arrays');
}

const workDir = await mkdtemp(join(tmpdir(), 'quest-art-'));
try {
  const ddsCache = new Map();
  async function ddsBytes(file) {
    if (!ddsCache.has(file)) ddsCache.set(file, await readFile(file));
    return ddsCache.get(file);
  }

  // Convert every distinct (ddsFile, layer) once.
  const converted = new Map(); // "file#layer" → PNG path
  for (const entry of entries.values()) {
    const cacheKey = `${entry.ddsFile}#${entry.layer}`;
    if (converted.has(cacheKey)) continue;
    const d = await ddsBytes(ddsFileFor(entry.ddsFile));
    // Custom PoB2/GGG DDS array header: u32@20 = total data bytes,
    // u32@140 = layer count, 148-byte header. Standard DDS offsets are
    // unreliable here (mips reads 0, height is garbage).
    const total = d.readUInt32LE(20);
    const layers = d.readUInt32LE(140);
    const per = total / layers;
    if (!Number.isInteger(per) || d.length !== 148 + per * layers) {
      throw new Error(`${entry.ddsFile}: unexpected DDS layout (total=${total} layers=${layers} len=${d.length})`);
    }
    if (entry.layer < 0 || entry.layer >= layers) throw new Error(`${entry.ddsFile}: layer ${entry.layer} out of range`);
    const wrapperPath = join(workDir, `${entry.ddsFile}.L${entry.layer}.dds`);
    await writeFile(wrapperPath, Buffer.concat([d.subarray(0, 148), d.subarray(148 + entry.layer * per, 148 + (entry.layer + 1) * per)]));
    const [x, y, w, h] = entry.rect;
    const pngPath = join(workDir, `${entry.ddsFile}.L${entry.layer}.png`);
    const r = spawnSync('magick', [wrapperPath, '-crop', `${w}x${h}+${x}+${y}`, '+repage', '-resize', `${entry.targetPx}x${entry.targetPx}`, pngPath]);
    if (r.status !== 0) throw new Error(`magick failed on ${cacheKey}: ${r.stderr}`);
    converted.set(cacheKey, pngPath);
  }

  // --- Shelf-pack onto one canvas ------------------------------------------

  const items = [...entries.entries()]
    .map(([key, e]) => ({ key, e, cacheKey: `${e.ddsFile}#${e.layer}` }))
    .sort((a, b) => orderRank(a.e.kind) - orderRank(b.e.kind) || a.key.localeCompare(b.key));

  let cx = 0;
  let cy = 0;
  let rowH = 0;
  const placed = [];
  for (const item of items) {
    const size = item.e.targetPx;
    if (cx + size > ATLAS_WIDTH) {
      cx = 0;
      cy += rowH;
      rowH = 0;
    }
    placed.push({ ...item, x: cx, y: cy, size });
    cx += size;
    rowH = Math.max(rowH, size);
  }
  const atlasH = cy + rowH;

  const webpPath = join(outDir, 'quest.webp');
  await mkdir(outDir, { recursive: true });
  // One magick pass: transparent canvas, then each converted layer composited
  // at its shelf position. Lossless WebP — the icons/discs are flat game art
  // with hard edges, and the atlas is small enough that lossy compression
  // isn't worth the alpha fringing risk.
  const canvasArgs = ['-size', `${ATLAS_WIDTH}x${atlasH}`, 'xc:none'];
  for (const p of placed) canvasArgs.push(converted.get(p.cacheKey), '-geometry', `+${p.x}+${p.y}`, '-composite');
  canvasArgs.push('-define', 'webp:lossless=true', webpPath);
  const c = spawnSync('magick', canvasArgs);
  if (c.status !== 0) throw new Error(`magick atlas composite failed: ${c.stderr}`);

  const frames = {};
  for (const p of placed) frames[p.key] = { frame: { x: p.x, y: p.y, w: p.size, h: p.size } };
  const atlasJson = { frames, meta: { image: 'quest.webp', scale: '0.5', size: { w: ATLAS_WIDTH, h: atlasH } } };
  await writeFile(join(outDir, 'quest.json'), JSON.stringify(atlasJson, null, 1) + '\n');

  // --- Generated TS map ------------------------------------------------------

  const nodeArt = {};
  for (const [key, node] of questNodes) {
    const overlay = node.nodeOverlay;
    nodeArt[key] = {
      icon: `icon:${baseName(node.icon)}`,
      optionIcons: (node.options ?? []).map((o) => `icon:${baseName(o.icon)}`),
      // PoB2's overlay states map 1:1 onto our visual states: unalloc→idle,
      // path→preview, alloc→allocated. Plain rewards idle on `bonusbg`; the
      // variant hubs idle on the clickable `bonusbgbuttonnormal` disc.
      frames: {
        idle: `frame:${baseName(overlay.unalloc)}`,
        preview: `frame:${baseName(overlay.path)}`,
        allocated: `frame:${baseName(overlay.alloc)}`,
      },
    };
  }
  const ts = `// GENERATED FILE — do not edit by hand.
// Regenerate: node scripts/gen-quest-art.mjs --src <pob2-tree-data-dir>
// (download steps in the script header). Quest reward icon art extracted from
// GGG game files via the PoB2 project; image data (c) Grinding Gear Games.

export interface QuestNodeArt {
  /** Quest atlas icon frame key for the node's base display. */
  icon: string;
  /** Option icon frame keys in \`variantEffects\` order; empty for plain rewards. */
  optionIcons: readonly string[];
  /** Disc overlay frame key per visual state (idle / preview / allocated). */
  frames: { idle: string; preview: string; allocated: string };
}

export const QUEST_NODE_ART: Readonly<Record<string, QuestNodeArt>> = {
${Object.entries(nodeArt)
  .sort((a, b) => Number(a[0]) - Number(b[0]))
  .map(([key, art]) =>
    `  '${key}': { icon: '${art.icon}', optionIcons: [${art.optionIcons.map((k) => `'${k}'`).join(', ')}], ` +
    `frames: { idle: '${art.frames.idle}', preview: '${art.frames.preview}', allocated: '${art.frames.allocated}' } },`)
  .join('\n')}
};
`;
  await writeFile(tsPath, ts);

  await writeFile(join(outDir, 'ATTRIBUTION.md'), `# Quest reward art attribution

The icons, bonus discs, and GoldenNumber choice badges in \`quest.webp\` are
Path of Exile 2 game art, extracted from Grinding Gear Games' game files by
the Path of Building community project (PoE 2).

- Image data: (c) Grinding Gear Games. Path of Exile 2 artwork, bundled here
  to render the 1.0.1 quest reward passives, whose export rows carry empty
  icon fields (the GGG tree export release does not ship this art).
- Extraction source: PathOfBuildingCommunity/PathOfBuilding-PoE2,
  \`src/TreeData/1_0/\` at commit
  1c42e596f2306aa6a456bae393bdf51070f0472b — \`tree.json\` (node → art
  mapping) plus the BC7 DDS arrays \`skills-disabled_168_168\`,
  \`group-background_188_188\`, and \`group-background_108_108\`.
- Conversion: \`scripts/gen-quest-art.mjs\` crops each layer with PoB2's
  \`ddsCoords\` rects, resizes to the pack sizes below, and shelf-packs one
  WebP atlas. Packed sizes: icon 67×67, disc 74×74, number 43×43 (atlas
  scale 0.5 → 134 / 148 / 86 design units).

Not part of any GGG export release; see \`public/trees/\` for the export
bundles these files supplement.
`);

  const webpBytes = (await readFile(webpPath)).length;
  console.log(`quest atlas: ${placed.length} frames, canvas ${ATLAS_WIDTH}x${atlasH}, webp ${webpBytes} bytes`);
  console.log(`wrote ${outDir}/quest.json + quest.webp and ${tsPath}`);
} finally {
  await rm(workDir, { recursive: true, force: true });
}

function orderRank(kind) {
  return kind === 'frame' ? 0 : kind === 'icon' ? 1 : 2;
}