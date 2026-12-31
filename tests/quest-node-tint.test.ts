import { Container, Texture } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { applyNodeStates } from '../src/render/tree/nodes';
import type { AtlasBundle } from '../src/render/atlas';
import type { TreeData } from '../src/data/types';

/** The dim applied to unallocated quest reward art (disc + icon). Preview and
 *  allocated keep the full game art. */
const IDLE_TINT = 0x808080;

/** Plain quest atlas keys the fake bundle must carry for both test nodes. */
const QUEST_KEYS = [
  'frame:bonusbg',
  'frame:bonusbgbuttonnormal',
  'frame:bonusbgbuttonhover',
  'icon:a1candlemass',
  'icon:a3potion',
  'icon:a3potionred',
  'number:GoldenNumber1',
];

function fakeAtlases(): AtlasBundle {
  const textures = new Map(QUEST_KEYS.map((key) => [key, Texture.EMPTY]));
  return { atlases: new Map([['quest', { textures }]]), totalFrames: QUEST_KEYS.length } as unknown as AtlasBundle;
}

/** Minimal tree data: one plain quest reward and one choice hub. */
function fakeData(): TreeData {
  return {
    version: '1.0.1',
    nodes: {
      '17386': { id: 'QuestFlagRewardPassive1', name: 'Plain reward', isQuestReward: true, x: 0, y: 0 },
      '52660': {
        id: 'QuestFlagRewardPassive2',
        name: 'Choice hub',
        isQuestReward: true,
        x: 0,
        y: 0,
        variantEffects: [{ effect: 111 }, { effect: 222 }, { effect: 333 }],
      },
    },
    questRewardKeys: new Set(['17386', '52660']),
  } as unknown as TreeData;
}

function tints(wrap: Container): number[] {
  return wrap.children.map((child) => (child as { tint: number }).tint);
}

describe('quest reward node state tint', () => {
  it('dims the disc and icon while unallocated', () => {
    const wrap = new Container();
    applyNodeStates(fakeData(), fakeAtlases(), new Map([['17386', wrap]]), new Map(), new Set(), null, null, null);
    // disc (bottom) + icon (top), both dimmed.
    expect(wrap.children).toHaveLength(2);
    expect(tints(wrap)).toEqual([IDLE_TINT, IDLE_TINT]);
  });

  it('keeps the full art once allocated', () => {
    const wrap = new Container();
    applyNodeStates(fakeData(), fakeAtlases(), new Map([['17386', wrap]]), new Map(), new Set(['17386']), null, null, null);
    expect(tints(wrap)).toEqual([0xffffff, 0xffffff]);
  });

  it('keeps the full art while previewed (hover)', () => {
    const wrap = new Container();
    applyNodeStates(fakeData(), fakeAtlases(), new Map([['17386', wrap]]), new Map(), new Set(), ['17386'], null, null);
    expect(tints(wrap)).toEqual([0xffffff, 0xffffff]);
  });

  it('leaves the allocated hub badge untinted and adds it on top', () => {
    const wrap = new Container();
    applyNodeStates(
      fakeData(),
      fakeAtlases(),
      new Map([['52660', wrap]]),
      new Map(),
      new Set(['52660']),
      null,
      null,
      null,
      {},
      null,
      { '52660': 111 },
    );
    // disc + option icon + GoldenNumber badge, none dimmed in allocated state.
    expect(wrap.children).toHaveLength(3);
    expect(tints(wrap)).toEqual([0xffffff, 0xffffff, 0xffffff]);
  });
});