import { useEffect, useState } from 'react';

interface CounterSlot {
  id: string;
  label: string;
  count: number;
}

interface SupportTabProps {
  totalInvestYen: number;
  onChangeTotalInvest: (nextYen: number) => void;
  currentGames: number;
  playStatus: 'playing' | 'break' | 'done';
  breakStart: string;
  breakMins: number;
  onVibrate: () => void;
}

const RATE_OPTIONS = [
  { label: '等価 (5.0枚)', yenPerMedal: 20 },
  { label: '5.2枚', yenPerMedal: 100 / 5.2 },
  { label: '5.6枚', yenPerMedal: 100 / 5.6 },
  { label: '6.0枚', yenPerMedal: 100 / 6.0 },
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
  const diffMin = Math.round((target.getTime() - now.getTime()) / 60000);
  return diffMin;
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
  currentGames,
  playStatus,
  breakStart,
  breakMins,
  onVibrate,
}: SupportTabProps) {
  // アコーディオン開閉状態
  const [openCards, setOpenCards] = useState<Record<string, boolean>>({
    balance: true,
    counter: true,
    ceiling: false,
    time: false,
  });

  // ① 簡易収支＆損益分岐
  const [medalsInput, setMedalsInput] = useState<string>(() => localStorage.getItem('sl_support_medals') || '0');
  const [rateIdx, setRateIdx] = useState<number>(() => Number(localStorage.getItem('sl_support_rate_idx')) || 0);

  // ② 汎用カウンター
  const [counters, setCounters] = useState<CounterSlot[]>(() => loadCounters());
  const [customDenom, setCustomDenom] = useState<string>('');

  // ③ 天井・ゾーン必要投資概算
  const [ceilCurG, setCeilCurG] = useState<string>(String(currentGames || 0));
  const [ceilTargetG, setCeilTargetG] = useState<string>('1000');
  const [basePer1k, setBasePer1k] = useState<string>('32');

  // ④ 閉店・休憩残り時間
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

  // ① 収支計算
  const medals = Math.max(0, Math.floor(Number(medalsInput) || 0));
  const rate = RATE_OPTIONS[rateIdx] || RATE_OPTIONS[0];
  const payoutYen = Math.floor(medals * rate.yenPerMedal);
  const profitYen = payoutYen - totalInvestYen;
  const breakEvenMedals = totalInvestYen > 0 ? Math.ceil(totalInvestYen / rate.yenPerMedal) : 0;
  const needMoreMedals = Math.max(0, breakEvenMedals - medals);

  // ② カウンター更新
  const updateCounters = (next: CounterSlot[]) => {
    setCounters(next);
    try {
      localStorage.setItem('sl_support_counters', JSON.stringify(next));
    } catch {
      // ignore
    }
  };
  const denomGames = customDenom.trim() !== '' ? Math.max(0, Math.floor(Number(customDenom) || 0)) : currentGames;

  // ③ 天井計算
  const cCur = Math.max(0, Math.floor(Number(ceilCurG) || 0));
  const cTgt = Math.max(0, Math.floor(Number(ceilTargetG) || 0));
  const cBase = Math.max(10, Number(basePer1k) || 32);
  const remainG = Math.max(0, cTgt - cCur);
  const needYen = remainG > 0 ? Math.ceil(remainG / cBase) * 1000 : 0;

  // ④ 残り時間計算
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

      {/* ① 簡易収支＆損益分岐チェッカー */}
      <div className="card">
        <div
          className="row space-between"
          style={{ cursor: 'pointer' }}
          onClick={() => toggleCard('balance')}
        >
          <strong style={{ fontSize: '0.86rem', color: '#34d399' }}>
            💴 簡易収支 ＆ 損益分岐
          </strong>
          <span style={{ fontSize: '0.8rem', fontWeight: 800, color: profitYen >= 0 ? '#34d399' : '#f87171', fontVariantNumeric: 'tabular-nums' }}>
            {profitYen >= 0 ? `+¥${profitYen.toLocaleString()}` : `-¥${Math.abs(profitYen).toLocaleString()}`}{' '}
            <span className="muted" style={{ fontSize: '0.72rem' }}>{openCards.balance ? '▲' : '▼'}</span>
          </span>
        </div>

        {openCards.balance && (
          <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
            <div className="row space-between mb-8">
              <div>
                <div className="muted" style={{ fontSize: '0.7rem' }}>本日の総投資（スロメモ連動）</div>
                <div style={{ fontSize: '1.08rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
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

            <div className="row mb-8" style={{ gap: '6px' }}>
              <div style={{ flex: 1 }}>
                <label className="label">持ちメダル（枚）</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder={String(medals)}
                  value={medalsInput}
                  onFocus={() => setMedalsInput('')}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, '');
                    setMedalsInput(v);
                    localStorage.setItem('sl_support_medals', v || '0');
                  }}
                  onBlur={() => {
                    if (medalsInput.trim() === '') setMedalsInput(String(medals));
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
                <div className="muted" style={{ fontSize: '0.68rem' }}>換金目安 / 実収支</div>
                <div style={{ fontSize: '0.96rem', fontWeight: 800, color: profitYen >= 0 ? '#34d399' : '#f87171' }}>
                  ¥{payoutYen.toLocaleString()} ({profitYen >= 0 ? '+' : ''}{profitYen.toLocaleString()})
                </div>
              </div>
              <div>
                <div className="muted" style={{ fontSize: '0.68rem' }}>プラマイゼロ目安</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 800, color: needMoreMedals === 0 ? '#34d399' : '#fbbf24' }}>
                  {totalInvestYen === 0
                    ? '投資0円'
                    : needMoreMedals === 0
                      ? '✅ プラス圏到達'
                      : `あと ${needMoreMedals.toLocaleString()}枚`}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ② 汎用ワンタップカウンター（小役・示唆） */}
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

      {/* ③ 天井・ゾーン到達までの必要投資概算 */}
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
                  value={ceilCurG}
                  onFocus={() => setCeilCurG('')}
                  onChange={(e) => setCeilCurG(e.target.value.replace(/[^0-9]/g, ''))}
                  onBlur={() => { if (!ceilCurG) setCeilCurG('0'); }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">目標G (天井)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={ceilTargetG}
                  onFocus={() => setCeilTargetG('')}
                  onChange={(e) => setCeilTargetG(e.target.value.replace(/[^0-9]/g, ''))}
                  onBlur={() => { if (!ceilTargetG) setCeilTargetG('1000'); }}
                />
              </div>
              <div style={{ flex: 0.8 }}>
                <label className="label">ベース/1k</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={basePer1k}
                  onChange={(e) => setBasePer1k(e.target.value.replace(/[^0-9.]/g, ''))}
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

      {/* ④ 休憩・閉店 残り時間チェック */}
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
    </div>
  );
}
