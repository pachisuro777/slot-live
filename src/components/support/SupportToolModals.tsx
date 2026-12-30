import { useState, type MutableRefObject } from 'react';
import {
  EXCHANGE_UNIT_OPTIONS,
  RATE_OPTIONS,
  getNowHHMM,
  type ChecklistItem,
  type CounterSlot,
  type SupportToolId,
  type UnitHistoryEntry,
} from './types';

interface SupportToolModalsProps {
  activeTool: SupportToolId | null;
  onClose: () => void;
  onVibrate: () => void;
  onToast: (msg: string) => void;
  prevValRef: MutableRefObject<Record<string, string>>;

  // Context from App
  machine: string;
  unitNo: string;
  currentGames: number;
  currentBig: number;
  currentReg: number;
  playStatus: 'playing' | 'break' | 'done';

  // Balance & exchange
  totalInvestYen: number;
  onChangeTotalInvest: (nextYen: number) => void;
  medalsInput: string;
  setMedalsInput: (v: string) => void;
  medals: number;
  rateIdx: number;
  setRateIdx: (idx: number) => void;
  exchangeUnit: number;
  setExchangeUnit: (v: number) => void;
  replayMedals: number;
  updateReplayMedals: (next: number) => void;
  replayLimit: number;
  setReplayLimit: (v: number) => void;
  budgetLimitYen: number;
  setBudgetLimitYen: (v: number) => void;
  profitYen: number;
  needMoreMedals: number;
  exchangeableYen: number;
  remainderMedals: number;
  needForNextUnit: number;

  // Grape
  bigPayInput: string;
  setBigPayInput: (v: string) => void;
  regPayInput: string;
  setRegPayInput: (v: string) => void;
  diffMedals: number;
  grapeProbText: string;
  estBaseText: string;

  // Smart AT
  throughCount: number;
  setThroughCount: (v: number) => void;
  atGapGames: string;
  setAtGapGames: (v: string) => void;
  yuuriDiff: string;
  setYuuriDiff: (v: string) => void;
  toTsuranuki: number;

  // Counter
  counters: CounterSlot[];
  updateCounters: (next: CounterSlot[]) => void;
  customDenom: string;
  setCustomDenom: (v: string) => void;
  denomGames: number;

  // Ceiling & close loss
  ceilCurG: string;
  setCeilCurG: (v: string) => void;
  ceilTargetG: string;
  setCeilTargetG: (v: string) => void;
  basePer1k: string;
  setBasePer1k: (v: string) => void;
  remainG: number;
  needYen: number;
  closeDiffMin: number | null;
  closeTime: string;
  setCloseTime: (v: string) => void;
  closeRemainText: string;
  estPlayableGames: number;
  breakReturnHHMM: string;
  breakDiffMin: number | null;

  // Unit history
  unitHistory: UnitHistoryEntry[];
  saveUnitHistory: (next: UnitHistoryEntry[]) => void;

  // Checklist
  checklist: ChecklistItem[];
  saveChecklist: (next: ChecklistItem[]) => void;
}

export default function SupportToolModals(props: SupportToolModalsProps) {
  const { activeTool, onClose, onVibrate, onToast, prevValRef } = props;

  // Local draft states for History & Checklist
  const [histMachine, setHistMachine] = useState<string>(props.machine);
  const [histUnitNo, setHistUnitNo] = useState<string>(props.unitNo);
  const [histInvest, setHistInvest] = useState<string>('');
  const [histRecover, setHistRecover] = useState<string>('');
  const [histMemo, setHistMemo] = useState<string>('');
  const [newCheckText, setNewCheckText] = useState<string>('');

  const PHASE1_IDS: SupportToolId[] = ['balance', 'ceiling', 'counter', 'grape', 'smartAt', 'history', 'checklist', 'time'];
  if (!activeTool || !PHASE1_IDS.includes(activeTool)) return null;

  const rate = RATE_OPTIONS[props.rateIdx] || RATE_OPTIONS[0];
  const replayRemain = props.replayLimit > 0 ? Math.max(0, props.replayLimit - props.replayMedals) : null;

  // Ceiling time-to-reach & close loss check (750G/h = 12.5G/min)
  const minsToCeiling = props.remainG > 0 ? Math.ceil(props.remainG / 12.5) : 0;
  const minsAfterCeiling =
    props.closeDiffMin !== null ? props.closeDiffMin - minsToCeiling : null;

  const historyTotalInvest = props.unitHistory.reduce((s, h) => s + h.investYen, 0);
  const historyTotalRecover = props.unitHistory.reduce((s, h) => s + h.recoverYen, 0);
  const historyTotalProfit = historyTotalRecover - historyTotalInvest;

  const handleAddHistory = (e: React.FormEvent) => {
    e.preventDefault();
    const inv = Math.max(0, Math.floor(Number(histInvest) || 0));
    const rec = Math.max(0, Math.floor(Number(histRecover) || 0));
    const mName = histMachine.trim() || props.machine;
    if (!mName) return;
    onVibrate();
    const entry: UnitHistoryEntry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      time: getNowHHMM(),
      machine: mName,
      unitNo: histUnitNo.trim(),
      investYen: inv,
      recoverYen: rec,
      ...(histMemo.trim() ? { memo: histMemo.trim() } : {}),
    };
    props.saveUnitHistory([entry, ...props.unitHistory].slice(0, 30));
    setHistInvest('');
    setHistRecover('');
    setHistMemo('');
    onToast('📑 台移動履歴へ記録しました');
  };

  const handlePrefillCurrentUnit = () => {
    onVibrate();
    setHistMachine(props.machine);
    setHistUnitNo(props.unitNo);
    setHistInvest(String(props.totalInvestYen));
    setHistRecover(String(Math.max(0, Math.round(props.medals * rate.yenPerMedal))));
  };

  const handleAddChecklist = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCheckText.trim();
    if (!trimmed) return;
    onVibrate();
    props.saveChecklist([
      ...props.checklist,
      { id: `chk_${Date.now()}`, text: trimmed, checked: false },
    ]);
    setNewCheckText('');
  };

  type Phase1ToolId = 'balance' | 'ceiling' | 'counter' | 'grape' | 'smartAt' | 'history' | 'checklist' | 'time';
  const modalTitleMap: Record<Phase1ToolId, { title: string; color: string }> = {
    balance: { title: '💴 収支 ＆ 端数メダル設定', color: '#34d399' },
    ceiling: { title: '🎯 天井投資 ＆ 閉店欠損チェック', color: '#fbbf24' },
    counter: { title: '🔢 汎用ワンタップカウンター', color: '#38bdf8' },
    grape: { title: '🍇 ぶどう逆算ツール（Aタイプ）', color: '#a78bfa' },
    smartAt: { title: '⚡ AT間ハマり ＆ スルー回数', color: '#fb7185' },
    history: { title: '📑 当日の台移動ミニ履歴', color: '#60a5fa' },
    checklist: { title: '✅ ヤメ時・帰宅前チェック', color: '#4ade80' },
    time: { title: '⏰ 閉店・休憩 残り時間設定', color: '#c084fc' },
  };
  const headerMeta = modalTitleMap[activeTool as Phase1ToolId];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-box"
        style={{ maxHeight: '88vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row space-between mb-12">
          <strong style={{ fontSize: '0.96rem', color: headerMeta.color }}>
            {headerMeta.title}
          </strong>
          <button
            type="button"
            className="btn-sm"
            style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
            onClick={onClose}
          >
            閉じる
          </button>
        </div>

        {/* 1. 収支＆端数メダル設定 */}
        {activeTool === 'balance' && (
          <div>
            <div className="row space-between mb-8">
              <div>
                <div className="muted" style={{ fontSize: '0.7rem' }}>現金投資（スロメモ連動）</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>
                  ¥{props.totalInvestYen.toLocaleString()}
                </div>
              </div>
              <div className="row" style={{ gap: '4px' }}>
                <button type="button" className="btn-sm" onClick={() => { onVibrate(); props.onChangeTotalInvest(props.totalInvestYen + 1000); }}>+1k</button>
                <button type="button" className="btn-sm" onClick={() => { onVibrate(); props.onChangeTotalInvest(props.totalInvestYen + 5000); }}>+5k</button>
                <button type="button" className="btn-sm" style={{ background: '#475569' }} onClick={() => { onVibrate(); props.onChangeTotalInvest(Math.max(0, props.totalInvestYen - 1000)); }}>-1k</button>
                <button
                  type="button"
                  className="btn-sm"
                  style={{ background: '#334155', fontSize: '0.7rem' }}
                  onClick={() => {
                    if (props.totalInvestYen === 0) return;
                    if (!window.confirm('現金投資を 0円 にリセットしますか？')) return;
                    onVibrate();
                    props.onChangeTotalInvest(0);
                  }}
                >
                  0戻し
                </button>
              </div>
            </div>

            <div
              className="mb-8"
              style={{
                background: '#0b1120',
                border: '1px solid #1e293b',
                borderRadius: '8px',
                padding: '8px 9px',
              }}
            >
              <div className="row space-between" style={{ marginBottom: '6px' }}>
                <div>
                  <span className="muted" style={{ fontSize: '0.7rem' }}>貯メダル再プレイ: </span>
                  <strong style={{ fontSize: '0.88rem', color: '#38bdf8', fontVariantNumeric: 'tabular-nums' }}>
                    {props.replayMedals}枚
                  </strong>
                  {replayRemain !== null && (
                    <span className="muted" style={{ fontSize: '0.68rem', marginLeft: '6px' }}>
                      (残り {replayRemain}枚)
                    </span>
                  )}
                </div>
                <select
                  value={props.replayLimit}
                  style={{ width: 'auto', minHeight: '26px', padding: '2px 6px', fontSize: '0.68rem' }}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    props.setReplayLimit(v);
                    localStorage.setItem('sl_support_replay_limit', String(v));
                  }}
                >
                  <option value={460}>上限460枚</option>
                  <option value={500}>上限500枚</option>
                  <option value={0}>上限なし</option>
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px' }}>
                <button type="button" className="btn-sm" style={{ minHeight: '30px', fontSize: '0.72rem' }} onClick={() => { onVibrate(); props.updateReplayMedals(props.replayMedals + 46); }}>+46</button>
                <button type="button" className="btn-sm" style={{ minHeight: '30px', fontSize: '0.72rem' }} onClick={() => { onVibrate(); props.updateReplayMedals(props.replayMedals + 50); }}>+50</button>
                <button type="button" className="btn-sm" style={{ minHeight: '30px', fontSize: '0.72rem', background: '#475569' }} onClick={() => { onVibrate(); props.updateReplayMedals(props.replayMedals - 46); }}>-46</button>
                <button type="button" className="btn-sm" style={{ minHeight: '30px', fontSize: '0.72rem', background: '#334155' }} onClick={() => { onVibrate(); props.updateReplayMedals(0); }}>0戻し</button>
              </div>
            </div>

            <div className="row mb-8" style={{ gap: '6px' }}>
              <div style={{ flex: 1 }}>
                <div className="row space-between" style={{ marginBottom: '4px' }}>
                  <label className="label" style={{ margin: 0 }}>持ちメダル</label>
                  <button
                    type="button"
                    className="btn-sm"
                    style={{ minHeight: '20px', padding: '0 6px', fontSize: '0.64rem', background: '#334155' }}
                    onClick={() => {
                      onVibrate();
                      prevValRef.current.medals = '0';
                      props.setMedalsInput('0');
                      localStorage.setItem('sl_support_medals', '0');
                    }}
                  >
                    0戻し
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.medals || String(props.medals)}
                  value={props.medalsInput}
                  onFocus={() => {
                    prevValRef.current.medals = props.medalsInput || '0';
                    props.setMedalsInput('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    props.setMedalsInput(v);
                    if (v !== '') localStorage.setItem('sl_support_medals', v);
                  }}
                  onBlur={() => {
                    const next = props.medalsInput.trim() === '' ? (prevValRef.current.medals || '0') : props.medalsInput;
                    props.setMedalsInput(next);
                    localStorage.setItem('sl_support_medals', next);
                  }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">交換率</label>
                <select
                  value={props.rateIdx}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    props.setRateIdx(idx);
                    localStorage.setItem('sl_support_rate_idx', String(idx));
                  }}
                >
                  {RATE_OPTIONS.map((r, i) => (
                    <option key={r.label} value={i}>{r.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="row mb-12" style={{ gap: '6px' }}>
              <div style={{ flex: 1 }}>
                <label className="label">特殊景品 換金単位</label>
                <select
                  value={props.exchangeUnit}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    props.setExchangeUnit(v);
                    localStorage.setItem('sl_support_exchange_unit', String(v));
                  }}
                >
                  {EXCHANGE_UNIT_OPTIONS.map((u) => (
                    <option key={u} value={u}>{u.toLocaleString()}円単位</option>
                  ))}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">軍資金上限アラート</label>
                <select
                  value={props.budgetLimitYen}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    props.setBudgetLimitYen(v);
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
                padding: '10px',
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: '8px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div>
                <div className="muted" style={{ fontSize: '0.68rem' }}>実収支（貯メダル相殺済）</div>
                <div style={{ fontSize: '1.02rem', fontWeight: 900, color: props.profitYen >= 0 ? '#34d399' : '#f87171' }}>
                  {props.profitYen >= 0 ? `+¥${props.profitYen.toLocaleString()}` : `-¥${Math.abs(props.profitYen).toLocaleString()}`}
                </div>
              </div>
              <div>
                <div className="muted" style={{ fontSize: '0.68rem' }}>プラマイゼロ目安</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 800, color: props.needMoreMedals === 0 ? '#34d399' : '#fbbf24' }}>
                  {props.totalInvestYen === 0 && props.replayMedals === 0
                    ? '投資0'
                    : props.needMoreMedals === 0
                      ? '✅ プラス圏到達'
                      : `あと ${props.needMoreMedals.toLocaleString()}枚`}
                </div>
              </div>
              <div style={{ gridColumn: '1 / -1', borderTop: '1px solid #1e293b', paddingTop: '8px' }}>
                <div className="muted" style={{ fontSize: '0.68rem', marginBottom: '2px' }}>
                  端数メダル＆換金単位チェック（{props.exchangeUnit.toLocaleString()}円単位）
                </div>
                <div style={{ fontSize: '0.86rem', color: '#f8fafc', fontWeight: 700 }}>
                  換金: <strong style={{ color: '#38bdf8' }}>¥{props.exchangeableYen.toLocaleString()}</strong>
                  <span style={{ marginLeft: '8px', color: '#cbd5e1' }}>余り {props.remainderMedals}枚</span>
                  {props.needForNextUnit > 0 && (
                    <span style={{ marginLeft: '8px', color: '#fbbf24' }}>
                      (次まであと {props.needForNextUnit}枚)
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="btn-sm"
              style={{ width: '100%', marginTop: '10px', background: '#334155', color: '#cbd5e1' }}
              onClick={() => {
                if (!window.confirm('現金投資・貯メダル・持ちメダルをすべて 0 にリセットしますか？')) return;
                onVibrate();
                props.onChangeTotalInvest(0);
                props.updateReplayMedals(0);
                prevValRef.current.medals = '0';
                props.setMedalsInput('0');
                localStorage.setItem('sl_support_medals', '0');
                onToast('🔄 収支入力をすべて0にリセットしました');
              }}
            >
              🔄 収支入力をすべて0にリセット
            </button>
          </div>
        )}

        {/* 2. 天井投資＆閉店欠損チェック */}
        {activeTool === 'ceiling' && (
          <div>
            <div className="row mb-8" style={{ gap: '6px', alignItems: 'flex-end' }}>
              <div style={{ flex: 1 }}>
                <label className="label">現在G数</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.ceilCur || props.ceilCurG || '0'}
                  value={props.ceilCurG}
                  onFocus={() => {
                    prevValRef.current.ceilCur = props.ceilCurG || '0';
                    props.setCeilCurG('');
                  }}
                  onChange={(e) => props.setCeilCurG(e.target.value.replace(/[^0-9]/g, ''))}
                  onBlur={() => {
                    if (props.ceilCurG.trim() === '') props.setCeilCurG(prevValRef.current.ceilCur || '0');
                  }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">目標G (天井)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.ceilTgt || props.ceilTargetG || '1000'}
                  value={props.ceilTargetG}
                  onFocus={() => {
                    prevValRef.current.ceilTgt = props.ceilTargetG || '1000';
                    props.setCeilTargetG('');
                  }}
                  onChange={(e) => props.setCeilTargetG(e.target.value.replace(/[^0-9]/g, ''))}
                  onBlur={() => {
                    if (props.ceilTargetG.trim() === '') props.setCeilTargetG(prevValRef.current.ceilTgt || '1000');
                  }}
                />
              </div>
              <div style={{ flex: 0.8 }}>
                <label className="label">ベース/1k</label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={prevValRef.current.base || props.basePer1k || '32'}
                  value={props.basePer1k}
                  onFocus={() => {
                    prevValRef.current.base = props.basePer1k || '32';
                    props.setBasePer1k('');
                  }}
                  onChange={(e) => props.setBasePer1k(e.target.value.replace(/[^0-9.]/g, ''))}
                  onBlur={() => {
                    if (props.basePer1k.trim() === '') props.setBasePer1k(prevValRef.current.base || '32');
                  }}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn-sm mb-12"
              style={{ width: '100%' }}
              onClick={() => {
                onVibrate();
                props.setCeilCurG(String(props.currentGames));
              }}
            >
              稼働タブの現在G数 ({props.currentGames}G) を反映
            </button>

            <div
              style={{
                background: '#0b1120',
                border: '1px solid #1e293b',
                borderRadius: '8px',
                padding: '10px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div className="row space-between mb-8">
                <span className="muted" style={{ fontSize: '0.74rem' }}>残りG数 / 最大必要投資</span>
                <strong style={{ fontSize: '1.05rem', color: '#fbbf24' }}>
                  残り {props.remainG}G → 約 {(props.needYen / 1000).toFixed(0)}k (¥{props.needYen.toLocaleString()})
                </strong>
              </div>
              <div style={{ borderTop: '1px solid #1e293b', paddingTop: '8px', fontSize: '0.78rem' }}>
                <div className="row space-between" style={{ marginBottom: '4px' }}>
                  <span className="muted">到達所要時間（750G/h換算）</span>
                  <strong>約 {minsToCeiling}分</strong>
                </div>
                <div className="row space-between">
                  <span className="muted">到達後の消化可能時間（閉店 {props.closeTime}）</span>
                  <strong
                    style={{
                      color:
                        minsAfterCeiling === null
                          ? '#94a3b8'
                          : minsAfterCeiling <= 30
                            ? '#f87171'
                            : minsAfterCeiling <= 60
                              ? '#fbbf24'
                              : '#34d399',
                    }}
                  >
                    {minsAfterCeiling === null
                      ? '---'
                      : minsAfterCeiling <= 0
                        ? '🚨 到達前に閉店'
                        : `あと約 ${Math.floor(minsAfterCeiling / 60)}時間 ${minsAfterCeiling % 60}分`}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3. 汎用ワンタップカウンター */}
        {activeTool === 'counter' && (
          <div>
            <div className="row space-between mb-8" style={{ gap: '6px' }}>
              <span className="muted" style={{ fontSize: '0.7rem' }}>
                稼働G数({props.currentGames}G)と自動連動。別分母にする場合のみ右へ入力:
              </span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder={`${props.currentGames}`}
                value={props.customDenom}
                style={{ width: '82px', minHeight: '32px', padding: '4px 8px', fontSize: '0.78rem' }}
                onChange={(e) => props.setCustomDenom(e.target.value.replace(/[^0-9]/g, ''))}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {props.counters.map((c, idx) => {
                const prob = props.denomGames > 0 && c.count > 0 ? `1/${(props.denomGames / c.count).toFixed(1)}` : '---';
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
                        const next = props.counters.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x));
                        props.updateCounters(next);
                      }}
                    />
                    <div style={{ flex: 1, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
                      <div style={{ fontSize: '1.12rem', fontWeight: 900, color: '#f8fafc' }}>{c.count}</div>
                      <div style={{ fontSize: '0.72rem', color: '#34d399', fontWeight: 700 }}>{prob}</div>
                    </div>
                    <button
                      type="button"
                      className="btn-sm"
                      style={{ minWidth: '52px', minHeight: '44px', fontSize: '1rem', background: 'linear-gradient(180deg, #0ea5e9, #0284c7)' }}
                      onClick={() => {
                        onVibrate();
                        const next = props.counters.map((x, i) => (i === idx ? { ...x, count: x.count + 1 } : x));
                        props.updateCounters(next);
                      }}
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      className="btn-sm"
                      style={{ minWidth: '36px', minHeight: '44px', background: '#334155' }}
                      onClick={() => {
                        onVibrate();
                        const next = props.counters.map((x, i) => (i === idx ? { ...x, count: Math.max(0, x.count - 1) } : x));
                        props.updateCounters(next);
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
              style={{ width: '100%', marginTop: '10px', background: '#334155' }}
              onClick={() => {
                if (!window.confirm('カウンターの回数をすべて 0 にリセットしますか？')) return;
                onVibrate();
                props.updateCounters(props.counters.map((c) => ({ ...c, count: 0 })));
              }}
            >
              全カウントをリセット
            </button>
          </div>
        )}

        {/* 4. ぶどう逆算設定 */}
        {activeTool === 'grape' && (
          <div>
            <div className="muted mb-8" style={{ fontSize: '0.72rem', lineHeight: 1.45 }}>
              稼働タブ（{props.currentGames}G / B{props.currentBig} R{props.currentReg}）と収支の差枚（{props.diffMedals >= 0 ? `+${props.diffMedals}` : props.diffMedals}枚）から自動逆算します。
            </div>
            <div className="row mb-12" style={{ gap: '6px' }}>
              <div style={{ flex: 1 }}>
                <label className="label">BIG払出枚数</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.bigPay || props.bigPayInput || '240'}
                  value={props.bigPayInput}
                  onFocus={() => {
                    prevValRef.current.bigPay = props.bigPayInput || '240';
                    props.setBigPayInput('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    props.setBigPayInput(v);
                    if (v !== '') localStorage.setItem('sl_grape_big_pay', v);
                  }}
                  onBlur={() => {
                    const next = props.bigPayInput.trim() === '' ? (prevValRef.current.bigPay || '240') : props.bigPayInput;
                    props.setBigPayInput(next);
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
                  placeholder={prevValRef.current.regPay || props.regPayInput || '96'}
                  value={props.regPayInput}
                  onFocus={() => {
                    prevValRef.current.regPay = props.regPayInput || '96';
                    props.setRegPayInput('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    props.setRegPayInput(v);
                    if (v !== '') localStorage.setItem('sl_grape_reg_pay', v);
                  }}
                  onBlur={() => {
                    const next = props.regPayInput.trim() === '' ? (prevValRef.current.regPay || '96') : props.regPayInput;
                    props.setRegPayInput(next);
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
                padding: '10px',
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: '8px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div>
                <div className="muted" style={{ fontSize: '0.68rem' }}>ぶどう逆算確率</div>
                <div style={{ fontSize: '1.12rem', fontWeight: 900, color: '#a78bfa' }}>{props.grapeProbText}</div>
              </div>
              <div>
                <div className="muted" style={{ fontSize: '0.68rem' }}>実質ベース目安</div>
                <div style={{ fontSize: '1rem', fontWeight: 800, color: '#38bdf8' }}>{props.estBaseText}</div>
              </div>
            </div>
            <div className="muted" style={{ fontSize: '0.66rem', marginTop: '6px' }}>
              ※チェリー取りこぼし・1枚掛け等で誤差が出るため目安として活用してください。
            </div>
          </div>
        )}

        {/* 5. AT間ハマり＆スルー回数 */}
        {activeTool === 'smartAt' && (
          <div>
            <div className="row space-between mb-12">
              <div>
                <div className="muted" style={{ fontSize: '0.7rem' }}>現在のスルー回数</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 900, color: '#fb7185', fontVariantNumeric: 'tabular-nums' }}>
                  {props.throughCount} スルー
                </div>
              </div>
              <div className="row" style={{ gap: '4px' }}>
                <button
                  type="button"
                  className="btn-sm"
                  style={{ background: 'linear-gradient(180deg, #e11d48, #be123c)' }}
                  onClick={() => {
                    onVibrate();
                    const next = props.throughCount + 1;
                    props.setThroughCount(next);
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
                    const next = Math.max(0, props.throughCount - 1);
                    props.setThroughCount(next);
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
                    props.setThroughCount(0);
                    localStorage.setItem('sl_at_through', '0');
                  }}
                >
                  リセット
                </button>
              </div>
            </div>

            <div className="row mb-12" style={{ gap: '6px' }}>
              <div style={{ flex: 1 }}>
                <label className="label">AT間累計G数</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.atGap || props.atGapGames || '0'}
                  value={props.atGapGames}
                  onFocus={() => {
                    prevValRef.current.atGap = props.atGapGames || '0';
                    props.setAtGapGames('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    props.setAtGapGames(v);
                    if (v !== '') localStorage.setItem('sl_at_gap_g', v);
                  }}
                  onBlur={() => {
                    const next = props.atGapGames.trim() === '' ? (prevValRef.current.atGap || '0') : props.atGapGames;
                    props.setAtGapGames(next);
                    localStorage.setItem('sl_at_gap_g', next);
                  }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">有利区間目安差枚</label>
                <input
                  type="text"
                  inputMode="text"
                  placeholder={prevValRef.current.yuuri || props.yuuriDiff || '例：+1200 / -800'}
                  value={props.yuuriDiff}
                  onFocus={() => {
                    prevValRef.current.yuuri = props.yuuriDiff || '0';
                    props.setYuuriDiff('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9+-]/g, '');
                    props.setYuuriDiff(v);
                    if (v !== '') localStorage.setItem('sl_at_yuuri_diff', v);
                  }}
                  onBlur={() => {
                    const next = props.yuuriDiff.trim() === '' ? (prevValRef.current.yuuri || '0') : props.yuuriDiff;
                    props.setYuuriDiff(next);
                    localStorage.setItem('sl_at_yuuri_diff', next);
                  }}
                />
              </div>
            </div>

            <div style={{ fontSize: '0.78rem', color: '#cbd5e1', background: '#0b1120', padding: '8px 10px', borderRadius: '8px', fontVariantNumeric: 'tabular-nums' }}>
              ツラヌキ目安 (+2400枚) まで：{' '}
              <strong style={{ color: props.toTsuranuki <= 500 ? '#34d399' : '#fbbf24' }}>
                あと約 {props.toTsuranuki.toLocaleString()}枚
              </strong>
            </div>
          </div>
        )}

        {/* 6. 当日の台移動ミニ履歴 */}
        {activeTool === 'history' && (
          <div>
            <div
              className="mb-12"
              style={{
                background: '#0b1120',
                border: '1px solid #1e293b',
                borderRadius: '8px',
                padding: '8px 10px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div>
                <div className="muted" style={{ fontSize: '0.68rem' }}>履歴合算 ({props.unitHistory.length}台)</div>
                <div style={{ fontSize: '0.96rem', fontWeight: 900, color: historyTotalProfit >= 0 ? '#34d399' : '#f87171' }}>
                  {historyTotalProfit >= 0 ? `+¥${historyTotalProfit.toLocaleString()}` : `-¥${Math.abs(historyTotalProfit).toLocaleString()}`}
                </div>
              </div>
              <button
                type="button"
                className="btn-sm"
                style={{ fontSize: '0.72rem' }}
                onClick={handlePrefillCurrentUnit}
              >
                現在の台を仮入力
              </button>
            </div>

            <form onSubmit={handleAddHistory} className="mb-12">
              <div className="row mb-8" style={{ gap: '6px' }}>
                <div style={{ flex: 2 }}>
                  <label className="label">機種名</label>
                  <input
                    type="text"
                    placeholder="例：マイジャグラーV"
                    value={histMachine}
                    onChange={(e) => setHistMachine(e.target.value)}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">台番</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="811"
                    value={histUnitNo}
                    onChange={(e) => setHistUnitNo(e.target.value.replace(/[^0-9]/g, ''))}
                  />
                </div>
              </div>
              <div className="row mb-8" style={{ gap: '6px' }}>
                <div style={{ flex: 1 }}>
                  <label className="label">投資額 (円)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="10000"
                    value={histInvest}
                    onChange={(e) => setHistInvest(e.target.value.replace(/[^0-9]/g, ''))}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">回収額 (円)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="18000"
                    value={histRecover}
                    onChange={(e) => setHistRecover(e.target.value.replace(/[^0-9]/g, ''))}
                  />
                </div>
              </div>
              <div className="row" style={{ gap: '6px' }}>
                <input
                  type="text"
                  placeholder="ひとこと（任意）"
                  value={histMemo}
                  onChange={(e) => setHistMemo(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn-sm"
                  style={{ minHeight: '42px', padding: '6px 12px', background: 'linear-gradient(180deg, #0ea5e9, #0284c7)', whiteSpace: 'nowrap' }}
                >
                  ＋ 記録
                </button>
              </div>
            </form>

            {props.unitHistory.length === 0 ? (
              <div className="muted" style={{ textAlign: 'center', fontSize: '0.74rem', padding: '12px' }}>
                まだ台移動の履歴はありません。記録すると当日サマリーコピーにも自動出力されます。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {props.unitHistory.map((h) => {
                  const diff = h.recoverYen - h.investYen;
                  return (
                    <div
                      key={h.id}
                      style={{
                        background: '#0b1120',
                        border: '1px solid #1e293b',
                        borderRadius: '8px',
                        padding: '7px 9px',
                      }}
                    >
                      <div className="row space-between">
                        <div style={{ fontSize: '0.76rem', fontWeight: 700 }}>
                          <span style={{ color: '#38bdf8', marginRight: '5px' }}>[{h.time}]</span>
                          {h.machine} {h.unitNo && `#${h.unitNo}`}
                        </div>
                        <button
                          type="button"
                          className="btn-sm"
                          style={{ minHeight: '22px', padding: '0 6px', fontSize: '0.68rem', background: 'transparent', color: '#94a3b8' }}
                          onClick={() => {
                            onVibrate();
                            props.saveUnitHistory(props.unitHistory.filter((x) => x.id !== h.id));
                          }}
                        >
                          ✕
                        </button>
                      </div>
                      <div className="row space-between" style={{ fontSize: '0.72rem', marginTop: '3px', fontVariantNumeric: 'tabular-nums' }}>
                        <span className="muted">
                          投資 ¥{h.investYen.toLocaleString()} / 回収 ¥{h.recoverYen.toLocaleString()}
                        </span>
                        <strong style={{ color: diff >= 0 ? '#34d399' : '#f87171' }}>
                          {diff >= 0 ? `+¥${diff.toLocaleString()}` : `-¥${Math.abs(diff).toLocaleString()}`}
                        </strong>
                      </div>
                      {h.memo && <div className="muted" style={{ fontSize: '0.68rem', marginTop: '2px' }}>📝 {h.memo}</div>}
                    </div>
                  );
                })}
                <button
                  type="button"
                  className="btn-sm"
                  style={{ width: '100%', background: '#334155', marginTop: '4px' }}
                  onClick={() => {
                    if (!window.confirm('台移動履歴をすべて消去しますか？')) return;
                    onVibrate();
                    props.saveUnitHistory([]);
                  }}
                >
                  履歴を全クリア
                </button>
              </div>
            )}
          </div>
        )}

        {/* 7. ヤメ時・帰宅前チェックリスト */}
        {activeTool === 'checklist' && (
          <div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px' }}>
              {props.checklist.map((item) => (
                <div
                  key={item.id}
                  style={{
                    background: '#0b1120',
                    border: item.checked ? '1px solid rgba(52,211,153,0.45)' : '1px solid #1e293b',
                    borderRadius: '8px',
                    padding: '8px 10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onVibrate();
                      props.saveChecklist(
                        props.checklist.map((x) => (x.id === item.id ? { ...x, checked: !x.checked } : x))
                      );
                    }}
                    style={{
                      flex: 1,
                      minHeight: 'auto',
                      justifyContent: 'flex-start',
                      textAlign: 'left',
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      color: item.checked ? '#64748b' : '#f1f5f9',
                      textDecoration: item.checked ? 'line-through' : 'none',
                      fontSize: '0.8rem',
                    }}
                  >
                    <span style={{ marginRight: '8px' }}>{item.checked ? '✅' : '⬜'}</span>
                    {item.text}
                  </button>
                  <button
                    type="button"
                    className="btn-sm"
                    style={{ minHeight: '24px', padding: '0 6px', fontSize: '0.68rem', background: 'transparent', color: '#64748b' }}
                    onClick={() => {
                      onVibrate();
                      props.saveChecklist(props.checklist.filter((x) => x.id !== item.id));
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddChecklist} className="row mb-8" style={{ gap: '6px' }}>
              <input
                type="text"
                placeholder="項目を追加（例：景品交換所の時間確認）"
                value={newCheckText}
                onChange={(e) => setNewCheckText(e.target.value)}
              />
              <button
                type="submit"
                className="btn-sm"
                style={{ minHeight: '42px', padding: '6px 10px', whiteSpace: 'nowrap' }}
              >
                追加
              </button>
            </form>

            <button
              type="button"
              className="btn-sm"
              style={{ width: '100%', background: '#334155' }}
              onClick={() => {
                onVibrate();
                props.saveChecklist(props.checklist.map((x) => ({ ...x, checked: false })));
              }}
            >
              チェックをすべて外す（翌日用リセット）
            </button>
          </div>
        )}

        {/* 8. 閉店・休憩 残り時間設定 */}
        {activeTool === 'time' && (
          <div>
            {props.playStatus === 'break' && props.breakReturnHHMM && (
              <div
                className="mb-12"
                style={{
                  background: 'rgba(245,158,11,0.14)',
                  border: '1px solid rgba(245,158,11,0.5)',
                  borderRadius: '8px',
                  padding: '8px 10px',
                  fontSize: '0.82rem',
                }}
              >
                ☕ 休憩戻り予定: <strong style={{ color: '#fbbf24' }}>{props.breakReturnHHMM}</strong>
                {props.breakDiffMin !== null && (
                  <span style={{ marginLeft: '8px', fontWeight: 800, color: props.breakDiffMin <= 5 ? '#f87171' : '#fde68a' }}>
                    ({props.breakDiffMin > 0 ? `あと ${props.breakDiffMin}分` : '戻り時刻を過ぎています'})
                  </span>
                )}
              </div>
            )}

            <div className="row space-between" style={{ gap: '8px' }}>
              <div>
                <label className="label">閉店時刻</label>
                <input
                  type="time"
                  value={props.closeTime}
                  style={{ minHeight: '40px', padding: '4px 8px' }}
                  onChange={(e) => {
                    props.setCloseTime(e.target.value);
                    localStorage.setItem('sl_close_time', e.target.value);
                  }}
                />
              </div>
              <div style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                <div style={{ fontSize: '1rem', fontWeight: 800, color: '#f8fafc' }}>{props.closeRemainText}</div>
                {props.estPlayableGames > 0 && (
                  <div className="muted" style={{ fontSize: '0.74rem' }}>
                    消化目安: 約 {props.estPlayableGames.toLocaleString()}G (750G/h換算)
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
