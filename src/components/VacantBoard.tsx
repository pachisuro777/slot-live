import { useState } from 'react';
import { addDoc, collection, doc, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { estimateSettings, getMachineSpec, MACHINE_SPECS, type PriorMode } from '../bayes';

export interface VacantUnit {
  id: string;
  store: string;
  machine: string;
  unitNo: string;
  games: number;
  big: number;
  reg: number;
  memo: string;
  addedBy: string;
  claimedBy: string | null;
  createdAt: Timestamp | null;
}

interface VacantBoardProps {
  roomId: string;
  userName: string;
  defaultStore: string;
  prior: PriorMode;
  units: VacantUnit[];
  onVibrate: () => void;
}

function formatProb(games: number, count: number): string {
  if (games <= 0 || count <= 0) return '---';
  return `1/${(games / count).toFixed(1)}`;
}

function formatTime(ts: Timestamp | null): string {
  if (!ts) return '--:--';
  const d = ts.toDate();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function VacantBoard({
  roomId,
  userName,
  defaultStore,
  prior,
  units,
  onVibrate,
}: VacantBoardProps) {
  const [showForm, setShowForm] = useState<boolean>(false);
  const [store, setStore] = useState<string>(defaultStore);
  const [machine, setMachine] = useState<string>(MACHINE_SPECS[0].name);
  const [unitNo, setUnitNo] = useState<string>('');
  const [games, setGames] = useState<string>('');
  const [big, setBig] = useState<string>('');
  const [reg, setReg] = useState<string>('');
  const [memo, setMemo] = useState<string>('');

  const spec = getMachineSpec(machine) || MACHINE_SPECS[0];
  const isAT = spec.type === 'AT';

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitNo.trim()) return;
    onVibrate();
    const g = Math.max(0, Math.floor(Number(games) || 0));
    const b = Math.max(0, Math.floor(Number(big) || 0));
    const r = isAT ? 0 : Math.max(0, Math.floor(Number(reg) || 0));

    await addDoc(collection(db, 'rooms', roomId, 'vacantUnits'), {
      store: store.trim() || defaultStore.trim() || '',
      machine,
      unitNo: unitNo.trim(),
      games: g,
      big: b,
      reg: r,
      memo: memo.trim(),
      addedBy: userName.trim() || 'メンバー',
      claimedBy: null,
      createdAt: serverTimestamp(),
    });

    setUnitNo('');
    setGames('');
    setBig('');
    setReg('');
    setMemo('');
    setShowForm(false);
  };

  const handleToggleClaim = async (unit: VacantUnit) => {
    onVibrate();
    const nextClaimed = unit.claimedBy ? null : userName.trim() || 'メンバー';
    await updateDoc(doc(db, 'rooms', roomId, 'vacantUnits', unit.id), {
      claimedBy: nextClaimed,
    });
  };

  // 未確保を上段、確保済を下段に並べ替え
  const sortedUnits = [...units].sort((a, b) => {
    if (Boolean(a.claimedBy) !== Boolean(b.claimedBy)) {
      return a.claimedBy ? 1 : -1;
    }
    const ta = a.createdAt ? a.createdAt.toMillis() : 0;
    const tb = b.createdAt ? b.createdAt.toMillis() : 0;
    return tb - ta;
  });

  return (
    <div>
      <div className="row space-between mb-8">
        <div>
          <strong style={{ fontSize: '0.92rem', color: '#38bdf8' }}>🎯 空き台情報</strong>
          <span className="muted" style={{ fontSize: '0.74rem', marginLeft: '8px' }}>
            ({units.filter((u) => !u.claimedBy).length}件 空き / 全{units.length}件)
          </span>
        </div>
        <button
          className="btn-sm"
          style={{
            background: showForm ? '#475569' : 'linear-gradient(180deg, #10b981, #059669)',
          }}
          onClick={() => {
            onVibrate();
            if (!showForm && !store && defaultStore) setStore(defaultStore);
            setShowForm((v) => !v);
          }}
        >
          {showForm ? '閉じる ▲' : '＋ 空き台を登録'}
        </button>
      </div>

      {showForm && (
        <form className="card mine" onSubmit={handleAdd}>
          <div className="row mb-8">
            <div style={{ flex: 1 }}>
              <label className="label">店舗名（任意）</label>
              <input
                type="text"
                placeholder="例：新開地店"
                value={store}
                onChange={(e) => setStore(e.target.value)}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label className="label">台番（必須）</label>
              <input
                type="text"
                placeholder="例：824"
                value={unitNo}
                onChange={(e) => setUnitNo(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="mb-8">
            <label className="label">機種名</label>
            <select value={machine} onChange={(e) => setMachine(e.target.value)}>
              {MACHINE_SPECS.map((s) => (
                <option key={s.id} value={s.name}>
                  [{s.type}] {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="row mb-8">
            <div style={{ flex: 1 }}>
              <label className="label">{isAT ? '通常G' : '総G数'}</label>
              <input
                type="number"
                inputMode="numeric"
                placeholder="2500"
                value={games}
                onChange={(e) => setGames(e.target.value)}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label className="label">{isAT ? spec.hitLabel || '初当り' : 'BIG'}</label>
              <input
                type="number"
                inputMode="numeric"
                placeholder="10"
                value={big}
                onChange={(e) => setBig(e.target.value)}
              />
            </div>
            {!isAT && (
              <div style={{ flex: 1 }}>
                <label className="label">REG</label>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="9"
                  value={reg}
                  onChange={(e) => setReg(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className="mb-12">
            <label className="label">ひとことメモ（任意）</label>
            <input
              type="text"
              placeholder="例：REG先行、角2、空き立て"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
            />
          </div>

          <button type="submit" className="btn-primary">
            空き台情報へ登録（全員へ通知）
          </button>
        </form>
      )}

      {sortedUnits.length === 0 ? (
        <div className="card muted" style={{ textAlign: 'center', padding: '24px 12px' }}>
          まだ空き台情報はありません。良さそうな台を見つけたら「＋ 空き台を登録」から共有できます。
        </div>
      ) : (
        sortedUnits.map((u) => {
          const uSpec = getMachineSpec(u.machine);
          const uIsAT = uSpec?.type === 'AT';
          const res = estimateSettings(uSpec, u.games, u.big, u.reg, { prior });
          const probText = uIsAT ? formatProb(u.games, u.big) : formatProb(u.games, u.big + u.reg);
          const isClaimed = Boolean(u.claimedBy);

          return (
            <div
              key={u.id}
              className="card"
              style={{
                opacity: isClaimed ? 0.6 : 1,
                borderColor: isClaimed ? 'var(--border)' : 'rgba(16, 185, 129, 0.45)',
              }}
            >
              <div className="row space-between mb-8">
                <div>
                  <span style={{ fontSize: '0.72rem', color: '#38bdf8', marginRight: '6px' }}>
                    {formatTime(u.createdAt)}
                  </span>
                  {u.store && (
                    <span className="store-badge" style={{ marginRight: '6px' }}>
                      {u.store}
                    </span>
                  )}
                  <strong style={{ fontSize: '0.96rem' }}>#{u.unitNo}</strong>
                </div>
                <span className="muted" style={{ fontSize: '0.72rem' }}>
                  発見: {u.addedBy}
                </span>
              </div>

              <div style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: '6px', color: '#cbd5e1' }}>
                {u.machine}
              </div>

              {/* 拡大されたメイン数値（G数・ボーナス・合算） */}
              <div
                style={{
                  fontSize: '1.1rem',
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                  color: '#f8fafc',
                  marginBottom: '6px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'baseline',
                  gap: '8px',
                }}
              >
                <span>{u.games}G</span>
                {uIsAT ? (
                  <span style={{ color: '#fb7185' }}>初当り {u.big}</span>
                ) : (
                  <span>
                    <span style={{ color: '#fb7185' }}>B{u.big}</span>{' '}
                    <span style={{ color: '#60a5fa' }}>R{u.reg}</span>
                  </span>
                )}
                <span style={{ color: '#34d399' }}>{probText}</span>
              </div>

              {res && (
                <div
                  className="mb-8"
                  style={{
                    fontSize: '0.76rem',
                    color: '#cbd5e1',
                    background: '#0b1120',
                    padding: '5px 8px',
                    borderRadius: '6px',
                    display: 'flex',
                    gap: '12px',
                  }}
                >
                  <span>
                    期待割{' '}
                    <strong style={{ color: res.expectedPayout >= 100 ? '#34d399' : '#f87171' }}>
                      {res.expectedPayout.toFixed(1)}%
                    </strong>
                  </span>
                  <span>
                    4以上 <strong style={{ color: '#fbbf24' }}>{res.setting4PlusProb.toFixed(0)}%</strong>
                  </span>
                </div>
              )}

              {u.memo && (
                <div style={{ fontSize: '0.76rem', color: '#cbd5e1', marginBottom: '8px', background: '#0b1120', padding: '6px 8px', borderRadius: '6px' }}>
                  📝 {u.memo}
                </div>
              )}

              <div className="row space-between">
                {isClaimed ? (
                  <span style={{ fontSize: '0.78rem', color: '#34d399', fontWeight: 700 }}>
                    ✅ 確保済（{u.claimedBy}）
                  </span>
                ) : (
                  <span style={{ fontSize: '0.76rem', color: '#fbbf24' }}>空き候補</span>
                )}
                <button
                  className="btn-sm"
                  style={{
                    background: isClaimed ? '#334155' : 'linear-gradient(180deg, #10b981, #059669)',
                  }}
                  onClick={() => handleToggleClaim(u)}
                >
                  {isClaimed ? '空きに戻す' : '確保済にする'}
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
