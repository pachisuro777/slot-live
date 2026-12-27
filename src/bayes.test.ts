import { describe, expect, it } from 'vitest';
import { estimateSettings, getMachineSpec, MACHINE_SPECS } from './bayes';

describe('Slot Live Bayes Engine (クオンツ基盤検証)', () => {
  it('全40機種のパラメータ配列長が設定段階数と一致していること', () => {
    expect(MACHINE_SPECS.length).toBe(40);
    for (const m of MACHINE_SPECS) {
      const n = m.settings.length;
      expect(m.payout.length).toBe(n);
      if (m.type === 'A') {
        expect(m.bigDenom?.length).toBe(n);
        expect(m.regDenom?.length).toBe(n);
      } else {
        expect(m.hitDenom?.length).toBe(n);
      }
    }
  });

  it('マイジャグラーⅥ：高設定域データで設定5・6確率が上昇し、事後確率の合計が100%になること', () => {
    const spec = getMachineSpec('myjuggler6');
    const res = estimateSettings(spec, 4000, 18, 17, { prior: 'flat' });
    expect(res).not.toBeNull();
    const sum = res!.probs.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(100, 5);
    expect(res!.highSettingProb).toBeGreaterThan(50);
    expect(res!.expectedPayout).toBeGreaterThan(102);
  });

  it('事前分布の効果：同じ序盤データでも strict(通常日) の方が event(特定日) より期待割が低く算出されること', () => {
    const spec = getMachineSpec('myjuggler6');
    const resStrict = estimateSettings(spec, 1000, 4, 4, { prior: 'strict' });
    const resEvent = estimateSettings(spec, 1000, 4, 4, { prior: 'event' });
    expect(resStrict!.expectedPayout).toBeLessThan(resEvent!.expectedPayout);
  });

  it('5段階AT機（スマスロ北斗の拳）：設定3が除外され、確定演出フィルタが機能すること', () => {
    const spec = getMachineSpec('hokuto_l');
    const res = estimateSettings(spec, 3000, 10, 0, {
      prior: 'strict',
      allowedSettings: [4, 5, 6],
    });
    expect(res!.settings).toEqual([1, 2, 4, 5, 6]);
    expect(res!.probs[0]).toBe(0); // 設定1
    expect(res!.probs[1]).toBe(0); // 設定2
    expect(res!.setting4PlusProb).toBeCloseTo(100, 5);
  });

  it('超大回転数（100,000G）でもアンダーフロー（NaN）が発生しないこと', () => {
    const spec = getMachineSpec('myjuggler6');
    const res = estimateSettings(spec, 100000, 436, 436, { prior: 'strict' });
    expect(res).not.toBeNull();
    expect(Number.isNaN(res!.expectedPayout)).toBe(false);
    expect(res!.probs[5]).toBeGreaterThan(95);
  });
});