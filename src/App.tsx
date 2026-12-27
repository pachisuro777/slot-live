import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db, ensureAuth } from './firebase';
import { estimateSettings, getMachineSpec, MACHINE_SPECS } from './bayes';

interface MemberStatus {
  uid: string;
  name: string;
  machine: string;
  unitNo: string;
  games: number;
  big: number;
  reg: number;
  grape: number;
  memo: string;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function formatProb(games: number, count: number, digits = 1): string {
  if (games <= 0 || count <= 0) return '---';
  return `1/${(games / count).toFixed(digits)}`;
}

function renderBayesBlock(
  machineName: string,
  games: number,
  big: number,
  reg: number,
  grape: number
) {
  const spec = getMachineSpec(machineName);
  const res = estimateSettings(spec, games, big, reg, grape);
  if (!res) return null;

  return (
    <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid var(--border)' }}>
      <div className="row space-between" style={{ fontSize: '0.8rem', marginBottom: '6px' }}>
        <span className="muted">
          期待割{' '}
          <strong style={{ color: res.expectedPayout >= 100 ? '#34d399' : '#f87171' }}>
            {res.expectedPayout.toFixed(1)}%
          </strong>
        </span>
        <span className="muted">
          4以上: <strong>{res.setting4PlusProb.toFixed(1)}%</strong> / 5・6:{' '}
          <strong style={{ color: res.highSettingProb >= 40 ? '#34d399' : '#f8fafc' }}>
            {res.highSettingProb.toFixed(1)}%
          </strong>
        </span>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${res.settings.length}, 1fr)`,
          gap: '4px',
        }}
      >
        {res.probs.map((p, idx) => {
          const st = res.settings[idx];
          return (
            <div key={st} style={{ textAlign: 'center', fontSize: '0.7rem' }}>
              <div
                style={{
                  height: '26px',
                  background: '#0f172a',
                  borderRadius: '4px',
                  display: 'flex',
                  alignItems: 'flex-end',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: `${Math.min(100, Math.max(4, p))}%`,
                    background: st >= 5 ? '#10b981' : st >= 4 ? '#f59e0b' : st >= 3 ? '#38bdf8' : '#64748b',
                  }}
                />
              </div>
              <div className="muted">設{st}</div>
              <div>{p.toFixed(0)}%</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function App() {
  const [uid, setUid] = useState<string>('');
  const [authError, setAuthError] = useState<string>('');
  const [roomId, setRoomId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || localStorage.getItem('sl_last_room') || '').toUpperCase();
  });
  const [joinedRoom, setJoinedRoom] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase();
  });

  const [name, setName] = useState<string>(() => localStorage.getItem('sl_nickname') || '');
  const [machine, setMachine] = useState<string>(MACHINE_SPECS[0].name);
  const [unitNo, setUnitNo] = useState<string>('');
  const [games, setGames] = useState<number>(0);
  const [big, setBig] = useState<number>(0);
  const [reg, setReg] = useState<number>(0);
  const [grape, setGrape] = useState<number>(0);
  const [memo, setMemo] = useState<string>('');

  const [members, setMembers] = useState<MemberStatus[]>([]);
  const [copied, setCopied] = useState<boolean>(false);

  const currentSpec = getMachineSpec(machine) || MACHINE_SPECS[0];
  const isAT = currentSpec.type === 'AT';
  const hasGrape = currentSpec.type === 'A' && Boolean(currentSpec.grapeDenom);

  // 1. 起動時に匿名認証を実行
  useEffect(() => {
    ensureAuth()
      .then((id) => setUid(id))
      .catch((err) => setAuthError(`認証エラー: ${err.message}`));
  }, []);

  // 2. ルーム参加中、メンバー一覧をリアルタイム購読
  useEffect(() => {
    if (!uid || !joinedRoom) return;

    const membersRef = collection(db, 'rooms', joinedRoom, 'members');
    const unsubscribe = onSnapshot(
      membersRef,
      (snapshot) => {
        const list: MemberStatus[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          const mName = data.machine || MACHINE_SPECS[0].name;
          list.push({
            uid: docSnap.id,
            name: data.name || '名無し',
            machine: mName,
            unitNo: data.unitNo || '',
            games: Number(data.games) || 0,
            big: Number(data.big) || 0,
            reg: Number(data.reg) || 0,
            grape: Number(data.grape) || 0,
            memo: data.memo || '',
          });
          if (docSnap.id === uid) {
            setMachine(mName);
            setUnitNo(data.unitNo || '');
            setGames(Number(data.games) || 0);
            setBig(Number(data.big) || 0);
            setReg(Number(data.reg) || 0);
            setGrape(Number(data.grape) || 0);
            setMemo(data.memo || '');
          }
        });
        setMembers(list);
      },
      (err) => {
        setAuthError(`同期エラー: ${err.message}`);
      }
    );

    return () => unsubscribe();
  }, [uid, joinedRoom]);

  // 自分のステータスをFirestoreへ即時送信
  const syncMyStatus = async (override?: Partial<MemberStatus>) => {
    if (!uid || !joinedRoom) return;
    const payload = {
      name: override?.name ?? (name.trim() || 'メンバー'),
      machine: override?.machine ?? machine,
      unitNo: override?.unitNo ?? unitNo,
      games: override?.games ?? games,
      big: override?.big ?? big,
      reg: override?.reg ?? reg,
      grape: override?.grape ?? grape,
      memo: override?.memo ?? memo,
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'rooms', joinedRoom, 'members', uid), payload, { merge: true });
  };

  // ルーム作成
  const handleCreateRoom = async () => {
    if (!uid) return;
    const newCode = generateRoomCode();
    localStorage.setItem('sl_nickname', name.trim() || 'メンバー');
    localStorage.setItem('sl_last_room', newCode);
    await setDoc(doc(db, 'rooms', newCode), {
      createdAt: serverTimestamp(),
      createdBy: uid,
    });
    setRoomId(newCode);
    setJoinedRoom(newCode);
    window.history.replaceState(null, '', `?room=${newCode}`);
    await setDoc(doc(db, 'rooms', newCode, 'members', uid), {
      name: name.trim() || 'メンバー',
      machine,
      unitNo,
      games: 0,
      big: 0,
      reg: 0,
      grape: 0,
      memo: '',
      updatedAt: serverTimestamp(),
    });
  };

  // 既存ルームへ参加
  const handleJoinRoom = async () => {
    const code = roomId.trim().toUpperCase();
    if (!uid || !code) return;
    localStorage.setItem('sl_nickname', name.trim() || 'メンバー');
    localStorage.setItem('sl_last_room', code);
    setJoinedRoom(code);
    window.history.replaceState(null, '', `?room=${code}`);
    await setDoc(
      doc(db, 'rooms', code, 'members', uid),
      {
        name: name.trim() || 'メンバー',
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  };

  const handleCopyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${joinedRoom}`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleLeave = () => {
    setJoinedRoom('');
    setMembers([]);
    window.history.replaceState(null, '', window.location.pathname);
  };

  return (
    <div className="container">
      <header>
        <div className="title">Slot Live</div>
        {joinedRoom && (
          <div className="row">
            <button className="btn-copy" onClick={handleCopyInvite}>
              {copied ? 'コピー済' : '招待URL'}
            </button>
            <button className="btn-sm" onClick={handleLeave}>
              退出
            </button>
          </div>
        )}
      </header>

      {authError && (
        <div className="card" style={{ borderColor: '#f43f5e', color: '#fda4af' }}>
          {authError}
        </div>
      )}

      {!uid ? (
        <div className="card muted">Firebase へ接続中...</div>
      ) : !joinedRoom ? (
        /* ロビー画面 */
        <div className="card">
          <div className="mb-12">
            <label className="label">ニックネーム（仲間に表示されます）</label>
            <input
              type="text"
              placeholder="例：タカ"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="mb-12">
            <button className="btn-primary" onClick={handleCreateRoom}>
              新しいルームを作成して開始
            </button>
          </div>

          <hr style={{ borderColor: 'var(--border)', margin: '16px 0' }} />

          <div className="mb-8">
            <label className="label">招待コードで参加（6文字）</label>
            <div className="row">
              <input
                type="text"
                placeholder="例：AB34XY"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value.toUpperCase())}
              />
              <button onClick={handleJoinRoom} style={{ whiteSpace: 'nowrap' }}>
                参加
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* リアルタイム稼働ボード */
        <>
          <div className="muted mb-8">
            ルーム: <strong>{joinedRoom}</strong>（参加中: {members.length}人）
          </div>

          {/* 自分の入力パネル */}
          <div className="card mine">
            <div className="row mb-8">
              <div style={{ flex: 2 }}>
                <label className="label">機種名（全{MACHINE_SPECS.length}機種）</label>
                <select
                  value={machine}
                  onChange={(e) => {
                    const nextMachine = e.target.value;
                    setMachine(nextMachine);
                    syncMyStatus({ machine: nextMachine });
                  }}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: '#0f172a',
                    color: 'var(--text)',
                    fontSize: '0.95rem',
                  }}
                >
                  {MACHINE_SPECS.map((spec) => (
                    <option key={spec.id} value={spec.name}>
                      [{spec.type}] {spec.name}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">台番</label>
                <input
                  type="text"
                  placeholder="811"
                  value={unitNo}
                  onChange={(e) => setUnitNo(e.target.value)}
                  onBlur={() => syncMyStatus()}
                />
              </div>
            </div>

            {/* ステータス表示 */}
            {isAT ? (
              <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                <div className="stat-box">
                  <div className="stat-label">通常時G</div>
                  <div className="stat-val">{games}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">{currentSpec.hitLabel || '初当り'}</div>
                  <div className="stat-val" style={{ color: '#fb7185' }}>{big}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">初当り確率</div>
                  <div className="stat-val" style={{ color: '#34d399' }}>
                    {formatProb(games, big)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="stat-grid">
                <div className="stat-box">
                  <div className="stat-label">総回転</div>
                  <div className="stat-val">{games}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">BIG</div>
                  <div className="stat-val" style={{ color: '#fb7185' }}>{big}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">REG</div>
                  <div className="stat-val" style={{ color: '#60a5fa' }}>{reg}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">合算</div>
                  <div className="stat-val" style={{ color: '#34d399' }}>
                    {formatProb(games, big + reg)}
                  </div>
                </div>
              </div>
            )}

            {/* ボーナス・初当り入力ボタン */}
            <div className="row mb-8">
              <button
                className="btn-big"
                onClick={() => {
                  const next = big + 1;
                  setBig(next);
                  syncMyStatus({ big: next });
                }}
              >
                {isAT ? `+1 ${currentSpec.hitLabel || '初当り'}` : '+1 BIG'}
              </button>
              {isAT ? (
                <button
                  className="btn-sm"
                  onClick={() => {
                    const next = Math.max(0, big - 1);
                    setBig(next);
                    syncMyStatus({ big: next });
                  }}
                >
                  -1
                </button>
              ) : (
                <button
                  className="btn-reg"
                  onClick={() => {
                    const next = reg + 1;
                    setReg(next);
                    syncMyStatus({ reg: next });
                  }}
                >
                  +1 REG
                </button>
              )}
            </div>

            {/* ぶどう（小役）カウンター（対応機種のみ表示） */}
            {hasGrape && (
              <div
                className="row mb-8"
                style={{
                  background: '#0f172a',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ flex: 1 }}>
                  <div className="stat-label">ぶどう</div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#a78bfa' }}>
                    {grape}回 ({formatProb(games, grape, 2)})
                  </div>
                </div>
                <button
                  className="btn-sm"
                  style={{ background: '#7c3aed' }}
                  onClick={() => {
                    const next = grape + 1;
                    setGrape(next);
                    syncMyStatus({ grape: next });
                  }}
                >
                  +1
                </button>
                <button
                  className="btn-sm"
                  style={{ background: '#6d28d9' }}
                  onClick={() => {
                    const next = grape + 10;
                    setGrape(next);
                    syncMyStatus({ grape: next });
                  }}
                >
                  +10
                </button>
                <button
                  className="btn-sm"
                  onClick={() => {
                    const next = Math.max(0, grape - 1);
                    setGrape(next);
                    syncMyStatus({ grape: next });
                  }}
                >
                  -1
                </button>
              </div>
            )}

            {/* 回転数入力ボタン */}
            <div className="row mb-8">
              {[50, 100, 500].map((step) => (
                <button
                  key={step}
                  className="btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => {
                    const next = games + step;
                    setGames(next);
                    syncMyStatus({ games: next });
                  }}
                >
                  +{step}G
                </button>
              ))}
              <button
                className="btn-sm"
                onClick={() => {
                  const next = Math.max(0, games - 50);
                  setGames(next);
                  syncMyStatus({ games: next });
                }}
              >
                -50
              </button>
            </div>

            <div className="row">
              <input
                type="text"
                placeholder="ひとことメモ（例：ぶどう良好、周囲強め）"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                onBlur={() => syncMyStatus()}
              />
              <button className="btn-sm" onClick={() => syncMyStatus()}>
                反映
              </button>
            </div>

            {/* 自分の入力パネル内にもベイズ推定グラフを表示 */}
            {renderBayesBlock(machine, games, big, reg, grape)}
          </div>

          {/* 仲間一覧ボード */}
          <div className="muted mb-8">リアルタイム稼働一覧</div>
          {members.map((m) => {
            const mSpec = getMachineSpec(m.machine);
            const mIsAT = mSpec?.type === 'AT';
            return (
              <div key={m.uid} className={`card ${m.uid === uid ? 'mine' : ''}`}>
                <div className="row space-between mb-8">
                  <strong>
                    {m.name} {m.uid === uid && <span className="muted">(自分)</span>}
                  </strong>
                  <span className="muted">
                    {m.machine} {m.unitNo ? `#${m.unitNo}` : ''}
                  </span>
                </div>

                {mIsAT ? (
                  <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                    <div className="stat-box">
                      <div className="stat-label">通常時G</div>
                      <div className="stat-val">{m.games}</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">{mSpec?.hitLabel || '初当り'}</div>
                      <div className="stat-val" style={{ color: '#fb7185' }}>{m.big}</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">初当り確率</div>
                      <div className="stat-val" style={{ color: '#34d399' }}>
                        {formatProb(m.games, m.big)}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="stat-grid">
                    <div className="stat-box">
                      <div className="stat-label">総回転</div>
                      <div className="stat-val">{m.games}</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">BIG</div>
                      <div className="stat-val" style={{ color: '#fb7185' }}>
                        {m.big} ({formatProb(m.games, m.big)})
                      </div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">REG</div>
                      <div className="stat-val" style={{ color: '#60a5fa' }}>
                        {m.reg} ({formatProb(m.games, m.reg)})
                      </div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">合算</div>
                      <div className="stat-val" style={{ color: '#34d399' }}>
                        {formatProb(m.games, m.big + m.reg)}
                      </div>
                    </div>
                  </div>
                )}

                {!mIsAT && m.grape > 0 && (
                  <div className="muted" style={{ fontSize: '0.8rem', marginBottom: '4px' }}>
                    🍇 ぶどう: {m.grape}回 ({formatProb(m.games, m.grape, 2)})
                  </div>
                )}

                {renderBayesBlock(m.machine, m.games, m.big, m.reg, m.grape)}

                {m.memo && <div className="muted" style={{ marginTop: '8px' }}>💬 {m.memo}</div>}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}