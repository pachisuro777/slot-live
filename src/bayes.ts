export type MachineType = 'A' | 'AT';
export type PriorMode = 'strict' | 'event' | 'flat';

export interface MachineSpec {
  id: string;
  name: string;
  type: MachineType;
  settings: number[];
  payout: number[];
  bigDenom?: number[];
  regDenom?: number[];
  grapeDenom?: number[];
  hitLabel?: string;
  hitDenom?: number[];
}

export interface BayesOptions {
  prior?: PriorMode;
  allowedSettings?: number[]; // 例: [4, 5, 6]（設定4以上濃厚）
}

export interface BayesResult {
  settings: number[];
  probs: number[];          // 各設定の事後確率(%)
  lowSettingProb: number;   // 下位2設定の残存確率(%)
  setting4PlusProb: number; // 設定4以上の合算確率(%)
  highSettingProb: number;  // 設定5・6の合算確率(%)
  expectedSetting: number;  // 期待設定
  expectedPayout: number;   // 期待機械割(%)
}

const S6 = [1, 2, 3, 4, 5, 6];
const S5_NO3 = [1, 2, 4, 5, 6];
const S5_NO1 = [2, 3, 4, 5, 6];

// machines-data.js v3.4.8 準拠 全40機種マスター
export const MACHINE_SPECS: MachineSpec[] = [
  // === Aタイプ（ジャグラー10機種 + ハナハナ1機種） ===
  {
    id: 'myjuggler6', name: 'マイジャグラーⅥ', type: 'A', settings: S6,
    payout: [97.0, 98.0, 99.9, 102.8, 105.3, 109.4],
    bigDenom: [273.1, 270.8, 266.4, 254.0, 240.1, 229.1],
    regDenom: [409.6, 385.5, 336.1, 290.0, 268.6, 229.1],
    grapeDenom: [5.90, 5.85, 5.80, 5.78, 5.76, 5.66],
  },
  {
    id: 'myjuggler5', name: 'マイジャグラーV', type: 'A', settings: S6,
    payout: [97.0, 98.0, 99.9, 102.8, 105.3, 109.4],
    bigDenom: [273.1, 270.8, 266.4, 254.0, 240.1, 229.1],
    regDenom: [409.6, 385.5, 336.1, 290.0, 268.6, 229.1],
    grapeDenom: [5.90, 5.85, 5.80, 5.78, 5.76, 5.66],
  },
  {
    id: 'neo_imjuggler', name: 'ネオアイムジャグラーEX', type: 'A', settings: S6,
    payout: [97.0, 98.0, 99.5, 101.1, 103.3, 105.5],
    bigDenom: [273.1, 269.7, 269.7, 259.0, 259.0, 255.0],
    regDenom: [439.8, 399.6, 331.0, 315.1, 255.0, 255.0],
    grapeDenom: [6.02, 6.02, 6.02, 6.02, 6.02, 5.78],
  },
  {
    id: 'imjuggler_ex', name: 'アイムジャグラーEX', type: 'A', settings: S6,
    payout: [97.0, 98.0, 99.5, 101.1, 103.3, 105.5],
    bigDenom: [273.1, 269.7, 269.7, 259.0, 259.0, 255.0],
    regDenom: [439.8, 399.6, 331.0, 315.1, 255.0, 255.0],
    grapeDenom: [6.02, 6.02, 6.02, 6.02, 6.02, 5.78],
  },
  {
    id: 'gogojuggler3', name: 'ゴーゴージャグラー3', type: 'A', settings: S6,
    payout: [97.2, 98.2, 99.4, 101.6, 103.8, 106.5],
    bigDenom: [259.0, 258.0, 257.0, 254.0, 247.3, 234.9],
    regDenom: [354.2, 332.7, 306.2, 268.6, 247.3, 234.9],
    grapeDenom: [6.25, 6.20, 6.15, 6.07, 6.00, 5.92],
  },
  {
    id: 'funkyjuggler2', name: 'ファンキージャグラー2', type: 'A', settings: S6,
    payout: [97.0, 98.5, 99.8, 102.0, 104.3, 109.0],
    bigDenom: [266.4, 259.0, 256.0, 249.2, 240.1, 219.9],
    regDenom: [439.8, 407.1, 366.1, 322.8, 299.3, 262.1],
    grapeDenom: [5.94, 5.92, 5.88, 5.83, 5.76, 5.67],
  },
  {
    id: 'happyjuggler_v3', name: 'ハッピージャグラーVⅢ', type: 'A', settings: S6,
    payout: [97.0, 98.1, 99.9, 102.9, 105.8, 108.4],
    bigDenom: [273.1, 270.8, 263.2, 254.0, 239.2, 226.0],
    regDenom: [397.2, 362.1, 332.7, 300.6, 273.1, 256.0],
    grapeDenom: [6.04, 6.01, 5.98, 5.86, 5.84, 5.82],
  },
  {
    id: 'jugglergirls_ss', name: 'ジャグラーガールズSS', type: 'A', settings: S6,
    payout: [97.0, 97.9, 99.9, 102.1, 104.0, 107.5],
    bigDenom: [273.1, 270.8, 260.1, 250.1, 243.6, 226.0],
    regDenom: [381.0, 350.5, 316.6, 281.3, 270.8, 252.1],
    grapeDenom: [6.01, 6.01, 6.01, 6.01, 5.92, 5.89],
  },
  {
    id: 'mrjuggler', name: 'ミスタージャグラー', type: 'A', settings: S6,
    payout: [97.0, 98.0, 99.8, 102.7, 105.5, 107.3],
    bigDenom: [268.6, 267.5, 260.1, 249.2, 240.9, 237.4],
    regDenom: [374.5, 354.2, 331.0, 291.3, 257.0, 237.4],
    grapeDenom: [6.24, 6.18, 6.14, 6.10, 6.06, 6.02],
  },
  {
    id: 'ultramiracle', name: 'ウルトラミラクルジャグラー', type: 'A', settings: S6,
    payout: [97.0, 98.1, 99.8, 102.1, 104.5, 108.1],
    bigDenom: [267.5, 261.1, 256.0, 242.7, 233.2, 216.3],
    regDenom: [425.6, 402.1, 350.5, 322.8, 297.9, 277.7],
    grapeDenom: [5.93, 5.93, 5.93, 5.93, 5.87, 5.81],
  },
  {
    id: 'hanahana_houou_tensho30', name: 'ハナハナホウオウ～天翔～-30', type: 'A', settings: S6,
    payout: [97.0, 99.0, 101.0, 103.0, 106.0, 109.0],
    bigDenom: [297.0, 284.0, 273.0, 262.0, 249.0, 236.0],
    regDenom: [496.0, 458.0, 425.0, 397.0, 366.0, 337.0],
  },

  // === AT機（29機種・6段階 / 5段階） ===
  {
    id: 'hokuto_l', name: 'スマスロ北斗の拳', type: 'AT', settings: S5_NO3,
    payout: [98.0, 98.9, 105.7, 110.0, 113.0],
    hitLabel: 'AT(BB)初当り', hitDenom: [383.4, 370.5, 297.8, 258.7, 235.1],
  },
  {
    id: 'tokyoghoul_l', name: 'L 東京喰種（スマスロ東京グール）', type: 'AT', settings: S6,
    payout: [97.5, 99.0, 101.6, 105.6, 110.3, 114.9],
    hitLabel: 'AT初当り', hitDenom: [394.4, 380.5, 357.0, 325.9, 291.2, 261.3],
  },
  {
    id: 'kabaneri_unato', name: 'スマスロ 甲鉄城のカバネリ 海門決戦', type: 'AT', settings: S6,
    payout: [97.5, 98.5, 100.8, 106.0, 111.0, 114.9],
    hitLabel: 'ボーナス初当り', hitDenom: [254.2, 242.3, 239.6, 214.0, 203.2, 195.1],
  },
  {
    id: 'kabaneri_65', name: 'パチスロ甲鉄城のカバネリ（6.5号機）', type: 'AT', settings: S6,
    payout: [97.8, 98.8, 100.7, 105.9, 108.4, 110.0],
    hitLabel: 'ボーナス初当り', hitDenom: [237.0, 230.7, 214.0, 186.5, 171.3, 151.3],
  },
  {
    id: 'otome5', name: 'L戦国乙女5 業火を穿つ宿焔の双刃', type: 'AT', settings: S6,
    payout: [97.9, 98.9, 101.0, 106.2, 111.1, 114.9],
    hitLabel: 'AT初当り', hitDenom: [359.5, 350.8, 332.5, 302.8, 281.0, 262.9],
  },
  {
    id: 'nangoku_sp', name: 'L南国育ち SPECIAL', type: 'AT', settings: S5_NO3,
    payout: [97.5, 98.6, 102.6, 105.0, 110.4],
    hitLabel: 'ボーナス初当り', hitDenom: [299.7, 296.2, 276.3, 269.1, 262.4],
  },
  {
    id: 'monkeyturn5', name: 'スマスロモンキーターンV', type: 'AT', settings: S5_NO3,
    payout: [97.9, 98.9, 104.5, 110.2, 114.9],
    hitLabel: 'AT初当り', hitDenom: [299.8, 295.5, 258.8, 235.7, 222.9],
  },
  {
    id: 'vvv2', name: 'Lパチスロ 革命機ヴァルヴレイヴ2', type: 'AT', settings: S5_NO3,
    payout: [97.7, 99.3, 104.7, 110.8, 114.9],
    hitLabel: '初当り合算', hitDenom: [476.0, 473.0, 464.0, 459.0, 456.0],
  },
  {
    id: 'lycoris_recoil', name: 'スマスロ リコリス・リコイル', type: 'AT', settings: S6,
    payout: [97.9, 98.9, 101.3, 106.1, 110.4, 114.6],
    hitLabel: 'AT初当り', hitDenom: [328.8, 323.4, 312.1, 288.3, 271.6, 256.7],
  },
  {
    id: 'sao2', name: 'スロット ソードアート・オンラインⅡ', type: 'AT', settings: S6,
    payout: [97.6, 98.8, 100.2, 105.3, 110.4, 114.9],
    hitLabel: 'AT初当り', hitDenom: [386.2, 364.3, 368.1, 326.8, 340.6, 269.6],
  },
  {
    id: 'hokuto_tensei2', name: 'スマスロ 北斗の拳 転生の章2', type: 'AT', settings: S6,
    payout: [97.6, 98.4, 100.7, 106.2, 111.1, 114.9],
    hitLabel: 'AT初当り', hitDenom: [366.0, 357.0, 336.3, 298.7, 283.2, 273.1],
  },
  {
    id: 'mh_rise', name: 'スマスロ モンスターハンターライズ', type: 'AT', settings: S6,
    payout: [97.9, 98.8, 100.3, 105.4, 110.1, 114.3],
    hitLabel: 'AT初当り', hitDenom: [309.5, 301.4, 290.8, 256.4, 237.1, 230.8],
  },
  {
    id: 'mh_rise_sunbreak', name: 'スマスロ モンスターハンターライズ：サンブレイク', type: 'AT', settings: S6,
    payout: [97.5, 98.8, 100.8, 105.2, 108.4, 112.4],
    hitLabel: 'AT初当り', hitDenom: [349.9, 337.0, 319.8, 283.6, 264.0, 242.3],
  },
  {
    id: 'milliongod_kiseki', name: 'スマスロ ミリオンゴッド-神々の軌跡-', type: 'AT', settings: S6,
    payout: [97.2, 99.1, 102.1, 106.9, 111.7, 114.6],
    hitLabel: 'AT初当り', hitDenom: [532.8, 420.4, 495.9, 338.4, 455.4, 294.8],
  },
  {
    id: 'godzilla_eva2', name: 'Ｌパチスロ ゴジラ対エヴァンゲリオン ２', type: 'AT', settings: S6,
    payout: [97.7, 98.9, 101.2, 105.8, 110.6, 114.9],
    hitLabel: 'ボーナス初当り', hitDenom: [234.2, 229.0, 221.8, 207.0, 201.5, 195.0],
  },
  {
    id: 'toaru_index2', name: 'スマスロ とある魔術の禁書目録2', type: 'AT', settings: S6,
    payout: [97.9, 98.7, 100.0, 104.5, 108.2, 113.3],
    hitLabel: 'AT初当り', hitDenom: [398.8, 394.5, 389.6, 369.5, 358.0, 338.4],
  },
  {
    id: 'shinuchi_yoshimune', name: '真打 吉宗', type: 'AT', settings: S6,
    payout: [97.8, 98.6, 101.0, 104.5, 108.0, 114.0],
    hitLabel: 'AT初当り', hitDenom: [488.9, 471.5, 438.5, 398.1, 377.0, 354.9],
  },
  {
    id: 'magia_record', name: 'スマスロ マギアレコード 魔法少女まどか☆マギカ外伝', type: 'AT', settings: S6,
    payout: [97.6, 98.9, 102.0, 106.0, 110.4, 114.9],
    hitLabel: 'ボーナス初当り', hitDenom: [240.6, 236.1, 222.8, 208.5, 195.1, 184.3],
  },
  {
    id: 'aobuta', name: 'L青春ブタ野郎はバニーガール先輩の夢を見ない', type: 'AT', settings: S5_NO1,
    payout: [98.1, 99.3, 105.3, 108.4, 110.3],
    hitLabel: 'AT初当り', hitDenom: [350.8, 336.5, 295.1, 274.6, 207.8],
  },
  {
    id: 'mahoako', name: 'L魔法少女にあこがれて', type: 'AT', settings: S6,
    payout: [97.6, 98.8, 100.5, 105.0, 110.2, 112.0],
    hitLabel: 'CZ合算', hitDenom: [357.0, 333.8, 310.7, 273.3, 243.0, 235.4],
  },
  {
    id: 'karakuri2', name: 'Lパチスロ からくりサーカス2', type: 'AT', settings: S6,
    payout: [97.7, 98.8, 101.2, 104.3, 110.5, 114.9],
    hitLabel: 'AT初当り', hitDenom: [519.0, 504.0, 474.0, 458.0, 430.0, 410.0],
  },
  {
    id: 'enen2', name: 'Lパチスロ 炎炎ノ消防隊2', type: 'AT', settings: S6,
    payout: [97.7, 98.8, 101.2, 105.6, 110.2, 114.9],
    hitLabel: 'ボーナス初当り', hitDenom: [272.0, 269.0, 257.0, 242.0, 236.0, 227.0],
  },
  {
    id: 'kokaku', name: 'スマスロ 攻殻機動隊', type: 'AT', settings: S6,
    payout: [97.9, 98.7, 100.8, 104.9, 109.3, 112.2],
    hitLabel: 'AT初当り', hitDenom: [336.3, 332.0, 319.6, 298.7, 285.8, 278.0],
  },
  {
    id: 'ragnarok', name: 'スマスロ ラグナドール', type: 'AT', settings: S6,
    payout: [97.6, 98.8, 100.3, 105.7, 110.5, 114.5],
    hitLabel: 'AT初当り', hitDenom: [326.4, 317.2, 307.7, 271.2, 260.8, 258.3],
  },
  {
    id: 'tolove87', name: 'L ToLOVEるダークネス TRANCE ver.8.7', type: 'AT', settings: S5_NO1,
    payout: [98.0, 99.0, 103.1, 110.3, 112.0],
    hitLabel: 'AT初当り', hitDenom: [353.3, 346.3, 328.9, 312.3, 307.6],
  },
  {
    id: 'world_daistar', name: 'スロット ワールドダイスター', type: 'AT', settings: S6,
    payout: [97.8, 98.8, 101.1, 104.0, 107.0, 112.4],
    hitLabel: 'ボーナス初当り', hitDenom: [306.5, 297.1, 284.1, 262.1, 257.1, 246.6],
  },
  {
    id: 'kanokari', name: 'Lパチスロ 彼女、お借りします', type: 'AT', settings: S6,
    payout: [97.7, 98.7, 101.0, 105.5, 110.4, 114.9],
    hitLabel: 'ボーナス初当り', hitDenom: [269.0, 263.0, 254.0, 235.0, 231.0, 226.0],
  },
  {
    id: 'sengoku_collection6', name: '戦国コレクション6', type: 'AT', settings: S6,
    payout: [97.9, 99.1, 100.9, 106.0, 110.1, 114.9],
    hitLabel: 'AT初当り', hitDenom: [363.6, 350.4, 329.8, 289.4, 268.5, 252.2],
  },
  {
    id: 'chibariyo2', name: 'チバリヨ2', type: 'AT', settings: S5_NO3,
    payout: [97.3, 99.3, 104.7, 109.6, 114.9],
    hitLabel: 'ボーナス初当り', hitDenom: [328.0, 314.4, 281.1, 263.3, 224.8],
  },
];

export function getMachineSpec(nameOrId: string): MachineSpec | undefined {
  return MACHINE_SPECS.find((m) => m.id === nameOrId || m.name === nameOrId);
}

/**
 * 対数尤度（Log-Sum-Exp）を用いたベイズ推定（Aタイプ・AT機・5/6段階設定対応）
 * ※AT機の場合は big 引数を「初当り回数」として扱う
 */
export function getPriorDistribution(spec: MachineSpec, mode: PriorMode = 'flat'): number[] {
  const n = spec.settings.length;
  if (mode === 'flat') {
    return Array(n).fill(1 / n);
  }
  if (n === 5) {
    return mode === 'strict'
      ? [0.50, 0.36, 0.09, 0.035, 0.015]
      : [0.25, 0.25, 0.22, 0.16, 0.12];
  }
  if (spec.type === 'A') {
    return mode === 'strict'
      ? [0.48, 0.37, 0.08, 0.05, 0.015, 0.005]
      : [0.25, 0.25, 0.15, 0.15, 0.12, 0.08];
  }
  return mode === 'strict'
    ? [0.46, 0.36, 0.09, 0.06, 0.02, 0.01]
    : [0.24, 0.24, 0.14, 0.16, 0.13, 0.09];
}

/**
 * 対数尤度（Log-Sum-Exp）を用いたベイズ推定
 * 事前分布（strict/event/flat）および確定演出フィルタ（allowedSettings）対応
 */
export function estimateSettings(
  spec: MachineSpec | undefined,
  games: number,
  big: number,
  reg: number,
  optionsOrUnused?: BayesOptions | number
): BayesResult | null {
  if (!spec || games <= 0) return null;

  const options: BayesOptions =
    typeof optionsOrUnused === 'object' && optionsOrUnused !== null ? optionsOrUnused : {};
  const priorMode: PriorMode = options.prior ?? 'flat';
  const priorArr = getPriorDistribution(spec, priorMode);
  const allowed = options.allowedSettings;

  const nStages = spec.settings.length;
  const safeBig = Math.min(Math.max(0, big), games);
  const safeReg = Math.min(Math.max(0, reg), games);

  const logPosteriors: number[] = [];

  for (let i = 0; i < nStages; i++) {
    const st = spec.settings[i];
    if (allowed && allowed.length > 0 && !allowed.includes(st)) {
      logPosteriors.push(-Infinity);
      continue;
    }

    const pPrior = priorArr[i] > 0 ? priorArr[i] : 1e-12;
    let lp = Math.log(pPrior);

    if (spec.type === 'A' && spec.bigDenom && spec.regDenom) {
      const pBig = 1 / spec.bigDenom[i];
      const pReg = 1 / spec.regDenom[i];
      lp +=
        safeBig * Math.log(pBig) +
        (games - safeBig) * Math.log(1 - pBig) +
        safeReg * Math.log(pReg) +
        (games - safeReg) * Math.log(1 - pReg);
    } else if (spec.type === 'AT' && spec.hitDenom) {
      const pHit = 1 / spec.hitDenom[i];
      lp +=
        safeBig * Math.log(pHit) +
        (games - safeBig) * Math.log(1 - pHit);
    }

    logPosteriors.push(lp);
  }

  const maxLP = Math.max(...logPosteriors);
  if (!Number.isFinite(maxLP)) return null;

  const weights = logPosteriors.map((lp) => (Number.isFinite(lp) ? Math.exp(lp - maxLP) : 0));
  const sumWeights = weights.reduce((acc, w) => acc + w, 0);
  if (sumWeights <= 0) return null;

  const probs = weights.map((w) => (w / sumWeights) * 100);

  let lowSettingProb = 0;
  let setting4PlusProb = 0;
  let highSettingProb = 0;
  let expectedSetting = 0;
  let expectedPayout = 0;

  for (let i = 0; i < nStages; i++) {
    const pRatio = probs[i] / 100;
    const st = spec.settings[i];
    if (i < 2) lowSettingProb += probs[i];
    if (st >= 4) setting4PlusProb += probs[i];
    if (st >= 5) highSettingProb += probs[i];
    expectedSetting += pRatio * st;
    expectedPayout += pRatio * spec.payout[i];
  }

  return {
    settings: spec.settings,
    probs,
    lowSettingProb,
    setting4PlusProb,
    highSettingProb,
    expectedSetting,
    expectedPayout,
  };
}
export interface BalanceSimResult {
  remainingGames: number;
  trials: number;
  p10: number;      // 下振れ目安（10%点・差枚）
  median: number;   // 中央値（50%点・差枚）
  p90: number;      // 上振れ目安（90%点・差枚）
  winRate: number;  // プラス収支率（%）
}

function createMulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 事後確率に基づく残りG数の簡易モンテカルロ収支予測（ブラウザ用軽量版）
 */
export function simulateRemainingBalance(
  spec: MachineSpec,
  result: BayesResult,
  remainingGames = 2000,
  trials = 1000
): BalanceSimResult {
  const rng = createMulberry32(20261227);
  const totalIn = remainingGames * 3;
  // 2,000Gあたりの標準偏差目安（Aタイプ: 650枚 / AT機: 1,500枚）を √(G/2000) でスケーリング
  const baseSigma = spec.type === 'AT' ? 1500 : 650;
  const sigma = baseSigma * Math.sqrt(remainingGames / 2000);

  // 累積分布（CDF）を作成
  const cdf: number[] = [];
  let acc = 0;
  for (const p of result.probs) {
    acc += p / 100;
    cdf.push(acc);
  }
  if (cdf.length > 0) cdf[cdf.length - 1] = 1.0;

  const samples: number[] = new Array(trials);
  let wins = 0;

  for (let t = 0; t < trials; t++) {
    // 1. 事後確率から真の設定をサンプリング
    const r = rng();
    let idx = cdf.findIndex((c) => r <= c);
    if (idx < 0) idx = cdf.length - 1;

    // 2. 期待差枚 + Box-Muller法による正規乱数ノイズ
    const mean = totalIn * (spec.payout[idx] / 100 - 1);
    const u1 = Math.max(1e-12, rng());
    const u2 = rng();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    const diff = mean + z * sigma;

    samples[t] = diff;
    if (diff > 0) wins++;
  }

  samples.sort((a, b) => a - b);

  return {
    remainingGames,
    trials,
    p10: Math.round(samples[Math.floor(trials * 0.1)]),
    median: Math.round(samples[Math.floor(trials * 0.5)]),
    p90: Math.round(samples[Math.floor(trials * 0.9)]),
    winRate: (wins / trials) * 100,
  };
}