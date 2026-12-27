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

function formatProb(games: number, count: number): string {
  if (games <= 0 || count <= 0) return '---';
  return `1/${(games / count).toFixed(1)}`;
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
  const [memo, setMemo] = useState<string>('');

  const [members, setMembers] = useState<MemberStatus[]>([]);
  const [copied, setCopied] = useState<boolean>(false);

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
          list.push({
            uid: docSnap.id,
            name: data.name || '名無し',
            machine: data.machine || MACHINE_SPECS[0].name,
            unitNo: data.unitNo || '',
            games: Number(data.games) || 0,
            big: Number(data.big) || 0,
            reg: Number(data.reg) || 0,
            memo: data.memo || '',
          });
          // 自分のデータが既にあればフォームへ反映
          if (docSnap.id === uid) {
            setMachine(data.machine || MACHINE_SPECS[0].name);
            setUnitNo(data.unitNo || '');
            setGames(Number(data.games) || 0);
            setBig(Number(data.big) || 0);
            setReg(Number(data.reg) || 0);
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

  // 招待URLをクリップボードへコピー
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
        /* ロビー画面（ルーム作成・参加） */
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

          {/* 自分の入力パネル（少タップ操作） */}
          <div className="card mine">
            <div className="row mb-8">
              <div style={{ flex: 2 }}>
                <label className="label">機種名</label>
                <select
                  value={machine}
                  onChange={(e) => {
                    setMachine(e.target.value);
                    syncMyStatus({ machine: e.target.value });
                  }}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: '#0f172a',
                    color: 'var(--text)',
                    fontSize: '1rem',
                  }}
                >
                  {MACHINE_SPECS.map((spec) => (
                    <option key={spec.id} value={spec.name}>
                      {spec.name}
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

            <div className="row mb-8">
              <button
                className="btn-big"
                onClick={() => {
                  const next = big + 1;
                  setBig(next);
                  syncMyStatus({ big: next });
                }}
              >
                +1 BIG
              </button>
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
            </div>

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
          </div>

          {/* 仲間一覧ボード */}
          <div className="muted mb-8">リアルタイム稼働一覧</div>
          {members.map((m) => (
            <div key={m.uid} className={`card ${m.uid === uid ? 'mine' : ''}`}>
              <div className="row space-between mb-8">
                <strong>
                  {m.name} {m.uid === uid && <span className="muted">(自分)</span>}
                </strong>
                <span className="muted">
                  {m.machine} {m.unitNo ? `#${m.unitNo}` : ''}
                </span>
              </div>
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

              {(() => {
                const spec = getMachineSpec(m.machine);
                const res = estimateSettings(spec, m.games, m.big, m.reg);
                if (!res) return null;
                return (
                  <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--border)' }}>
                    <div className="row space-between" style={{ fontSize: '0.8rem', marginBottom: '4px' }}>
                      <span className="muted">ベイズ推測（期待設定 {res.expectedSetting.toFixed(2)}）</span>
                      <strong style={{ color: res.highSettingProb >= 40 ? '#34d399' : '#f8fafc' }}>
                        設定5・6: {res.highSettingProb.toFixed(1)}%
                      </strong>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '4px' }}>
                      {res.probs.map((p, idx) => (
                        <div key={idx} style={{ textAlign: 'center', fontSize: '0.7rem' }}>
                          <div style={{ height: '24px', background: '#0f172a', borderRadius: '4px', display: 'flex', alignItems: 'flex-end', overflow: 'hidden' }}>
                            <div
                              style={{
                                width: '100%',
                                height: `${Math.min(100, Math.max(4, p))}%`,
                                background: idx >= 4 ? '#10b981' : idx >= 2 ? '#38bdf8' : '#64748b',
                              }}
                            />
                          </div>
                          <div className="muted">設{idx + 1}</div>
                          <div>{p.toFixed(0)}%</div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {m.memo && <div className="muted" style={{ marginTop: '8px' }}>💬 {m.memo}</div>}
            </div>
          ))}
        </>
      )}
    </div>
  );
}