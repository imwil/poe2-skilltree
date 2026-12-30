# Quest reward art attribution

The icons, bonus discs, and GoldenNumber choice badges in `quest.webp` are
Path of Exile 2 game art, extracted from Grinding Gear Games' game files by
the Path of Building community project (PoE 2).

- Image data: (c) Grinding Gear Games. Path of Exile 2 artwork, bundled here
  to render the 1.0.1 quest reward passives, whose export rows carry empty
  icon fields (the GGG tree export release does not ship this art).
- Extraction source: PathOfBuildingCommunity/PathOfBuilding-PoE2,
  `src/TreeData/1_0/` at commit
  1c42e596f2306aa6a456bae393bdf51070f0472b — `tree.json` (node → art
  mapping) plus the BC7 DDS arrays `skills-disabled_168_168`,
  `group-background_188_188`, and `group-background_108_108`.
- Conversion: `scripts/gen-quest-art.mjs` crops each layer with PoB2's
  `ddsCoords` rects, resizes to the pack sizes below, and shelf-packs one
  WebP atlas. Packed sizes: icon 67×67, disc 74×74, number 43×43 (atlas
  scale 0.5 → 134 / 148 / 86 design units).

Not part of any GGG export release; see `public/trees/` for the export
bundles these files supplement.
