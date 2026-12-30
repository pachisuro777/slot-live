import { useEffect, useRef, useState } from 'react';
import SupportToolModals from './support/SupportToolModals';
import Phase2ToolModals from './support/Phase2ToolModals';
import {
  DEFAULT_CHECKLIST,
  DEFAULT_COUNTERS,
  DEFAULT_VISIBLE_TOOLS,
  PRESET_VISIBLE_TOOLS,
  RATE_OPTIONS,
  SUPPORT_CATEGORIES,
  SUPPORT_TOOLS,
  calcBreakReturnHHMM,
  calcMinutesUntil,
  safeSetItem,
  type BaseSample,
  type ChecklistItem,
  type HitLogEntry,
  type PersonalMemoLog,
  type CounterSlot,
  type SupportToolId,
  type UnitHistoryEntry,
} from './support/types';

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
  probText: string;
  expectedPayout: number | null;
  signalLabel: string | null;
  signalColor: string | null;
  playStatus: 'playing' | 'break' | 'done';
  breakStart: string;
  breakMins: number;
  onVibrate: () => void;
  onToast: (msg: string) => void;
  onOpenMyAnalysis: () => void;
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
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
  probText,
  expectedPayout,
  signalLabel,
  signalColor,
  playStatus,
  breakStart,
  breakMins,
  onVibrate,
  onToast,
  onOpenMyAnalysis,
}: SupportTabProps) {
  const prevValRef = useRef<Record<string, string>>({});

  // モーダル制御（方式A）
  const [activeTool, setActiveTool] = useState<SupportToolId | null>(null);
  const [showVisibilityModal, setShowVisibilityModal] = useState<boolean>(false);
  const [visibleTools, setVisibleTools] = useState<Record<SupportToolId, boolean>>(() => ({
    ...DEFAULT_VISIBLE_TOOLS,
    ...loadJson<Partial<Record<SupportToolId, boolean>>>('sl_support_visible_tools', {}),
  }));

  // ① 収支・端数メダル・貯メダル・軍資金
  const [medalsInput, setMedalsInput] = useState<string>(() => localStorage.getItem('sl_support_medals') || '0');
  const [rateIdx, setRateIdx] = useState<number>(() => Number(localStorage.getItem('sl_support_rate_idx')) || 0);
  const [exchangeUnit, setExchangeUnit] = useState<number>(() => Number(localStorage.getItem('sl_support_exchange_unit')) || 1000);
  const [replayMedals, setReplayMedals] = useState<number>(() => Number(localStorage.getItem('sl_support_replay_medals')) || 0);
  const [replayLimit, setReplayLimit] = useState<number>(() => {
    const v = localStorage.getItem('sl_support_replay_limit');
    return v !== null ? Number(v) : 460;
  });
  const [budgetLimitYen, setBudgetLimitYen] = useState<number>(() => Number(localStorage.getItem('sl_support_budget_yen')) || 0);

  // ② カウンター
  const [counters, setCounters] = useState<CounterSlot[]>(() => {
    const loaded = loadJson<CounterSlot[]>('sl_support_counters', DEFAULT_COUNTERS);
    return Array.isArray(loaded) && loaded.length === 3 ? loaded : DEFAULT_COUNTERS;
  });
  const [customDenom, setCustomDenom] = useState<string>('');

  // ③ ぶどう逆算
  const [bigPayInput, setBigPayInput] = useState<string>(() => localStorage.getItem('sl_grape_big_pay') || '240');
  const [regPayInput, setRegPayInput] = useState<string>(() => localStorage.getItem('sl_grape_reg_pay') || '96');
  const bigPay = Number(bigPayInput || prevValRef.current.bigPay || 240) || 0;
  const regPay = Number(regPayInput || prevValRef.current.regPay || 96) || 0;

  // ④ AT間・スルー
  const [throughCount, setThroughCount] = useState<number>(() => Number(localStorage.getItem('sl_at_through')) || 0);
  const [atGapGames, setAtGapGames] = useState<string>(() => localStorage.getItem('sl_at_gap_g') || '0');
  const [yuuriDiff, setYuuriDiff] = useState<string>(() => localStorage.getItem('sl_at_yuuri_diff') || '0');

  // ⑤ 天井
  const [ceilCurG, setCeilCurG] = useState<string>(String(currentGames || 0));
  const [ceilTargetG, setCeilTargetG] = useState<string>('1000');
  const [basePer1k, setBasePer1k] = useState<string>('32');

  // ⑥ 閉店・休憩
  const [closeTime, setCloseTime] = useState<string>(() => localStorage.getItem('sl_close_time') || '22:45');
  const [now, setNow] = useState<Date>(() => new Date());

  // ⑦ 台移動ミニ履歴 & ⑧ ヤメ時チェックリスト
  const [unitHistory, setUnitHistory] = useState<UnitHistoryEntry[]>(() =>
    loadJson<UnitHistoryEntry[]>('sl_support_unit_history', [])
  );
  const [checklist, setChecklist] = useState<ChecklistItem[]>(() =>
    loadJson<ChecklistItem[]>('sl_support_checklist', DEFAULT_CHECKLIST)
  );

  // Phase 2: 実測ベース & 初当り履歴
  const [baseStartG, setBaseStartG] = useState<string>(() => localStorage.getItem('sl_support_base_start') || '0');
  const [baseSamples, setBaseSamples] = useState<BaseSample[]>(() =>
    loadJson<BaseSample[]>('sl_support_base_samples', [])
  );
  const [hitLogs, setHitLogs] = useState<HitLogEntry[]>(() =>
    loadJson<HitLogEntry[]>('sl_support_hit_logs', [])
  );
  const [memoLogs, setMemoLogs] = useState<PersonalMemoLog[]>(() =>
    loadJson<PersonalMemoLog[]>('sl_personal_memo_logs', [])
  );

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(t);
  }, []);

  const saveVisibleTools = (next: Record<SupportToolId, boolean>) => {
    setVisibleTools(next);
    try {
      safeSetItem('sl_support_visible_tools', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const updateReplayMedals = (next: number) => {
    const clamped = Math.max(0, Math.floor(next));
    setReplayMedals(clamped);
    safeSetItem('sl_support_replay_medals', String(clamped));
  };

  const updateCounters = (next: CounterSlot[]) => {
    setCounters(next);
    try {
      safeSetItem('sl_support_counters', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const saveUnitHistory = (next: UnitHistoryEntry[]) => {
    setUnitHistory(next);
    try {
      safeSetItem('sl_support_unit_history', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const saveChecklist = (next: ChecklistItem[]) => {
    setChecklist(next);
    try {
      safeSetItem('sl_support_checklist', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const saveBaseSamples = (next: BaseSample[]) => {
    setBaseSamples(next);
    try {
      safeSetItem('sl_support_base_samples', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const saveHitLogs = (next: HitLogEntry[]) => {
    setHitLogs(next);
    try {
      safeSetItem('sl_support_hit_logs', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const saveMemoLogs = (next: PersonalMemoLog[]) => {
    setMemoLogs(next);
    try {
      safeSetItem('sl_personal_memo_logs', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  // --- 各種リアルタイム計算 ---
  const medals = Math.max(0, Math.floor(Number(medalsInput || prevValRef.current.medals || 0) || 0));
  const rate = RATE_OPTIONS[rateIdx] || RATE_OPTIONS[0];
  const netMedals = medals - replayMedals;
  const payoutYen = Math.round(netMedals * rate.yenPerMedal);
  const profitYen = payoutYen - totalInvestYen;
  const breakEvenMedals = replayMedals + (totalInvestYen > 0 ? Math.ceil(totalInvestYen / rate.yenPerMedal) : 0);
  const needMoreMedals = Math.max(0, breakEvenMedals - medals);

  // 端数メダル＆換金単位
  const rawGrossYen = medals * rate.yenPerMedal;
  const exchangeableYen = Math.floor(rawGrossYen / exchangeUnit) * exchangeUnit;
  const medalsUsedForExchange = Math.ceil(exchangeableYen / rate.yenPerMedal);
  const remainderMedals = Math.max(0, medals - medalsUsedForExchange);
  const nextUnitTotalMedals = Math.ceil((exchangeableYen + exchangeUnit) / rate.yenPerMedal);
  const needForNextUnit = medals > 0 ? Math.max(0, nextUnitTotalMedals - medals) : 0;

  // 軍資金アラート
  const budgetRatio = budgetLimitYen > 0 ? totalInvestYen / budgetLimitYen : 0;
  const budgetAlertLevel = budgetRatio >= 1 ? 'danger' : budgetRatio >= 0.8 ? 'warn' : 'none';

  // ぶどう逆算
  const cashInvestMedals = Math.round((totalInvestYen / 1000) * rate.lendPer1k);
  const diffMedals = medals - (cashInvestMedals + replayMedals);
  let grapeProbText = '---';
  let estBaseText = '---';
  if (currentGames > 0) {
    const bonusOut = currentBig * bigPay + currentReg * regPay;
    const replayOut = (currentGames / 7.3) * 3;
    const cherryOut = (currentGames / 35.0) * 2;
    const grapeOut = diffMedals + currentGames * 3 - bonusOut - replayOut - cherryOut;
    const grapeCount = grapeOut / 8;
    if (grapeCount > 0) grapeProbText = `1/${(currentGames / grapeCount).toFixed(2)}`;
    const netNormalConsume = bonusOut - diffMedals;
    if (netNormalConsume > 0) estBaseText = `${((currentGames / netNormalConsume) * 50).toFixed(1)}G/50枚`;
  }

  // AT・スルー
  const yuuriNum = Number(yuuriDiff) || 0;
  const toTsuranuki = Math.max(0, 2400 - yuuriNum);

  // カウンター分母
  const denomGames = customDenom.trim() !== '' ? Math.max(0, Math.floor(Number(customDenom) || 0)) : currentGames;

  // 天井
  const cCur = Math.max(0, Math.floor(Number(ceilCurG) || 0));
  const cTgt = Math.max(0, Math.floor(Number(ceilTargetG) || 0));
  const cBase = Math.max(10, Number(basePer1k) || 32);
  const remainG = Math.max(0, cTgt - cCur);
  const needYen = remainG > 0 ? Math.ceil(remainG / cBase) * 1000 : 0;

  // 閉店・休憩
  const closeDiffMin = calcMinutesUntil(closeTime, now);
  const closeRemainText =
    closeDiffMin === null
      ? '--'
      : closeDiffMin <= 0
        ? '閉店時刻超過'
        : `${Math.floor(closeDiffMin / 60)}時間${closeDiffMin % 60}分`;
  const estPlayableGames = closeDiffMin && closeDiffMin > 0 ? Math.floor((closeDiffMin / 60) * 750) : 0;
  const breakReturnHHMM = playStatus === 'break' && breakStart ? calcBreakReturnHHMM(breakStart, breakMins) : '';
  const breakDiffMin = breakReturnHHMM ? calcMinutesUntil(breakReturnHHMM, now) : null;

  // === コクピット拡張指標（v2.6.0） ===
  // ① 実測機械割（%）
  const actualPayoutPct =
    currentGames > 0 ? ((currentGames * 3 + diffMedals) / (currentGames * 3)) * 100 : null;
  // ③ 本日トータル収支（台移動履歴＋現在台）
  const historyProfitYen = unitHistory.reduce((s, h) => s + (h.recoverYen - h.investYen), 0);
  const todayTotalProfitYen = historyProfitYen + profitYen;
  // ⑤ 実測ベース平均 & 汎用カウンター1枠目
  const avgRealBase =
    baseSamples.length > 0
      ? baseSamples.reduce((s, x) => s + x.deltaG, 0) / baseSamples.length
      : null;
  const firstCounter = counters[0];
  const firstCounterProb =
    denomGames > 0 && firstCounter && firstCounter.count > 0
      ? `1/${(denomGames / firstCounter.count).toFixed(1)}`
      : '---';

  // ④ ライブ・アラート帯（条件該当時のみ点灯）
  const liveAlerts: { level: 'danger' | 'warn'; text: string; target: SupportToolId }[] = [];
  if (budgetAlertLevel === 'danger') {
    liveAlerts.push({
      level: 'danger',
      text: `🚨 軍資金上限（¥${budgetLimitYen.toLocaleString()}）到達`,
      target: 'balance',
    });
  } else if (budgetAlertLevel === 'warn') {
    liveAlerts.push({
      level: 'warn',
      text: `⚠️ 軍資金 ${Math.round(budgetRatio * 100)}%到達（上限 ¥${budgetLimitYen.toLocaleString()}）`,
      target: 'balance',
    });
  }
  if (playStatus === 'break' && breakDiffMin !== null && breakDiffMin <= 5) {
    liveAlerts.push({
      level: breakDiffMin <= 0 ? 'danger' : 'warn',
      text:
        breakDiffMin <= 0
          ? `☕ 休憩戻り時刻（${breakReturnHHMM}）を超過`
          : `☕ 休憩戻りまであと ${breakDiffMin}分（${breakReturnHHMM}）`,
      target: 'time',
    });
  }
  if (closeDiffMin !== null && closeDiffMin > 0 && closeDiffMin <= 60) {
    liveAlerts.push({
      level: closeDiffMin <= 30 ? 'danger' : 'warn',
      text: `⏰ 閉店まで残り ${closeDiffMin}分（取り切り注意）`,
      target: 'time',
    });
  }
  if (cTgt > 0 && remainG > 0 && remainG <= 200) {
    liveAlerts.push({
      level: 'warn',
      text: `🎯 天井まで残り ${remainG}G（約${Math.ceil(needYen / 1000)}k）`,
      target: 'ceiling',
    });
  }

  // 当日サマリーコピー（台移動履歴＋スロメモ込み）
  const handleCopyDaySummary = async () => {
    onVibrate();
    const today = new Date().toLocaleDateString('ja-JP');
    const unitLabel = unitNo ? ` #${unitNo}` : '';
    const statLine = isAT
      ? `${currentGames}G / 初当り ${currentBig}`
      : `${currentGames}G / B${currentBig} R${currentReg}`;

    // memoLogs は state を直接参照
    const lines = [
      `【実戦サマリー】${today}`,
      `店舗: ${store || '未設定'}`,
      `現在台: ${machine}${unitLabel} (${statLine})`,
      `現金投資: ¥${totalInvestYen.toLocaleString()} / 貯メダル投資: ${replayMedals}枚`,
      `持ちメダル: ${medals}枚 (${rate.label} / 換金目安 ¥${exchangeableYen.toLocaleString()})`,
      `実収支: ${profitYen >= 0 ? '+' : ''}¥${profitYen.toLocaleString()}`,
    ];

    if (unitHistory.length > 0) {
      lines.push('--- 台移動履歴 ---');
      unitHistory
        .slice()
        .reverse()
        .forEach((h) => {
          const d = h.recoverYen - h.investYen;
          lines.push(
            `  [${h.time}] ${h.machine}${h.unitNo ? ` #${h.unitNo}` : ''}: ${d >= 0 ? '+' : ''}¥${d.toLocaleString()}${h.memo ? ` (${h.memo})` : ''}`
          );
        });
    }

    if (hitLogs.length > 0) {
      lines.push('--- 初当り履歴 ---');
      hitLogs
        .slice(0, 20)
        .reverse()
        .forEach((h) => lines.push(`  [${h.time}] ${h.games}G ${h.kind}${h.memo ? ` (${h.memo})` : ''}`));
    }

    if (memoLogs.length > 0) {
      lines.push('--- スロメモ ---');
      memoLogs
        .slice(0, 15)
        .reverse()
        .forEach((l) => lines.push(`  [${l.time || '--:--'}] ${l.text || ''}`));
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onToast('📋 当日サマリーをコピーしました');
    } catch {
      onToast('⚠️ クリップボードへのコピーに失敗しました');
    }
  };

  const hiddenCount = SUPPORT_TOOLS.filter((t) => !visibleTools[t.id]).length;

  return (
    <div>
      {/* ヘッダー行 */}
      <div className="row space-between mb-8">
        <div>
          <strong style={{ fontSize: '0.92rem', color: '#38bdf8' }}>🛠 実戦サポ コクピット</strong>
          <span className="muted" style={{ fontSize: '0.68rem', marginLeft: '6px' }}>
            （非共有・端末保存）
          </span>
        </div>
        <button
          type="button"
          className="btn-sm"
          style={{ minHeight: '30px', padding: '3px 8px', fontSize: '0.72rem' }}
          onClick={() => {
            onVibrate();
            setShowVisibilityModal(true);
          }}
        >
          ⚙️ 表示設定
        </button>
      </div>

      {/* ④ ライブ・アラート帯（条件該当時のみ自動点灯） */}
      {liveAlerts.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '6px' }}>
          {liveAlerts.map((al, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                onVibrate();
                setActiveTool(al.target);
              }}
              style={{
                width: '100%',
                minHeight: '28px',
                padding: '4px 9px',
                borderRadius: '7px',
                justifyContent: 'space-between',
                fontSize: '0.72rem',
                fontWeight: 800,
                background:
                  al.level === 'danger' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(245, 158, 11, 0.18)',
                border:
                  al.level === 'danger'
                    ? '1px solid rgba(239, 68, 68, 0.65)'
                    : '1px solid rgba(245, 158, 11, 0.6)',
                color: al.level === 'danger' ? '#fca5a5' : '#fde68a',
              }}
            >
              <span>{al.text}</span>
              <span style={{ fontSize: '0.64rem', opacity: 0.85 }}>確認 ▶</span>
            </button>
          ))}
        </div>
      )}

      {/* ② 現在台のミニステータス行（タップで自分の詳細分析モーダルを開く） */}
      <button
        type="button"
        onClick={() => {
          onVibrate();
          onOpenMyAnalysis();
        }}
        style={{
          width: '100%',
          minHeight: '36px',
          background: '#0b1120',
          border: '1px solid rgba(56, 189, 248, 0.45)',
          borderRadius: '8px',
          padding: '6px 9px',
          marginBottom: '6px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '6px',
          fontSize: '0.72rem',
          fontVariantNumeric: 'tabular-nums',
          textAlign: 'left',
        }}
      >
        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 700, color: '#e2e8f0' }}>
          {machine}
          {unitNo ? <span style={{ color: '#38bdf8', marginLeft: '4px' }}>#{unitNo}</span> : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
          <span style={{ color: '#cbd5e1' }}>
            {currentGames}G <strong style={{ color: '#34d399' }}>{probText}</strong>
          </span>
          {expectedPayout !== null && (
            <span style={{ fontWeight: 800, color: expectedPayout >= 100 ? '#34d399' : '#f87171' }}>
              割{expectedPayout.toFixed(1)}%
            </span>
          )}
          {signalLabel && (
            <span
              style={{
                fontSize: '0.6rem',
                fontWeight: 800,
                padding: '1px 4px',
                borderRadius: '4px',
                background: 'rgba(15,23,42,0.9)',
                border: `1px solid ${signalColor || '#38bdf8'}`,
                color: signalColor || '#38bdf8',
              }}
            >
              {signalLabel}
            </span>
          )}
          <span style={{ fontSize: '0.62rem', color: '#38bdf8', fontWeight: 700 }}>詳細▶</span>
        </div>
      </button>

      {/* === 上段：常設コクピット（4パネル：タップで対応モーダルを直接起動） === */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: '6px',
          marginBottom: '6px',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {/* パネル1：実収支 ＆ 本日トータル ＆ 差枚 */}
        <button
          type="button"
          onClick={() => {
            onVibrate();
            setActiveTool('balance');
          }}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            textAlign: 'left',
            padding: '8px 9px',
            minHeight: '82px',
            borderRadius: '10px',
            background: '#0f172a',
            border:
              budgetAlertLevel === 'danger'
                ? '1.5px solid #ef4444'
                : budgetAlertLevel === 'warn'
                  ? '1.5px solid #f59e0b'
                  : '1px solid var(--border)',
          }}
        >
          <div style={{ fontSize: '0.64rem', color: '#94a3b8', width: '100%', display: 'flex', justifyContent: 'space-between' }}>
            <span>💴 実収支 / 差枚</span>
            <span style={{ color: diffMedals >= 0 ? '#34d399' : '#f87171', fontWeight: 700 }}>
              {diffMedals >= 0 ? `+${diffMedals}` : diffMedals}枚
            </span>
          </div>
          <div style={{ fontSize: '1.08rem', fontWeight: 900, color: profitYen >= 0 ? '#34d399' : '#f87171', marginTop: '2px' }}>
            {profitYen >= 0 ? `+¥${profitYen.toLocaleString()}` : `-¥${Math.abs(profitYen).toLocaleString()}`}
          </div>
          {unitHistory.length > 0 ? (
            <div style={{ fontSize: '0.64rem', color: todayTotalProfitYen >= 0 ? '#34d399' : '#fca5a5', fontWeight: 700, marginTop: '2px' }}>
              本日計: {todayTotalProfitYen >= 0 ? `+¥${todayTotalProfitYen.toLocaleString()}` : `-¥${Math.abs(todayTotalProfitYen).toLocaleString()}`}
            </div>
          ) : (
            <div style={{ fontSize: '0.64rem', color: '#cbd5e1', marginTop: '2px' }}>
              現金 ¥{totalInvestYen.toLocaleString()} {replayMedals > 0 ? `/ 貯${replayMedals}` : ''}
            </div>
          )}
        </button>

        {/* パネル2：持ちメダル ＆ 実測機械割 ＆ 損益分岐 */}
        <button
          type="button"
          onClick={() => {
            onVibrate();
            setActiveTool('balance');
          }}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            textAlign: 'left',
            padding: '8px 9px',
            minHeight: '82px',
            borderRadius: '10px',
            background: '#0f172a',
            border: '1px solid var(--border)',
          }}
        >
          <div style={{ fontSize: '0.64rem', color: '#94a3b8', width: '100%', display: 'flex', justifyContent: 'space-between' }}>
            <span>🪙 持ちメダル</span>
            {actualPayoutPct !== null && (
              <span style={{ color: actualPayoutPct >= 100 ? '#34d399' : '#f87171', fontWeight: 800 }}>
                実測{actualPayoutPct.toFixed(1)}%
              </span>
            )}
          </div>
          <div style={{ fontSize: '1.04rem', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
            {medals.toLocaleString()}枚
            <span style={{ fontSize: '0.66rem', color: '#38bdf8', fontWeight: 700, marginLeft: '4px' }}>
              (¥{exchangeableYen.toLocaleString()})
            </span>
          </div>
          <div style={{ fontSize: '0.64rem', color: needMoreMedals === 0 && (totalInvestYen > 0 || replayMedals > 0) ? '#34d399' : '#fbbf24', marginTop: '2px' }}>
            {totalInvestYen === 0 && replayMedals === 0
              ? `余り ${remainderMedals}枚`
              : needMoreMedals === 0
                ? `✅ プラス圏 (余り${remainderMedals}枚)`
                : `分岐まであと ${needMoreMedals.toLocaleString()}枚`}
          </div>
        </button>

        {/* パネル3：閉店・休憩 残り時間 */}
        <button
          type="button"
          onClick={() => {
            onVibrate();
            setActiveTool('time');
          }}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            textAlign: 'left',
            padding: '8px 9px',
            minHeight: '78px',
            borderRadius: '10px',
            background: playStatus === 'break' ? 'rgba(245,158,11,0.12)' : '#0f172a',
            border: playStatus === 'break' ? '1px solid rgba(245,158,11,0.6)' : '1px solid var(--border)',
          }}
        >
          <div style={{ fontSize: '0.64rem', color: playStatus === 'break' ? '#fde68a' : '#94a3b8' }}>
            {playStatus === 'break' ? '☕ 休憩戻り予定' : `⏰ 閉店(${closeTime})まで`}
          </div>
          <div style={{ fontSize: '0.94rem', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
            {playStatus === 'break' && breakReturnHHMM
              ? `${breakReturnHHMM} (${breakDiffMin !== null && breakDiffMin > 0 ? `残${breakDiffMin}分` : '超過'})`
              : closeRemainText}
          </div>
          <div style={{ fontSize: '0.64rem', color: '#cbd5e1', marginTop: '2px' }}>
            {estPlayableGames > 0 ? `消化目安 約${estPlayableGames.toLocaleString()}G` : 'タップで時刻設定'}
          </div>
        </button>

        {/* パネル4：機種タイプ別モニター ＋ カウンター1枠目(+1)＆実測ベース */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            onVibrate();
            setActiveTool(isAT ? 'smartAt' : 'grape');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onVibrate();
              setActiveTool(isAT ? 'smartAt' : 'grape');
            }
          }}
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            textAlign: 'left',
            padding: '7px 9px',
            minHeight: '78px',
            borderRadius: '10px',
            background: '#0f172a',
            border: '1px solid var(--border)',
            cursor: 'pointer',
          }}
        >
          {isAT ? (
            <div>
              <div style={{ fontSize: '0.64rem', color: '#fb7185', display: 'flex', justifyContent: 'space-between' }}>
                <span>⚡ ATモニター</span>
                {avgRealBase !== null && (
                  <span style={{ color: '#38bdf8', fontWeight: 700 }}>{avgRealBase.toFixed(1)}G/k</span>
                )}
              </div>
              <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#f8fafc', marginTop: '1px' }}>
                {throughCount}スルー / {atGapGames}G
              </div>
            </div>
          ) : (
            <div>
              <div style={{ fontSize: '0.64rem', color: '#a78bfa', display: 'flex', justifyContent: 'space-between' }}>
                <span>🍇 ぶどう逆算</span>
                <span style={{ color: '#38bdf8', fontWeight: 700 }}>
                  {avgRealBase !== null ? `${avgRealBase.toFixed(1)}G/k` : estBaseText}
                </span>
              </div>
              <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#f8fafc', marginTop: '1px' }}>
                {grapeProbText}
              </div>
            </div>
          )}

          {/* 汎用カウンター1枠目 クイック表示＆+1ボタン */}
          {firstCounter && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '4px',
                marginTop: '4px',
                paddingTop: '4px',
                borderTop: '1px solid #1e293b',
              }}
            >
              <span style={{ fontSize: '0.62rem', color: '#cbd5e1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {firstCounter.label}: <strong>{firstCounter.count}</strong> ({firstCounterProb})
              </span>
              <button
                type="button"
                className="btn-sm"
                style={{
                  minHeight: '22px',
                  minWidth: '30px',
                  padding: '0 6px',
                  fontSize: '0.68rem',
                  background: 'linear-gradient(180deg, #0ea5e9, #0284c7)',
                  flexShrink: 0,
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onVibrate();
                  const next = counters.map((x, i) => (i === 0 ? { ...x, count: x.count + 1 } : x));
                  updateCounters(next);
                }}
              >
                +1
              </button>
            </div>
          )}
        </div>
      </div>

      {/* コクピット直下：1行クイック操作バー */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '5px',
          marginBottom: '12px',
        }}
      >
        <button
          type="button"
          className="btn-sm"
          style={{ minHeight: '34px', fontSize: '0.74rem' }}
          onClick={() => {
            onVibrate();
            onChangeTotalInvest(totalInvestYen + 1000);
          }}
        >
          +1k
        </button>
        <button
          type="button"
          className="btn-sm"
          style={{ minHeight: '34px', fontSize: '0.74rem' }}
          onClick={() => {
            onVibrate();
            onChangeTotalInvest(totalInvestYen + 5000);
          }}
        >
          +5k
        </button>
        <button
          type="button"
          className="btn-sm"
          style={{ minHeight: '34px', fontSize: '0.74rem', background: '#1e293b' }}
          onClick={() => {
            onVibrate();
            updateReplayMedals(replayMedals + 46);
          }}
        >
          貯+46
        </button>
        <button
          type="button"
          className="btn-sm"
          style={{
            minHeight: '34px',
            fontSize: '0.72rem',
            background: 'linear-gradient(180deg, #0ea5e9, #0284c7)',
          }}
          onClick={handleCopyDaySummary}
        >
          📋 コピー
        </button>
      </div>

      {/* === 下段：カテゴリ別タイルメニュー（方式A：タップでモーダル起動） === */}
      {SUPPORT_CATEGORIES.map((cat) => {
        const toolsInCat = SUPPORT_TOOLS.filter((t) => t.category === cat.id && visibleTools[t.id]);
        if (toolsInCat.length === 0) return null;
        return (
          <div key={cat.id} style={{ marginBottom: '10px' }}>
            <div className="label" style={{ fontSize: '0.7rem', marginBottom: '5px' }}>
              {cat.label}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '6px' }}>
              {toolsInCat.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => {
                    onVibrate();
                    setActiveTool(tool.id);
                  }}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    textAlign: 'left',
                    padding: '9px 10px',
                    minHeight: '58px',
                    borderRadius: '10px',
                    background: '#0f172a',
                    border: '1px solid #334155',
                  }}
                >
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: tool.color }}>
                    {tool.icon} {tool.label}
                  </div>
                  <div style={{ fontSize: '0.66rem', color: '#94a3b8', marginTop: '2px' }}>
                    {tool.shortDesc}
                  </div>
                </button>
              ))}
            </div>
          </div>
        );
      })}

      {/* 非表示件数の控えめな案内（存在忘れ防止） */}
      {hiddenCount > 0 && (
        <div style={{ textAlign: 'center', marginTop: '6px' }}>
          <button
            type="button"
            className="btn-sm"
            style={{
              background: 'transparent',
              border: '1px dashed #334155',
              color: '#94a3b8',
              fontSize: '0.72rem',
              minHeight: '30px',
            }}
            onClick={() => {
              onVibrate();
              setShowVisibilityModal(true);
            }}
          >
            非表示のツール：{hiddenCount}件（⚙️ 表示設定で戻す）
          </button>
        </div>
      )}

      {/* === 表示設定モーダル（個別ON/OFF ＋ プリセット切替） === */}
      {showVisibilityModal && (
        <div className="modal-overlay" onClick={() => setShowVisibilityModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="row space-between mb-12">
              <strong style={{ fontSize: '0.96rem', color: '#38bdf8' }}>⚙️ ツール表示設定</strong>
              <button
                type="button"
                className="btn-sm"
                style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                onClick={() => setShowVisibilityModal(false)}
              >
                閉じる
              </button>
            </div>

            <div className="label" style={{ marginBottom: '6px' }}>1タップ プリセット</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '12px' }}>
              <button
                type="button"
                className="btn-sm"
                onClick={() => {
                  onVibrate();
                  saveVisibleTools({ ...PRESET_VISIBLE_TOOLS.all });
                }}
              >
                すべて表示
              </button>
              <button
                type="button"
                className="btn-sm"
                onClick={() => {
                  onVibrate();
                  saveVisibleTools({ ...PRESET_VISIBLE_TOOLS.atype });
                }}
              >
                Aタイプ用
              </button>
              <button
                type="button"
                className="btn-sm"
                onClick={() => {
                  onVibrate();
                  saveVisibleTools({ ...PRESET_VISIBLE_TOOLS.at });
                }}
              >
                AT機用
              </button>
            </div>

            <div className="label" style={{ marginBottom: '6px' }}>個別 ON / OFF</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {SUPPORT_TOOLS.map((t) => {
                const isOn = visibleTools[t.id];
                return (
                  <div
                    key={t.id}
                    className="row space-between"
                    style={{
                      background: '#0b1120',
                      border: '1px solid #1e293b',
                      borderRadius: '8px',
                      padding: '7px 10px',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: t.color }}>
                        {t.icon} {t.label}
                      </div>
                      <div className="muted" style={{ fontSize: '0.66rem' }}>{t.shortDesc}</div>
                    </div>
                    <button
                      type="button"
                      className="btn-sm"
                      style={{
                        minWidth: '58px',
                        minHeight: '30px',
                        background: isOn ? 'linear-gradient(180deg, #10b981, #059669)' : '#334155',
                      }}
                      onClick={() => {
                        onVibrate();
                        saveVisibleTools({ ...visibleTools, [t.id]: !isOn });
                      }}
                    >
                      {isOn ? 'ON' : 'OFF'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--border)' }}>
              <div className="label" style={{ marginBottom: '6px', color: '#fca5a5' }}>
                翌日スタート用（個人データ一括クリア）
              </div>
              <button
                type="button"
                className="btn-sm"
                style={{
                  width: '100%',
                  minHeight: '40px',
                  background: 'rgba(239, 68, 68, 0.16)',
                  borderColor: 'rgba(239, 68, 68, 0.55)',
                  color: '#fca5a5',
                }}
                onClick={() => {
                  if (
                    !window.confirm(
                      '本日の個人実戦データ（現金投資・貯メダル・持ちメダル・カウンター回数・AT間記録・実測ベース・初当り履歴・台移動履歴・チェック状態・スロメモ履歴）をすべてリセットしますか？\n※交換率・閉店時刻・ツール表示設定・カウンター名は維持されます。'
                    )
                  ) {
                    return;
                  }
                  onVibrate();
                  onChangeTotalInvest(0);
                  updateReplayMedals(0);
                  prevValRef.current.medals = '0';
                  setMedalsInput('0');
                  safeSetItem('sl_support_medals', '0');
                  updateCounters(counters.map((c) => ({ ...c, count: 0 })));
                  setThroughCount(0);
                  safeSetItem('sl_at_through', '0');
                  prevValRef.current.atGap = '0';
                  setAtGapGames('0');
                  safeSetItem('sl_at_gap_g', '0');
                  prevValRef.current.yuuri = '0';
                  setYuuriDiff('0');
                  safeSetItem('sl_at_yuuri_diff', '0');
                  prevValRef.current.baseStart = '0';
                  setBaseStartG('0');
                  safeSetItem('sl_support_base_start', '0');
                  saveBaseSamples([]);
                  saveHitLogs([]);
                  saveUnitHistory([]);
                  saveChecklist(checklist.map((x) => ({ ...x, checked: false })));
                  saveMemoLogs([]);
                  setShowVisibilityModal(false);
                  onToast('🔄 本日の個人実戦データを一括リセットしました');
                }}
              >
                🔄 本日の個人データを一括リセット
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === 各ツール詳細モーダル（方式A） === */}
      <SupportToolModals
        activeTool={activeTool}
        onClose={() => setActiveTool(null)}
        onVibrate={onVibrate}
        onToast={onToast}
        prevValRef={prevValRef}
        machine={machine}
        unitNo={unitNo}
        currentGames={currentGames}
        currentBig={currentBig}
        currentReg={currentReg}
        playStatus={playStatus}
        totalInvestYen={totalInvestYen}
        onChangeTotalInvest={onChangeTotalInvest}
        medalsInput={medalsInput}
        setMedalsInput={setMedalsInput}
        medals={medals}
        rateIdx={rateIdx}
        setRateIdx={setRateIdx}
        exchangeUnit={exchangeUnit}
        setExchangeUnit={setExchangeUnit}
        replayMedals={replayMedals}
        updateReplayMedals={updateReplayMedals}
        replayLimit={replayLimit}
        setReplayLimit={setReplayLimit}
        budgetLimitYen={budgetLimitYen}
        setBudgetLimitYen={setBudgetLimitYen}
        profitYen={profitYen}
        needMoreMedals={needMoreMedals}
        exchangeableYen={exchangeableYen}
        remainderMedals={remainderMedals}
        needForNextUnit={needForNextUnit}
        bigPayInput={bigPayInput}
        setBigPayInput={setBigPayInput}
        regPayInput={regPayInput}
        setRegPayInput={setRegPayInput}
        diffMedals={diffMedals}
        grapeProbText={grapeProbText}
        estBaseText={estBaseText}
        throughCount={throughCount}
        setThroughCount={setThroughCount}
        atGapGames={atGapGames}
        setAtGapGames={setAtGapGames}
        yuuriDiff={yuuriDiff}
        setYuuriDiff={setYuuriDiff}
        toTsuranuki={toTsuranuki}
        counters={counters}
        updateCounters={updateCounters}
        customDenom={customDenom}
        setCustomDenom={setCustomDenom}
        denomGames={denomGames}
        ceilCurG={ceilCurG}
        setCeilCurG={setCeilCurG}
        ceilTargetG={ceilTargetG}
        setCeilTargetG={setCeilTargetG}
        basePer1k={basePer1k}
        setBasePer1k={setBasePer1k}
        remainG={remainG}
        needYen={needYen}
        closeDiffMin={closeDiffMin}
        closeTime={closeTime}
        setCloseTime={setCloseTime}
        closeRemainText={closeRemainText}
        estPlayableGames={estPlayableGames}
        breakReturnHHMM={breakReturnHHMM}
        breakDiffMin={breakDiffMin}
        unitHistory={unitHistory}
        saveUnitHistory={saveUnitHistory}
        checklist={checklist}
        saveChecklist={saveChecklist}
      />

      {/* === Phase 2 ツール詳細モーダル（方式A） === */}
      <Phase2ToolModals
        activeTool={activeTool}
        onClose={() => setActiveTool(null)}
        onVibrate={onVibrate}
        onToast={onToast}
        prevValRef={prevValRef}
        currentGames={currentGames}
        rateIdx={rateIdx}
        setRateIdx={setRateIdx}
        closeDiffMin={closeDiffMin}
        closeTime={closeTime}
        basePer1k={basePer1k}
        onApplyBaseToCeiling={(avgStr) => setBasePer1k(avgStr)}
        baseStartG={baseStartG}
        setBaseStartG={setBaseStartG}
        baseSamples={baseSamples}
        saveBaseSamples={saveBaseSamples}
        hitLogs={hitLogs}
        saveHitLogs={saveHitLogs}
        memoLogs={memoLogs}
        saveMemoLogs={saveMemoLogs}
      />
    </div>
  );
}
