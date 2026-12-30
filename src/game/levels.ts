// 定义十二关修行路线、固定波次和星级规则，让同一关的挑战可学习、可重试。
import type { PowerUp } from './rules';

export type Formation = 'pair' | 'line' | 'fan' | 'split';
export interface Level {
  id: string; chapter: number; name: string; lesson: string; hint: string;
  seconds: number; fruit: number; combo: number; stars: readonly [number, number];
  formations: readonly Formation[]; interval: number; bombs: boolean; powers: readonly PowerUp[];
}
export interface LevelRecord { stars: number; score: number; combo: number; attempts: number }
export interface LevelPerformance { score: number; sliced: number; combo: number; bombHits: number; elapsed: number }
export const CHAPTERS = [
  { name: '初见竹庭', short: '竹庭', subtitle: '让第一刀，落得漂亮。', color: '#b5d49a' },
  { name: '追风溪谷', short: '溪谷', subtitle: '看清落点，再借一阵风。', color: '#eac384' },
  { name: '听雨月林', short: '月林', subtitle: '在变化中，找到自己的节奏。', color: '#babbe6' },
] as const;

export const LEVELS: readonly Level[] = [
  { id: 'bamboo-1', chapter: 0, name: '第一刀', lesson: '看准，再划过', hint: '按住并划过水果。漏掉也没关系，先找到出刀的感觉。', seconds: 24, fruit: 12, combo: 0, stars: [210, 300], formations: ['pair', 'line'], interval: 2.5, bombs: false, powers: [] },
  { id: 'bamboo-2', chapter: 0, name: '连成一线', lesson: '一刀三果', hint: '等水果聚在一起，一次划过。连续切中 3 枚，会有连斩奖励。', seconds: 28, fruit: 18, combo: 3, stars: [300, 420], formations: ['line', 'line', 'fan'], interval: 2.4, bombs: false, powers: [] },
  { id: 'bamboo-3', chapter: 0, name: '左右逢源', lesson: '选好出刀方向', hint: '看下方先后提示，先切高处两枚，再转向另一侧低果。', seconds: 30, fruit: 24, combo: 3, stars: [400, 540], formations: ['split', 'line', 'split'], interval: 2.3, bombs: false, powers: [] },
  { id: 'bamboo-4', chapter: 0, name: '竹庭试炼', lesson: '会出刀，也会收刀', hint: '红色预警标记炸弹的出场位置。绕开它，触雷 3 次本关结束。', seconds: 32, fruit: 26, combo: 3, stars: [430, 600], formations: ['line', 'split', 'fan'], interval: 2.2, bombs: true, powers: [] },
  { id: 'valley-1', chapter: 1, name: '借风而起', lesson: '在弧顶出刀', hint: '沿扇形弧线切。留意炸弹预告的位置，靠近时提前收刀。', seconds: 32, fruit: 30, combo: 4, stars: [500, 660], formations: ['fan', 'line'], interval: 2.1, bombs: true, powers: [] },
  { id: 'valley-2', chapter: 1, name: '霜落一瞬', lesson: '先切缓速果', hint: '切开标有“缓速”的水果，让果阵慢下来，再寻找连斩。', seconds: 34, fruit: 32, combo: 4, stars: [540, 750], formations: ['fan', 'split', 'line'], interval: 1.94, bombs: true, powers: ['freeze'] },
  { id: 'valley-3', chapter: 1, name: '金色时机', lesson: '双倍时，多连斩', hint: '双倍持续 6 秒。看底部金色预告，从双倍果这端起刀。', seconds: 36, fruit: 34, combo: 4, stars: [700, 960], formations: ['line', 'fan', 'split'], interval: 1.90, bombs: true, powers: ['double'] },
  { id: 'valley-4', chapter: 1, name: '溪谷试炼', lesson: '慢下来，切得更多', hint: '缓速与双倍轮流出现。先判断炸弹位置，再利用道具创造连斩。', seconds: 38, fruit: 38, combo: 5, stars: [800, 1100], formations: ['split', 'fan', 'line'], interval: 1.9, bombs: true, powers: ['freeze', 'double'] },
  { id: 'moon-1', chapter: 2, name: '骤雨初至', lesson: '接住密集果阵', hint: '狂热开启后不再抛出新炸弹。场上已有的炸弹仍需避开。', seconds: 36, fruit: 42, combo: 5, stars: [750, 1020], formations: ['fan', 'line', 'split'], interval: 1.77, bombs: true, powers: ['frenzy'] },
  { id: 'moon-2', chapter: 2, name: '月下回旋', lesson: '判断，再衔接', hint: '两簇分刀切，遇到斜排或弧形，顺着果阵连切五枚。', seconds: 40, fruit: 46, combo: 5, stars: [900, 1250], formations: ['split', 'fan', 'split', 'line'], interval: 1.75, bombs: true, powers: ['freeze', 'double'] },
  { id: 'moon-3', chapter: 2, name: '一线流光', lesson: '让道具连起来', hint: '缓速、双倍、狂热依次登场。看清下一波，保持刀势。', seconds: 42, fruit: 52, combo: 5, stars: [1100, 1500], formations: ['line', 'split', 'fan'], interval: 1.68, bombs: true, powers: ['freeze', 'double', 'frenzy'] },
  { id: 'moon-4', chapter: 2, name: '出师一刀', lesson: '用自己的节奏收官', hint: '十二关的最后一程。把连斩、收刀和道具时机用在同一局里。', seconds: 45, fruit: 60, combo: 5, stars: [1350, 1800], formations: ['fan', 'split', 'line', 'fan'], interval: 1.56, bombs: true, powers: ['freeze', 'double', 'frenzy'] },
];

/** 按稳定标识读取关卡，未知存档标识不会误指向其他关。 */
export function findLevel(id: string | undefined): Level | undefined { return LEVELS.find((level: Level): boolean => level.id === id); }

/** 一星通关后开放下一关，已通关关卡始终可重玩。 */
export function levelUnlocked(level: Level, records: Record<string, LevelRecord>): boolean {
  const index = LEVELS.indexOf(level);
  if (index <= 0) return index === 0;
  return (records[level.id]?.stars ?? 0) > 0 || (records[LEVELS[index - 1].id]?.stars ?? 0) > 0;
}

/** 推荐首个已开放但未通关的关卡，全部完成后推荐最后一关。 */
export function recommendedLevel(records: Record<string, LevelRecord>): Level {
  return LEVELS.find((level: Level): boolean => !(records[level.id]?.stars) && levelUnlocked(level, records)) ?? LEVELS[LEVELS.length - 1];
}

/** 时间走完且完成双目标才通关，三星额外要求全程避弹。 */
export function levelStars(level: Level, result: LevelPerformance): number {
  if (result.elapsed < level.seconds || result.bombHits >= 3 || result.sliced < level.fruit || result.combo < level.combo) return 0;
  if (result.score >= level.stars[1] && result.bombHits === 0) return 3;
  return result.score >= level.stars[0] ? 2 : 1;
}

/** 输出与局内及结算共用的通关目标，避免多个入口规则漂移。 */
export function levelGoal(level: Level): string {
  return `切开 ${level.fruit} 枚水果${level.combo ? ` · 达成 ${level.combo} 连斩` : ''}`;
}

/** 固定每波的阵型、果数、道具和炸弹侧，重试时保持可学习的顺序。 */
export function levelWave(level: Level, wave: number): {
  formation: Formation; count: number; bomb: boolean; power?: PowerUp; powerSlot?: number; flights: Flight[];
} {
  const position = wave % level.formations.length;
  const formation = level.formations[position];
  const count = formation === 'pair' ? 2 : formation === 'split' ? 4 : 5;
  // 按同一阵型的出现次数换向，避免固定在偶数波的双簇总从同一侧出发。
  const cycle = Math.floor(wave / level.formations.length);
  let occurrence = 0;
  level.formations.forEach((kind, index) => {
    if (kind === formation) occurrence += cycle + Number(index < position);
  });
  const flights = Array.from({ length: count }, (_, slot) => levelFlight(level, formation, occurrence, slot, count));
  const pickup = Math.floor(wave / 3);
  const power = level.powers.length && wave % 3 === 1 ? level.powers[pickup % level.powers.length] : undefined;
  // 每轮道具序列换边，双倍果在混合关中也能从任一侧出现。
  const powerSlot = power ? (Math.floor(pickup / level.powers.length) % 2 ? count - 1 : 0) : undefined;
  return { formation, count, flights, bomb: level.bombs && wave >= 2 && wave % 3 === 2, power, powerSlot };
}

/** 各槽位相对首果的出场秒数、上升高度（屏高比）与水平速度（屏宽比/秒）。 */
interface Flight { delay: number; rise: number; drift: number }
/** 按阵型和出现次序计算同一波中各枚水果的抛出轨迹。 */
function levelFlight(level: Level, formation: Formation, occurrence: number, slot: number, count: number): Flight {
  const reverse = occurrence % 2 === 1;
  const order = reverse ? count - 1 - slot : slot;
  const t = order / (count - 1);
  const offset = slot - (count - 1) / 2;
  if (formation === 'pair') return { delay: t * 0.1, rise: 0.72 - t * 0.02, drift: 0 };
  if (formation === 'split') {
    // 两簇各自保留一刀双果，玩家可以分刀，也可以接一条斜线。
    const late = order >= 2;
    const gap = level.chapter === 0 ? 0.36 : 0.5;
    return { delay: late ? gap : 0, rise: late ? 0.46 : 0.75, drift: slot < 2 ? 0.035 : -0.035 };
  }
  if (formation === 'fan') {
    const edge = Math.abs(offset) / 2;
    const depth = level.chapter === 0 ? 0.16 : 0.31;
    const low = level.chapter === 2 && reverse ? 1 - edge : edge;
    return { delay: low * 0.22, rise: 0.76 - low * depth, drift: offset * 0.035 };
  }
  // 初学时保留平排；后续斜排随轮次换向，间隔穿插整排连斩机会。
  if (level.id === 'bamboo-1' || level.id === 'bamboo-2' || (level.chapter < 2 && occurrence % 3 === 0)) {
    return { delay: 0, rise: 0.72, drift: 0 };
  }
  return { delay: t * 0.48, rise: 0.76 - t * 0.32, drift: (reverse ? -1 : 1) * 0.055 };
}
