// 验证旧存档可推导成就，并避免将分数或未完成对局误算为累计切果。
import { describe, expect, it } from 'vitest';
import { achievements } from '../src/game/achievements';
import { defaultSave, readSave } from '../src/storage';

describe('真实战绩成就', (): void => {
  it('新玩家的所有成就均未解锁', (): void => {
    expect(achievements(defaultSave()).every((item): boolean => item.value < item.target)).toBe(true);
  });
  it('旧存档无需迁移即可解锁对应成就，连斩取所有模式最高值', (): void => {
    const save = defaultSave(); save.totalFruit = 100;
    save.records.classic = { score: 200, combo: 3, rounds: 1 };
    save.records.arcade = { score: 1000, combo: 5, rounds: 1 };
    save.records.zen.rounds = 1;
    const restored = readSave({ getItem: (): string => JSON.stringify(save) });
    expect(achievements(restored).filter((item): boolean => item.value >= item.target).map((item): string => item.id))
      .toEqual(['first', 'hundred', 'combo', 'explorer', 'classic']);
    expect(achievements(restored).find((item): boolean => item.id === 'thousand')?.value).toBe(100);
  });
});
