import { useEffect, useRef, useState } from 'react';

interface CounterSlot {
  id: string;
  label: string;
  count: number;
}

interface SupportTabProps {
  totalInvestYen: number;
  onChangeTotalInvest: (nextYen: number) => void;
  store: string;
  machine: string;
  unitNo: string;
  currentGames: number;
  currentBig: number;
  currentReg: number;
  isAT: boolean;
  playStatus: 'playing' | 'break' | 'done';
  breakStart: string;
  breakMins: number;
  onVibrate: () => void;
  onToast: (msg: string) => void;
}

const RATE_OPTIONS = [
  { label: '等価 (5.0枚)', yenPerMedal: 20, lendPer1k: 50 },
  { label: '5.2枚', yenPerMedal: 100 / 5.2, lendPer1k: 46 },
  { label: '5.6枚', yenPerMedal: 100 / 5.6, lendPer1k: 46 },
  { label: '6.0枚', yenPerMedal: 100 / 6.0, lendPer1k: 46 },
] as const;

const DEFAULT_COUNTERS: CounterSlot[] = [
  { id: 'c1', label: 'ぶどう', count: 0 },
  { id: 'c2', label: 'レア役', count: 0 },
  { id: 'c3', label: '示唆', count: 0 },
];

function loadCounters(): CounterSlot[] {
  try {
    const raw = localStorage.getItem('sl_support_counters');
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed) && parsed.length === 3) return parsed;
  } catch {
    // ignore
  }
  return DEFAULT_COUNTERS;
}

function calcMinutesUntil(targetHHMM: string, now: Date): number | null {
  const parts = targetHHMM.split(':').map(Number);
  if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return null;
  const target = new Date(now);
  target.setHours(parts[0], parts[1], 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 60000);
}

function calcBreakReturnHHMM(startHHMM: string, mins: number): string {
  const parts = startHHMM.split(':').map(Number);
  if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return '--:--';
  const total = parts[0] * 60 + parts[1] + mins;
  const hh = Math.floor((total % 1440) / 60);
  const mm = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export default function SupportTab({
  totalInvestYen,
  onChangeTotalInvest,
  store,
  machine,
  unitNo,
  currentGames,
  currentBig,
  currentReg,
  isAT,
  playStatus,
  breakStart,
  breakMins,
  onVibrate,
  onToast,
}: SupportTabProps) {
  const [openCards, setOpenCards] = useState<Record<string, boolean>>({
    balance: true,
    counter: false,
    grape: false,
    smartAt: false,
    ceiling: false,
    time: false,
    summary: false,
  });

  // タップ時クリア前の元値を保持（未入力で離れた際の復元用）
  const prevValRef = useRef<Record<string, string>>({});

  // ① 簡易収支＆損益分岐 ＋ ④ 貯メダル再プレイ枠 ＋ ⑤ 軍資金上限
  const [medalsInput, setMedalsInput] = useState<string>(() => localStorage.getItem('sl_support_medals') || '0');
  const [rateIdx, setRateIdx] = useState<number>(() => Number(localStorage.getItem('sl_support_rate_idx')) || 0);
  const [replayMedals, setReplayMedals] = useState<number>(() => Number(localStorage.getItem('sl_support_replay_medals')) || 0);
  const [replayLimit, setReplayLimit] = useState<number>(() => {
    const v = localStorage.getItem('sl_support_replay_limit');
    return v !== null ? Number(v) : 460;
  });
  const [budgetLimitYen, setBudgetLimitYen] = useState<number>(() => Number(localStorage.getItem('sl_support_budget_yen')) || 0);

  // ② 汎用カウンター
  const [counters, setCounters] = useState<CounterSlot[]>(() => loadCounters());
  const [customDenom, setCustomDenom] = useState<string>('');

  // ③ ぶどう逆算（Aタイプ向け）
  const [bigPayInput, setBigPayInput] = useState<string>(() => localStorage.getItem('sl_grape_big_pay') || '240');
  const [regPayInput, setRegPayInput] = useState<string>(() => localStorage.getItem('sl_grape_reg_pay') || '96');
  const bigPay = Number(bigPayInput || prevValRef.current.bigPay || 240) || 0;
  const regPay = Number(regPayInput || prevValRef.current.regPay || 96) || 0;

  // ④ スマスロ・AT機向け（スルー回数・AT間G・有利区間差枚）
  const [throughCount, setThroughCount] = useState<number>(() => Number(localStorage.getItem('sl_at_through')) || 0);
  const [atGapGames, setAtGapGames] = useState<string>(() => localStorage.getItem('sl_at_gap_g') || '0');
  const [yuuriDiff, setYuuriDiff] = useState<string>(() => localStorage.getItem('sl_at_yuuri_diff') || '0');

  // ⑤ 天井・ゾーン必要投資概算
  const [ceilCurG, setCeilCurG] = useState<string>(String(currentGames || 0));
  const [ceilTargetG, setCeilTargetG] = useState<string>('1000');
  const [basePer1k, setBasePer1k] = useState<string>('32');

  // ⑥ 閉店・休憩残り時間
  const [closeTime, setCloseTime] = useState<string>(() => localStorage.getItem('sl_close_time') || '22:45');
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(t);
  }, []);

  const toggleCard = (key: string) => {
    onVibrate();
    setOpenCards((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // --- ① 収支＆貯メダル＆軍資金計算 ---
  const medals = Math.max(0, Math.floor(Number(medalsInput) || 0));
  const rate = RATE_OPTIONS[rateIdx] || RATE_OPTIONS[0];
  const netMedals = medals - replayMedals;
  const payoutYen = Math.round(netMedals * rate.yenPerMedal);
  const profitYen = payoutYen - totalInvestYen;
  const breakEvenMedals = replayMedals + (totalInvestYen > 0 ? Math.ceil(totalInvestYen / rate.yenPerMedal) : 0);
  const needMoreMedals = Math.max(0, breakEvenMedals - medals);
  const replayRemain = replayLimit > 0 ? Math.max(0, replayLimit - replayMedals) : null;

  const budgetRatio = budgetLimitYen > 0 ? totalInvestYen / budgetLimitYen : 0;
  const budgetAlertLevel = budgetRatio >= 1 ? 'danger' : budgetRatio >= 0.8 ? 'warn' : 'none';

  const updateReplayMedals = (next: number) => {
    const clamped = Math.max(0, Math.floor(next));
    setReplayMedals(clamped);
    localStorage.setItem('sl_support_replay_medals', String(clamped));
  };

  // --- ② カウンター ---
  const updateCounters = (next: CounterSlot[]) => {
    setCounters(next);
    try {
      localStorage.setItem('sl_support_counters', JSON.stringify(next));
    } catch {
      // ignore
    }
  };
  const denomGames = customDenom.trim() !== '' ? Math.max(0, Math.floor(Number(customDenom) || 0)) : currentGames;

  // --- ③ ぶどう逆算（Aタイプ） ---
  const cashInvestMedals = Math.round((totalInvestYen / 1000) * rate.lendPer1k);
  const totalInMedals = cashInvestMedals + replayMedals;
  const diffMedals = medals - totalInMedals;
  // 通常3枚掛けベースでの簡易逆算（リプレイ1/7.3、チェリー2枚×1/35 を標準近似）
  let grapeProbText = '---';
  let estBaseText = '---';
  if (currentGames > 0) {
    const bonusOut = currentBig * bigPay + currentReg * regPay;
    const replayOut = (currentGames / 7.3) * 3;
    const cherryOut = (currentGames / 35.0) * 2;
    const grapeOut = diffMedals + currentGames * 3 - bonusOut - replayOut - cherryOut;
    const grapeCount = grapeOut / 8;
    if (grapeCount > 0) {
      grapeProbText = `1/${(currentGames / grapeCount).toFixed(2)}`;
    }
    const netNormalConsume = currentGames * 3 - (bonusOut - diffMedals);
    if (netNormalConsume > 0) {
      estBaseText = `${((currentGames / netNormalConsume) * 50).toFixed(1)}G/50枚`;
    }
  }

  // --- ④ スマスロ・AT ---
  const yuuriNum = Number(yuuriDiff) || 0;
  const toTsuranuki = Math.max(0, 2400 - yuuriNum);

  // --- ⑤ 天井計算 ---
  const cCur = Math.max(0, Math.floor(Number(ceilCurG) || 0));
  const cTgt = Math.max(0, Math.floor(Number(ceilTargetG) || 0));
  const cBase = Math.max(10, Number(basePer1k) || 32);
  const remainG = Math.max(0, cTgt - cCur);
  const needYen = remainG > 0 ? Math.ceil(remainG / cBase) * 1000 : 0;

  // --- ⑥ 残り時間 ---
  const closeDiffMin = calcMinutesUntil(closeTime, now);
  const closeRemainText =
    closeDiffMin === null
      ? '--'
      : closeDiffMin <= 0
        ? '閉店時刻を過ぎています'
        : `あと ${Math.floor(closeDiffMin / 60)}時間 ${closeDiffMin % 60}分`;
  const estPlayableGames = closeDiffMin && closeDiffMin > 0 ? Math.floor((closeDiffMin / 60) * 750) : 0;
  const breakReturnHHMM = playStatus === 'break' && breakStart ? calcBreakReturnHHMM(breakStart, breakMins) : '';
  const breakDiffMin = breakReturnHHMM ? calcMinutesUntil(breakReturnHHMM, now) : null;

  // --- ⑦ 当日サマリーコピー ---
  const handleCopyDaySummary = async () => {
    onVibrate();
    const today = new Date().toLocaleDateString('ja-JP');
    const unitLabel = unitNo ? ` #${unitNo}` : '';
    const statLine = isAT
      ? `${currentGames}G / 初当り ${currentBig}`
      : `${currentGames}G / B${currentBig} R${currentReg}`;

    let memoLines: string[] = [];
    try {
      const raw = localStorage.getItem('sl_personal_memo_logs');
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoLines = parsed
          .slice(0, 15)
          .reverse()
          .map((l: { time?: string; text?: string }) => `  [${l.time || '--:--'}] ${l.text || ''}`);
      }
    } catch {
      // ignore
    }

    const lines = [
      `【実戦サマリー】${today}`,
      `店舗: ${store || '未設定'}`,
      `機種: ${machine}${unitLabel}`,
      `データ: ${statLine}`,
      `現金投資: ¥${totalInvestYen.toLocaleString()} / 貯メダル投資: ${replayMedals}枚`,
      `持ちメダル: ${medals}枚 (${rate.label})`,
      `実収支: ${profitYen >= 0 ? '+' : ''}¥${profitYen.toLocaleString()}`,
    ];
    if (memoLines.length > 0) {
      lines.push('--- スロメモ ---');
      lines.push(...memoLines);
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onToast('📋 当日サマリーをコピーしました');
    } catch {
      onToast('⚠️ クリップボードへのコピーに失敗しました');
    }
  };

  return (
    <div>
      <div className="row space-between mb-8">
        <div>
          <strong style={{ fontSize: '0.92rem', color: '#38bdf8' }}>🛠 実戦サポート</strong>
          <span className="muted" style={{ fontSize: '0.72rem', marginLeft: '6px' }}>
            （個人用・端末内保存）
          </span>
        </div>
      </div>

      {/* ① 簡易収支＆損益分岐（貯メダル再プレイ枠＋軍資金アラート統合） */}
      <div
        className="card"
        style={{
          borderColor:
            budgetAlertLevel === 'danger'
              ? '#ef4444'
              : budgetAlertLevel === 'warn'
                ? '#f59e0b'
                : undefined,
          boxShadow:
            budgetAlertLevel === 'danger'
              ? '0 0 0 1px rgba(239,68,68,0.4)'
              : budgetAlertLevel === 'warn'
                ? '0 0 0 1px rgba(245,158,11,0.35)'
                : undefined,
        }}
      >
        <div
          className="row space-between"
          style={{ cursor: 'pointer' }}
          onClick={() => toggleCard('balance')}
        >
          <strong style={{ fontSize: '0.86rem', color: '#34d399' }}>
            💴 簡易収支 ＆ 損益分岐
          </strong>
          <span style={{ fontSize: '0.82rem', fontWeight: 800, color: profitYen >= 0 ? '#34d399' : '#f87171', fontVariantNumeric: 'tabular-nums' }}>
            {profitYen >= 0 ? `+¥${profitYen.toLocaleString()}` : `-¥${Math.abs(profitYen).toLocaleString()}`}{' '}
            <span className="muted" style={{ fontSize: '0.72rem' }}>{openCards.balance ? '▲' : '▼'}</span>
          </span>
        </div>

        {budgetAlertLevel !== 'none' && (
          <div
            style={{
              marginTop: '6px',
              padding: '5px 8px',
              borderRadius: '6px',
              fontSize: '0.72rem',
              fontWeight: 700,
              background: budgetAlertLevel === 'danger' ? 'rgba(239,68,68,0.18)' : 'rgba(245,158,11,0.18)',
              color: budgetAlertLevel === 'danger' ? '#fca5a5' : '#fde68a',
            }}
          >
            {budgetAlertLevel === 'danger'
              ? `🚨 軍資金上限（¥${budgetLimitYen.toLocaleString()}）に到達しました！`
              : `⚠️ 軍資金上限の ${Math.round(budgetRatio * 100)}% に到達（上限 ¥${budgetLimitYen.toLocaleString()}）`}
          </div>
        )}

        {openCards.balance && (
          <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
            {/* 現金投資 */}
            <div className="row space-between mb-8">
              <div>
                <div className="muted" style={{ fontSize: '0.7rem' }}>現金投資（スロメモ連動）</div>
                <div style={{ fontSize: '1.06rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                  ¥{totalInvestYen.toLocaleString()}
                </div>
              </div>
              <div className="row" style={{ gap: '4px' }}>
                <button type="button" className="btn-sm" onClick={() => { onVibrate(); onChangeTotalInvest(totalInvestYen + 1000); }}>
                  +1k
                </button>
                <button type="button" className="btn-sm" onClick={() => { onVibrate(); onChangeTotalInvest(totalInvestYen + 5000); }}>
                  +5k
                </button>
                <button type="button" className="btn-sm" style={{ background: '#475569' }} onClick={() => { onVibrate(); onChangeTotalInvest(Math.max(0, totalInvestYen - 1000)); }}>
                  -1k
                </button>
              </div>
            </div>

            {/* 貯メダル再プレイ枠 */}
            <div
              className="mb-8"
              style={{
                background: '#0b1120',
                border: '1px solid #1e293b',
                borderRadius: '8px',
                padding: '7px 9px',
              }}
            >
              <div className="row space-between mb-6" style={{ marginBottom: '6px' }}>
                <div>
                  <span className="muted" style={{ fontSize: '0.7rem' }}>貯メダル再プレイ: </span>
                  <strong style={{ fontSize: '0.88rem', color: '#38bdf8', fontVariantNumeric: 'tabular-nums' }}>
                    {replayMedals}枚
                  </strong>
                  {replayRemain !== null && (
                    <span className="muted" style={{ fontSize: '0.68rem', marginLeft: '6px' }}>
                      (残り {replayRemain}枚)
                    </span>
                  )}
                </div>
                <select
                  value={replayLimit}
                  style={{ width: 'auto', minHeight: '26px', padding: '2px 6px', fontSize: '0.68rem' }}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setReplayLimit(v);
                    localStorage.setItem('sl_support_replay_limit', String(v));
                  }}
                >
                  <option value={460}>上限460枚</option>
                  <option value={500}>上限500枚</option>
                  <option value={0}>上限なし</option>
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px' }}>
                <button type="button" className="btn-sm" style={{ minHeight: '30px', fontSize: '0.72rem' }} onClick={() => { onVibrate(); updateReplayMedals(replayMedals + 46); }}>
                  +46
                </button>
                <button type="button" className="btn-sm" style={{ minHeight: '30px', fontSize: '0.72rem' }} onClick={() => { onVibrate(); updateReplayMedals(replayMedals + 50); }}>
                  +50
                </button>
                <button type="button" className="btn-sm" style={{ minHeight: '30px', fontSize: '0.72rem', background: '#475569' }} onClick={() => { onVibrate(); updateReplayMedals(replayMedals - 46); }}>
                  -46
                </button>
                <button type="button" className="btn-sm" style={{ minHeight: '30px', fontSize: '0.72rem', background: '#334155' }} onClick={() => { onVibrate(); updateReplayMedals(0); }}>
                  0戻し
                </button>
              </div>
            </div>

            {/* 持ちメダル・交換率・軍資金上限 */}
            <div className="row mb-8" style={{ gap: '6px' }}>
              <div style={{ flex: 1 }}>
                <label className="label">持ちメダル</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.medals || String(medals)}
                  value={medalsInput}
                  onFocus={() => {
                    prevValRef.current.medals = medalsInput || '0';
                    setMedalsInput('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    setMedalsInput(v);
                    if (v !== '') localStorage.setItem('sl_support_medals', v);
                  }}
                  onBlur={() => {
                    const next = medalsInput.trim() === '' ? (prevValRef.current.medals || '0') : medalsInput;
                    setMedalsInput(next);
                    localStorage.setItem('sl_support_medals', next);
                  }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">交換率</label>
                <select
                  value={rateIdx}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    setRateIdx(idx);
                    localStorage.setItem('sl_support_rate_idx', String(idx));
                  }}
                >
                  {RATE_OPTIONS.map((r, i) => (
                    <option key={r.label} value={i}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">軍資金上限</label>
                <select
                  value={budgetLimitYen}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setBudgetLimitYen(v);
                    localStorage.setItem('sl_support_budget_yen', String(v));
                  }}
                >
                  <option value={0}>OFF</option>
                  <option value={10000}>1万円</option>
                  <option value={20000}>2万円</option>
                  <option value={30000}>3万円</option>
                  <option value={50000}>5万円</option>
                  <option value={80000}>8万円</option>
                  <option value={100000}>10万円</option>
                </select>
              </div>
            </div>

            <div
              style={{
                background: '#0b1120',
                border: '1px solid #1e293b',
                borderRadius: '8px',
                padding: '9px 10px',
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: '8px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div>
                <div className="muted" style={{ fontSize: '0.68rem' }}>実収支（貯メダル相殺済）</div>
                <div style={{ fontSize: '0.98rem', fontWeight: 800, color: profitYen >= 0 ? '#34d399' : '#f87171' }}>
                  {profitYen >= 0 ? `+¥${profitYen.toLocaleString()}` : `-¥${Math.abs(profitYen).toLocaleString()}`}
                </div>
              </div>
              <div>
                <div className="muted" style={{ fontSize: '0.68rem' }}>プラマイゼロ目安</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 800, color: needMoreMedals === 0 ? '#34d399' : '#fbbf24' }}>
                  {totalInvestYen === 0 && replayMedals === 0
                    ? '投資0'
                    : needMoreMedals === 0
                      ? '✅ プラス圏到達'
                      : `あと ${needMoreMedals.toLocaleString()}枚`}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ② ぶどう（小役）逆算ツール（Aタイプ向け） */}
      <div className="card">
        <div
          className="row space-between"
          style={{ cursor: 'pointer' }}
          onClick={() => toggleCard('grape')}
        >
          <strong style={{ fontSize: '0.86rem', color: '#a78bfa' }}>
            🍇 ぶどう逆算ツール（Aタイプ）
          </strong>
          <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#cbd5e1', fontVariantNumeric: 'tabular-nums' }}>
            {grapeProbText} <span className="muted">{openCards.grape ? '▲' : '▼'}</span>
          </span>
        </div>

        {openCards.grape && (
          <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
            <div className="muted mb-8" style={{ fontSize: '0.7rem', lineHeight: 1.45 }}>
              稼働タブ（{currentGames}G / B{currentBig} R{currentReg}）と収支の差枚（{diffMedals >= 0 ? `+${diffMedals}` : diffMedals}枚）から自動逆算します。
            </div>
            <div className="row mb-8" style={{ gap: '6px' }}>
              <div style={{ flex: 1 }}>
                <label className="label">BIG払出枚数</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.bigPay || bigPayInput || '240'}
                  value={bigPayInput}
                  onFocus={() => {
                    prevValRef.current.bigPay = bigPayInput || '240';
                    setBigPayInput('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    setBigPayInput(v);
                    if (v !== '') localStorage.setItem('sl_grape_big_pay', v);
                  }}
                  onBlur={() => {
                    const next = bigPayInput.trim() === '' ? (prevValRef.current.bigPay || '240') : bigPayInput;
                    setBigPayInput(next);
                    localStorage.setItem('sl_grape_big_pay', next);
                  }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">REG払出枚数</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.regPay || regPayInput || '96'}
                  value={regPayInput}
                  onFocus={() => {
                    prevValRef.current.regPay = regPayInput || '96';
                    setRegPayInput('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    setRegPayInput(v);
                    if (v !== '') localStorage.setItem('sl_grape_reg_pay', v);
                  }}
                  onBlur={() => {
                    const next = regPayInput.trim() === '' ? (prevValRef.current.regPay || '96') : regPayInput;
                    setRegPayInput(next);
                    localStorage.setItem('sl_grape_reg_pay', next);
                  }}
                />
              </div>
            </div>
            <div
              style={{
                background: '#0b1120',
                border: '1px solid #1e293b',
                borderRadius: '8px',
                padding: '9px 10px',
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: '8px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div>
                <div className="muted" style={{ fontSize: '0.68rem' }}>ぶどう逆算確率</div>
                <div style={{ fontSize: '1.08rem', fontWeight: 900, color: '#a78bfa' }}>{grapeProbText}</div>
              </div>
              <div>
                <div className="muted" style={{ fontSize: '0.68rem' }}>実質ベース目安</div>
                <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#38bdf8' }}>{estBaseText}</div>
              </div>
            </div>
            <div className="muted" style={{ fontSize: '0.66rem', marginTop: '6px' }}>
              ※チェリー取りこぼし・1枚掛け等で誤差が出るため目安として活用してください。
            </div>
          </div>
        )}
      </div>

      {/* ③ スマスロ・AT機向け「AT間ハマり＆スルー回数」メモ */}
      <div className="card">
        <div
          className="row space-between"
          style={{ cursor: 'pointer' }}
          onClick={() => toggleCard('smartAt')}
        >
          <strong style={{ fontSize: '0.86rem', color: '#fb7185' }}>
            ⚡ AT間ハマり ＆ スルー回数
          </strong>
          <span className="muted" style={{ fontSize: '0.72rem', fontVariantNumeric: 'tabular-nums' }}>
            {throughCount}スルー / AT間{atGapGames}G {openCards.smartAt ? '▲' : '▼'}
          </span>
        </div>

        {openCards.smartAt && (
          <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
            <div className="row space-between mb-8">
              <div>
                <div className="muted" style={{ fontSize: '0.7rem' }}>現在のスルー回数</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#fb7185', fontVariantNumeric: 'tabular-nums' }}>
                  {throughCount} スルー
                </div>
              </div>
              <div className="row" style={{ gap: '4px' }}>
                <button
                  type="button"
                  className="btn-sm"
                  style={{ background: 'linear-gradient(180deg, #e11d48, #be123c)' }}
                  onClick={() => {
                    onVibrate();
                    const next = throughCount + 1;
                    setThroughCount(next);
                    localStorage.setItem('sl_at_through', String(next));
                  }}
                >
                  +1
                </button>
                <button
                  type="button"
                  className="btn-sm"
                  style={{ background: '#475569' }}
                  onClick={() => {
                    onVibrate();
                    const next = Math.max(0, throughCount - 1);
                    setThroughCount(next);
                    localStorage.setItem('sl_at_through', String(next));
                  }}
                >
                  -1
                </button>
                <button
                  type="button"
                  className="btn-sm"
                  style={{ background: '#334155' }}
                  onClick={() => {
                    onVibrate();
                    setThroughCount(0);
                    localStorage.setItem('sl_at_through', '0');
                  }}
                >
                  リセット
                </button>
              </div>
            </div>

            <div className="row mb-8" style={{ gap: '6px' }}>
              <div style={{ flex: 1 }}>
                <label className="label">AT間累計G数</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.atGap || atGapGames || '0'}
                  value={atGapGames}
                  onFocus={() => {
                    prevValRef.current.atGap = atGapGames || '0';
                    setAtGapGames('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    setAtGapGames(v);
                    if (v !== '') localStorage.setItem('sl_at_gap_g', v);
                  }}
                  onBlur={() => {
                    const next = atGapGames.trim() === '' ? (prevValRef.current.atGap || '0') : atGapGames;
                    setAtGapGames(next);
                    localStorage.setItem('sl_at_gap_g', next);
                  }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">有利区間目安差枚</label>
                <input
                  type="text"
                  inputMode="text"
                  placeholder={prevValRef.current.yuuri || yuuriDiff || '例：+1200 / -800'}
                  value={yuuriDiff}
                  onFocus={() => {
                    prevValRef.current.yuuri = yuuriDiff || '0';
                    setYuuriDiff('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9+-]/g, '');
                    setYuuriDiff(v);
                    if (v !== '') localStorage.setItem('sl_at_yuuri_diff', v);
                  }}
                  onBlur={() => {
                    const next = yuuriDiff.trim() === '' ? (prevValRef.current.yuuri || '0') : yuuriDiff;
                    setYuuriDiff(next);
                    localStorage.setItem('sl_at_yuuri_diff', next);
                  }}
                />
              </div>
            </div>
            <div style={{ fontSize: '0.74rem', color: '#cbd5e1', background: '#0b1120', padding: '6px 9px', borderRadius: '6px', fontVariantNumeric: 'tabular-nums' }}>
              ツラヌキ目安 (+2400枚) まで：{' '}
              <strong style={{ color: toTsuranuki <= 500 ? '#34d399' : '#fbbf24' }}>
                あと約 {toTsuranuki.toLocaleString()}枚
              </strong>
            </div>
          </div>
        )}
      </div>

      {/* ④ 汎用ワンタップカウンター（小役・示唆） */}
      <div className="card">
        <div
          className="row space-between"
          style={{ cursor: 'pointer' }}
          onClick={() => toggleCard('counter')}
        >
          <strong style={{ fontSize: '0.86rem', color: '#38bdf8' }}>
            🔢 汎用ワンタップカウンター
          </strong>
          <span className="muted" style={{ fontSize: '0.72rem' }}>
            分母 {denomGames}G {openCards.counter ? '▲' : '▼'}
          </span>
        </div>

        {openCards.counter && (
          <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
            <div className="row space-between mb-8" style={{ gap: '6px' }}>
              <span className="muted" style={{ fontSize: '0.7rem' }}>
                稼働G数({currentGames}G)と自動連動。別分母にする場合のみ右へ入力:
              </span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder={`${currentGames}`}
                value={customDenom}
                style={{ width: '82px', minHeight: '32px', padding: '4px 8px', fontSize: '0.78rem' }}
                onChange={(e) => setCustomDenom(e.target.value.replace(/[^0-9]/g, ''))}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {counters.map((c, idx) => {
                const prob = denomGames > 0 && c.count > 0 ? `1/${(denomGames / c.count).toFixed(1)}` : '---';
                return (
                  <div
                    key={c.id}
                    style={{
                      background: '#0b1120',
                      border: '1px solid #1e293b',
                      borderRadius: '8px',
                      padding: '8px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <input
                      type="text"
                      value={c.label}
                      style={{ width: '78px', minHeight: '34px', padding: '4px 6px', fontSize: '0.76rem' }}
                      onChange={(e) => {
                        const next = counters.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x));
                        updateCounters(next);
                      }}
                    />
                    <div style={{ flex: 1, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
                      <div style={{ fontSize: '1.08rem', fontWeight: 900, color: '#f8fafc' }}>{c.count}</div>
                      <div style={{ fontSize: '0.7rem', color: '#34d399', fontWeight: 700 }}>{prob}</div>
                    </div>
                    <button
                      type="button"
                      className="btn-sm"
                      style={{ minWidth: '48px', minHeight: '42px', fontSize: '0.96rem', background: 'linear-gradient(180deg, #0ea5e9, #0284c7)' }}
                      onClick={() => {
                        onVibrate();
                        const next = counters.map((x, i) => (i === idx ? { ...x, count: x.count + 1 } : x));
                        updateCounters(next);
                      }}
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      className="btn-sm"
                      style={{ minWidth: '34px', minHeight: '42px', background: '#334155' }}
                      onClick={() => {
                        onVibrate();
                        const next = counters.map((x, i) => (i === idx ? { ...x, count: Math.max(0, x.count - 1) } : x));
                        updateCounters(next);
                      }}
                    >
                      -1
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              className="btn-sm"
              style={{ width: '100%', marginTop: '8px', background: '#334155' }}
              onClick={() => {
                if (!window.confirm('カウンターの回数をすべて 0 にリセットしますか？')) return;
                onVibrate();
                updateCounters(counters.map((c) => ({ ...c, count: 0 })));
              }}
            >
              全カウントをリセット
            </button>
          </div>
        )}
      </div>

      {/* ⑤ 天井・ゾーン到達までの必要投資概算 */}
      <div className="card">
        <div
          className="row space-between"
          style={{ cursor: 'pointer' }}
          onClick={() => toggleCard('ceiling')}
        >
          <strong style={{ fontSize: '0.86rem', color: '#fbbf24' }}>
            🎯 天井・ゾーン必要投資概算
          </strong>
          <span className="muted" style={{ fontSize: '0.72rem' }}>
            残り {remainG}G / 約¥{needYen.toLocaleString()} {openCards.ceiling ? '▲' : '▼'}
          </span>
        </div>

        {openCards.ceiling && (
          <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
            <div className="row mb-8" style={{ gap: '6px', alignItems: 'flex-end' }}>
              <div style={{ flex: 1 }}>
                <label className="label">現在G数</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.ceilCur || ceilCurG || '0'}
                  value={ceilCurG}
                  onFocus={() => {
                    prevValRef.current.ceilCur = ceilCurG || '0';
                    setCeilCurG('');
                  }}
                  onChange={(e) => setCeilCurG(e.target.value.replace(/[^0-9]/g, ''))}
                  onBlur={() => {
                    if (ceilCurG.trim() === '') setCeilCurG(prevValRef.current.ceilCur || '0');
                  }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">目標G (天井)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.ceilTgt || ceilTargetG || '1000'}
                  value={ceilTargetG}
                  onFocus={() => {
                    prevValRef.current.ceilTgt = ceilTargetG || '1000';
                    setCeilTargetG('');
                  }}
                  onChange={(e) => setCeilTargetG(e.target.value.replace(/[^0-9]/g, ''))}
                  onBlur={() => {
                    if (ceilTargetG.trim() === '') setCeilTargetG(prevValRef.current.ceilTgt || '1000');
                  }}
                />
              </div>
              <div style={{ flex: 0.8 }}>
                <label className="label">ベース/1k</label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={prevValRef.current.base || basePer1k || '32'}
                  value={basePer1k}
                  onFocus={() => {
                    prevValRef.current.base = basePer1k || '32';
                    setBasePer1k('');
                  }}
                  onChange={(e) => setBasePer1k(e.target.value.replace(/[^0-9.]/g, ''))}
                  onBlur={() => {
                    if (basePer1k.trim() === '') setBasePer1k(prevValRef.current.base || '32');
                  }}
                />
              </div>
            </div>
            <div className="row space-between" style={{ gap: '8px' }}>
              <button
                type="button"
                className="btn-sm"
                onClick={() => {
                  onVibrate();
                  setCeilCurG(String(currentGames));
                }}
              >
                稼働G ({currentGames}G) を反映
              </button>
              <div style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                <span style={{ fontSize: '0.76rem', color: '#cbd5e1' }}>残り {remainG}G → </span>
                <strong style={{ fontSize: '1.05rem', color: '#fbbf24' }}>
                  約 {(needYen / 1000).toFixed(0)}k (¥{needYen.toLocaleString()})
                </strong>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ⑥ 休憩・閉店 残り時間チェック */}
      <div className="card">
        <div
          className="row space-between"
          style={{ cursor: 'pointer' }}
          onClick={() => toggleCard('time')}
        >
          <strong style={{ fontSize: '0.86rem', color: '#c084fc' }}>
            ⏰ 休憩・閉店 残り時間チェック
          </strong>
          <span className="muted" style={{ fontSize: '0.72rem' }}>
            {closeRemainText} {openCards.time ? '▲' : '▼'}
          </span>
        </div>

        {openCards.time && (
          <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
            {playStatus === 'break' && breakReturnHHMM && (
              <div
                className="mb-8"
                style={{
                  background: 'rgba(245,158,11,0.14)',
                  border: '1px solid rgba(245,158,11,0.5)',
                  borderRadius: '8px',
                  padding: '8px 10px',
                  fontSize: '0.8rem',
                }}
              >
                ☕ 休憩戻り予定: <strong style={{ color: '#fbbf24' }}>{breakReturnHHMM}</strong>
                {breakDiffMin !== null && (
                  <span style={{ marginLeft: '8px', fontWeight: 800, color: breakDiffMin <= 5 ? '#f87171' : '#fde68a' }}>
                    ({breakDiffMin > 0 ? `あと ${breakDiffMin}分` : '戻り時刻を過ぎています'})
                  </span>
                )}
              </div>
            )}

            <div className="row space-between" style={{ gap: '8px' }}>
              <div>
                <label className="label">閉店時刻</label>
                <input
                  type="time"
                  value={closeTime}
                  style={{ minHeight: '38px', padding: '4px 8px' }}
                  onChange={(e) => {
                    setCloseTime(e.target.value);
                    localStorage.setItem('sl_close_time', e.target.value);
                  }}
                />
              </div>
              <div style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#f8fafc' }}>{closeRemainText}</div>
                {estPlayableGames > 0 && (
                  <div className="muted" style={{ fontSize: '0.72rem' }}>
                    消化目安: 約 {estPlayableGames.toLocaleString()}G (750G/h換算)
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ⑦ 稼働終了時「当日サマリー」ワンタップコピー */}
      <div className="card">
        <div className="row space-between" style={{ gap: '8px' }}>
          <div>
            <strong style={{ fontSize: '0.84rem', color: '#e2e8f0' }}>📋 当日サマリー持ち帰り</strong>
            <div className="muted" style={{ fontSize: '0.68rem' }}>
              稼働データ・収支・スロメモを整形コピー
            </div>
          </div>
          <button
            type="button"
            className="btn-sm"
            style={{
              minHeight: '36px',
              padding: '6px 12px',
              background: 'linear-gradient(180deg, #0ea5e9, #0284c7)',
              whiteSpace: 'nowrap',
            }}
            onClick={handleCopyDaySummary}
          >
            📋 コピー
          </button>
        </div>
      </div>
    </div>
  );
}
