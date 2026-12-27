export interface MachineSpec {
  id: string;
  name: string;
  // 各設定（設定1〜6）の確率分母（例: 273.1 は 1/273.1 を意味する）
  bigDenom: [number, number, number, number, number, number];
  regDenom: [number, number, number, number, number, number];
  grapeDenom?: [number, number, number, number, number, number];
}

export interface BayesResult {
  probs: [number, number, number, number, number, number]; // 設定1〜6の事後確率(%)
  highSettingProb: number; // 設定5+6の合算確率(%)
  expectedSetting: number; // 期待設定（1.00〜6.00）
}

// 機種マスタ（既存の slot-tool のスペック値に合わせて追加・調整してください）
export const MACHINE_SPECS: MachineSpec[] = [
  {
    id: 'myjug5',
    name: 'マイジャグラーV',
    bigDenom: [273.1, 270.8, 266.4, 254.0, 240.1, 229.1],
    regDenom: [409.6, 385.5, 336.1, 290.0, 268.6, 229.1],
    grapeDenom: [5.90, 5.85, 5.80, 5.78, 5.76, 5.66],
  },
  {
    id: 'imjug',
    name: 'アイムジャグラーEX',
    bigDenom: [273.1, 269.7, 269.7, 259.0, 259.0, 255.0],
    regDenom: [439.8, 399.6, 331.0, 315.1, 255.0, 255.0],
    grapeDenom: [6.02, 6.02, 6.02, 6.02, 6.02, 5.78],
  },
  {
    id: 'funky2',
    name: 'ファンキージャグラー2',
    bigDenom: [266.4, 259.0, 256.0, 249.2, 240.1, 219.9],
    regDenom: [439.8, 407.1, 366.1, 322.8, 299.3, 262.1],
  },
];

export function getMachineSpec(nameOrId: string): MachineSpec | undefined {
  return MACHINE_SPECS.find((m) => m.id === nameOrId || m.name === nameOrId);
}

/**
 * 対数尤度を用いた6段階設定ベイズ推定（事前分布は均等 1/6）
 */
export function estimateSettings(
  spec: MachineSpec | undefined,
  games: number,
  big: number,
  reg: number,
  grape = 0
): BayesResult | null {
  if (!spec || games <= 0) return null;

  // 矛盾データ（ボーナス合算が総回転数を超える等）のガード
  const safeBig = Math.min(Math.max(0, big), games);
  const safeReg = Math.min(Math.max(0, reg), games);
  const safeGrape = Math.min(Math.max(0, grape), games);

  const logLikelihoods: number[] = [];

  for (let i = 0; i < 6; i++) {
    const pBig = 1 / spec.bigDenom[i];
    const pReg = 1 / spec.regDenom[i];

    // 二項分布の対数尤度（定数項は正規化で消えるため省略）
    let ll =
      safeBig * Math.log(pBig) +
      (games - safeBig) * Math.log(1 - pBig) +
      safeReg * Math.log(pReg) +
      (games - safeReg) * Math.log(1 - pReg);

    // ぶどう回数（>0）が入力されており、機種にぶどう確率定義がある場合に加算
    if (safeGrape > 0 && spec.grapeDenom) {
      const pGrape = 1 / spec.grapeDenom[i];
      ll +=
        safeGrape * Math.log(pGrape) +
        (games - safeGrape) * Math.log(1 - pGrape);
    }

    logLikelihoods.push(ll);
  }

  // Log-Sum-Exp による正規化（アンダーフロー防止）
  const maxLL = Math.max(...logLikelihoods);
  const weights = logLikelihoods.map((ll) => Math.exp(ll - maxLL));
  const sumWeights = weights.reduce((acc, w) => acc + w, 0);

  const probs = weights.map((w) => (w / sumWeights) * 100) as [
    number,
    number,
    number,
    number,
    number,
    number
  ];

  const highSettingProb = probs[4] + probs[5];
  const expectedSetting = probs.reduce((acc, p, idx) => acc + (p / 100) * (idx + 1), 0);

  return { probs, highSettingProb, expectedSetting };
}