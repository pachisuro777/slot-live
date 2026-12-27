import { estimateSettings, getMachineSpec, PriorMode } from '../src/bayes';

// 再現性確保のためのシード固定疑似乱数生成器（Mulberry32）
function createRng(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 厳密な二項分布サンプリング（n回の独立試行）
function sampleBinomial(n: number, p: number, rng: () => number): number {
  let hits = 0;
  for (let i = 0; i < n; i++) {
    if (rng() < p) hits++;
  }
  return hits;
}

// コマンドライン引数の取得
// 使い方: npm run sim -- <機種ID> <回転数> <事前分布:strict|event|flat> <試行回数> <続行ボーダー割%>
const machineId = process.argv[2] || 'myjuggler6';
const games = Number(process.argv[3]) || 2000;
const prior = (process.argv[4] as PriorMode) || 'strict';
const trials = Number(process.argv[5]) || 2000;
const borderPayout = Number(process.argv[6]) || 100.0;

const spec = getMachineSpec(machineId);
if (!spec) {
  console.error(`エラー: 機種ID "${machineId}" が見つかりません。`);
  process.exit(1);
}

const rng = createRng(20261227);
const startTime = performance.now();

console.log('================================================================');
console.log(`【モンテカルロ検証】 ${spec.name} (${spec.type}タイプ / ${spec.settings.length}段階)`);
console.log(`条件: ${games}G到達時 | 事前分布: ${prior} | 各設定 ${trials}試行 | 続行ボーダー: ${borderPayout.toFixed(1)}%`);
console.log('================================================================');
console.log('設定 | 理論割  | 続行率  | 見切り率 | 平均推定割 | 平均4以上%');
console.log('-----|---------|---------|----------|------------|-----------');

let lowQuitSum = 0;
let lowCount = 0;
let highQuitSum = 0;
let highCount = 0;

for (let i = 0; i < spec.settings.length; i++) {
  const st = spec.settings[i];
  const pBig = spec.type === 'A' ? 1 / spec.bigDenom![i] : 1 / spec.hitDenom![i];
  const pReg = spec.type === 'A' ? 1 / spec.regDenom![i] : 0;

  let stayCount = 0;
  let sumExpPayout = 0;
  let sumP4Plus = 0;

  for (let t = 0; t < trials; t++) {
    const big = sampleBinomial(games, pBig, rng);
    const reg = spec.type === 'A' ? sampleBinomial(games, pReg, rng) : 0;

    const res = estimateSettings(spec, games, big, reg, { prior });
    if (!res) continue;

    if (res.expectedPayout >= borderPayout) {
      stayCount++;
    }
    sumExpPayout += res.expectedPayout;
    sumP4Plus += res.setting4PlusProb;
  }

  const stayRate = (stayCount / trials) * 100;
  const quitRate = 100 - stayRate;
  const avgExpPayout = sumExpPayout / trials;
  const avgP4Plus = sumP4Plus / trials;

  if (i < 2) {
    lowQuitSum += quitRate;
    lowCount++;
  }
  if (st >= 5) {
    highQuitSum += quitRate;
    highCount++;
  }

  console.log(
    ` 設${st} | ${spec.payout[i].toFixed(1).padStart(6)}% | ${stayRate.toFixed(1).padStart(6)}% | ${quitRate.toFixed(1).padStart(7)}% | ${avgExpPayout.toFixed(2).padStart(9)}% | ${avgP4Plus.toFixed(1).padStart(8)}%`
  );
}

const elapsedSec = ((performance.now() - startTime) / 1000).toFixed(2);
console.log('----------------------------------------------------------------');
console.log(`▶ 低設定(下位2設定)の平均見切り率（回避率）: ${(lowQuitSum / lowCount).toFixed(1)}%`);
console.log(`▶ 高設定(設定5・6)の平均見切り率（誤捨て率）: ${(highQuitSum / highCount).toFixed(1)}%`);
console.log(`実行時間: ${elapsedSec}秒`);