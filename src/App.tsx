import { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { db, ensureAuth } from './firebase';
import { estimateSettings, getMachineSpec, MACHINE_SPECS, type PriorMode } from './bayes';

interface MemberStatus {
  uid: string;
  name: string;
  machine: string;
  unitNo: string;
  games: number;
  big: number;
  reg: number;
  confirmMin: number; // 0:なし, 2:2以上, 4:4以上, 5:5以上, 6:6確
}

interface ChatMessage {
  id: string;
  uid: string;
  name: string;
  text: string;
  createdAt: Timestamp | null;
}

const PRIOR_LABELS: { mode: PriorMode; label: string }[] = [
  { mode: 'strict', label: '通常日' },
  { mode: 'event', label: '特定日' },
  { mode: 'flat', label: '均等' },
];

const CONFIRM_STAMPS: { label: string; minSetting: number }[] = [
  { label: '🥉 2以上確', minSetting: 2 },
  { label: '🏆 4以上確', minSetting: 4 },
  { label: '🔥 5以上確', minSetting: 5 },
  { label: '🌈 6確！', minSetting: 6 },
];

const QUICK_STAMPS = [
  '🎉 当たり！',
  '😆 順調',
  '😭 ハマり中…',
  '👀 周囲強め',
  '🤔 移動検討',
  '☕ 休憩・飯',
  '👍 了解！',
];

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

function formatTime(ts: Timestamp | null): string {
  if (!ts) return '';
  const d = ts.toDate();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function getAllowedSettings(settings: number[], confirmMin: number): number[] | undefined {
  if (confirmMin <= 0) return undefined;
  const filtered = settings.filter((s) => s >= confirmMin);
  return filtered.length > 0 ? filtered : undefined;
}

function formatConfirmBadge(confirmMin: number): string {
  if (confirmMin >= 6) return '6確';
  if (confirmMin >= 2) return `${confirmMin}+確`;
  return '';
}

function renderBayesBlock(
  machineName: string,
  games: number,
  big: number,
  reg: number,
  prior: PriorMode,
  confirmMin: number
) {
  const spec = getMachineSpec(machineName);
  if (!spec) return null;
  const allowedSettings = getAllowedSettings(spec.settings, confirmMin);
  const res = estimateSettings(spec, games, big, reg, { prior, allowedSettings });
  if (!res) return null;

  return (
    <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--border)' }}>
      <div className="row space-between" style={{ fontSize: '0.78rem', marginBottom: '5px' }}>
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
            <div key={st} style={{ textAlign: 'center', fontSize: '0.68rem' }}>
              <div
                style={{
                  height: '22px',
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
                    height: `${p <= 0 ? 0 : Math.min(100, Math.max(4, p))}%`,
                    background:
                      st >= 5 ? '#10b981' : st >= 4 ? '#f59e0b' : st >= 3 ? '#38bdf8' : '#64748b',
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

  const [prior, setPrior] = useState<PriorMode>('strict');
  const [name, setName] = useState<string>(() => localStorage.getItem('sl_nickname') || '');
  const [machine, setMachine] = useState<string>(MACHINE_SPECS[0].name);
  const [unitNo, setUnitNo] = useState<string>('');
  const [games, setGames] = useState<number>(0);
  const [big, setBig] = useState<number>(0);
  const [reg, setReg] = useState<number>(0);
  const [confirmMin, setConfirmMin] = useState<number>(0);

  const [members, setMembers] = useState<MemberStatus[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatText, setChatText] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  const [showMyInput, setShowMyInput] = useState<boolean>(false);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const currentSpec = getMachineSpec(machine) || MACHINE_SPECS[0];
  const isAT = currentSpec.type === 'AT';

  // 1. 起動時に匿名認証
  useEffect(() => {
    ensureAuth()
      .then((id) => setUid(id))
      .catch((err) => setAuthError(`認証エラー: ${err.message}`));
  }, []);

  // 2. ルーム設定（事前分布）のリアルタイム購読
  useEffect(() => {
    if (!uid || !joinedRoom) return;
    const roomRef = doc(db, 'rooms', joinedRoom);
    const unsubscribe = onSnapshot(roomRef, (snap) => {
      const data = snap.data();
      if (data && (data.prior === 'strict' || data.prior === 'event' || data.prior === 'flat')) {
        setPrior(data.prior);
      }
    });
    return () => unsubscribe();
  }, [uid, joinedRoom]);

  // 3. メンバー稼働状況のリアルタイム購読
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
            confirmMin: Number(data.confirmMin) || 0,
          });
          if (docSnap.id === uid) {
            setMachine(mName);
            setUnitNo(data.unitNo || '');
            setGames(Number(data.games) || 0);
            setBig(Number(data.big) || 0);
            setReg(Number(data.reg) || 0);
            setConfirmMin(Number(data.confirmMin) || 0);
          }
        });
        list.sort((a, b) => (a.uid === uid ? -1 : b.uid === uid ? 1 : 0));
        setMembers(list);
      },
      (err) => setAuthError(`同期エラー: ${err.message}`)
    );

    return () => unsubscribe();
  }, [uid, joinedRoom]);

  // 4. ライブチャットのリアルタイム購読（最新50件）
  useEffect(() => {
    if (!uid || !joinedRoom) return;

    const q = query(
      collection(db, 'rooms', joinedRoom, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: ChatMessage[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          id: docSnap.id,
          uid: d.uid || '',
          name: d.name || '名無し',
          text: d.text || '',
          createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
        });
      });
      setMessages(list.reverse());
    });

    return () => unsubscribe();
  }, [uid, joinedRoom]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleChangePrior = async (nextPrior: PriorMode) => {
    setPrior(nextPrior);
    if (!uid || !joinedRoom) return;
    await setDoc(doc(db, 'rooms', joinedRoom), { prior: nextPrior }, { merge: true });
  };

  const syncMyStatus = async (override?: Partial<MemberStatus>) => {
    if (!uid || !joinedRoom) return;
    await setDoc(
      doc(db, 'rooms', joinedRoom, 'members', uid),
      {
        name: override?.name ?? (name.trim() || 'メンバー'),
        machine: override?.machine ?? machine,
        unitNo: override?.unitNo ?? unitNo,
        games: override?.games ?? games,
        big: override?.big ?? big,
        reg: override?.reg ?? reg,
        confirmMin: override?.confirmMin ?? confirmMin,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  };

  const handleSendMessage = async (textToSend?: string) => {
    const body = (textToSend ?? chatText).trim();
    if (!uid || !joinedRoom || !body) return;
    if (!textToSend) setChatText('');
    await addDoc(collection(db, 'rooms', joinedRoom, 'messages'), {
      uid,
      name: name.trim() || 'メンバー',
      text: body,
      createdAt: serverTimestamp(),
    });
  };

  // 確定演出スタンプ：チャット送信と同時にベイズ推定フィルタへ反映
  const handleConfirmStamp = async (label: string, minSetting: number) => {
    const nextConfirm = Math.max(confirmMin, minSetting);
    setConfirmMin(nextConfirm);
    const unitTag = unitNo ? ` (#${unitNo})` : '';
    await Promise.all([
      syncMyStatus({ confirmMin: nextConfirm }),
      handleSendMessage(`${label}${unitTag} 【ベイズ推定へ自動反映】`),
    ]);
  };

  const handleCreateRoom = async () => {
    if (!uid) return;
    const newCode = generateRoomCode();
    localStorage.setItem('sl_nickname', name.trim() || 'メンバー');
    localStorage.setItem('sl_last_room', newCode);
    await setDoc(doc(db, 'rooms', newCode), {
      prior: 'strict',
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
      confirmMin: 0,
      updatedAt: serverTimestamp(),
    });
  };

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
    setMessages([]);
    setSelectedUid(null);
    setShowMyInput(false);
    window.history.replaceState(null, '', window.location.pathname);
  };

  const selectedMember = members.find((m) => m.uid === selectedUid) || null;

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
          <hr style={{ borderColor: 'var(--border)', margin: '14px 0' }} />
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
        /* ライブ稼働ボード ＋ チャット */
        <>
          {/* ルーム情報 ＋ 事前分布切替 ＋ 入力パネル開閉 */}
          <div className="row space-between mb-8" style={{ flexWrap: 'wrap', gap: '6px' }}>
            <div className="row" style={{ gap: '4px' }}>
              <span className="muted" style={{ marginRight: '4px' }}>
                <strong>{joinedRoom}</strong> ({members.length}人)
              </span>
              {PRIOR_LABELS.map((p) => (
                <button
                  key={p.mode}
                  className="btn-sm"
                  style={{
                    padding: '4px 8px',
                    fontSize: '0.72rem',
                    background: prior === p.mode ? '#0284c7' : '#1e293b',
                    border: '1px solid var(--border)',
                  }}
                  onClick={() => handleChangePrior(p.mode)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <button
              className="btn-sm"
              style={{ background: showMyInput ? '#475569' : '#0284c7' }}
              onClick={() => setShowMyInput((v) => !v)}
            >
              {showMyInput ? '入力を閉じる ▲' : '✏️ 自分の台を入力'}
            </button>
          </div>

          {/* 自分の台 入力パネル（開閉式） */}
          {showMyInput && (
            <div className="card mine">
              <div className="row mb-8">
                <div style={{ flex: 2 }}>
                  <label className="label">機種名</label>
                  <select
                    value={machine}
                    onChange={(e) => {
                      const nextMachine = e.target.value;
                      setMachine(nextMachine);
                      setConfirmMin(0);
                      syncMyStatus({ machine: nextMachine, confirmMin: 0 });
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

              <div className="row mb-8">
                <button
                  className="btn-big"
                  onClick={() => {
                    const next = big + 1;
                    setBig(next);
                    syncMyStatus({ big: next });
                  }}
                >
                  {isAT ? `+1 ${currentSpec.hitLabel || '初当り'} (${big})` : `+1 BIG (${big})`}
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
                    +1 REG ({reg})
                  </button>
                )}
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

              {/* 確定演出フィルタ手動設定（誤タップ解除用） */}
              <div className="row space-between">
                <div className="row" style={{ flex: 1 }}>
                  <span className="muted" style={{ whiteSpace: 'nowrap' }}>確定:</span>
                  <select
                    value={confirmMin}
                    style={{ padding: '4px 8px', fontSize: '0.8rem', width: 'auto' }}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setConfirmMin(val);
                      syncMyStatus({ confirmMin: val });
                    }}
                  >
                    <option value={0}>なし</option>
                    <option value={2}>設定2以上</option>
                    <option value={4}>設定4以上</option>
                    <option value={5}>設定5以上</option>
                    <option value={6}>設定6濃厚</option>
                  </select>
                </div>
                <button
                  className="btn-sm"
                  style={{ background: '#7f1d1d' }}
                  onClick={() => {
                    if (!window.confirm('回転数・当たり・確定演出をリセットしますか？（台移動用）')) return;
                    setGames(0);
                    setBig(0);
                    setReg(0);
                    setConfirmMin(0);
                    syncMyStatus({ games: 0, big: 0, reg: 0, confirmMin: 0 });
                  }}
                >
                  数値リセット
                </button>
              </div>
            </div>
          )}

          {/* 仲間の稼働状態ミニカード */}
          <div className="mini-grid">
            {members.map((m) => {
              const spec = getMachineSpec(m.machine);
              const mIsAT = spec?.type === 'AT';
              const allowed = spec ? getAllowedSettings(spec.settings, m.confirmMin) : undefined;
              const res = estimateSettings(spec, m.games, m.big, m.reg, {
                prior,
                allowedSettings: allowed,
              });
              const probText = mIsAT
                ? formatProb(m.games, m.big)
                : formatProb(m.games, m.big + m.reg);
              const isSelected = selectedUid === m.uid;
              const badge = formatConfirmBadge(m.confirmMin);

              return (
                <div
                  key={m.uid}
                  className={`mini-card ${m.uid === uid ? 'mine' : ''} ${isSelected ? 'selected' : ''}`}
                  onClick={() => setSelectedUid(isSelected ? null : m.uid)}
                >
                  <div className="row space-between">
                    <div className="mini-name">
                      {m.name} {m.unitNo ? `#${m.unitNo}` : ''}
                    </div>
                    {badge ? (
                      <span
                        style={{
                          fontSize: '0.65rem',
                          fontWeight: 700,
                          padding: '1px 5px',
                          borderRadius: '4px',
                          background: m.confirmMin >= 6 ? '#10b981' : '#d97706',
                          color: '#fff',
                          flexShrink: 0,
                        }}
                      >
                        {badge}
                      </span>
                    ) : (
                      <span className="muted" style={{ fontSize: '0.7rem' }}>
                        {isSelected ? '▲' : '▼'}
                      </span>
                    )}
                  </div>
                  <div className="mini-machine">{m.machine}</div>
                  <div className="mini-stats">
                    <span>
                      {m.games}G <span style={{ color: '#34d399' }}>{probText}</span>
                    </span>
                    {res && (
                      <span style={{ color: res.expectedPayout >= 100 ? '#34d399' : '#f87171' }}>
                        {res.expectedPayout.toFixed(1)}%
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* タップしたメンバーの詳細展開パネル */}
          {selectedMember && (() => {
            const spec = getMachineSpec(selectedMember.machine);
            const mIsAT = spec?.type === 'AT';
            const badge = formatConfirmBadge(selectedMember.confirmMin);
            return (
              <div className="card" style={{ borderColor: '#fbbf24' }}>
                <div className="row space-between mb-8">
                  <strong>
                    {selectedMember.name}：{selectedMember.machine}{' '}
                    {selectedMember.unitNo ? `#${selectedMember.unitNo}` : ''}
                    {badge && (
                      <span
                        style={{
                          marginLeft: '6px',
                          fontSize: '0.7rem',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: selectedMember.confirmMin >= 6 ? '#10b981' : '#d97706',
                          color: '#fff',
                        }}
                      >
                        {badge}
                      </span>
                    )}
                  </strong>
                  <button className="btn-sm" onClick={() => setSelectedUid(null)}>
                    閉じる
                  </button>
                </div>

                {mIsAT ? (
                  <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                    <div className="stat-box">
                      <div className="stat-label">通常時G</div>
                      <div className="stat-val">{selectedMember.games}</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">{spec?.hitLabel || '初当り'}</div>
                      <div className="stat-val" style={{ color: '#fb7185' }}>
                        {selectedMember.big}
                      </div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">初当り確率</div>
                      <div className="stat-val" style={{ color: '#34d399' }}>
                        {formatProb(selectedMember.games, selectedMember.big)}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="stat-grid">
                    <div className="stat-box">
                      <div className="stat-label">総回転</div>
                      <div className="stat-val">{selectedMember.games}</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">BIG</div>
                      <div className="stat-val" style={{ color: '#fb7185' }}>
                        {selectedMember.big} ({formatProb(selectedMember.games, selectedMember.big)})
                      </div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">REG</div>
                      <div className="stat-val" style={{ color: '#60a5fa' }}>
                        {selectedMember.reg} ({formatProb(selectedMember.games, selectedMember.reg)})
                      </div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label">合算</div>
                      <div className="stat-val" style={{ color: '#34d399' }}>
                        {formatProb(selectedMember.games, selectedMember.big + selectedMember.reg)}
                      </div>
                    </div>
                  </div>
                )}

                {renderBayesBlock(
                  selectedMember.machine,
                  selectedMember.games,
                  selectedMember.big,
                  selectedMember.reg,
                  prior,
                  selectedMember.confirmMin
                )}
              </div>
            );
          })()}

          {/* 下段：LINE風ライブチャット */}
          <div className="chat-box">
            <div className="chat-header">💬 ライブチャット</div>
            <div className="chat-list">
              {messages.length === 0 ? (
                <div className="muted" style={{ textAlign: 'center', marginTop: '20px' }}>
                  下のスタンプやコメントで状況を共有しましょう
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.uid === uid;
                  return (
                    <div key={msg.id} className={`msg-row ${isMine ? 'mine' : 'other'}`}>
                      {!isMine && <div className="msg-sender">{msg.name}</div>}
                      <div className="msg-bubble">{msg.text}</div>
                      <div className="msg-time">{formatTime(msg.createdAt)}</div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {/* ワンタップスタンプ（確定連動スタンプ＋通常リアクション） */}
            <div className="stamp-bar">
              {CONFIRM_STAMPS.map((cs) => (
                <button
                  key={cs.label}
                  className="stamp-btn"
                  style={{ borderColor: '#f59e0b', color: '#fde68a' }}
                  onClick={() => handleConfirmStamp(cs.label, cs.minSetting)}
                >
                  {cs.label}
                </button>
              ))}
              {QUICK_STAMPS.map((stamp) => (
                <button
                  key={stamp}
                  className="stamp-btn"
                  onClick={() => handleSendMessage(stamp)}
                >
                  {stamp}
                </button>
              ))}
            </div>

            {/* テキスト入力欄 */}
            <form
              className="chat-input-row"
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
            >
              <input
                type="text"
                placeholder="コメントを入力..."
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
              />
              <button
                type="submit"
                style={{ background: '#0284c7', whiteSpace: 'nowrap' }}
              >
                送信
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  );
}