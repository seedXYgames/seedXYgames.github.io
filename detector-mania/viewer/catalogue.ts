// The game's own lists, in English, for the page. Numbers always come from the game.
import { ARMOURS, DETECTORS, DIGGERS, FINDS, MAGNETS, PINPOINTERS, REWARD, TABLET, WEAR_BY_KEY, WEAR_COLORS, toolLevel, toolRarity } from '@game/shared/catalog';
import { code, finish, grades, natural } from '@game/shared/finish';

export interface Item { key: string; group: 'finds' | 'detector' | 'digger' | 'pinpointer' | 'magnet'; name: string; rarity: string; text: string; facts: [string, string][] }
const n = (v: number): string => v.toLocaleString('en-US'), cm = (m: number): string => `${Math.round(m * 1000) / 10} cm`;
const buy = (t: { key: string; price: number }): [string, string][] => (t.price ? [['Price', `${n(t.price)} coins`], ['Level', String(toolLevel(t.key))]] : [['Price', 'yours from the start']]);
const tool = <T extends { key: string; price: number; name: { en: string } }>(group: Item['group'], list: T[], text: string, facts: (t: T) => [string, string][]): Item[] =>
  list.map((t) => ({ key: t.key, group, name: t.name.en, rarity: toolRarity(t.key), text, facts: [...facts(t), ...buy(t)] }));

const ORDER = ['junk', 'common', 'uncommon', 'rare', 'exceptional', 'unique'];
export const items: Item[] = [
  ...FINDS.map((f): Item => ({ key: f.key, group: 'finds', name: f.name.en, rarity: f.rarity, text: f.story.en, facts: [['Buried each month', f.count === 1 ? 'only one' : n(f.count)], ['Points', n(REWARD[f.rarity].points)], ['Shop price', `${n(f.value)} ${f.value === 1 ? 'coin' : 'coins'}`], ...(f.weight ? [['Weight', `${f.weight} kg, under water`] as [string, string]] : [])] })).sort((a, b) => ORDER.indexOf(b.rarity) - ORDER.indexOf(a.rarity)),
  ...tool('detector', DETECTORS, 'Finds what is under the ground.', (d) => [['Depth', cm(d.depth)], ['Stability', `${Math.round(d.stability * 100)}%`], ['Response', `${d.response} ms`]]),
  ...tool('digger', DIGGERS, 'Opens the hole.', (d) => [['Hole width', cm(d.radius * 2)], ['Depth per dig', cm(d.bite)]]),
  ...tool('pinpointer', PINPOINTERS, 'Tells you exactly where the piece is once the hole is open.', (d) => [['Range', cm(d.range)], ['Precision', `×${d.focus}`]]),
  ...tool('magnet', MAGNETS, 'Lifts iron from lakes and streams.', (d) => [['Rope', `${d.rope} m`], ['Holds', `${d.force} kg`]]),
];
export const tablet: Item = { key: TABLET.key, group: 'finds', name: TABLET.name.en, rarity: 'unique', text: TABLET.story.en, facts: [] };
export const suits = ARMOURS.map((a) => ({ style: a.style, name: a.name.en, level: a.level, pieces: Object.values(a.keys).map((k) => WEAR_BY_KEY.get(k)!.name.en), price: Object.values(a.keys).reduce((s, k) => s + WEAR_BY_KEY.get(k)!.price, 0) }));
export const cloth: readonly string[] = WEAR_COLORS;
export const detectors = DETECTORS.map((d) => ({ key: d.key, name: d.name.en }));
/** The look of one single piece, as its serial number decides it in the game. */
export function piece(key: string, serial?: string): { grade: number; condition: string; colour: string } {
  const f = finish(key, serial); return { grade: f.grade, condition: grades[f.grade].en, colour: code(f.rgb ?? natural(key)) };
}
