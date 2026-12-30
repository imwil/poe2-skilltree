// GENERATED FILE — do not edit by hand.
// Regenerate: node scripts/gen-quest-art.mjs --src <pob2-tree-data-dir>
// (download steps in the script header). Quest reward icon art extracted from
// GGG game files via the PoB2 project; image data (c) Grinding Gear Games.

export interface QuestNodeArt {
  /** Quest atlas icon frame key for the node's base display. */
  icon: string;
  /** Option icon frame keys in `variantEffects` order; empty for plain rewards. */
  optionIcons: readonly string[];
  /** Disc overlay frame key per visual state (idle / preview / allocated). */
  frames: { idle: string; preview: string; allocated: string };
}

export const QUEST_NODE_ART: Readonly<Record<string, QuestNodeArt>> = {
  '7753': { icon: 'icon:unknown', optionIcons: [], frames: { idle: 'frame:bonusbg', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '7855': { icon: 'icon:a4tattoostr', optionIcons: ['icon:a4tattoostr', 'icon:a4tattoostr'], frames: { idle: 'frame:bonusbgbuttonnormal', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '9654': { icon: 'icon:a4hinekora', optionIcons: [], frames: { idle: 'frame:bonusbg', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '14354': { icon: 'icon:a3skull', optionIcons: [], frames: { idle: 'frame:bonusbg', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '17386': { icon: 'icon:a1candlemass', optionIcons: [], frames: { idle: 'frame:bonusbg', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '22820': { icon: 'icon:a2altar', optionIcons: ['icon:a2altarleft', 'icon:a2altarright'], frames: { idle: 'frame:bonusbgbuttonnormal', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '30762': { icon: 'icon:a4tattoodex', optionIcons: ['icon:a4tattoodex', 'icon:a4tattoodex'], frames: { idle: 'frame:bonusbgbuttonnormal', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '34570': { icon: 'icon:a1wolfhead', optionIcons: [], frames: { idle: 'frame:bonusbg', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '44745': { icon: 'icon:unknown', optionIcons: [], frames: { idle: 'frame:bonusbg', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '46213': { icon: 'icon:a1skull', optionIcons: [], frames: { idle: 'frame:bonusbg', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '48343': { icon: 'icon:a5vial', optionIcons: [], frames: { idle: 'frame:bonusbg', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '49123': { icon: 'icon:a3flamecore', optionIcons: [], frames: { idle: 'frame:bonusbg', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '49308': { icon: 'icon:a2shrine', optionIcons: [], frames: { idle: 'frame:bonusbg', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '52660': { icon: 'icon:a3potion', optionIcons: ['icon:a3potionred', 'icon:a3potiongreen', 'icon:a3potionblue'], frames: { idle: 'frame:bonusbgbuttonnormal', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '55625': { icon: 'icon:a5skull', optionIcons: [], frames: { idle: 'frame:bonusbg', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '57906': { icon: 'icon:unknown', optionIcons: [], frames: { idle: 'frame:bonusbg', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '61559': { icon: 'icon:a4tattooint', optionIcons: ['icon:a4tattooint', 'icon:a4tattooint'], frames: { idle: 'frame:bonusbgbuttonnormal', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '61963': { icon: 'icon:a4sharkfin', optionIcons: ['icon:a4sharkfin', 'icon:a4sharkfin'], frames: { idle: 'frame:bonusbgbuttonnormal', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
  '64768': { icon: 'icon:a4goddess', optionIcons: ['icon:a4goddessright', 'icon:a4goddessleft'], frames: { idle: 'frame:bonusbgbuttonnormal', preview: 'frame:bonusbgbuttonnormal', allocated: 'frame:bonusbgbuttonhover' } },
};
