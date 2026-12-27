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
import { estimateSettings, getMachineSpec, MACHINE_SPECS, simulateRemainingBalance, type PriorMode } from './bayes';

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
  toUid?: string;
  toName?: string;
  createdAt: Timestamp | null;
}

const PRIOR_LABELS: { mode: PriorMode; label: string }[] = [
  { mode: 'strict', label: '通常日' },
  { mode: 'event', label: '特定日' },
  { mode: 'flat', label: '均等' },
];

const CONFIRM_STAMPS: { label: string; short: string; minSetting: number }[] = [
  { label: '🥉 2以上確', short: '🥉 2+確', minSetting: 2 },
  { label: '🏆 4以上確', short: '🏆 4+確', minSetting: 4 },
  { label: '🔥 5以上確', short: '🔥 5+確', minSetting: 5 },
  { label: '🌈 6確！', short: '🌈 6確', minSetting: 6 },
];

const QUICK_STAMPS = [
  '🎉 当たり',
  '😆 順調',
  '😭 ハマり',
  '👀 周囲強',
  '🤔 移動検討',
  '👍 了解',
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

function getQuantSignal(expectedPayout: number, lowSettingProb: number, games: number) {
  if (games < 300) {
    return { label: 'データ不足', color: '#94a3b8', bg: 'rgba(148,163,184,0.15)' };
  }
  if (expectedPayout >= 102.0 || lowSettingProb <= 20) {
    return { label: '続行推奨', color: '#34d399', bg: 'rgba(16,185,129,0.18)' };
  }
  if (expectedPayout >= 100.0) {
    return { label: '様子見', color: '#fbbf24', bg: 'rgba(245,158,11,0.18)' };
  }
  return { label: '見切り検討', color: '#f87171', bg: 'rgba(244,63,94,0.18)' };
}

function renderQuantPanel(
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

  const signal = getQuantSignal(res.expectedPayout, res.lowSettingProb, games);
  const confidencePct = Math.min(100, Math.round((games / 4000) * 100));
  // 期待割ゲージ（95%〜115%を0〜100%にマッピング、100%ラインは25%位置）
  const gaugePct = Math.min(100, Math.max(0, ((res.expectedPayout - 95) / 20) * 100));
  const maxProb = Math.max(...res.probs);

  return (
    <div
      style={{
        marginTop: '10px',
        padding: '10px',
        borderRadius: '8px',
        background: '#0b1120',
        border: '1px solid #1e293b',
      }}
    >
      {/* ヘッダー：クオンツ判定シグナル */}
      <div className="row space-between" style={{ marginBottom: '8px' }}>
        <span style={{ fontSize: '0.72rem', letterSpacing: '0.06em', color: '#38bdf8', fontWeight: 700 }}>
          QUANT ANALYSIS ({prior.toUpperCase()})
        </span>
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            padding: '2px 8px',
            borderRadius: '999px',
            color: signal.color,
            background: signal.bg,
            border: `1px solid ${signal.color}`,
          }}
        >
          {signal.label}
        </span>
      </div>

      {/* 4大クオンツ指標 */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '4px',
          marginBottom: '8px',
          textAlign: 'center',
        }}
      >
        <div style={{ background: '#111827', padding: '5px 2px', borderRadius: '6px' }}>
          <div style={{ fontSize: '0.62rem', color: '#94a3b8' }}>期待割</div>
          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: res.expectedPayout >= 100 ? '#34d399' : '#f87171' }}>
            {res.expectedPayout.toFixed(1)}%
          </div>
        </div>
        <div style={{ background: '#111827', padding: '5px 2px', borderRadius: '6px' }}>
          <div style={{ fontSize: '0.62rem', color: '#94a3b8' }}>期待設定</div>
          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#f8fafc' }}>
            {res.expectedSetting.toFixed(2)}
          </div>
        </div>
        <div style={{ background: '#111827', padding: '5px 2px', borderRadius: '6px' }}>
          <div style={{ fontSize: '0.62rem', color: '#94a3b8' }}>4以上率</div>
          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#fbbf24' }}>
            {res.setting4PlusProb.toFixed(1)}%
          </div>
        </div>
        <div style={{ background: '#111827', padding: '5px 2px', borderRadius: '6px' }}>
          <div style={{ fontSize: '0.62rem', color: '#94a3b8' }}>低設定残存</div>
          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: res.lowSettingProb >= 50 ? '#f87171' : '#38bdf8' }}>
            {res.lowSettingProb.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* 期待割偏差バー（100%ボーダー線付き） */}
      <div style={{ marginBottom: '8px' }}>
        <div className="row space-between" style={{ fontSize: '0.65rem', color: '#94a3b8', marginBottom: '2px' }}>
          <span>95%</span>
          <span>損益分岐 100%</span>
          <span>115%</span>
        </div>
        <div style={{ position: 'relative', height: '8px', background: '#1e293b', borderRadius: '4px', overflow: 'hidden' }}>
          <div
            style={{
              width: `${gaugePct}%`,
              height: '100%',
              background: res.expectedPayout >= 100 ? 'linear-gradient(90deg, #0284c7, #10b981)' : '#f43f5e',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: '25%',
              top: 0,
              bottom: 0,
              width: '2px',
              background: '#f8fafc',
            }}
          />
        </div>
      </div>

      {/* 設定別事後確率ヒストグラム */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${res.settings.length}, 1fr)`,
          gap: '4px',
          marginBottom: '8px',
        }}
      >
        {res.probs.map((p, idx) => {
          const st = res.settings[idx];
          const isPeak = p === maxProb && p > 0;
          return (
            <div key={st} style={{ textAlign: 'center', fontSize: '0.68rem' }}>
              <div
                style={{
                  height: '32px',
                  background: '#0f172a',
                  borderRadius: '4px',
                  border: isPeak ? '1px solid #38bdf8' : '1px solid #1e293b',
                  display: 'flex',
                  alignItems: 'flex-end',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: `${p <= 0 ? 0 : Math.min(100, Math.max(5, p))}%`,
                    background:
                      st >= 5 ? '#10b981' : st >= 4 ? '#f59e0b' : st >= 3 ? '#38bdf8' : '#64748b',
                  }}
                />
              </div>
              <div className="muted" style={{ fontWeight: isPeak ? 700 : 400, color: isPeak ? '#38bdf8' : undefined }}>
                設{st}
              </div>
              <div style={{ fontWeight: isPeak ? 700 : 400 }}>{p.toFixed(0)}%</div>
            </div>
          );
        })}
      </div>

      {/* サンプル信頼度バー */}
      <div className="row space-between" style={{ fontSize: '0.66rem', color: '#94a3b8' }}>
        <span>サンプル収束度 ({games}G / 4,000G目安)</span>
        <span>{confidencePct}%</span>
      </div>
      <div style={{ height: '4px', background: '#1e293b', borderRadius: '2px', marginTop: '2px', overflow: 'hidden' }}>
        <div style={{ width: `${confidencePct}%`, height: '100%', background: '#38bdf8' }} />
      </div>
{/* 残り2,000G モンテカルロ収支レンジ予測 */}
      {(() => {
        const sim = simulateRemainingBalance(spec, res, 2000, 1000);
        // -3000枚 〜 +3000枚 を 0% 〜 100% にマッピング（0枚ラインは50%位置）
        const toPct = (v: number) => Math.min(100, Math.max(0, ((v + 3000) / 6000) * 100));
        const leftPct = toPct(sim.p10);
        const rightPct = toPct(sim.p90);
        const medPct = toPct(sim.median);
        const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);

        return (
          <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid #1e293b' }}>
            <div className="row space-between" style={{ fontSize: '0.68rem', marginBottom: '4px' }}>
              <span style={{ color: '#94a3b8' }}>
                残り2,000G 収支予測 <span style={{ fontSize: '0.62rem' }}>(MC 1,000試行)</span>
              </span>
              <span style={{ color: sim.winRate >= 50 ? '#34d399' : '#f87171', fontWeight: 700 }}>
                勝率 {sim.winRate.toFixed(1)}%
              </span>
            </div>

            {/* レンジバー（-3000枚〜+3000枚、中央白線が0枚） */}
            <div
              style={{
                position: 'relative',
                height: '12px',
                background: '#1e293b',
                borderRadius: '6px',
                marginBottom: '4px',
              }}
            >
              {/* 10%〜90%区間バー */}
              <div
                style={{
                  position: 'absolute',
                  left: `${leftPct}%`,
                  width: `${Math.max(2, rightPct - leftPct)}%`,
                  top: '2px',
                  bottom: '2px',
                  borderRadius: '4px',
                  background: 'linear-gradient(90deg, rgba(244,63,94,0.7), rgba(56,189,248,0.85), rgba(16,185,129,0.85))',
                }}
              />
              {/* 0枚基準線 */}
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: 0,
                  bottom: 0,
                  width: '1px',
                  background: 'rgba(248,250,252,0.55)',
                }}
              />
              {/* 中央値マーカー */}
              <div
                style={{
                  position: 'absolute',
                  left: `${medPct}%`,
                  top: '-1px',
                  bottom: '-1px',
                  width: '3px',
                  transform: 'translateX(-50%)',
                  background: '#fbbf24',
                  borderRadius: '2px',
                }}
              />
            </div>

            <div className="row space-between" style={{ fontSize: '0.65rem', color: '#94a3b8' }}>
              <span>下振れ(10%): <strong style={{ color: '#f87171' }}>{fmt(sim.p10)}枚</strong></span>
              <span>中央値: <strong style={{ color: '#fbbf24' }}>{fmt(sim.median)}枚</strong></span>
              <span>上振れ(90%): <strong style={{ color: '#34d399' }}>{fmt(sim.p90)}枚</strong></span>
            </div>
          </div>
        );
      })()}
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
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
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
  const [chatTargetUid, setChatTargetUid] = useState<string>('ALL');
  const [copied, setCopied] = useState<boolean>(false);

  const [showMyInput, setShowMyInput] = useState<boolean>(false);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const currentSpec = getMachineSpec(machine) || MACHINE_SPECS[0];
  const isAT = currentSpec.type === 'AT';

  useEffect(() => {
    ensureAuth()
      .then((id) => setUid(id))
      .catch((err) => setAuthError(`認証エラー: ${err.message}`));
  }, []);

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

  useEffect(() => {
    if (!uid || !joinedRoom) return;

    const q = query(
      collection(db, 'rooms', joinedRoom, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(60)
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
          toUid: d.toUid || undefined,
          toName: d.toName || undefined,
          createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
        });
      });
      setMessages(list.reverse());
    });

    return () => unsubscribe();
  }, [uid, joinedRoom]);

  const visibleMessages = messages.filter(
    (msg) => !msg.toUid || msg.toUid === uid || msg.uid === uid
  );

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [visibleMessages.length]);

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

  const handleSendMessage = async (textToSend?: string, forceAll = false) => {
    const body = (textToSend ?? chatText).trim();
    if (!uid || !joinedRoom || !body) return;
    if (!textToSend) setChatText('');

    const targetMember =
      !forceAll && chatTargetUid !== 'ALL'
        ? members.find((m) => m.uid === chatTargetUid)
        : undefined;

    await addDoc(collection(db, 'rooms', joinedRoom, 'messages'), {
      uid,
      name: name.trim() || 'メンバー',
      text: body,
      ...(targetMember ? { toUid: targetMember.uid, toName: targetMember.name } : {}),
      createdAt: serverTimestamp(),
    });
  };

  const handleConfirmStamp = async (label: string, minSetting: number) => {
    const nextConfirm = Math.max(confirmMin, minSetting);
    setConfirmMin(nextConfirm);
    const unitTag = unitNo ? ` (#${unitNo})` : '';
    await Promise.all([
      syncMyStatus({ confirmMin: nextConfirm }),
      handleSendMessage(`${label}${unitTag} 【ベイズ推定へ自動反映】`, true),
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
    setChatTargetUid('ALL');
    window.history.replaceState(null, '', window.location.pathname);
  };

  const selectedMember = members.find((m) => m.uid === selectedUid) || null;
  const otherMembers = members.filter((m) => m.uid !== uid);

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
        <>
          {/* コントロールバー：事前分布 ＋ 表示切替 ＋ 入力開閉 */}
          <div className="row space-between mb-8" style={{ flexWrap: 'wrap', gap: '6px' }}>
            <div className="row" style={{ gap: '4px' }}>
              <span className="muted" style={{ fontSize: '0.78rem', marginRight: '2px' }}>
                <strong>{joinedRoom}</strong>({members.length})
              </span>
              {PRIOR_LABELS.map((p) => (
                <button
                  key={p.mode}
                  className="btn-sm"
                  style={{
                    padding: '4px 7px',
                    fontSize: '0.7rem',
                    background: prior === p.mode ? '#0284c7' : '#1e293b',
                    border: '1px solid var(--border)',
                  }}
                  onClick={() => handleChangePrior(p.mode)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="row" style={{ gap: '4px' }}>
              <button
                className="btn-sm"
                style={{
                  padding: '4px 8px',
                  fontSize: '0.72rem',
                  background: viewMode === 'table' ? '#7c3aed' : '#1e293b',
                  border: '1px solid var(--border)',
                }}
                onClick={() => setViewMode((v) => (v === 'card' ? 'table' : 'card'))}
              >
                {viewMode === 'card' ? '📋 一覧表' : '🗂 カード'}
              </button>
              <button
                className="btn-sm"
                style={{
                  padding: '4px 8px',
                  fontSize: '0.72rem',
                  background: showMyInput ? '#475569' : '#0284c7',
                }}
                onClick={() => setShowMyInput((v) => !v)}
              >
                {showMyInput ? '閉じる ▲' : '✏️ 入力'}
              </button>
            </div>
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

          {/* メンバー稼働状況：カード表示 or 全員一覧表 */}
          {viewMode === 'table' ? (
            <div className="card" style={{ padding: '8px', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', color: '#94a3b8', textAlign: 'left' }}>
                    <th style={{ padding: '4px' }}>名前/台</th>
                    <th style={{ padding: '4px' }}>G数 / 合算</th>
                    <th style={{ padding: '4px', textAlign: 'right' }}>期待割</th>
                    <th style={{ padding: '4px', textAlign: 'right' }}>4以上</th>
                    <th style={{ padding: '4px', textAlign: 'center' }}>判定</th>
                  </tr>
                </thead>
                <tbody>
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
                    const badge = formatConfirmBadge(m.confirmMin);
                    const sig = res ? getQuantSignal(res.expectedPayout, res.lowSettingProb, m.games) : null;
                    const isSelected = selectedUid === m.uid;

                    return (
                      <tr
                        key={m.uid}
                        onClick={() => setSelectedUid(isSelected ? null : m.uid)}
                        style={{
                          borderBottom: '1px solid #1e293b',
                          background: isSelected ? 'rgba(56,189,248,0.12)' : 'transparent',
                          cursor: 'pointer',
                        }}
                      >
                        <td style={{ padding: '6px 4px' }}>
                          <div style={{ fontWeight: 700 }}>
                            {m.name} {m.unitNo ? `#${m.unitNo}` : ''}
                            {badge && (
                              <span
                                style={{
                                  marginLeft: '4px',
                                  fontSize: '0.62rem',
                                  padding: '1px 4px',
                                  borderRadius: '3px',
                                  background: m.confirmMin >= 6 ? '#10b981' : '#d97706',
                                  color: '#fff',
                                }}
                              >
                                {badge}
                              </span>
                            )}
                          </div>
                          <div className="muted" style={{ fontSize: '0.65rem', maxWidth: '110px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {m.machine}
                          </div>
                        </td>
                        <td style={{ padding: '6px 4px', whiteSpace: 'nowrap' }}>
                          <div>{m.games}G</div>
                          <div style={{ color: '#34d399', fontSize: '0.68rem' }}>{probText}</div>
                        </td>
                        <td
                          style={{
                            padding: '6px 4px',
                            textAlign: 'right',
                            fontWeight: 700,
                            color: res && res.expectedPayout >= 100 ? '#34d399' : '#f87171',
                          }}
                        >
                          {res ? `${res.expectedPayout.toFixed(1)}%` : '---'}
                        </td>
                        <td style={{ padding: '6px 4px', textAlign: 'right', color: '#fbbf24' }}>
                          {res ? `${res.setting4PlusProb.toFixed(0)}%` : '---'}
                        </td>
                        <td style={{ padding: '6px 4px', textAlign: 'center' }}>
                          {sig ? (
                            <span
                              style={{
                                fontSize: '0.64rem',
                                padding: '2px 5px',
                                borderRadius: '4px',
                                color: sig.color,
                                background: sig.bg,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {sig.label}
                            </span>
                          ) : (
                            '---'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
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
          )}

          {/* タップしたメンバーの詳細 ＋ クオンツ分析ダッシュボード */}
          {selectedMember && (() => {
            const spec = getMachineSpec(selectedMember.machine);
            const mIsAT = spec?.type === 'AT';
            const badge = formatConfirmBadge(selectedMember.confirmMin);
            return (
              <div className="card" style={{ borderColor: '#38bdf8' }}>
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

                {renderQuantPanel(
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

          {/* 下段：LINE風ライブチャット（個別DM対応＋スマホ最適化スタンプ） */}
          <div className="chat-box">
            <div className="chat-header row space-between">
              <span>💬 ライブチャット</span>
              {chatTargetUid !== 'ALL' && (
                <span style={{ fontSize: '0.7rem', color: '#c084fc' }}>🔒 個別送信モード</span>
              )}
            </div>
            <div className="chat-list">
              {visibleMessages.length === 0 ? (
                <div className="muted" style={{ textAlign: 'center', marginTop: '20px' }}>
                  下のスタンプやコメントで状況を共有しましょう
                </div>
              ) : (
                visibleMessages.map((msg) => {
                  const isMine = msg.uid === uid;
                  const isPrivate = Boolean(msg.toUid);
                  return (
                    <div key={msg.id} className={`msg-row ${isMine ? 'mine' : 'other'}`}>
                      {!isMine && (
                        <div className="msg-sender">
                          {msg.name}
                          {isPrivate && (
                            <span style={{ color: '#c084fc', marginLeft: '4px' }}>🔒 あなた宛</span>
                          )}
                        </div>
                      )}
                      {isMine && isPrivate && (
                        <div className="msg-sender" style={{ color: '#c084fc', textAlign: 'right' }}>
                          🔒 {msg.toName} 宛
                        </div>
                      )}
                      <div
                        className="msg-bubble"
                        style={
                          isPrivate
                            ? { border: '1px solid #a855f7', background: isMine ? '#4c1d95' : '#2e1065' }
                            : undefined
                        }
                      >
                        {msg.text}
                      </div>
                      <div className="msg-time">{formatTime(msg.createdAt)}</div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {/* スマホ横幅完全収容スタンプ（確定4列 ＋ 通常3列×2行） */}
            <div style={{ padding: '6px 8px', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '5px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px' }}>
                {CONFIRM_STAMPS.map((cs) => (
                  <button
                    key={cs.label}
                    className="stamp-btn"
                    style={{
                      width: '100%',
                      padding: '5px 2px',
                      fontSize: '0.7rem',
                      borderColor: '#f59e0b',
                      color: '#fde68a',
                      textAlign: 'center',
                      whiteSpace: 'nowrap',
                    }}
                    onClick={() => handleConfirmStamp(cs.label, cs.minSetting)}
                  >
                    {cs.short}
                  </button>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px' }}>
                {QUICK_STAMPS.map((stamp) => (
                  <button
                    key={stamp}
                    className="stamp-btn"
                    style={{
                      width: '100%',
                      padding: '5px 2px',
                      fontSize: '0.72rem',
                      textAlign: 'center',
                      whiteSpace: 'nowrap',
                    }}
                    onClick={() => handleSendMessage(stamp)}
                  >
                    {stamp}
                  </button>
                ))}
              </div>
            </div>

            {/* 宛先選択 ＋ テキスト入力欄 */}
            <form
              className="chat-input-row"
              style={{ gap: '4px' }}
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
            >
              <select
                value={chatTargetUid}
                onChange={(e) => setChatTargetUid(e.target.value)}
                style={{
                  width: 'auto',
                  maxWidth: '92px',
                  padding: '6px 4px',
                  fontSize: '0.74rem',
                  borderColor: chatTargetUid !== 'ALL' ? '#a855f7' : undefined,
                }}
              >
                <option value="ALL">全員</option>
                {otherMembers.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    🔒 {m.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder={chatTargetUid === 'ALL' ? '全員へコメント...' : '個別メッセージ...'}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
              />
              <button
                type="submit"
                style={{
                  background: chatTargetUid === 'ALL' ? '#0284c7' : '#7c3aed',
                  whiteSpace: 'nowrap',
                  padding: '6px 12px',
                }}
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