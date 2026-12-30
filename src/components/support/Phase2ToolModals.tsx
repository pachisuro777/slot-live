import { useState, type MutableRefObject } from 'react';
import {
  RATE_OPTIONS,
  getNowHHMM,
  safeSetItem,
  type BaseSample,
  type HitLogEntry,
  type PersonalMemoLog,
  type SupportToolId,
} from './types';

interface Phase2ToolModalsProps {
  activeTool: SupportToolId | null;
  onClose: () => void;
  onVibrate: () => void;
  onToast: (msg: string) => void;
  prevValRef: MutableRefObject<Record<string, string>>;

  // Context
  currentGames: number;
  rateIdx: number;
  setRateIdx: (idx: number) => void;
  closeDiffMin: number | null;
  closeTime: string;
  basePer1k: string;
  onApplyBaseToCeiling: (avgBaseStr: string) => void;

  // Real Base state
  baseStartG: string;
  setBaseStartG: (v: string) => void;
  baseSamples: BaseSample[];
  saveBaseSamples: (next: BaseSample[]) => void;

  // Hit Log state
  hitLogs: HitLogEntry[];
  saveHitLogs: (next: HitLogEntry[]) => void;

  // Slot Memo state
  memoLogs: PersonalMemoLog[];
  saveMemoLogs: (next: PersonalMemoLog[]) => void;
}

const PHASE2_IDS: SupportToolId[] = ['realBase', 'evHourly', 'gapCalc', 'hitLog', 'slotMemo'];
const QUICK_MEMO_TAGS = ['示唆確認', '天井到達', 'ハマり', 'ヤメ時検討', '挙動良好', '移動検討'];

export default function Phase2ToolModals(props: Phase2ToolModalsProps) {
  const { activeTool, onClose, onVibrate, onToast, prevValRef } = props;

  // Real Base draft
  const [nextEndG, setNextEndG] = useState<string>('');

  // Hit Log draft
  const [hitGames, setHitGames] = useState<string>('');
  const [hitKind, setHitKind] = useState<'BIG' | 'REG' | 'AT' | 'CZ'>('BIG');
  const [hitMemo, setHitMemo] = useState<string>('');
  const [memoDraft, setMemoDraft] = useState<string>('');

  // EV & Hourly draft
  const [evYenInput, setEvYenInput] = useState<string>(() => localStorage.getItem('sl_p2_ev_yen') || '2500');
  const [evMinsInput, setEvMinsInput] = useState<string>(() => localStorage.getItem('sl_p2_ev_mins') || '60');

  // Gap Calc draft
  const [gapGamesInput, setGapGamesInput] = useState<string>(() => localStorage.getItem('sl_p2_gap_games') || '1000');
  const [gapBaseInput, setGapBaseInput] = useState<string>(() => localStorage.getItem('sl_p2_gap_base') || '32');

  if (!activeTool || !PHASE2_IDS.includes(activeTool)) return null;

  type Phase2ToolId = 'realBase' | 'evHourly' | 'gapCalc' | 'hitLog' | 'slotMemo';
  const titleMap: Record<Phase2ToolId, { title: string; color: string }> = {
    realBase: { title: '📏 実測ベース（1k回転数）メモ', color: '#38bdf8' },
    evHourly: { title: '⏱ 期待値・時給簡易チェッカー', color: '#f59e0b' },
    gapCalc: { title: '⚖️ 持ち玉 vs 現金ギャップ計算', color: '#f472b6' },
    hitLog: { title: '🎰 初当り履歴ミニログ', color: '#2dd4bf' },
    slotMemo: { title: '📝 時刻付きスロメモ（非共有）', color: '#38bdf8' },
  };
  const headerMeta = titleMap[activeTool as Phase2ToolId];

  // --- 実測ベース計算 ---
  const lastRecordedG =
    props.baseSamples.length > 0
      ? props.baseSamples[0].endG
      : Math.max(0, Math.floor(Number(props.baseStartG) || 0));
  const totalBaseDelta = props.baseSamples.reduce((s, x) => s + x.deltaG, 0);
  const avgRealBase =
    props.baseSamples.length > 0 ? totalBaseDelta / props.baseSamples.length : null;

  const handleAddBaseSample = (e: React.FormEvent) => {
    e.preventDefault();
    const endVal = Math.floor(Number(nextEndG) || 0);
    if (endVal <= lastRecordedG) {
      onToast(`⚠️ 前回G数（${lastRecordedG}G）より大きい数値を入力してください`);
      return;
    }
    onVibrate();
    const delta = endVal - lastRecordedG;
    const sample: BaseSample = {
      id: `bs_${Date.now()}`,
      time: getNowHHMM(),
      endG: endVal,
      deltaG: delta,
    };
    props.saveBaseSamples([sample, ...props.baseSamples].slice(0, 30));
    setNextEndG('');
  };

  // --- 初当り履歴計算 ---
  const hitCount = props.hitLogs.length;
  const avgHitG =
    hitCount > 0 ? Math.round(props.hitLogs.reduce((s, h) => s + h.games, 0) / hitCount) : 0;
  const maxHitG = hitCount > 0 ? Math.max(...props.hitLogs.map((h) => h.games)) : 0;

  const handleAddHitLog = (e: React.FormEvent) => {
    e.preventDefault();
    const g = Math.max(0, Math.floor(Number(hitGames) || 0));
    if (g <= 0) {
      onToast('⚠️ 当選G数を入力してください');
      return;
    }
    onVibrate();
    const entry: HitLogEntry = {
      id: `hl_${Date.now()}`,
      time: getNowHHMM(),
      games: g,
      kind: hitKind,
      ...(hitMemo.trim() ? { memo: hitMemo.trim() } : {}),
    };
    props.saveHitLogs([entry, ...props.hitLogs].slice(0, 50));
    setHitGames('');
    setHitMemo('');
  };

  // --- 期待値・時給計算 ---
  const evYen = Number(evYenInput || prevValRef.current.evYen || 0) || 0;
  const evMins = Math.max(1, Number(evMinsInput || prevValRef.current.evMins || 60) || 60);
  const hourlyYen = Math.round((evYen / evMins) * 60);
  const evOverClose = props.closeDiffMin !== null && evMins > props.closeDiffMin;

  // --- 持ち玉 vs 現金ギャップ計算 ---
  const rate = RATE_OPTIONS[props.rateIdx] || RATE_OPTIONS[0];
  const gapGames = Math.max(0, Math.floor(Number(gapGamesInput || prevValRef.current.gapGames || 0) || 0));
  const gapBase = Math.max(10, Number(gapBaseInput || prevValRef.current.gapBase || 32) || 32);
  const investK = gapGames / gapBase;
  // 現金1kで借りられる枚数を換金した価値との差が1kあたりのギャップ損失
  const valuePer1kCash = rate.lendPer1k * rate.yenPerMedal;
  const gapLossPer1k = Math.max(0, Math.round(1000 - valuePer1kCash));
  const totalGapLossYen = Math.round(investK * gapLossPer1k);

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

        {/* 案A：実測ベース（1k回転数）メモ */}
        {activeTool === 'realBase' && (
          <div>
            <div
              className="mb-12"
              style={{
                background: '#0b1120',
                border: '1px solid #1e293b',
                borderRadius: '8px',
                padding: '10px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '8px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div>
                <div className="muted" style={{ fontSize: '0.68rem' }}>
                  実測平均ベース ({props.baseSamples.length}k分)
                </div>
                <div style={{ fontSize: '1.16rem', fontWeight: 900, color: '#38bdf8' }}>
                  {avgRealBase !== null ? `${avgRealBase.toFixed(1)} G/1k` : '--- G/1k'}
                </div>
              </div>
              {avgRealBase !== null && (
                <button
                  type="button"
                  className="btn-sm"
                  style={{ background: 'linear-gradient(180deg, #f59e0b, #d97706)', fontSize: '0.72rem', whiteSpace: 'nowrap' }}
                  onClick={() => {
                    onVibrate();
                    props.onApplyBaseToCeiling(avgRealBase.toFixed(1));
                    onToast(`🎯 天井計算のベースへ ${avgRealBase.toFixed(1)}G/1k を反映しました`);
                  }}
                >
                  天井計算へ反映
                </button>
              )}
            </div>

            <div className="row mb-8" style={{ gap: '6px', alignItems: 'flex-end' }}>
              <div style={{ flex: 1 }}>
                <label className="label">計測開始G数</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.baseStart || props.baseStartG || '0'}
                  value={props.baseStartG}
                  disabled={props.baseSamples.length > 0}
                  onFocus={() => {
                    prevValRef.current.baseStart = props.baseStartG || '0';
                    props.setBaseStartG('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    props.setBaseStartG(v);
                    if (v !== '') safeSetItem('sl_support_base_start', v);
                  }}
                  onBlur={() => {
                    const next = props.baseStartG.trim() === '' ? (prevValRef.current.baseStart || '0') : props.baseStartG;
                    props.setBaseStartG(next);
                    safeSetItem('sl_support_base_start', next);
                  }}
                />
              </div>
              {props.baseSamples.length === 0 && (
                <button
                  type="button"
                  className="btn-sm"
                  style={{ minHeight: '42px', whiteSpace: 'nowrap' }}
                  onClick={() => {
                    onVibrate();
                    const v = String(props.currentGames);
                    props.setBaseStartG(v);
                    safeSetItem('sl_support_base_start', v);
                  }}
                >
                  稼働G({props.currentGames})をセット
                </button>
              )}
            </div>

            <form onSubmit={handleAddBaseSample} className="row mb-12" style={{ gap: '6px', alignItems: 'flex-end' }}>
              <div style={{ flex: 1 }}>
                <label className="label">1k消化後の現在G数（前回: {lastRecordedG}G）</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={`例: ${lastRecordedG + 33}`}
                  value={nextEndG}
                  onChange={(e) => setNextEndG(e.target.value.replace(/[^0-9]/g, ''))}
                />
              </div>
              <button
                type="submit"
                className="btn-sm"
                style={{ minHeight: '42px', padding: '6px 12px', background: 'linear-gradient(180deg, #0ea5e9, #0284c7)', whiteSpace: 'nowrap' }}
              >
                ＋ 1k記録
              </button>
            </form>

            {props.baseSamples.length > 0 && (
              <div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginBottom: '8px' }}>
                  {props.baseSamples.map((s, idx) => (
                    <div
                      key={s.id}
                      className="row space-between"
                      style={{
                        background: '#0b1120',
                        border: '1px solid #1e293b',
                        borderRadius: '8px',
                        padding: '6px 9px',
                        fontSize: '0.76rem',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <span>
                        <span className="muted" style={{ marginRight: '6px' }}>#{props.baseSamples.length - idx}</span>
                        → {s.endG}G
                      </span>
                      <strong style={{ color: '#38bdf8' }}>+{s.deltaG}G / 1k</strong>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn-sm"
                  style={{ width: '100%', background: '#334155' }}
                  onClick={() => {
                    if (!window.confirm('実測ベースの記録をリセットしますか？')) return;
                    onVibrate();
                    props.saveBaseSamples([]);
                  }}
                >
                  計測をリセット
                </button>
              </div>
            )}
          </div>
        )}

        {/* 案B：初当り履歴ミニログ */}
        {activeTool === 'hitLog' && (
          <div>
            <div
              className="mb-12"
              style={{
                background: '#0b1120',
                border: '1px solid #1e293b',
                borderRadius: '8px',
                padding: '9px 10px',
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '6px',
                textAlign: 'center',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div>
                <div className="muted" style={{ fontSize: '0.66rem' }}>回数</div>
                <div style={{ fontSize: '1rem', fontWeight: 900, color: '#f8fafc' }}>{hitCount}回</div>
              </div>
              <div>
                <div className="muted" style={{ fontSize: '0.66rem' }}>平均当選G</div>
                <div style={{ fontSize: '1rem', fontWeight: 900, color: '#2dd4bf' }}>
                  {hitCount > 0 ? `${avgHitG}G` : '---'}
                </div>
              </div>
              <div>
                <div className="muted" style={{ fontSize: '0.66rem' }}>最大ハマり</div>
                <div style={{ fontSize: '1rem', fontWeight: 900, color: '#fb7185' }}>
                  {hitCount > 0 ? `${maxHitG}G` : '---'}
                </div>
              </div>
            </div>

            <form onSubmit={handleAddHitLog} className="mb-12">
              <div className="row mb-8" style={{ gap: '6px' }}>
                <div style={{ flex: 1 }}>
                  <label className="label">当選G数</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="例: 248"
                    value={hitGames}
                    onChange={(e) => setHitGames(e.target.value.replace(/[^0-9]/g, ''))}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">種別</label>
                  <select
                    value={hitKind}
                    onChange={(e) => setHitKind(e.target.value as 'BIG' | 'REG' | 'AT' | 'CZ')}
                  >
                    <option value="BIG">BIG</option>
                    <option value="REG">REG</option>
                    <option value="AT">AT / ART</option>
                    <option value="CZ">CZ</option>
                  </select>
                </div>
              </div>
              <div className="row" style={{ gap: '6px' }}>
                <input
                  type="text"
                  placeholder="ひとこと（例：強チェ直撃、単独）"
                  value={hitMemo}
                  onChange={(e) => setHitMemo(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn-sm"
                  style={{ minHeight: '42px', padding: '6px 12px', background: 'linear-gradient(180deg, #14b8a6, #0d9488)', whiteSpace: 'nowrap' }}
                >
                  ＋ 記録
                </button>
              </div>
            </form>

            {props.hitLogs.length === 0 ? (
              <div className="muted" style={{ textAlign: 'center', fontSize: '0.74rem', padding: '12px' }}>
                まだ初当り履歴はありません。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                {props.hitLogs.map((h) => {
                  const kindColor =
                    h.kind === 'BIG'
                      ? '#fb7185'
                      : h.kind === 'REG'
                        ? '#60a5fa'
                        : h.kind === 'AT'
                          ? '#fbbf24'
                          : '#a78bfa';
                  return (
                    <div
                      key={h.id}
                      className="row space-between"
                      style={{
                        background: '#0b1120',
                        border: '1px solid #1e293b',
                        borderRadius: '8px',
                        padding: '6px 9px',
                        fontSize: '0.76rem',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <div style={{ flex: 1 }}>
                        <span className="muted" style={{ marginRight: '6px' }}>[{h.time}]</span>
                        <strong style={{ color: '#f8fafc', marginRight: '6px' }}>{h.games}G</strong>
                        <span style={{ color: kindColor, fontWeight: 800, marginRight: '6px' }}>{h.kind}</span>
                        {h.memo && <span className="muted">{h.memo}</span>}
                      </div>
                      <button
                        type="button"
                        className="btn-sm"
                        style={{ minHeight: '22px', padding: '0 6px', fontSize: '0.68rem', background: 'transparent', color: '#94a3b8' }}
                        onClick={() => {
                          onVibrate();
                          props.saveHitLogs(props.hitLogs.filter((x) => x.id !== h.id));
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
                <button
                  type="button"
                  className="btn-sm"
                  style={{ width: '100%', background: '#334155', marginTop: '4px' }}
                  onClick={() => {
                    if (!window.confirm('初当り履歴をすべて消去しますか？')) return;
                    onVibrate();
                    props.saveHitLogs([]);
                  }}
                >
                  履歴を全クリア
                </button>
              </div>
            )}
          </div>
        )}

        {/* 案C：期待値・時給簡易チェッカー */}
        {activeTool === 'evHourly' && (
          <div>
            <div className="row mb-12" style={{ gap: '6px' }}>
              <div style={{ flex: 1 }}>
                <label className="label">期待値（円）</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.evYen || evYenInput || '2500'}
                  value={evYenInput}
                  onFocus={() => {
                    prevValRef.current.evYen = evYenInput || '2500';
                    setEvYenInput('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    setEvYenInput(v);
                    if (v !== '') safeSetItem('sl_p2_ev_yen', v);
                  }}
                  onBlur={() => {
                    const next = evYenInput.trim() === '' ? (prevValRef.current.evYen || '2500') : evYenInput;
                    setEvYenInput(next);
                    safeSetItem('sl_p2_ev_yen', next);
                  }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">消化見込み時間（分）</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.evMins || evMinsInput || '60'}
                  value={evMinsInput}
                  onFocus={() => {
                    prevValRef.current.evMins = evMinsInput || '60';
                    setEvMinsInput('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    setEvMinsInput(v);
                    if (v !== '') safeSetItem('sl_p2_ev_mins', v);
                  }}
                  onBlur={() => {
                    const next = evMinsInput.trim() === '' ? (prevValRef.current.evMins || '60') : evMinsInput;
                    setEvMinsInput(next);
                    safeSetItem('sl_p2_ev_mins', next);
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
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div className="row space-between mb-8">
                <span className="muted" style={{ fontSize: '0.76rem' }}>時給換算</span>
                <strong
                  style={{
                    fontSize: '1.2rem',
                    color: hourlyYen >= 2500 ? '#34d399' : hourlyYen >= 1500 ? '#fbbf24' : '#f87171',
                  }}
                >
                  ¥{hourlyYen.toLocaleString()} / 時間
                </strong>
              </div>
              <div style={{ borderTop: '1px solid #1e293b', paddingTop: '8px', fontSize: '0.76rem' }}>
                <div className="row space-between">
                  <span className="muted">閉店({props.closeTime})までの残り時間</span>
                  <strong style={{ color: evOverClose ? '#f87171' : '#34d399' }}>
                    {props.closeDiffMin === null
                      ? '---'
                      : props.closeDiffMin <= 0
                        ? '閉店超過'
                        : evOverClose
                          ? `🚨 残${props.closeDiffMin}分（時間不足）`
                          : `✅ 残${props.closeDiffMin}分（消化可）`}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 案D：非等価ホール「持ち玉 vs 現金」ギャップ計算 */}
        {activeTool === 'gapCalc' && (
          <div>
            <div className="mb-8">
              <label className="label">交換率（収支設定と連動）</label>
              <select
                value={props.rateIdx}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  props.setRateIdx(idx);
                  safeSetItem('sl_support_rate_idx', String(idx));
                }}
              >
                {RATE_OPTIONS.map((r, i) => (
                  <option key={r.label} value={i}>
                    {r.label}（貸出 {r.lendPer1k}枚/1k）
                  </option>
                ))}
              </select>
            </div>

            <div className="row mb-12" style={{ gap: '6px' }}>
              <div style={{ flex: 1 }}>
                <label className="label">現金で回す予定G数</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={prevValRef.current.gapGames || gapGamesInput || '1000'}
                  value={gapGamesInput}
                  onFocus={() => {
                    prevValRef.current.gapGames = gapGamesInput || '1000';
                    setGapGamesInput('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    setGapGamesInput(v);
                    if (v !== '') safeSetItem('sl_p2_gap_games', v);
                  }}
                  onBlur={() => {
                    const next = gapGamesInput.trim() === '' ? (prevValRef.current.gapGames || '1000') : gapGamesInput;
                    setGapGamesInput(next);
                    safeSetItem('sl_p2_gap_games', next);
                  }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">ベース（G/1k）</label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={prevValRef.current.gapBase || gapBaseInput || '32'}
                  value={gapBaseInput}
                  onFocus={() => {
                    prevValRef.current.gapBase = gapBaseInput || '32';
                    setGapBaseInput('');
                  }}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9.]/g, '');
                    setGapBaseInput(v);
                    if (v !== '') safeSetItem('sl_p2_gap_base', v);
                  }}
                  onBlur={() => {
                    const next = gapBaseInput.trim() === '' ? (prevValRef.current.gapBase || '32') : gapBaseInput;
                    setGapBaseInput(next);
                    safeSetItem('sl_p2_gap_base', next);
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
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {gapLossPer1k === 0 ? (
                <div style={{ textAlign: 'center', fontSize: '0.86rem', color: '#34d399', fontWeight: 700 }}>
                  ✅ 等価交換のため換金ギャップ損失はありません（¥0）
                </div>
              ) : (
                <>
                  <div className="row space-between mb-8">
                    <span className="muted" style={{ fontSize: '0.74rem' }}>1k現金投資あたりのギャップ損</span>
                    <strong style={{ color: '#f472b6' }}>-¥{gapLossPer1k.toLocaleString()} / 1k</strong>
                  </div>
                  <div className="row space-between" style={{ borderTop: '1px solid #1e293b', paddingTop: '8px' }}>
                    <span className="muted" style={{ fontSize: '0.74rem' }}>
                      {gapGames.toLocaleString()}G（約{investK.toFixed(1)}k）の損失目安
                    </span>
                    <strong style={{ fontSize: '1.1rem', color: '#f87171' }}>
                      約 -¥{totalGapLossYen.toLocaleString()}
                    </strong>
                  </div>
                </>
              )}
            </div>
            <div className="muted" style={{ fontSize: '0.66rem', marginTop: '6px' }}>
              ※持ち玉移動ができる環境では、持ち玉を流さず移動することで上記のギャップ損失を回避できます。
            </div>
          </div>
        )}

        {/* 時刻付きスロメモ（投資欄を分離し軽量化） */}
        {activeTool === 'slotMemo' && (
          <div>
            <div className="row space-between mb-8">
              <span className="label" style={{ margin: 0 }}>🕒 クイックタグ（1タップで時刻付き記録）</span>
              {props.memoLogs.length > 0 && (
                <button
                  type="button"
                  className="btn-sm"
                  style={{ minHeight: '24px', padding: '1px 7px', fontSize: '0.68rem', background: '#334155' }}
                  onClick={() => {
                    if (!window.confirm('時刻付きメモをすべて消去しますか？')) return;
                    onVibrate();
                    props.saveMemoLogs([]);
                  }}
                >
                  全クリア
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '5px', marginBottom: '8px' }}>
              {QUICK_MEMO_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className="btn-sm"
                  style={{ minHeight: '34px', fontSize: '0.74rem', background: '#1e293b' }}
                  onClick={() => {
                    onVibrate();
                    const item: PersonalMemoLog = {
                      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                      time: getNowHHMM(),
                      text: tag,
                    };
                    props.saveMemoLogs([item, ...props.memoLogs].slice(0, 50));
                  }}
                >
                  ＋ {tag}
                </button>
              ))}
            </div>

            <form
              className="row mb-12"
              style={{ gap: '6px' }}
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = memoDraft.trim();
                if (!trimmed) return;
                onVibrate();
                const item: PersonalMemoLog = {
                  id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  time: getNowHHMM(),
                  text: trimmed,
                };
                props.saveMemoLogs([item, ...props.memoLogs].slice(0, 50));
                setMemoDraft('');
              }}
            >
              <input
                type="text"
                placeholder="自由メモ（例：終了画面デフォルト×3）"
                value={memoDraft}
                onChange={(e) => setMemoDraft(e.target.value)}
              />
              <button
                type="submit"
                className="btn-sm"
                style={{
                  minHeight: '42px',
                  padding: '6px 12px',
                  background: 'linear-gradient(180deg, #10b981, #059669)',
                  whiteSpace: 'nowrap',
                }}
              >
                記録
              </button>
            </form>

            {props.memoLogs.length === 0 ? (
              <div className="muted" style={{ textAlign: 'center', padding: '14px 8px', fontSize: '0.74rem' }}>
                まだメモはありません。記録した内容は「📋 コピー」の当日サマリーにも自動出力されます。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                {props.memoLogs.map((l) => (
                  <div
                    key={l.id}
                    className="row space-between"
                    style={{
                      background: '#0b1120',
                      border: '1px solid #1e293b',
                      borderRadius: '8px',
                      padding: '6px 9px',
                      gap: '8px',
                    }}
                  >
                    <div style={{ fontSize: '0.78rem', color: '#f1f5f9', wordBreak: 'break-word', flex: 1 }}>
                      <span style={{ color: '#38bdf8', fontWeight: 700, marginRight: '6px', fontVariantNumeric: 'tabular-nums' }}>
                        [{l.time}]
                      </span>
                      {l.text}
                    </div>
                    <button
                      type="button"
                      className="btn-sm"
                      style={{ minHeight: '24px', minWidth: '24px', padding: '0 6px', fontSize: '0.7rem', background: 'transparent', color: '#94a3b8' }}
                      onClick={() => {
                        onVibrate();
                        props.saveMemoLogs(props.memoLogs.filter((x) => x.id !== l.id));
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
