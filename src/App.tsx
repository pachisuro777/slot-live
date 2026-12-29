import { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { db, ensureAuth } from './firebase';
import {
  estimateSettings,
  MACHINE_SPECS,
  type PriorMode,
} from './bayes';
import {
  buildFallbackGuideMachines,
  findSpecForMachine,
  loadGuideMachines,
  loadRecentMachineNames,
  normSearch,
  rememberRecentMachine,
  type GuideMachine,
} from './guideData';
import HelpModal from './components/HelpModal';
import MachineInfoModal from './components/MachineInfoModal';
import MachinePickerModal from './components/MachinePickerModal';
import VacantBoard, { type VacantUnit } from './components/VacantBoard';

type PlayStatus = 'playing' | 'break' | 'done';

interface MemberStatus {
  uid: string;
  name: string;
  store: string;
  status: PlayStatus;
  breakStart: string;
  breakMins: number;
  machine: string;
  unitNo: string;
  note: string;
}

interface BattleCardData {
  machine: string;
  unitNo?: string;
  games: number;
  big: number;
  reg: number;
  isAT: boolean;
  hitLabel?: string;
  probText: string;
  expectedPayout: number | null;
  setting4PlusProb: number | null;
  signalLabel: string;
  signalColor: string;
  signalBg: string;
  confirmMin: number;
  prior: PriorMode;
  note?: string;
}

interface ChatMessage {
  id: string;
  uid: string;
  name: string;
  text: string;
  toUid?: string;
  toName?: string;
  isConfirm?: boolean;
  imageData?: string;
  battleCard?: BattleCardData;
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

const REACTION_STAMPS = [
  '🎊 おめでとう',
  '😢 残念',
  '🔥 ナイス！',
  '🙏 ファイト',
  '🎉 当たり',
  '😆 順調',
  '😭 ハマり',
  '👍 了解',
];

const CONTACT_STAMPS = ['👀 周囲強', '🤔 移動検討', '☕ 休憩・飯', '🏁 お疲れ様'];

const BREAK_MIN_OPTIONS = [30, 40, 50, 60] as const;

function loadStoreHistory(): string[] {
  try {
    const raw = localStorage.getItem('sl_store_history');
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x.trim()) : [];
  } catch {
    return [];
  }
}

function getNowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function calcReturnHHMM(startHHMM: string, mins: number): string {
  const parts = startHHMM.split(':').map(Number);
  if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return '--:--';
  const total = parts[0] * 60 + parts[1] + mins;
  const hh = Math.floor((total % 1440) / 60);
  const mm = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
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

function getStatusInfo(status: PlayStatus) {
  if (status === 'break') return { label: '☕ 休憩', color: '#fbbf24', bg: 'rgba(245,158,11,0.18)' };
  if (status === 'done') return { label: '🏁 撤収', color: '#94a3b8', bg: 'rgba(148,163,184,0.18)' };
  return { label: '🟢 稼働', color: '#34d399', bg: 'rgba(16,185,129,0.16)' };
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

// ブラウザ側で画像を縮小・JPEG圧縮（長辺800px / 画質0.65）
function compressImageToDataUrl(file: File, maxSide = 800, quality = 0.65): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('画像の読み込みに失敗しました'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('画像のデコードに失敗しました'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas初期化エラー'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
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
  const [roomDefaultStore, setRoomDefaultStore] = useState<string>('');

  // 機種早見帳マスター＆最近使った機種
  const [guideMachines, setGuideMachines] = useState<GuideMachine[]>(() => buildFallbackGuideMachines());
  const [recentMachineNames, setRecentMachineNames] = useState<string[]>(() => loadRecentMachineNames());
  const [pickerTarget, setPickerTarget] = useState<'status' | 'judge' | 'browse' | null>(null);
  const [inspectMachine, setInspectMachine] = useState<GuideMachine | null>(null);

  // 共有メモ・連絡（ピン留め＋更新者・更新時刻）
  const [hallMemo, setHallMemo] = useState<string>('');
  const [hallMemoUpdatedBy, setHallMemoUpdatedBy] = useState<string>('');
  const [hallMemoUpdatedAt, setHallMemoUpdatedAt] = useState<Timestamp | null>(null);
  const [hallMemoDraft, setHallMemoDraft] = useState<string>('');
  const [showHallMemoEdit, setShowHallMemoEdit] = useState<boolean>(false);

  // モーダル類
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [showStatusModal, setShowStatusModal] = useState<boolean>(false);
  const [showJudgeModal, setShowJudgeModal] = useState<boolean>(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState<boolean>(false);

  // 端末設定（バイブ・Wake Lock）
  const [vibeEnabled, setVibeEnabled] = useState<boolean>(() => localStorage.getItem('sl_vibe') !== 'off');
  const [wakeLockEnabled, setWakeLockEnabled] = useState<boolean>(
    () => localStorage.getItem('sl_wakelock') === 'on'
  );
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const wakeLockSupported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  // 2タブ構成（ライブ / 空き台）
  const [activeTab, setActiveTab] = useState<'live' | 'vacant'>('live');
  const [prior, setPrior] = useState<PriorMode>('strict');
  const [createPrior, setCreatePrior] = useState<PriorMode>('strict');
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [showStamps, setShowStamps] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  // 自分の軽量ステータス（店舗・状態・機種・台番・休憩）
  const [name, setName] = useState<string>(() => localStorage.getItem('sl_nickname') || '');
  const [store, setStore] = useState<string>(() => localStorage.getItem('sl_store') || '');
  const [storeHistory, setStoreHistory] = useState<string[]>(() => loadStoreHistory());
  const [status, setStatus] = useState<PlayStatus>('playing');
  const [breakStart, setBreakStart] = useState<string>('');
  const [breakMins, setBreakMins] = useState<number>(50);
  const [machine, setMachine] = useState<string>(MACHINE_SPECS[0].name);
  const [unitNo, setUnitNo] = useState<string>('');
  const [note, setNote] = useState<string>('');

  // 汎用簡易判定＆戦況カード投稿用ステート
  const [judgeMachine, setJudgeMachine] = useState<string>(MACHINE_SPECS[0].name);
  const [judgeUnitNo, setJudgeUnitNo] = useState<string>('');
  const [judgeGames, setJudgeGames] = useState<string>('');
  const [judgeBig, setJudgeBig] = useState<string>('');
  const [judgeReg, setJudgeReg] = useState<string>('');
  const [judgeConfirmMin, setJudgeConfirmMin] = useState<number>(0);
  const [judgeNote, setJudgeNote] = useState<string>('');

  // メンバー・空き台・タイムライン
  const [members, setMembers] = useState<MemberStatus[]>([]);
  const [vacantUnits, setVacantUnits] = useState<VacantUnit[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [seenVacantCount, setSeenVacantCount] = useState<number>(0);
  const [chatText, setChatText] = useState<string>('');
  const [chatTargetUid, setChatTargetUid] = useState<string>('ALL');
  const [copied, setCopied] = useState<boolean>(false);
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const msgInitRef = useRef<boolean>(false);
  const vacantInitRef = useRef<boolean>(false);

  const inviteUrl = joinedRoom
    ? `${window.location.origin}${window.location.pathname}?room=${joinedRoom}`
    : '';

  const findGuideByName = (mName: string): GuideMachine | undefined => {
    const exact = guideMachines.find((g) => g.name === mName);
    if (exact) return exact;
    const k = normSearch(mName);
    return guideMachines.find((g) => normSearch(g.name) === k);
  };

  // public/guide-data.json の読み込み
  useEffect(() => {
    loadGuideMachines().then(({ machines }) => {
      setGuideMachines(machines);
    });
  }, []);

  const vibrateTap = () => {
    if (!vibeEnabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(15);
    }
  };

  const rememberStore = (storeName: string) => {
    const trimmed = storeName.trim();
    if (!trimmed) return;
    setStoreHistory((prev) => {
      const next = [trimmed, ...prev.filter((s) => s !== trimmed)].slice(0, 10);
      localStorage.setItem('sl_store_history', JSON.stringify(next));
      return next;
    });
  };

  const removeStoreFromHistory = (target: string) => {
    setStoreHistory((prev) => {
      const next = prev.filter((s) => s !== target);
      localStorage.setItem('sl_store_history', JSON.stringify(next));
      return next;
    });
  };

  const triggerToast = (text: string) => {
    setToast(text);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  };

  // Screen Wake Lock の制御
  useEffect(() => {
    if (!wakeLockSupported) return;
    let active = true;

    const acquire = async () => {
      if (!wakeLockEnabled || !active) return;
      try {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      } catch {
        // ignore
      }
    };

    const release = async () => {
      if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch {
          // ignore
        }
        wakeLockRef.current = null;
      }
    };

    if (wakeLockEnabled) {
      acquire();
    } else {
      release();
    }

    const handleVis = () => {
      if (document.visibilityState === 'visible' && wakeLockEnabled) acquire();
    };
    document.addEventListener('visibilitychange', handleVis);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVis);
      release();
    };
  }, [wakeLockEnabled, wakeLockSupported]);

  useEffect(() => {
    ensureAuth()
      .then((id) => setUid(id))
      .catch((err) => setAuthError(`認証エラー: ${err.message}`));
  }, []);

  // ルーム設定の購読
  useEffect(() => {
    if (!uid || !joinedRoom) return;
    const roomRef = doc(db, 'rooms', joinedRoom);
    const unsubscribe = onSnapshot(roomRef, (snap) => {
      const data = snap.data();
      if (!data) return;
      if (data.prior === 'strict' || data.prior === 'event' || data.prior === 'flat') {
        setPrior(data.prior);
      }
      if (typeof data.defaultStore === 'string') setRoomDefaultStore(data.defaultStore);
      if (typeof data.hallMemo === 'string') setHallMemo(data.hallMemo);
      setHallMemoUpdatedBy(typeof data.hallMemoUpdatedBy === 'string' ? data.hallMemoUpdatedBy : '');
      setHallMemoUpdatedAt(data.hallMemoUpdatedAt instanceof Timestamp ? data.hallMemoUpdatedAt : null);
    });
    return () => unsubscribe();
  }, [uid, joinedRoom]);

  // メンバー軽量ステータスの購読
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
          const st: PlayStatus =
            data.status === 'break' || data.status === 'done' ? data.status : 'playing';
          list.push({
            uid: docSnap.id,
            name: data.name || '名無し',
            store: data.store || '',
            status: st,
            breakStart: data.breakStart || '',
            breakMins: Number(data.breakMins) || 50,
            machine: mName,
            unitNo: data.unitNo || '',
            note: data.note || '',
          });
          if (docSnap.id === uid) {
            setStore(data.store || '');
            setStatus(st);
            setBreakStart(data.breakStart || '');
            setBreakMins(Number(data.breakMins) || 50);
            setMachine(mName);
            setUnitNo(data.unitNo || '');
            setNote(data.note || '');
          }
        });
        list.sort((a, b) => (a.uid === uid ? -1 : b.uid === uid ? 1 : 0));
        setMembers(list);
      },
      (err) => setAuthError(`同期エラー: ${err.message}`)
    );
    return () => unsubscribe();
  }, [uid, joinedRoom]);

  // 空き台候補ボードの購読
  useEffect(() => {
    if (!uid || !joinedRoom) return;
    vacantInitRef.current = false;
    const q = query(
      collection(db, 'rooms', joinedRoom, 'vacantUnits'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: VacantUnit[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          id: docSnap.id,
          store: d.store || '',
          machine: d.machine || '',
          unitNo: d.unitNo || '',
          games: Number(d.games) || 0,
          big: Number(d.big) || 0,
          reg: Number(d.reg) || 0,
          memo: d.memo || '',
          addedBy: d.addedBy || 'メンバー',
          claimedBy: d.claimedBy || null,
          createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
        });
      });

      if (vacantInitRef.current) {
        snapshot.docChanges().forEach((chg) => {
          if (chg.type === 'added') {
            const d = chg.doc.data();
            triggerToast(`🎯 空き台追加：${d.machine} #${d.unitNo}（${d.addedBy || 'メンバー'}）`);
          }
        });
      } else {
        vacantInitRef.current = true;
        setSeenVacantCount(list.filter((u) => !u.claimedBy).length);
      }
      setVacantUnits(list);
    });
    return () => unsubscribe();
  }, [uid, joinedRoom]);

  // タイムライン（チャット・写真・戦況カード）の購読（最新40件）
  useEffect(() => {
    if (!uid || !joinedRoom) return;
    msgInitRef.current = false;
    const q = query(
      collection(db, 'rooms', joinedRoom, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(40)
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
          isConfirm: Boolean(d.isConfirm),
          imageData: typeof d.imageData === 'string' ? d.imageData : undefined,
          battleCard: d.battleCard ? (d.battleCard as BattleCardData) : undefined,
          createdAt: d.createdAt instanceof Timestamp ? d.createdAt : null,
        });
      });

      if (msgInitRef.current) {
        snapshot.docChanges().forEach((chg) => {
          if (chg.type === 'added') {
            const d = chg.doc.data();
            if (d.uid === uid) return;
            if (d.toUid === uid) {
              triggerToast(`🔒 ${d.name || 'メンバー'} から個別メッセージ`);
            } else if (d.isConfirm) {
              triggerToast(`🏆 確定報告（${d.name || 'メンバー'}）：${d.text}`);
            } else if (d.battleCard) {
              triggerToast(`📊 ${d.name || 'メンバー'} が戦況カードを共有しました`);
            } else if (d.imageData) {
              triggerToast(`📷 ${d.name || 'メンバー'} が写真を送信しました`);
            }
          }
        });
      } else {
        msgInitRef.current = true;
      }
      setMessages(list.reverse());
    });
    return () => unsubscribe();
  }, [uid, joinedRoom]);

  const visibleMessages = messages.filter(
    (msg) => !msg.toUid || msg.toUid === uid || msg.uid === uid
  );
  const openVacantCount = vacantUnits.filter((u) => !u.claimedBy).length;

  useEffect(() => {
    if (activeTab === 'live') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } else if (activeTab === 'vacant') {
      setSeenVacantCount(openVacantCount);
    }
  }, [activeTab, visibleMessages.length, openVacantCount]);

  const newVacantBadge = activeTab === 'vacant' ? 0 : Math.max(0, openVacantCount - seenVacantCount);

  const handleToggleVibe = () => {
    const next = !vibeEnabled;
    setVibeEnabled(next);
    localStorage.setItem('sl_vibe', next ? 'on' : 'off');
    if (next && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(15);
    }
  };

  const handleToggleWakeLock = () => {
    vibrateTap();
    const next = !wakeLockEnabled;
    setWakeLockEnabled(next);
    localStorage.setItem('sl_wakelock', next ? 'on' : 'off');
  };

  const handleChangePrior = async (nextPrior: PriorMode) => {
    vibrateTap();
    setPrior(nextPrior);
    if (!uid || !joinedRoom) return;
    await setDoc(doc(db, 'rooms', joinedRoom), { prior: nextPrior }, { merge: true });
  };

  const handleSaveHallMemo = async () => {
    vibrateTap();
    const trimmed = hallMemoDraft.trim();
    const updater = name.trim() || 'メンバー';
    setHallMemo(trimmed);
    setHallMemoUpdatedBy(updater);
    setShowHallMemoEdit(false);
    if (!uid || !joinedRoom) return;
    await setDoc(
      doc(db, 'rooms', joinedRoom),
      {
        hallMemo: trimmed,
        hallMemoUpdatedBy: updater,
        hallMemoUpdatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  };

  const syncMyStatus = async (override?: Partial<MemberStatus>) => {
    if (!uid || !joinedRoom) return;
    const nextStore = override?.store ?? store;
    localStorage.setItem('sl_store', nextStore);
    if (nextStore.trim()) rememberStore(nextStore);
    await setDoc(
      doc(db, 'rooms', joinedRoom, 'members', uid),
      {
        name: override?.name ?? (name.trim() || 'メンバー'),
        store: nextStore,
        status: override?.status ?? status,
        breakStart: override?.breakStart ?? breakStart,
        breakMins: override?.breakMins ?? breakMins,
        machine: override?.machine ?? machine,
        unitNo: override?.unitNo ?? unitNo,
        note: override?.note ?? note,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  };

  const handleSendMessage = async (
    textToSend?: string,
    forceAll = false,
    isConfirm = false,
    extra?: { imageData?: string; battleCard?: BattleCardData }
  ) => {
    const body = (textToSend ?? chatText).trim();
    if (!uid || !joinedRoom || (!body && !extra?.imageData && !extra?.battleCard)) return;
    vibrateTap();
    if (!textToSend) setChatText('');
    setShowStamps(false);

    const targetMember =
      !forceAll && chatTargetUid !== 'ALL'
        ? members.find((m) => m.uid === chatTargetUid)
        : undefined;

    await addDoc(collection(db, 'rooms', joinedRoom, 'messages'), {
      uid,
      name: name.trim() || 'メンバー',
      text: body,
      isConfirm,
      ...(extra?.imageData ? { imageData: extra.imageData } : {}),
      ...(extra?.battleCard ? { battleCard: extra.battleCard } : {}),
      ...(targetMember ? { toUid: targetMember.uid, toName: targetMember.name } : {}),
      createdAt: serverTimestamp(),
    });
  };

  const handleConfirmStamp = async (label: string) => {
    vibrateTap();
    setShowStamps(false);
    const unitTag = unitNo ? ` (${machine} #${unitNo})` : ` (${machine})`;
    await handleSendMessage(`${label}${unitTag}`, true, true);
  };

  const handleSelectPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !uid || !joinedRoom) return;
    try {
      setUploadingPhoto(true);
      const dataUrl = await compressImageToDataUrl(file, 800, 0.65);
      if (dataUrl.length > 700_000) {
        triggerToast('⚠️ 画像サイズが大きすぎるため送信できませんでした');
        return;
      }
      await handleSendMessage(chatText.trim() || '📷 写真を共有しました', false, false, {
        imageData: dataUrl,
      });
      setChatText('');
    } catch {
      triggerToast('⚠️ 画像の処理に失敗しました');
    } finally {
      setUploadingPhoto(false);
    }
  };

  // ピッカーから機種を選んだ時のハンドラ
  const handlePickMachine = (gm: GuideMachine) => {
    vibrateTap();
    setRecentMachineNames(rememberRecentMachine(gm.name));
    if (pickerTarget === 'status') {
      setMachine(gm.name);
      syncMyStatus({ machine: gm.name });
      setPickerTarget(null);
    } else if (pickerTarget === 'judge') {
      setJudgeMachine(gm.name);
      setJudgeConfirmMin(0);
      setPickerTarget(null);
    } else if (pickerTarget === 'browse') {
      setInspectMachine(gm);
      setPickerTarget(null);
    }
  };

  // 簡易判定モーダルを開く際、現在の機種・台番を初期セット
  const handleOpenJudgeModal = () => {
    vibrateTap();
    setJudgeMachine(machine);
    setJudgeUnitNo(unitNo);
    setShowJudgeModal(true);
  };

  // 簡易判定のリアルタイム計算（スペック未登録機種もフォールバック対応）
  const judgeGuide = findGuideByName(judgeMachine);
  const judgeSpec = findSpecForMachine(judgeMachine);
  const judgeIsAT = judgeSpec
    ? judgeSpec.type === 'AT'
    : judgeGuide
      ? judgeGuide.category === 'smart_at' || judgeGuide.category === 'medal_at'
      : false;
  const jG = Math.max(0, Math.floor(Number(judgeGames) || 0));
  const jB = Math.max(0, Math.floor(Number(judgeBig) || 0));
  const jR = judgeIsAT ? 0 : Math.max(0, Math.floor(Number(judgeReg) || 0));
  const jAllowed = judgeSpec ? getAllowedSettings(judgeSpec.settings, judgeConfirmMin) : undefined;
  const jRes =
    judgeSpec && jG > 0
      ? estimateSettings(judgeSpec, jG, jB, jR, { prior, allowedSettings: jAllowed })
      : null;
  const jProbText = judgeIsAT ? formatProb(jG, jB) : formatProb(jG, jB + jR);
  const jSignal = jRes
    ? getQuantSignal(jRes.expectedPayout, jRes.lowSettingProb, jG)
    : !judgeSpec
      ? { label: '数値共有のみ', color: '#38bdf8', bg: 'rgba(56,189,248,0.16)' }
      : { label: '数値入力待ち', color: '#94a3b8', bg: 'rgba(148,163,184,0.15)' };

  const handleShareBattleCard = async () => {
    if (jG <= 0) {
      triggerToast('総回転数を入力してください');
      return;
    }
    const card: BattleCardData = {
      machine: judgeMachine,
      unitNo: judgeUnitNo.trim() || undefined,
      games: jG,
      big: jB,
      reg: jR,
      isAT: judgeIsAT,
      hitLabel: judgeSpec?.hitLabel,
      probText: jProbText,
      expectedPayout: jRes ? jRes.expectedPayout : null,
      setting4PlusProb: jRes ? jRes.setting4PlusProb : null,
      signalLabel: jSignal.label,
      signalColor: jSignal.color,
      signalBg: jSignal.bg,
      confirmMin: judgeConfirmMin,
      prior,
      note: judgeNote.trim() || undefined,
    };
    await handleSendMessage('', false, judgeConfirmMin >= 2, { battleCard: card });
    setShowJudgeModal(false);
    setJudgeNote('');
  };

  const handleCreateRoom = async () => {
    if (!uid) return;
    vibrateTap();
    const newCode = generateRoomCode();
    const trimmedStore = store.trim();
    localStorage.setItem('sl_nickname', name.trim() || 'メンバー');
    localStorage.setItem('sl_last_room', newCode);
    localStorage.setItem('sl_store', trimmedStore);
    if (trimmedStore) rememberStore(trimmedStore);

    await setDoc(doc(db, 'rooms', newCode), {
      prior: createPrior,
      defaultStore: trimmedStore,
      hallMemo: '',
      hallMemoUpdatedBy: '',
      hallMemoUpdatedAt: null,
      createdAt: serverTimestamp(),
      createdBy: uid,
    });
    setPrior(createPrior);
    setRoomDefaultStore(trimmedStore);
    setRoomId(newCode);
    setJoinedRoom(newCode);
    window.history.replaceState(null, '', `?room=${newCode}`);
    await setDoc(doc(db, 'rooms', newCode, 'members', uid), {
      name: name.trim() || 'メンバー',
      store: trimmedStore,
      status: 'playing',
      breakStart: '',
      breakMins: 50,
      machine,
      unitNo,
      note: '',
      updatedAt: serverTimestamp(),
    });
  };

  const handleJoinRoom = async () => {
    const code = roomId.trim().toUpperCase();
    if (!uid || !code) return;
    vibrateTap();
    localStorage.setItem('sl_nickname', name.trim() || 'メンバー');
    localStorage.setItem('sl_last_room', code);

    let inheritedStore = store.trim();
    try {
      const roomSnap = await getDoc(doc(db, 'rooms', code));
      const rData = roomSnap.data();
      if (rData && typeof rData.defaultStore === 'string' && rData.defaultStore.trim()) {
        inheritedStore = rData.defaultStore.trim();
        setStore(inheritedStore);
        rememberStore(inheritedStore);
      }
    } catch {
      // ignore
    }

    setJoinedRoom(code);
    window.history.replaceState(null, '', `?room=${code}`);
    await setDoc(
      doc(db, 'rooms', code, 'members', uid),
      {
        name: name.trim() || 'メンバー',
        store: inheritedStore,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  };

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    vibrateTap();
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyRoomCode = async () => {
    if (!joinedRoom) return;
    vibrateTap();
    await navigator.clipboard.writeText(joinedRoom);
    setCodeCopied(true);
    setTimeout(() => setCodeCopied(false), 2000);
  };

  const handleLeave = () => {
    setJoinedRoom('');
    setMembers([]);
    setMessages([]);
    setVacantUnits([]);
    setHallMemo('');
    setHallMemoUpdatedBy('');
    setHallMemoUpdatedAt(null);
    setShowQrModal(false);
    setShowStatusModal(false);
    setShowJudgeModal(false);
    setPickerTarget(null);
    setInspectMachine(null);
    setChatTargetUid('ALL');
    setActiveTab('live');
    window.history.replaceState(null, '', window.location.pathname);
  };

  const otherMembers = members.filter((m) => m.uid !== uid);

  return (
    <div className="container">
      {toast && (
        <div className="toast-banner" onClick={() => setToast(null)}>
          <span>{toast}</span>
          <span style={{ fontSize: '0.75rem', opacity: 0.7 }}>✕</span>
        </div>
      )}

      {showHelp && (
        <HelpModal
          onClose={() => setShowHelp(false)}
          vibeEnabled={vibeEnabled}
          onToggleVibe={handleToggleVibe}
          wakeLockEnabled={wakeLockEnabled}
          wakeLockSupported={wakeLockSupported}
          onToggleWakeLock={handleToggleWakeLock}
        />
      )}

      {/* 機種選択ピッカーモーダル */}
      {pickerTarget && (
        <MachinePickerModal
          machines={guideMachines}
          recentNames={recentMachineNames}
          currentName={pickerTarget === 'judge' ? judgeMachine : machine}
          onSelect={handlePickMachine}
          onInspect={(gm) => {
            vibrateTap();
            setInspectMachine(gm);
          }}
          onClose={() => setPickerTarget(null)}
        />
      )}

      {/* 機種早見表（打ち方・天井・ヤメ時・示唆）閲覧モーダル */}
      {inspectMachine && (
        <MachineInfoModal
          machine={inspectMachine}
          onClose={() => setInspectMachine(null)}
        />
      )}

      {/* 写真拡大ライトボックス */}
      {lightboxImage && (
        <div className="modal-overlay" onClick={() => setLightboxImage(null)}>
          <div
            style={{
              maxWidth: '94vw',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '10px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxImage}
              alt="拡大写真"
              style={{
                maxWidth: '94vw',
                maxHeight: '80vh',
                borderRadius: '10px',
                objectFit: 'contain',
                border: '1px solid #334155',
              }}
            />
            <button className="btn-sm" onClick={() => setLightboxImage(null)}>
              閉じる
            </button>
          </div>
        </div>
      )}

      {/* QRコード共有モーダル */}
      {showQrModal && joinedRoom && (
        <div className="modal-overlay" onClick={() => setShowQrModal(false)}>
          <div className="modal-box" style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
            <div className="row space-between mb-12">
              <strong style={{ fontSize: '1rem', color: '#38bdf8' }}>📱 ルーム招待・QR共有</strong>
              <button
                className="btn-sm"
                style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                onClick={() => setShowQrModal(false)}
              >
                閉じる
              </button>
            </div>
            <div className="muted" style={{ fontSize: '0.76rem', marginBottom: '10px' }}>
              仲間のスマホカメラで読み取ると、このルームへ直接参加できます
            </div>
            <div
              style={{
                display: 'inline-block',
                background: '#ffffff',
                padding: '12px',
                borderRadius: '12px',
                marginBottom: '12px',
              }}
            >
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=4&data=${encodeURIComponent(inviteUrl)}`}
                alt="ルーム招待QRコード"
                width={220}
                height={220}
                style={{ display: 'block' }}
              />
            </div>
            <div
              style={{
                background: '#0b1120',
                border: '1px solid var(--border)',
                borderRadius: '10px',
                padding: '10px',
                marginBottom: '12px',
              }}
            >
              <div className="muted" style={{ fontSize: '0.7rem' }}>招待コード</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 900, letterSpacing: '0.18em', color: '#34d399', marginTop: '2px' }}>
                {joinedRoom}
              </div>
            </div>
            <div className="row" style={{ gap: '8px' }}>
              <button className="btn-primary" style={{ flex: 1 }} onClick={handleCopyInvite}>
                {copied ? '✅ URLコピー済' : '🔗 招待URLをコピー'}
              </button>
              <button className="btn-sm" style={{ minHeight: '44px', whiteSpace: 'nowrap' }} onClick={handleCopyRoomCode}>
                {codeCopied ? '✅ コピー済' : 'コードコピー'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 自分のステータス編集モーダル（店舗・状態・機種ピッカー・休憩） */}
      {showStatusModal && joinedRoom && (
        <div className="modal-overlay" onClick={() => setShowStatusModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="row space-between mb-12">
              <strong style={{ fontSize: '0.96rem', color: '#38bdf8' }}>🟢 自分の稼働ステータス</strong>
              <button
                className="btn-sm"
                style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                onClick={() => setShowStatusModal(false)}
              >
                閉じる
              </button>
            </div>

            <div className="row mb-8">
              <div style={{ flex: 1.2 }}>
                <label className="label">稼働店舗</label>
                <input
                  type="text"
                  placeholder="例：新開地店"
                  value={store}
                  onChange={(e) => setStore(e.target.value)}
                  onBlur={() => syncMyStatus()}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">状態</label>
                <select
                  value={status}
                  onChange={(e) => {
                    const nextSt = e.target.value as PlayStatus;
                    setStatus(nextSt);
                    const nextBreakStart = nextSt === 'break' ? breakStart || getNowHHMM() : '';
                    setBreakStart(nextBreakStart);
                    syncMyStatus({ status: nextSt, breakStart: nextBreakStart });
                  }}
                >
                  <option value="playing">🟢 稼働中</option>
                  <option value="break">☕ 休憩中</option>
                  <option value="done">🏁 撤収</option>
                </select>
              </div>
            </div>

            {storeHistory.length > 0 && (
              <div className="chip-row mb-8">
                {storeHistory.map((st) => (
                  <span
                    key={st}
                    className="store-chip"
                    onClick={() => {
                      vibrateTap();
                      setStore(st);
                      syncMyStatus({ store: st });
                    }}
                  >
                    {st}
                  </span>
                ))}
              </div>
            )}

            {status === 'break' && (
              <div
                style={{
                  background: 'rgba(245,158,11,0.1)',
                  border: '1px solid rgba(245,158,11,0.4)',
                  borderRadius: '10px',
                  padding: '8px 10px',
                  marginBottom: '10px',
                }}
              >
                <div className="row space-between mb-8">
                  <span style={{ fontSize: '0.76rem', color: '#fbbf24', fontWeight: 700 }}>
                    ☕ 休憩メモ（戻り予定: {calcReturnHHMM(breakStart, breakMins)}）
                  </span>
                  <button
                    className="btn-sm"
                    style={{ minHeight: '30px', fontSize: '0.7rem' }}
                    onClick={() => {
                      const now = getNowHHMM();
                      setBreakStart(now);
                      syncMyStatus({ breakStart: now });
                    }}
                  >
                    今を開始時刻に
                  </button>
                </div>
                <div className="row">
                  <input
                    type="time"
                    value={breakStart}
                    style={{ flex: 1, minHeight: '38px', padding: '6px 8px' }}
                    onChange={(e) => {
                      setBreakStart(e.target.value);
                      syncMyStatus({ breakStart: e.target.value });
                    }}
                  />
                  <div className="row" style={{ gap: '4px' }}>
                    {BREAK_MIN_OPTIONS.map((m) => (
                      <button
                        key={m}
                        className="btn-sm"
                        style={{
                          minHeight: '38px',
                          padding: '4px 7px',
                          fontSize: '0.72rem',
                          background: breakMins === m ? '#d97706' : '#1e293b',
                        }}
                        onClick={() => {
                          vibrateTap();
                          setBreakMins(m);
                          syncMyStatus({ breakMins: m });
                        }}
                      >
                        {m}分
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="row mb-8" style={{ alignItems: 'flex-end' }}>
              <div style={{ flex: 2.2, minWidth: 0 }}>
                <label className="label">打っている機種</label>
                <div className="row" style={{ gap: '5px' }}>
                  <button
                    type="button"
                    style={{
                      flex: 1,
                      minHeight: '42px',
                      justifyContent: 'space-between',
                      textAlign: 'left',
                      overflow: 'hidden',
                    }}
                    onClick={() => {
                      vibrateTap();
                      setPickerTarget('status');
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {machine}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: '#38bdf8', flexShrink: 0 }}>選択 ▼</span>
                  </button>
                  {findGuideByName(machine) && (
                    <button
                      type="button"
                      className="btn-sm"
                      title="この機種の早見表を見る"
                      style={{ minHeight: '42px', minWidth: '38px', padding: '4px 6px' }}
                      onClick={() => {
                        vibrateTap();
                        const g = findGuideByName(machine);
                        if (g) setInspectMachine(g);
                      }}
                    >
                      📖
                    </button>
                  )}
                </div>
              </div>
              <div style={{ flex: 0.9 }}>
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

            <div className="mb-12">
              <label className="label">ひとことステータス（任意）</label>
              <input
                type="text"
                placeholder="例：角台移動しました、投資15k"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onBlur={() => syncMyStatus()}
              />
            </div>

            <button
              className="btn-primary"
              onClick={() => {
                vibrateTap();
                syncMyStatus();
                setShowStatusModal(false);
              }}
            >
              ステータスを更新して閉じる
            </button>
          </div>
        </div>
      )}

      {/* 汎用 簡易設定判定 ＆ 戦況カード投稿モーダル */}
      {showJudgeModal && joinedRoom && (
        <div className="modal-overlay" onClick={() => setShowJudgeModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="row space-between mb-8">
              <strong style={{ fontSize: '0.96rem', color: '#38bdf8' }}>📊 簡易設定判定 ＆ 戦況カード</strong>
              <button
                className="btn-sm"
                style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                onClick={() => setShowJudgeModal(false)}
              >
                閉じる
              </button>
            </div>

            {/* 配分前提切替 */}
            <div className="row mb-8" style={{ gap: '4px' }}>
              <span className="muted" style={{ fontSize: '0.72rem', marginRight: '4px' }}>前提:</span>
              {PRIOR_LABELS.map((p) => (
                <button
                  key={p.mode}
                  type="button"
                  className="btn-sm"
                  style={{
                    flex: 1,
                    minHeight: '30px',
                    fontSize: '0.72rem',
                    background: prior === p.mode ? 'linear-gradient(180deg, #0ea5e9, #0284c7)' : undefined,
                  }}
                  onClick={() => handleChangePrior(p.mode)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* ①機種名（ピッカー）＋台番 */}
            <div className="row mb-8" style={{ alignItems: 'flex-end' }}>
              <div style={{ flex: 2.2, minWidth: 0 }}>
                <label className="label">① 機種名（検索ピッカー）</label>
                <div className="row" style={{ gap: '5px' }}>
                  <button
                    type="button"
                    style={{
                      flex: 1,
                      minHeight: '42px',
                      justifyContent: 'space-between',
                      textAlign: 'left',
                      overflow: 'hidden',
                    }}
                    onClick={() => {
                      vibrateTap();
                      setPickerTarget('judge');
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {judgeMachine}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: '#38bdf8', flexShrink: 0 }}>検索 ▼</span>
                  </button>
                  {judgeGuide && (
                    <button
                      type="button"
                      className="btn-sm"
                      title="この機種の早見表を見る"
                      style={{ minHeight: '42px', minWidth: '38px', padding: '4px 6px' }}
                      onClick={() => {
                        vibrateTap();
                        setInspectMachine(judgeGuide);
                      }}
                    >
                      📖
                    </button>
                  )}
                </div>
              </div>
              <div style={{ flex: 0.9 }}>
                <label className="label">台番(任意)</label>
                <input
                  type="text"
                  placeholder="811"
                  value={judgeUnitNo}
                  onChange={(e) => setJudgeUnitNo(e.target.value)}
                />
              </div>
            </div>

            {/* ②総回転数 ③ボーナス数 */}
            <div className="row mb-8">
              <div style={{ flex: 1 }}>
                <label className="label">② {judgeIsAT ? '通常G数' : '総回転数'}</label>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="2500"
                  value={judgeGames}
                  onChange={(e) => setJudgeGames(e.target.value)}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">③ {judgeIsAT ? judgeSpec?.hitLabel || '初当り' : 'BIG'}</label>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="10"
                  value={judgeBig}
                  onChange={(e) => setJudgeBig(e.target.value)}
                />
              </div>
              {!judgeIsAT && (
                <div style={{ flex: 1 }}>
                  <label className="label">REG</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    placeholder="8"
                    value={judgeReg}
                    onChange={(e) => setJudgeReg(e.target.value)}
                  />
                </div>
              )}
            </div>

            {/* 確定演出＆一言メモ */}
            <div className="row mb-12">
              <div style={{ flex: 1 }}>
                <label className="label">確定演出(任意)</label>
                <select
                  value={judgeConfirmMin}
                  onChange={(e) => setJudgeConfirmMin(Number(e.target.value))}
                >
                  <option value={0}>なし</option>
                  <option value={2}>設定2以上</option>
                  <option value={4}>設定4以上</option>
                  <option value={5}>設定5以上</option>
                  <option value={6}>設定6濃厚</option>
                </select>
              </div>
              <div style={{ flex: 1.6 }}>
                <label className="label">一言メモ(任意)</label>
                <input
                  type="text"
                  placeholder="例：ぶどう良好、続行中"
                  value={judgeNote}
                  onChange={(e) => setJudgeNote(e.target.value)}
                />
              </div>
            </div>

            {/* リアルタイム簡易判定プレビュー */}
            <div
              className="mb-12"
              style={{
                background: '#0b1120',
                border: '1px solid #1e293b',
                borderRadius: '10px',
                padding: '10px',
              }}
            >
              <div className="row space-between mb-8">
                <span style={{ fontSize: '0.74rem', color: '#94a3b8', fontWeight: 700 }}>
                  リアルタイム判定結果
                </span>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '999px',
                    color: jSignal.color,
                    background: jSignal.bg,
                    border: `1px solid ${jSignal.color}`,
                  }}
                >
                  {jSignal.label}
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: '6px',
                  textAlign: 'center',
                  marginBottom: jRes ? '10px' : 0,
                }}
              >
                <div style={{ background: '#111827', padding: '6px 4px', borderRadius: '6px' }}>
                  <div style={{ fontSize: '0.64rem', color: '#94a3b8' }}>合算/初当り</div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#34d399' }}>{jProbText}</div>
                </div>
                <div style={{ background: '#111827', padding: '6px 4px', borderRadius: '6px' }}>
                  <div style={{ fontSize: '0.64rem', color: '#94a3b8' }}>期待割</div>
                  <div
                    style={{
                      fontSize: '0.84rem',
                      fontWeight: 700,
                      color: jRes && jRes.expectedPayout >= 100 ? '#34d399' : '#f87171',
                    }}
                  >
                    {jRes ? `${jRes.expectedPayout.toFixed(1)}%` : '---'}
                  </div>
                </div>
                <div style={{ background: '#111827', padding: '6px 4px', borderRadius: '6px' }}>
                  <div style={{ fontSize: '0.64rem', color: '#94a3b8' }}>設定4以上率</div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#fbbf24' }}>
                    {jRes ? `${jRes.setting4PlusProb.toFixed(1)}%` : '---'}
                  </div>
                </div>
              </div>

              {!judgeSpec && (
                <div className="muted" style={{ fontSize: '0.7rem', marginTop: '6px' }}>
                  ※この機種は確率テーブル未登録のため、合算・ボーナス数のみの戦況カードとして共有できます。
                </div>
              )}

              {jRes && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${jRes.settings.length}, 1fr)`,
                    gap: '4px',
                  }}
                >
                  {jRes.probs.map((p, idx) => {
                    const st = jRes.settings[idx];
                    const isPeak = p === Math.max(...jRes.probs) && p > 0;
                    return (
                      <div key={st} style={{ textAlign: 'center', fontSize: '0.66rem' }}>
                        <div
                          style={{
                            height: '28px',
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
                        <div className="muted" style={{ marginTop: '2px' }}>設{st}</div>
                        <div style={{ fontWeight: isPeak ? 700 : 400 }}>{p.toFixed(0)}%</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="row" style={{ gap: '8px' }}>
              <button
                type="button"
                className="btn-primary"
                style={{ flex: 1 }}
                disabled={jG <= 0}
                onClick={handleShareBattleCard}
              >
                💬 戦況カードとしてタイムラインへ共有
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ヘッダー：日本語サブタイトル（小文字）＋ルームコード＋早見表＋QR招待 */}
      <header style={{ gap: '6px', alignItems: 'center' }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="row" style={{ gap: '6px', flexWrap: 'nowrap' }}>
            <div className="title" style={{ whiteSpace: 'nowrap', lineHeight: 1.1 }}>Slot Live</div>
            {joinedRoom && (
              <button
                type="button"
                title="タップで招待コードをコピー"
                onClick={handleCopyRoomCode}
                style={{
                  minHeight: '24px',
                  padding: '1px 7px',
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  borderRadius: '6px',
                  background: 'rgba(56, 189, 248, 0.16)',
                  border: '1px solid rgba(56, 189, 248, 0.5)',
                  color: '#38bdf8',
                  whiteSpace: 'nowrap',
                }}
              >
                {codeCopied ? 'コピー済' : joinedRoom}
              </button>
            )}
          </div>
          <div style={{ fontSize: '0.64rem', color: '#94a3b8', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            実戦サポート＆コミュニケーションツール
          </div>
        </div>

        <div className="row" style={{ gap: '4px', flexShrink: 0 }}>
          <button
            className="btn-sm"
            title="機種早見表を検索"
            style={{ minWidth: '34px', padding: '6px 8px' }}
            onClick={() => {
              vibrateTap();
              setPickerTarget('browse');
            }}
          >
            📖
          </button>
          <button
            className="btn-sm"
            style={{ minWidth: '34px', padding: '6px 8px' }}
            onClick={() => {
              vibrateTap();
              setShowHelp(true);
            }}
          >
            ⚙️
          </button>
          {joinedRoom && (
            <>
              <button
                className="btn-sm"
                style={{
                  padding: '6px 8px',
                  background: 'linear-gradient(180deg, #0ea5e9, #0284c7)',
                  whiteSpace: 'nowrap',
                }}
                onClick={() => {
                  vibrateTap();
                  setShowQrModal(true);
                }}
              >
                QR招待
              </button>
              <button className="btn-sm" style={{ whiteSpace: 'nowrap' }} onClick={handleLeave}>
                退出
              </button>
            </>
          )}
        </div>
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
            <label className="label">稼働店舗（ルーム開設時に仲間へ自動共有）</label>
            <input
              type="text"
              placeholder="例：新開地店"
              value={store}
              onChange={(e) => setStore(e.target.value)}
            />
            {storeHistory.length > 0 && (
              <div className="chip-row">
                {storeHistory.map((st) => (
                  <span
                    key={st}
                    className="store-chip"
                    onClick={() => {
                      vibrateTap();
                      setStore(st);
                    }}
                  >
                    <span>{st}</span>
                    <span
                      className="store-chip-del"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeStoreFromHistory(st);
                      }}
                    >
                      ×
                    </span>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="mb-12">
            <label className="label">初期の配分前提（簡易判定に使用・変更可）</label>
            <div className="row" style={{ gap: '6px' }}>
              {PRIOR_LABELS.map((p) => (
                <button
                  key={p.mode}
                  type="button"
                  style={{
                    flex: 1,
                    minHeight: '40px',
                    background:
                      createPrior === p.mode
                        ? 'linear-gradient(180deg, #0ea5e9, #0284c7)'
                        : undefined,
                  }}
                  onClick={() => {
                    vibrateTap();
                    setCreatePrior(p.mode);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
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
        <>
          {status === 'break' && breakStart && (
            <div
              className="island-bar row space-between"
              style={{ borderColor: '#f59e0b', background: 'rgba(245,158,11,0.14)' }}
            >
              <span>
                ☕ <strong>休憩中</strong>（開始 {breakStart} / {breakMins}分）
              </span>
              <strong style={{ color: '#fbbf24' }}>
                戻り予定 {calcReturnHHMM(breakStart, breakMins)}
              </strong>
            </div>
          )}

          {/* 上部固定2タブ（ライブ / 空き台） */}
          <div className="tab-bar" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            <button
              className={`tab-btn ${activeTab === 'live' ? 'active' : ''}`}
              style={{ fontSize: '0.84rem', padding: '7px 4px' }}
              onClick={() => {
                vibrateTap();
                setActiveTab('live');
              }}
            >
              💬 ライブ ({members.length}人)
            </button>
            <button
              className={`tab-btn ${activeTab === 'vacant' ? 'active' : ''}`}
              style={{ fontSize: '0.84rem', padding: '7px 4px' }}
              onClick={() => {
                vibrateTap();
                setActiveTab('vacant');
              }}
            >
              🎯 空き台候補
              {newVacantBadge > 0 && <span className="unread-dot">{newVacantBadge}</span>}
            </button>
          </div>

          {activeTab === 'live' ? (
            <>
              {/* 共有メモ・連絡（ピン留めボード＋更新時刻・更新者名） */}
              <div
                className="island-bar"
                style={{
                  borderColor: 'rgba(168, 85, 247, 0.4)',
                  background: 'rgba(168, 85, 247, 0.08)',
                }}
              >
                <div className="row space-between" style={{ gap: '6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', minWidth: 0 }}>
                    <span style={{ color: '#d8b4fe', fontWeight: 700, fontSize: '0.76rem', whiteSpace: 'nowrap' }}>
                      📌 共有メモ・連絡
                    </span>
                    {(hallMemoUpdatedAt || hallMemoUpdatedBy) && hallMemo && (
                      <span className="muted" style={{ fontSize: '0.68rem', whiteSpace: 'nowrap' }}>
                        更新: {formatTime(hallMemoUpdatedAt)} {hallMemoUpdatedBy && `(${hallMemoUpdatedBy})`}
                      </span>
                    )}
                  </div>
                  <button
                    className="btn-sm"
                    style={{ minHeight: '28px', padding: '2px 8px', fontSize: '0.7rem', flexShrink: 0, whiteSpace: 'nowrap' }}
                    onClick={() => {
                      vibrateTap();
                      if (!showHallMemoEdit) setHallMemoDraft(hallMemo);
                      setShowHallMemoEdit((v) => !v);
                    }}
                  >
                    {showHallMemoEdit ? '閉じる' : '編集'}
                  </button>
                </div>
                {showHallMemoEdit ? (
                  <div className="row" style={{ marginTop: '6px' }}>
                    <input
                      type="text"
                      placeholder="例：12:30入口集合 / 末尾7強め / マイジャグ島ベース高"
                      value={hallMemoDraft}
                      style={{ minHeight: '38px', padding: '6px 10px', fontSize: '0.82rem' }}
                      onChange={(e) => setHallMemoDraft(e.target.value)}
                    />
                    <button
                      className="btn-sm"
                      style={{ background: '#7c3aed', whiteSpace: 'nowrap' }}
                      onClick={handleSaveHallMemo}
                    >
                      保存
                    </button>
                  </div>
                ) : (
                  <div style={{ marginTop: '4px', fontSize: '0.78rem', color: hallMemo ? '#f8fafc' : '#94a3b8' }}>
                    {hallMemo || '未記入（例：集合時間や連絡事項、ホール傾向を全員で共有できます）'}
                  </div>
                )}
              </div>

              {/* メンバー軽量ステータスバー（自分タップで編集・仲間タップで早見表確認） */}
              <div
                style={{
                  display: 'flex',
                  gap: '6px',
                  overflowX: 'auto',
                  padding: '2px 0 6px',
                  WebkitOverflowScrolling: 'touch',
                }}
              >
                {members.map((m) => {
                  const isMe = m.uid === uid;
                  const stInfo = getStatusInfo(m.status);
                  const gm = findGuideByName(m.machine);
                  return (
                    <button
                      key={m.uid}
                      type="button"
                      onClick={() => {
                        vibrateTap();
                        if (isMe) {
                          setShowStatusModal(true);
                        } else if (gm) {
                          setInspectMachine(gm);
                        }
                      }}
                      style={{
                        flex: '0 0 auto',
                        minHeight: 'auto',
                        padding: '5px 9px',
                        borderRadius: '8px',
                        textAlign: 'left',
                        background: isMe ? 'rgba(14,165,233,0.16)' : '#0f172a',
                        border: isMe ? '1px solid #38bdf8' : '1px solid #334155',
                        opacity: m.status === 'done' ? 0.6 : 1,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.72rem', fontWeight: 700, color: '#f8fafc' }}>
                        <span style={{ color: stInfo.color }}>
                          {m.status === 'break' ? '☕' : m.status === 'done' ? '🏁' : '🟢'}
                        </span>
                        <span>{m.name}</span>
                        {isMe && <span style={{ fontSize: '0.62rem', color: '#38bdf8' }}>✎</span>}
                      </div>
                      <div
                        style={{
                          fontSize: '0.66rem',
                          color: '#cbd5e1',
                          marginTop: '2px',
                          maxWidth: '125px',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {m.machine}
                        {m.unitNo ? ` #${m.unitNo}` : ''}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* メイン：ライブタイムライン（チャット・写真・戦況カード） */}
              <div className="chat-box" style={{ minHeight: '420px' }}>
                <div className="chat-header row space-between">
                  <span>💬 ライブタイムライン</span>
                  <div className="row" style={{ gap: '6px' }}>
                    {chatTargetUid !== 'ALL' && (
                      <span style={{ fontSize: '0.7rem', color: '#c084fc' }}>🔒 個別送信中</span>
                    )}
                    <button
                      type="button"
                      className="btn-sm"
                      style={{
                        minHeight: '28px',
                        padding: '2px 8px',
                        fontSize: '0.72rem',
                        background: 'linear-gradient(180deg, #10b981, #059669)',
                        whiteSpace: 'nowrap',
                      }}
                      onClick={handleOpenJudgeModal}
                    >
                      📊 簡易判定・カード
                    </button>
                  </div>
                </div>

                <div className="chat-list">
                  {visibleMessages.length === 0 ? (
                    <div className="muted" style={{ textAlign: 'center', marginTop: '24px', fontSize: '0.8rem', lineHeight: 1.6 }}>
                      スタンプ・写真・戦況カードで仲間に状況を共有できます。<br />
                      右上の「📊 簡易判定・カード」から設定推測、「📖」から機種早見表も確認できます。
                    </div>
                  ) : (
                    visibleMessages.map((msg) => {
                      const isMine = msg.uid === uid;
                      const isPrivate = Boolean(msg.toUid);
                      const card = msg.battleCard;
                      const cardGuide = card ? findGuideByName(card.machine) : undefined;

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

                          {/* 戦況カードメッセージ */}
                          {card ? (
                            <div
                              style={{
                                maxWidth: '88%',
                                background: '#0f172a',
                                border: `1px solid ${card.signalColor}`,
                                borderRadius: '12px',
                                padding: '10px 12px',
                                textAlign: 'left',
                              }}
                            >
                              <div className="row space-between" style={{ gap: '6px', marginBottom: '6px' }}>
                                <strong style={{ fontSize: '0.8rem', color: '#f8fafc' }}>
                                  📊 {card.machine} {card.unitNo ? `#${card.unitNo}` : ''}
                                </strong>
                                <div className="row" style={{ gap: '4px', flexShrink: 0 }}>
                                  {cardGuide && (
                                    <button
                                      type="button"
                                      className="btn-sm"
                                      style={{ minHeight: '22px', padding: '1px 5px', fontSize: '0.68rem' }}
                                      onClick={() => {
                                        vibrateTap();
                                        setInspectMachine(cardGuide);
                                      }}
                                    >
                                      📖
                                    </button>
                                  )}
                                  <span
                                    style={{
                                      fontSize: '0.66rem',
                                      fontWeight: 700,
                                      padding: '2px 7px',
                                      borderRadius: '999px',
                                      color: card.signalColor,
                                      background: card.signalBg,
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {card.signalLabel}
                                  </span>
                                </div>
                              </div>

                              <div style={{ fontSize: '0.78rem', color: '#e2e8f0', marginBottom: '6px' }}>
                                <strong>{card.games}G</strong> /{' '}
                                {card.isAT ? (
                                  <span style={{ color: '#fb7185', fontWeight: 700 }}>
                                    {card.hitLabel || '初当り'} {card.big}
                                  </span>
                                ) : (
                                  <>
                                    <span style={{ color: '#fb7185', fontWeight: 700 }}>B{card.big}</span>{' '}
                                    <span style={{ color: '#60a5fa', fontWeight: 700 }}>R{card.reg}</span>
                                  </>
                                )}{' '}
                                <span style={{ color: '#34d399', fontWeight: 700 }}>({card.probText})</span>
                              </div>

                              {(card.expectedPayout !== null || card.confirmMin >= 2) && (
                                <div
                                  style={{
                                    display: 'flex',
                                    gap: '10px',
                                    flexWrap: 'wrap',
                                    fontSize: '0.72rem',
                                    color: '#cbd5e1',
                                    background: '#0b1120',
                                    padding: '5px 8px',
                                    borderRadius: '6px',
                                  }}
                                >
                                  {card.expectedPayout !== null && (
                                    <>
                                      <span>
                                        期待割:{' '}
                                        <strong style={{ color: card.expectedPayout >= 100 ? '#34d399' : '#f87171' }}>
                                          {card.expectedPayout.toFixed(1)}%
                                        </strong>
                                      </span>
                                      <span>
                                        4以上:{' '}
                                        <strong style={{ color: '#fbbf24' }}>
                                          {card.setting4PlusProb !== null ? `${card.setting4PlusProb.toFixed(0)}%` : '---'}
                                        </strong>
                                      </span>
                                    </>
                                  )}
                                  {card.confirmMin >= 2 && (
                                    <span style={{ color: '#34d399', fontWeight: 700 }}>
                                      {formatConfirmBadge(card.confirmMin)}
                                    </span>
                                  )}
                                </div>
                              )}

                              {card.note && (
                                <div style={{ fontSize: '0.74rem', color: '#e2e8f0', marginTop: '6px' }}>
                                  📝 {card.note}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div
                              className="msg-bubble"
                              style={
                                isPrivate
                                  ? { border: '1px solid #a855f7', background: isMine ? '#4c1d95' : '#2e1065' }
                                  : undefined
                              }
                            >
                              {msg.imageData && (
                                <img
                                  src={msg.imageData}
                                  alt="共有写真"
                                  onClick={() => setLightboxImage(msg.imageData || null)}
                                  style={{
                                    display: 'block',
                                    maxWidth: '210px',
                                    maxHeight: '220px',
                                    borderRadius: '8px',
                                    marginBottom: msg.text ? '6px' : 0,
                                    cursor: 'pointer',
                                    objectFit: 'cover',
                                  }}
                                />
                              )}
                              {msg.text && <div>{msg.text}</div>}
                            </div>
                          )}
                          <div className="msg-time">{formatTime(msg.createdAt)}</div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                {showStamps && (
                  <div className="stamp-drawer">
                    <div className="muted" style={{ fontSize: '0.68rem' }}>確定報告（トースト通知）</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '5px' }}>
                      {CONFIRM_STAMPS.map((cs) => (
                        <button
                          key={cs.label}
                          className="stamp-btn"
                          style={{ borderColor: '#f59e0b', color: '#fde68a' }}
                          onClick={() => handleConfirmStamp(cs.label)}
                        >
                          {cs.short}
                        </button>
                      ))}
                    </div>
                    <div className="muted" style={{ fontSize: '0.68rem' }}>リアクション</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '5px' }}>
                      {REACTION_STAMPS.map((st) => (
                        <button key={st} className="stamp-btn" onClick={() => handleSendMessage(st)}>
                          {st}
                        </button>
                      ))}
                    </div>
                    <div className="muted" style={{ fontSize: '0.68rem' }}>連絡</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '5px' }}>
                      {CONTACT_STAMPS.map((st) => (
                        <button key={st} className="stamp-btn" onClick={() => handleSendMessage(st)}>
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 隠しの写真選択インプット */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleSelectPhoto}
                />

                <form
                  className="chat-input-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendMessage();
                  }}
                >
                  <button
                    type="button"
                    className="btn-sm"
                    disabled={uploadingPhoto}
                    title="写真を送る（自動圧縮）"
                    style={{
                      minWidth: '38px',
                      minHeight: '44px',
                      fontSize: '1.05rem',
                      padding: '4px',
                    }}
                    onClick={() => {
                      vibrateTap();
                      fileInputRef.current?.click();
                    }}
                  >
                    {uploadingPhoto ? '⏳' : '📷'}
                  </button>
                  <button
                    type="button"
                    className="btn-sm"
                    style={{
                      minWidth: '38px',
                      minHeight: '44px',
                      fontSize: '1.05rem',
                      padding: '4px',
                      background: showStamps ? '#0284c7' : undefined,
                    }}
                    onClick={() => {
                      vibrateTap();
                      setShowStamps((v) => !v);
                    }}
                  >
                    😀
                  </button>
                  <select
                    value={chatTargetUid}
                    onChange={(e) => setChatTargetUid(e.target.value)}
                    style={{
                      width: 'auto',
                      maxWidth: '76px',
                      padding: '6px 3px',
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
                    placeholder={chatTargetUid === 'ALL' ? 'メッセージ...' : '個別...'}
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                  />
                  <button
                    type="submit"
                    style={{
                      background: chatTargetUid === 'ALL' ? 'linear-gradient(180deg, #0ea5e9, #0284c7)' : '#7c3aed',
                      whiteSpace: 'nowrap',
                      padding: '8px 10px',
                    }}
                  >
                    送信
                  </button>
                </form>
              </div>
            </>
          ) : (
            <VacantBoard
              roomId={joinedRoom}
              userName={name}
              defaultStore={store || roomDefaultStore}
              prior={prior}
              units={vacantUnits}
              onVibrate={vibrateTap}
            />
          )}
        </>
      )}
    </div>
  );
}
