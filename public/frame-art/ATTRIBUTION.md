# Central circle frame art attribution

The central tree ring frames in `frame-art.webp` are Path of Exile 2 game art,
extracted from Grinding Gear Games' game files by the Path of Building community
project (PoE 2). They replace the ring art in the GGG tree export's
`group-background` atlas (`startNode:MainCircle` / `startNode:MainCircleActive`)
with the `BGTree` / `BGTreeActive` frames PoB2 renders at the tree centre.

- Image data: (c) Grinding Gear Games. Path of Exile 2 artwork, bundled here as
  an app-owned replacement for the export's central-circle frames (the export
  files under `public/trees/` stay byte-intact).
- Extraction source: PathOfBuildingCommunity/PathOfBuilding-PoE2,
  `src/TreeData/1_0/` at commit
  1c42e596f2306aa6a456bae393bdf51070f0472b — `tree.json` (ddsCoords) plus the
  BC7 DDS array `ascendancy-background_4008_4008` (BGTree layer 2, BGTreeActive
  layer 1, 1-based).
- Conversion: `scripts/gen-frame-art.mjs` splits the DDS array, crops each
  3999×3999 layer, downscales to 2000×2000 (matching the export frame size),
  and shelf-packs one WebP atlas (quality 85) at scale 0.5. Lossless would
  roughly double the file for imperceptible BC7 block noise; quality 85 is
  visually indistinguishable and close to the replaced atlas's weight.

Not part of any GGG export release; see `public/trees/` for the export bundles.
