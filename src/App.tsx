import { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, ensureAuth } from './firebase';
import {
  estimateSettings,
  MACHINE_SPECS,
  simulateRemainingBalance,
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
import SupportTab from './components/SupportTab';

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
  games: number;
  big: number;
  reg: number;
  confirmMin: number;
  note: string;
  hideStats?: boolean;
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

interface CallResponse {
  name: string;
  action: 'going' | 'ok';
}

interface ActiveCall {
  id: string;
  label: string;
  note?: string;
  fromUid: string;
  fromName: string;
  createdAtMs: number;
  responses?: Record<string, CallResponse>;
}

interface VacantCardData {
  store?: string;
  machine: string;
  unitNo: string;
  games: number;
  big: number;
  reg: number;
  isAT: boolean;
  hitLabel?: string;
  probText: string;
  expectedPayout: number | null;
  setting4PlusProb: number | null;
  memo?: string;
  claimedBy?: string | null;
}

interface LiveEvent {
  id: string;
  uid: string;
  name: string;
  kind: 'big' | 'reg' | 'at' | 'confirm' | 'break' | 'resume';
  text: string;
  time: string;
  createdAt: Timestamp | null;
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
  vacantCard?: VacantCardData;
  reactions?: Record<string, Record<string, boolean>>;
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

const CARD_REACTIONS = [
  { key: 'go', label: '🟢 続行' },
  { key: 'wait', label: '🟡 様子見' },
  { key: 'stop', label: '🔴 ヤメ' },
] as const;

const MSG_REACTIONS = [
  { key: 'nice', label: '🔥 ナイス' },
  { key: 'congrats', label: '🎊 おめ' },
  { key: 'seen', label: '👀 見た' },
  { key: 'fight', label: '🙏 ファイト' },
] as const;

const CONFIRM_REACTIONS = [
  { key: 'congrats', label: '🎊 おめ' },
  { key: 'nice', label: '🔥 ナイス' },
] as const;

const FIELD_CALL_PRESETS = [
  { label: '🎯 良台空きあり！', placeholder: '例：マイジャグ 811番' },
  { label: '👀 ちょっと来て', placeholder: '例：角台付近、相談あり' },
  { label: '☕ 飯・休憩合流', placeholder: '例：12:30 入口集合' },
] as const;

const CALL_EXPIRE_MS = 15 * 60 * 1000;

const SIM_GAME_OPTIONS = [1000, 2000, 4000] as const;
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
  const [roomCreatorUid, setRoomCreatorUid] = useState<string>('');
  const [roomDefaultStore, setRoomDefaultStore] = useState<string>('');

  // 機種早見帳マスター＆最近選んだ機種
  const [guideMachines, setGuideMachines] = useState<GuideMachine[]>(() => buildFallbackGuideMachines());
  const [recentMachineNames, setRecentMachineNames] = useState<string[]>(() => loadRecentMachineNames());
  const [pickerTarget, setPickerTarget] = useState<'main' | 'vacant' | null>(null);
  const [inspectMachine, setInspectMachine] = useState<GuideMachine | null>(null);
  const [pendingMachine, setPendingMachine] = useState<GuideMachine | null>(null);

  // 共有メモ・連絡（ピン留め＋更新者・更新時刻）
  const [hallMemo, setHallMemo] = useState<string>('');
  const [hallMemoUpdatedBy, setHallMemoUpdatedBy] = useState<string>('');
  const [hallMemoUpdatedAt, setHallMemoUpdatedAt] = useState<Timestamp | null>(null);
  const [hallMemoDraft, setHallMemoDraft] = useState<string>('');
  const [showHallMemoEdit, setShowHallMemoEdit] = useState<boolean>(false);

  // 現場コール（全員バナー通知）
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [liveEvents, setLiveEvents] = useState<LiveEvent[]>([]);
  const [showEventsModal, setShowEventsModal] = useState<boolean>(false);
  const [gamesHighlight, setGamesHighlight] = useState<boolean>(false);
  const gamesHighlightTimerRef = useRef<number | null>(null);
  const [showCallModal, setShowCallModal] = useState<boolean>(false);
  const [callPresetIdx, setCallPresetIdx] = useState<number>(0);
  const [callNoteDraft, setCallNoteDraft] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const lastCallIdRef = useRef<string>('');

  // 本日の総投資（ローカル専用・実戦サポと共通連動）
  const [totalInvestYen, setTotalInvestYen] = useState<number>(() => {
    const raw = Number(localStorage.getItem('sl_total_invest_yen'));
    return Number.isFinite(raw) && raw >= 0 ? raw : 0;
  });

  // 空き台登録モーダル（案A：チャットへ空き台カード投稿）
  const [showVacantModal, setShowVacantModal] = useState<boolean>(false);
  const [vacStore, setVacStore] = useState<string>('');
  const [vacMachine, setVacMachine] = useState<string>(MACHINE_SPECS[0].name);
  const [vacUnitNo, setVacUnitNo] = useState<string>('');
  const [vacGames, setVacGames] = useState<string>('');
  const [vacBig, setVacBig] = useState<string>('');
  const [vacReg, setVacReg] = useState<string>('');
  const [vacMemo, setVacMemo] = useState<string>('');

  // QR共有・拡大画像モーダル
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState<boolean>(false);

  // 端末設定（バイブ・Wake Lock）
  const [vibeEnabled, setVibeEnabled] = useState<boolean>(() => localStorage.getItem('sl_vibe') !== 'off');
  const [wakeLockEnabled, setWakeLockEnabled] = useState<boolean>(
    () => localStorage.getItem('sl_wakelock') === 'on'
  );
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const wakeLockSupported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  // 3タブ構成（稼働 / 空き台 / チャット）
  const [activeTab, setActiveTab] = useState<'board' | 'support' | 'chat'>('board');
  const [prior, setPrior] = useState<PriorMode>('strict');
  const [createPrior, setCreatePrior] = useState<PriorMode>('strict');
  const [simGames, setSimGames] = useState<number>(2000);
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [showStamps, setShowStamps] = useState<boolean>(false);
  const [showPhotoMenu, setShowPhotoMenu] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);
  const [summaryCopied, setSummaryCopied] = useState<boolean>(false);

  // 自分の稼働データ・店舗履歴
  const [name, setName] = useState<string>(() => localStorage.getItem('sl_nickname') || '');
  const [store, setStore] = useState<string>(() => localStorage.getItem('sl_store') || '');
  const [storeHistory, setStoreHistory] = useState<string[]>(() => loadStoreHistory());
  const [status, setStatus] = useState<PlayStatus>('playing');
  const [breakStart, setBreakStart] = useState<string>('');
  const [breakMins, setBreakMins] = useState<number>(50);
  const [machine, setMachine] = useState<string>(MACHINE_SPECS[0].name);
  const [unitNo, setUnitNo] = useState<string>('');
  const [unitNoInput, setUnitNoInput] = useState<string>('');
  const [games, setGames] = useState<number>(0);
  const [big, setBig] = useState<number>(0);
  const [reg, setReg] = useState<number>(0);
  const [confirmMin, setConfirmMin] = useState<number>(0);
  const [note, setNote] = useState<string>('');
  const [hideStats, setHideStats] = useState<boolean>(false);

  // 数値入力欄のテキスト状態（入力しやすさ用）
  const [gamesInput, setGamesInput] = useState<string>('0');
  const [bigInput, setBigInput] = useState<string>('0');
  const [regInput, setRegInput] = useState<string>('0');
  const focusedStatRef = useRef<'store' | 'unitNo' | 'games' | 'big' | 'reg' | 'note' | null>(null);

  // メンバー・空き台・チャット
  const [members, setMembers] = useState<MemberStatus[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [readMsgCount, setReadMsgCount] = useState<number>(0);
  const [chatText, setChatText] = useState<string>('');
  const [chatTargetUid, setChatTargetUid] = useState<string>('ALL');
  const [copied, setCopied] = useState<boolean>(false);
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);

  // パネル開閉状態
  const [showMyAnalysis, setShowMyAnalysis] = useState<boolean>(false);
  const [showMemberTable, setShowMemberTable] = useState<boolean>(false);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const libraryInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const msgInitRef = useRef<boolean>(false);

  const inviteUrl = joinedRoom
    ? `${window.location.origin}${window.location.pathname}?room=${joinedRoom}`
    : '';

  const findGuideByName = (mName: string): GuideMachine | undefined => {
    const exact = guideMachines.find((g) => g.name === mName);
    if (exact) return exact;
    const k = normSearch(mName);
    return guideMachines.find((g) => normSearch(g.name) === k);
  };

  const currentGuide = findGuideByName(machine);
  const currentSpec = findSpecForMachine(machine);
  const isAT = currentSpec
    ? currentSpec.type === 'AT'
    : currentGuide
      ? currentGuide.category === 'smart_at' || currentGuide.category === 'medal_at'
      : false;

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
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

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
      if (typeof data.createdBy === 'string') setRoomCreatorUid(data.createdBy);
      if (typeof data.defaultStore === 'string') setRoomDefaultStore(data.defaultStore);
      if (typeof data.hallMemo === 'string') setHallMemo(data.hallMemo);
      setHallMemoUpdatedBy(typeof data.hallMemoUpdatedBy === 'string' ? data.hallMemoUpdatedBy : '');
      setHallMemoUpdatedAt(data.hallMemoUpdatedAt instanceof Timestamp ? data.hallMemoUpdatedAt : null);
      if (data.activeCall && typeof data.activeCall === 'object' && data.activeCall.id) {
        const c = data.activeCall as ActiveCall;
        setActiveCall(c);
        if (c.id !== lastCallIdRef.current) {
          lastCallIdRef.current = c.id;
          if (c.fromUid !== uid && Date.now() - c.createdAtMs < CALL_EXPIRE_MS) {
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate([120, 60, 120]);
            }
          }
        }
      } else {
        setActiveCall(null);
    setLiveEvents([]);
    setShowEventsModal(false);
      }
    });
    return () => unsubscribe();
  }, [uid, joinedRoom]);

  // メンバー稼働状況の購読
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
          const hidden = Boolean(data.hideStats);
          const gVal = Number(data.games) || 0;
          const bVal = Number(data.big) || 0;
          const rVal = Number(data.reg) || 0;
          list.push({
            uid: docSnap.id,
            name: data.name || '名無し',
            store: data.store || '',
            status: st,
            breakStart: data.breakStart || '',
            breakMins: Number(data.breakMins) || 50,
            machine: mName,
            unitNo: data.unitNo || '',
            games: gVal,
            big: bVal,
            reg: rVal,
            confirmMin: Number(data.confirmMin) || 0,
            note: data.note || '',
            hideStats: hidden,
          });
          if (docSnap.id === uid) {
            if (focusedStatRef.current !== 'store') setStore(data.store || '');
            setStatus(st);
            setBreakStart(data.breakStart || '');
            setBreakMins(Number(data.breakMins) || 50);
            setMachine(mName);
            const uVal = data.unitNo || '';
            setUnitNo(uVal);
            if (focusedStatRef.current !== 'unitNo') setUnitNoInput(uVal);
            setGames(gVal);
            setBig(bVal);
            setReg(rVal);
            if (focusedStatRef.current !== 'games') setGamesInput(String(gVal));
            if (focusedStatRef.current !== 'big') setBigInput(String(bVal));
            if (focusedStatRef.current !== 'reg') setRegInput(String(rVal));
            setConfirmMin(Number(data.confirmMin) || 0);
            if (focusedStatRef.current !== 'note') setNote(data.note || '');
            setHideStats(hidden);
          }
        });
        list.sort((a, b) => (a.uid === uid ? -1 : b.uid === uid ? 1 : 0));
        setMembers(list);
      },
      (err) => setAuthError(`同期エラー: ${err.message}`)
    );
    return () => unsubscribe();
  }, [uid, joinedRoom]);

  // チャットの購読（写真・戦況カード対応、最新40件）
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
          vacantCard: d.vacantCard ? (d.vacantCard as VacantCardData) : undefined,
          reactions: d.reactions && typeof d.reactions === 'object' ? (d.reactions as Record<string, Record<string, boolean>>) : undefined,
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
            } else if (d.vacantCard) {
              triggerToast(`🎯 空き台情報：${d.vacantCard.machine} #${d.vacantCard.unitNo}（${d.name || 'メンバー'}）`);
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

  // ライブ速報イベントの購読（直近15件）
  useEffect(() => {
    if (!uid || !joinedRoom) return;
    const q = query(
      collection(db, 'rooms', joinedRoom, 'events'),
      orderBy('createdAt', 'desc'),
      limit(15)
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: LiveEvent[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          id: docSnap.id,
          uid: d.uid || '',
          name: d.name || 'メンバー',
          kind: (d.kind as LiveEvent['kind']) || 'big',
          text: d.text || '',
          time: d.time || '--:--',
          createdAt: (d.createdAt as Timestamp | null) || null,
        });
      });
      setLiveEvents(list);
    });
    return () => unsubscribe();
  }, [uid, joinedRoom]);

  const visibleMessages = messages.filter(
    (msg) => !msg.toUid || msg.toUid === uid || msg.uid === uid
  );
  useEffect(() => {
    if (activeTab === 'chat') {
      setReadMsgCount(visibleMessages.length);
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeTab, visibleMessages.length]);

  const unreadMsgCount = activeTab === 'chat' ? 0 : Math.max(0, visibleMessages.length - readMsgCount);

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
        games: override?.games ?? games,
        big: override?.big ?? big,
        reg: override?.reg ?? reg,
        confirmMin: override?.confirmMin ?? confirmMin,
        note: override?.note ?? note,
        hideStats: override?.hideStats ?? hideStats,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  };

  const recordLiveEvent = async (kind: LiveEvent['kind'], text: string) => {
    if (!uid || !joinedRoom || !text.trim()) return;
    try {
      await addDoc(collection(db, 'rooms', joinedRoom, 'events'), {
        uid,
        name: name.trim() || 'メンバー',
        kind,
        text: text.trim(),
        time: getNowHHMM(),
        createdAt: serverTimestamp(),
      });
    } catch {
      // ignore event logging errors
    }
  };

  const triggerGamesHighlight = () => {
    setGamesHighlight(true);
    if (gamesHighlightTimerRef.current) {
      window.clearTimeout(gamesHighlightTimerRef.current);
    }
    gamesHighlightTimerRef.current = window.setTimeout(() => {
      setGamesHighlight(false);
    }, 2500);
  };

  const handleQuickBonusAdd = async (target: 'big' | 'reg') => {
    vibrateTap();
    const curG = gamesInput.trim() === '' ? games : Math.max(0, Math.floor(Number(gamesInput) || 0));
    const curB = bigInput.trim() === '' ? big : Math.max(0, Math.floor(Number(bigInput) || 0));
    const curR = isAT
      ? 0
      : regInput.trim() === ''
        ? reg
        : Math.max(0, Math.floor(Number(regInput) || 0));

    const nextB = target === 'big' ? curB + 1 : curB;
    const nextR = target === 'reg' && !isAT ? curR + 1 : curR;

    setGames(curG);
    setBig(nextB);
    setReg(nextR);
    setBigInput(String(nextB));
    if (!isAT) setRegInput(String(nextR));

    triggerGamesHighlight();
    await syncMyStatus({ games: curG, big: nextB, reg: nextR });

    const label = target === 'big' ? (isAT ? currentSpec?.hitLabel || '初当り' : 'BIG') : 'REG';
    const count = target === 'big' ? nextB : nextR;
    triggerToast(`🎰 ${label} +1（通算${count}回）｜必要ならG数も更新`);

    if (!hideStats) {
      const kind: LiveEvent['kind'] = target === 'big' ? (isAT ? 'at' : 'big') : 'reg';
      await recordLiveEvent(kind, `${machine}で${label}（通算${count}回）`);
    }
  };

  const commitStatsInputs = async (blurredField?: 'games' | 'big' | 'reg') => {
    const prevB = big;
    const prevR = reg;
    const nextG = gamesInput.trim() === '' ? games : Math.max(0, Math.floor(Number(gamesInput) || 0));
    const nextB = bigInput.trim() === '' ? big : Math.max(0, Math.floor(Number(bigInput) || 0));
    const nextR = isAT
      ? 0
      : regInput.trim() === ''
        ? reg
        : Math.max(0, Math.floor(Number(regInput) || 0));
    setGames(nextG);
    setBig(nextB);
    setReg(nextR);
    if (!blurredField || blurredField === 'games') {
      if (focusedStatRef.current !== 'games') setGamesInput(String(nextG));
    }
    if (!blurredField || blurredField === 'big') {
      if (focusedStatRef.current !== 'big') setBigInput(String(nextB));
    }
    if (!blurredField || blurredField === 'reg') {
      if (focusedStatRef.current !== 'reg') setRegInput(String(nextR));
    }
    await syncMyStatus({ games: nextG, big: nextB, reg: nextR });

    // 前回値より増加した確定時のみライブ速報へ記録（誤入力減算や数値ひかえめ時は除外）
    if (!hideStats) {
      const diffB = nextB - prevB;
      const diffR = isAT ? 0 : nextR - prevR;
      if (diffB > 0 && diffR > 0) {
        await recordLiveEvent('big', `${machine}でBIG+${diffB} / REG+${diffR}（B${nextB} R${nextR}）`);
      } else if (diffB > 0) {
        const lbl = isAT ? currentSpec?.hitLabel || '初当り' : 'BIG';
        await recordLiveEvent(isAT ? 'at' : 'big', `${machine}で${lbl}（通算${nextB}回）`);
      } else if (diffR > 0) {
        await recordLiveEvent('reg', `${machine}でREG（通算${nextR}回）`);
      }
    }
  };

  const handleSendMessage = async (
    textToSend?: string,
    forceAll = false,
    isConfirm = false,
    extra?: { imageData?: string; battleCard?: BattleCardData; vacantCard?: VacantCardData }
  ) => {
    const body = (textToSend ?? chatText).trim();
    if (!uid || !joinedRoom || (!body && !extra?.imageData && !extra?.battleCard && !extra?.vacantCard)) return;
    vibrateTap();
    if (!textToSend) setChatText('');
    setShowStamps(false);
    setShowPhotoMenu(false);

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
      ...(extra?.vacantCard ? { vacantCard: extra.vacantCard } : {}),
      ...(targetMember ? { toUid: targetMember.uid, toName: targetMember.name } : {}),
      createdAt: serverTimestamp(),
    });
  };

  const handleConfirmStamp = async (label: string, minSetting: number) => {
    vibrateTap();
    const nextConfirm = Math.max(confirmMin, minSetting);
    setConfirmMin(nextConfirm);
    setShowStamps(false);
    setShowPhotoMenu(false);
    const unitTag = unitNo ? ` (#${unitNo})` : '';
    await Promise.all([
      syncMyStatus({ confirmMin: nextConfirm }),
      handleSendMessage(`${label}${unitTag} 【ベイズ推定へ自動反映】`, true, true),
    ]);
  };

  const handleSelectPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setShowPhotoMenu(false);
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

  // 機種選択モーダルからの選択ハンドラ
  const handlePickMachine = (gm: GuideMachine) => {
    vibrateTap();
    if (pickerTarget === 'main') {
      if (gm.name === machine) {
        setPickerTarget(null);
        return;
      }
      const curG = gamesInput.trim() === '' ? games : Math.max(0, Math.floor(Number(gamesInput) || 0));
      const curB = bigInput.trim() === '' ? big : Math.max(0, Math.floor(Number(bigInput) || 0));
      const curR = isAT
        ? 0
        : regInput.trim() === ''
          ? reg
          : Math.max(0, Math.floor(Number(regInput) || 0));
      const hasInputData =
        Boolean(unitNo.trim()) ||
        curG > 0 ||
        curB > 0 ||
        curR > 0 ||
        confirmMin > 0 ||
        Boolean(note.trim());

      setPickerTarget(null);
      if (hasInputData) {
        setPendingMachine(gm);
        return;
      }
      setRecentMachineNames(rememberRecentMachine(gm.name));
      setMachine(gm.name);
      setConfirmMin(0);
      syncMyStatus({ machine: gm.name, confirmMin: 0 });
    } else if (pickerTarget === 'vacant') {
      setRecentMachineNames(rememberRecentMachine(gm.name));
      setVacMachine(gm.name);
      setPickerTarget(null);
    }
  };

  // 機種変更時の確認モーダル（3択）ハンドラ
  const handleConfirmMachineChange = async (shouldReset: boolean) => {
    if (!pendingMachine) return;
    vibrateTap();
    const nextName = pendingMachine.name;
    setRecentMachineNames(rememberRecentMachine(nextName));
    setPendingMachine(null);
    setMachine(nextName);
    if (shouldReset) {
      setUnitNo('');
    setUnitNoInput('');
      setUnitNoInput('');
      setGames(0);
      setBig(0);
      setReg(0);
      setGamesInput('0');
      setBigInput('0');
      setRegInput('0');
      setConfirmMin(0);
      setNote('');
      await syncMyStatus({
        machine: nextName,
        unitNo: '',
        games: 0,
        big: 0,
        reg: 0,
        confirmMin: 0,
        note: '',
      });
      triggerToast(`🔄 リセットして「${nextName}」へ変更しました`);
    } else {
      await syncMyStatus({ machine: nextName });
      triggerToast(`🎰 データを残して「${nextName}」へ変更しました`);
    }
  };

  const handleChangeTotalInvest = (nextYen: number) => {
    const clamped = Math.max(0, Math.floor(nextYen));
    setTotalInvestYen(clamped);
    try {
      localStorage.setItem('sl_total_invest_yen', String(clamped));
    } catch {
      // ignore
    }
  };

  // 空き台をチャットへカード投稿（案A）
  const handlePostVacantCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const uNo = vacUnitNo.trim();
    if (!uNo) {
      triggerToast('台番を入力してください');
      return;
    }
    vibrateTap();
    try {
      const vSpec = findSpecForMachine(vacMachine);
      const vGuide = findGuideByName(vacMachine);
      const vIsAT = vSpec
        ? vSpec.type === 'AT'
        : vGuide
          ? vGuide.category === 'smart_at' || vGuide.category === 'medal_at'
          : false;
      const g = Math.max(0, Math.floor(Number(vacGames) || 0));
      const b = Math.max(0, Math.floor(Number(vacBig) || 0));
      const r = vIsAT ? 0 : Math.max(0, Math.floor(Number(vacReg) || 0));
      const res = vSpec && g > 0 ? estimateSettings(vSpec, g, b, r, { prior }) : null;
      const probText = vIsAT ? formatProb(g, b) : formatProb(g, b + r);
      const trimmedStore = (vacStore.trim() || store.trim() || roomDefaultStore.trim());
      const trimmedMemo = vacMemo.trim();
      const hitLbl = vSpec?.hitLabel;

      const vCard: VacantCardData = {
        machine: vacMachine,
        unitNo: uNo,
        games: g,
        big: b,
        reg: r,
        isAT: vIsAT,
        probText,
        expectedPayout: res ? res.expectedPayout : null,
        setting4PlusProb: res ? res.setting4PlusProb : null,
        claimedBy: null,
        ...(trimmedStore ? { store: trimmedStore } : {}),
        ...(hitLbl ? { hitLabel: hitLbl } : {}),
        ...(trimmedMemo ? { memo: trimmedMemo } : {}),
      };
      await handleSendMessage('', true, false, { vacantCard: vCard });
      setVacUnitNo('');
      setVacGames('');
      setVacBig('');
      setVacReg('');
      setVacMemo('');
      setShowVacantModal(false);
      setActiveTab('chat');
      triggerToast('🎯 空き台カードをチャットへ共有しました');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '送信に失敗しました';
      triggerToast(`⚠️ 登録エラー: ${msg}`);
    }
  };

  const handleToggleVacantClaim = async (msg: ChatMessage) => {
    if (!uid || !joinedRoom || !msg.vacantCard) return;
    vibrateTap();
    const nextClaimed = msg.vacantCard.claimedBy ? null : name.trim() || 'メンバー';
    try {
      await updateDoc(doc(db, 'rooms', joinedRoom, 'messages', msg.id), {
        'vacantCard.claimedBy': nextClaimed,
      });
    } catch {
      // ignore
    }
  };

  // 自分の現在の状況から戦況カードをチャットへ投稿
  const handleShareMyBattleCard = async () => {
    vibrateTap();
    const curG = gamesInput.trim() === '' ? games : Math.max(0, Math.floor(Number(gamesInput) || 0));
    const curB = bigInput.trim() === '' ? big : Math.max(0, Math.floor(Number(bigInput) || 0));
    const curR = isAT
      ? 0
      : regInput.trim() === ''
        ? reg
        : Math.max(0, Math.floor(Number(regInput) || 0));
    if (curG <= 0) {
      triggerToast('総回転数を入力してから共有してください');
      return;
    }
    const statPreview = isAT
      ? `${curG}G / ${currentSpec?.hitLabel || '初当り'} ${curB}`
      : `${curG}G / B${curB} R${curR}`;
    const unitTag = unitNo ? ` #${unitNo}` : '';
    if (!window.confirm(`以下の戦況をチャットへ共有しますか？\n\n${machine}${unitTag}\n${statPreview}`)) {
      return;
    }
    try {
      await commitStatsInputs();

      const allowed = currentSpec ? getAllowedSettings(currentSpec.settings, confirmMin) : undefined;
      const res = currentSpec
        ? estimateSettings(currentSpec, curG, curB, curR, { prior, allowedSettings: allowed })
        : null;
      const probText = isAT ? formatProb(curG, curB) : formatProb(curG, curB + curR);
      const sig = res
        ? getQuantSignal(res.expectedPayout, res.lowSettingProb, curG)
        : { label: '数値共有', color: '#38bdf8', bg: 'rgba(56,189,248,0.16)' };

      const trimmedUnitNo = unitNo.trim();
      const trimmedNote = note.trim();
      const hitLbl = currentSpec?.hitLabel;

      const card: BattleCardData = {
        machine,
        games: curG,
        big: curB,
        reg: curR,
        isAT,
        probText,
        expectedPayout: res ? res.expectedPayout : null,
        setting4PlusProb: res ? res.setting4PlusProb : null,
        signalLabel: sig.label,
        signalColor: sig.color,
        signalBg: sig.bg,
        confirmMin,
        prior,
        ...(trimmedUnitNo ? { unitNo: trimmedUnitNo } : {}),
        ...(hitLbl ? { hitLabel: hitLbl } : {}),
        ...(trimmedNote ? { note: trimmedNote } : {}),
      };
      await handleSendMessage('', true, confirmMin >= 2, { battleCard: card });
      setActiveTab('chat');
      triggerToast('💬 戦況カードをチャットへ共有しました');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '送信に失敗しました';
      triggerToast(`⚠️ 共有エラー: ${msg}`);
    }
  };

  // 現場コール発信・応答・解除
  const handleSendFieldCall = async () => {
    if (!uid || !joinedRoom) return;
    vibrateTap();
    const preset = FIELD_CALL_PRESETS[callPresetIdx] || FIELD_CALL_PRESETS[0];
    const trimmedNote = callNoteDraft.trim();
    const newCall: ActiveCall = {
      id: `${Date.now()}_${uid.slice(0, 6)}`,
      label: preset.label,
      fromUid: uid,
      fromName: name.trim() || 'メンバー',
      createdAtMs: Date.now(),
      responses: {},
      ...(trimmedNote ? { note: trimmedNote } : {}),
    };
    setShowCallModal(false);
    setShowVacantModal(false);
    setCallNoteDraft('');
    await setDoc(doc(db, 'rooms', joinedRoom), { activeCall: newCall }, { merge: true });
    triggerToast(`📢 現場コールを発信しました`);
  };

  const handleRespondFieldCall = async (action: 'going' | 'ok') => {
    if (!uid || !joinedRoom || !activeCall) return;
    vibrateTap();
    const myResp = activeCall.responses?.[uid];
    const ref = doc(db, 'rooms', joinedRoom);
    if (myResp && myResp.action === action) {
      await updateDoc(ref, { [`activeCall.responses.${uid}`]: deleteField() });
    } else {
      await updateDoc(ref, {
        [`activeCall.responses.${uid}`]: {
          name: name.trim() || 'メンバー',
          action,
        },
      });
    }
  };

  const handleDismissFieldCall = async () => {
    if (!uid || !joinedRoom) return;
    vibrateTap();
    await updateDoc(doc(db, 'rooms', joinedRoom), { activeCall: deleteField() });
  };

  // 投稿タイプ別1タップリアクション（ドット記法で同時タップ競合を防止）
  const handleToggleReaction = async (msg: ChatMessage, key: string, isExclusive: boolean) => {
    if (!uid || !joinedRoom) return;
    vibrateTap();
    const ref = doc(db, 'rooms', joinedRoom, 'messages', msg.id);
    const already = Boolean(msg.reactions?.[key]?.[uid]);
    const updates: Record<string, unknown> = {};
    if (isExclusive) {
      for (const r of CARD_REACTIONS) {
        if (r.key === key) {
          updates[`reactions.${r.key}.${uid}`] = already ? deleteField() : true;
        } else if (msg.reactions?.[r.key]?.[uid]) {
          updates[`reactions.${r.key}.${uid}`] = deleteField();
        }
      }
    } else {
      updates[`reactions.${key}.${uid}`] = already ? deleteField() : true;
    }
    try {
      await updateDoc(ref, updates);
    } catch {
      // ignore
    }
  };

  const handleRelocateReset = async () => {
    if (!window.confirm('ヤメた台の最終結果をチャットに記録し、台番・数値・メモをリセットしますか？')) return;
    vibrateTap();
    if (games > 0) {
      const unitTag = unitNo ? `#${unitNo} ` : '';
      if (hideStats) {
        await handleSendMessage(`🔄 【台移動】${machine} ${unitTag}ヤメ`, true);
      } else {
        const allowed = currentSpec ? getAllowedSettings(currentSpec.settings, confirmMin) : undefined;
        const res = currentSpec
          ? estimateSettings(currentSpec, games, big, reg, { prior, allowedSettings: allowed })
          : null;
        const probText = isAT ? formatProb(games, big) : formatProb(games, big + reg);
        const payoutText = res ? ` / 期待割 ${res.expectedPayout.toFixed(1)}%` : '';
        await handleSendMessage(
          `🔄 【台移動】${machine} ${unitTag}ヤメ（${games}G / 合算 ${probText}${payoutText}）`,
          true
        );
      }
    }
    setUnitNo('');
    setUnitNoInput('');
    setGames(0);
    setBig(0);
    setReg(0);
    setGamesInput('0');
    setBigInput('0');
    setRegInput('0');
    setConfirmMin(0);
    setNote('');
    await syncMyStatus({ unitNo: '', games: 0, big: 0, reg: 0, confirmMin: 0, note: '' });
  };

  const handleCopySummary = async () => {
    vibrateTap();
    const today = new Date().toLocaleDateString('ja-JP');
    const lines = [`【Slot Live 稼働まとめ】${today} (ルーム: ${joinedRoom} / 事前分布: ${prior})`];
    if (hallMemo) {
      const meta =
        hallMemoUpdatedBy || hallMemoUpdatedAt
          ? ` (${[formatTime(hallMemoUpdatedAt), hallMemoUpdatedBy].filter(Boolean).join(' ')})`
          : '';
      lines.push(`📌 共有メモ・連絡: ${hallMemo}${meta}`);
    }
    for (const m of members) {
      const storeTag = m.store ? `[${m.store}] ` : '';
      const unitTag = m.unitNo ? `#${m.unitNo}` : '';
      const noteTag = m.note ? ` / メモ:${m.note}` : '';
      if (m.hideStats) {
        lines.push(`・${m.name} ${storeTag}${m.machine}${unitTag}｜数値ひかえめ${noteTag}`);
        continue;
      }
      const spec = findSpecForMachine(m.machine);
      const gm = findGuideByName(m.machine);
      const mIsAT = spec
        ? spec.type === 'AT'
        : gm
          ? gm.category === 'smart_at' || gm.category === 'medal_at'
          : false;
      const allowed = spec ? getAllowedSettings(spec.settings, m.confirmMin) : undefined;
      const res = spec ? estimateSettings(spec, m.games, m.big, m.reg, { prior, allowedSettings: allowed }) : null;
      const probText = mIsAT ? formatProb(m.games, m.big) : formatProb(m.games, m.big + m.reg);
      const payout = res ? `${res.expectedPayout.toFixed(1)}%` : '---';
      const badge = formatConfirmBadge(m.confirmMin);
      lines.push(
        `・${m.name} ${storeTag}${m.machine}${unitTag}｜${m.games}G / ${probText} / 期待割${payout}${badge ? ` (${badge})` : ''}${noteTag}`
      );
    }

    // 同一機種の島合算を追記
    if (islandSummaries.length > 0) {
      lines.push('--- 島合算（2名以上稼働） ---');
      for (const isl of islandSummaries) {
        const avgStr = isl.avgPayout !== null ? ` / 平均期待割${isl.avgPayout.toFixed(1)}%` : '';
        lines.push(`・${isl.machine} (${isl.count}名)｜計${isl.totalGames}G / ${isl.probText}${avgStr}`);
      }
    }

    // チャットへ共有された空き台(良台)カードを追記
    const vacantMsgs = messages.filter((msg) => Boolean(msg.vacantCard));
    if (vacantMsgs.length > 0) {
      lines.push('--- 空き台(良台)共有 ---');
      for (const msg of vacantMsgs) {
        const vc = msg.vacantCard!;
        const vStore = vc.store ? `[${vc.store}] ` : '';
        const vUnit = vc.unitNo ? `#${vc.unitNo}` : '';
        const vStat = vc.isAT
          ? `${vc.games}G / ${vc.hitLabel || '初当り'}${vc.big} (${vc.probText})`
          : `${vc.games}G / B${vc.big} R${vc.reg} (${vc.probText})`;
        const vPayout = vc.expectedPayout !== null ? ` / 期待割${vc.expectedPayout.toFixed(1)}%` : '';
        const vClaim = vc.claimedBy ? ` [確保済:${vc.claimedBy}]` : '';
        const vMemo = vc.memo ? ` / ${vc.memo}` : '';
        lines.push(`・${vStore}${vc.machine}${vUnit}｜${vStat}${vPayout}${vClaim}${vMemo}`);
      }
    }

    await navigator.clipboard.writeText(lines.join('\n'));
    setSummaryCopied(true);
    setTimeout(() => setSummaryCopied(false), 2000);
  };

  const resetLocalPlayStats = () => {
    setStatus('playing');
    setBreakStart('');
    setUnitNo('');
    setUnitNoInput('');
    setGames(0);
    setBig(0);
    setReg(0);
    setGamesInput('0');
    setBigInput('0');
    setRegInput('0');
    setConfirmMin(0);
    setNote('');
    setHideStats(false);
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

    resetLocalPlayStats();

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
    setRoomCreatorUid(uid);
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
      unitNo: '',
      games: 0,
      big: 0,
      reg: 0,
      confirmMin: 0,
      note: '',
      hideStats: false,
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
    let hasExistingMemberData = false;
    let existingStore = '';

    try {
      const [roomSnap, memberSnap] = await Promise.all([
        getDoc(doc(db, 'rooms', code)),
        getDoc(doc(db, 'rooms', code, 'members', uid)),
      ]);
      const rData = roomSnap.data();
      if (rData && typeof rData.defaultStore === 'string' && rData.defaultStore.trim()) {
        inheritedStore = rData.defaultStore.trim();
        setStore(inheritedStore);
        rememberStore(inheritedStore);
      }
      if (memberSnap.exists()) {
        hasExistingMemberData = true;
        const mData = memberSnap.data();
        if (typeof mData?.store === 'string') {
          existingStore = mData.store;
        }
      }
    } catch {
      // ignore
    }

    if (hasExistingMemberData) {
      // 誤退出などによる既存ルームへの再入室：既存データを維持したまま復帰
      setJoinedRoom(code);
      window.history.replaceState(null, '', `?room=${code}`);
      await setDoc(
        doc(db, 'rooms', code, 'members', uid),
        {
          name: name.trim() || 'メンバー',
          ...(existingStore ? {} : { store: inheritedStore }),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      // 初参加の新しいルーム：前のルームの稼働データをリセットして初期登録
      resetLocalPlayStats();
      setJoinedRoom(code);
      window.history.replaceState(null, '', `?room=${code}`);
      await setDoc(doc(db, 'rooms', code, 'members', uid), {
        name: name.trim() || 'メンバー',
        store: inheritedStore,
        status: 'playing',
        breakStart: '',
        breakMins: 50,
        machine,
        unitNo: '',
        games: 0,
        big: 0,
        reg: 0,
        confirmMin: 0,
        note: '',
        hideStats: false,
        updatedAt: serverTimestamp(),
      });
    }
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
    setHallMemo('');
    setHallMemoUpdatedBy('');
    setHallMemoUpdatedAt(null);
    setSelectedUid(null);
    setShowMyAnalysis(false);
    setShowMemberTable(false);
    setShowQrModal(false);
    setShowCallModal(false);
    setActiveCall(null);
    setPickerTarget(null);
    setInspectMachine(null);
    setPendingMachine(null);
    setChatTargetUid('ALL');
    setActiveTab('board');
    window.history.replaceState(null, '', window.location.pathname);
  };

  // 同一機種の島合算（数値ひかえめメンバーは除外）
  const islandSummaries = (() => {
    const map = new Map<string, MemberStatus[]>();
    for (const m of members) {
      if (m.hideStats) continue;
      const arr = map.get(m.machine) || [];
      arr.push(m);
      map.set(m.machine, arr);
    }
    const result: {
      machine: string;
      count: number;
      totalGames: number;
      probText: string;
      avgPayout: number | null;
    }[] = [];

    map.forEach((group, mName) => {
      if (group.length < 2) return;
      const spec = findSpecForMachine(mName);
      const gm = findGuideByName(mName);
      const mIsAT = spec
        ? spec.type === 'AT'
        : gm
          ? gm.category === 'smart_at' || gm.category === 'medal_at'
          : false;
      const totalGames = group.reduce((s, x) => s + x.games, 0);
      const totalHits = group.reduce((s, x) => s + (mIsAT ? x.big : x.big + x.reg), 0);
      let payoutSum = 0;
      let payoutCnt = 0;
      for (const x of group) {
        if (!spec) continue;
        const allowed = getAllowedSettings(spec.settings, x.confirmMin);
        const r = estimateSettings(spec, x.games, x.big, x.reg, { prior, allowedSettings: allowed });
        if (r) {
          payoutSum += r.expectedPayout;
          payoutCnt++;
        }
      }
      result.push({
        machine: mName,
        count: group.length,
        totalGames,
        probText: formatProb(totalGames, totalHits),
        avgPayout: payoutCnt > 0 ? payoutSum / payoutCnt : null,
      });
    });
    return result;
  })();

  // 自分の台のリアルタイム推定（入力中の値から即計算）
  const liveG = gamesInput.trim() === '' ? games : Math.max(0, Math.floor(Number(gamesInput) || 0));
  const liveB = bigInput.trim() === '' ? big : Math.max(0, Math.floor(Number(bigInput) || 0));
  const liveR = isAT
    ? 0
    : regInput.trim() === ''
      ? reg
      : Math.max(0, Math.floor(Number(regInput) || 0));
  const myAllowed = currentSpec ? getAllowedSettings(currentSpec.settings, confirmMin) : undefined;
  const myEstimate =
    currentSpec && liveG > 0
      ? estimateSettings(currentSpec, liveG, liveB, liveR, { prior, allowedSettings: myAllowed })
      : null;
  const myProbText = isAT ? formatProb(liveG, liveB) : formatProb(liveG, liveB + liveR);
  const mySignal = myEstimate
    ? getQuantSignal(myEstimate.expectedPayout, myEstimate.lowSettingProb, liveG)
    : null;

  const myStatusObj: MemberStatus = {
    uid,
    name: name.trim() || '自分',
    store,
    status,
    breakStart,
    breakMins,
    machine,
    unitNo,
    games: liveG,
    big: liveB,
    reg: liveR,
    confirmMin,
    note,
    hideStats,
  };

  const otherMembers = members.filter((m) => m.uid !== uid);
  const allMembersOrdered: MemberStatus[] = [myStatusObj, ...otherMembers];
  const selectedMember = allMembersOrdered.find((m) => m.uid === selectedUid) || null;
  const isRoomCreator = Boolean(uid && roomCreatorUid && uid === roomCreatorUid);

  // 詳細 ＋ クオンツ分析ダッシュボードの共通レンダラー（以前の参加者詳細カード）
  const renderDetailCard = (target: MemberStatus, isSelf: boolean, onClose: () => void) => {
    const spec = findSpecForMachine(target.machine);
    const gm = findGuideByName(target.machine);
    const mIsAT = spec
      ? spec.type === 'AT'
      : gm
        ? gm.category === 'smart_at' || gm.category === 'medal_at'
        : false;
    const isHiddenForViewer = !isSelf && Boolean(target.hideStats);
    const badge = isHiddenForViewer ? '' : formatConfirmBadge(target.confirmMin);
    const allowed = spec ? getAllowedSettings(spec.settings, target.confirmMin) : undefined;
    const res =
      isHiddenForViewer || !spec
        ? null
        : estimateSettings(spec, target.games, target.big, target.reg, {
            prior,
            allowedSettings: allowed,
          });

    return (
      <div className="card" style={{ borderColor: '#38bdf8' }}>
        <div
          className="row space-between mb-8"
          style={{ alignItems: 'flex-start', gap: '8px' }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                flexWrap: 'wrap',
                fontWeight: 700,
                fontSize: '0.88rem',
              }}
            >
              <span>{isSelf ? '自分の詳細分析' : `${target.name} の稼働状況`}</span>
              {badge && (
                <span
                  style={{
                    fontSize: '0.68rem',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    background: target.confirmMin >= 6 ? '#10b981' : '#d97706',
                    color: '#fff',
                  }}
                >
                  {badge}
                </span>
              )}
            </div>
            <div
              className="muted"
              style={{
                fontSize: '0.74rem',
                marginTop: '2px',
                wordBreak: 'break-word',
              }}
            >
              {target.store ? `[${target.store}] ` : ''}
              {target.machine}
              {target.unitNo ? ` #${target.unitNo}` : ''}
            </div>
          </div>
          <div className="row" style={{ gap: '4px', flexShrink: 0 }}>
            {gm && (
              <button
                className="btn-sm"
                title="この機種の早見表を見る"
                style={{ padding: '4px 7px' }}
                onClick={() => {
                  vibrateTap();
                  setInspectMachine(gm);
                }}
              >
                📖
              </button>
            )}
            <button
              className="btn-sm"
              style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
              onClick={onClose}
            >
              閉じる
            </button>
          </div>
        </div>

        {target.note && (
          <div
            className="mb-8"
            style={{
              fontSize: '0.78rem',
              color: '#e2e8f0',
              background: '#0b1120',
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
            }}
          >
            📝 {target.note}
          </div>
        )}

        {isHiddenForViewer ? (
          <div
            className="muted"
            style={{
              fontSize: '0.78rem',
              padding: '12px',
              textAlign: 'center',
              background: '#0b1120',
              borderRadius: '8px',
              border: '1px solid var(--border)',
            }}
          >
            🙈 このメンバーは現在「数値ひかえめ」設定のため、回転数・ボーナス・判定を非表示にしています。
          </div>
        ) : (
          <>
            {mIsAT ? (
              <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                <div className="stat-box">
                  <div className="stat-label">通常時G</div>
                  <div className="stat-val">{target.games}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">{spec?.hitLabel || '初当り'}</div>
                  <div className="stat-val" style={{ color: '#fb7185' }}>
                    {target.big}
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">初当り確率</div>
                  <div className="stat-val" style={{ color: '#34d399' }}>
                    {formatProb(target.games, target.big)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="stat-grid">
                <div className="stat-box">
                  <div className="stat-label">総回転</div>
                  <div className="stat-val">{target.games}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">BIG</div>
                  <div className="stat-val" style={{ color: '#fb7185' }}>
                    {target.big} ({formatProb(target.games, target.big)})
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">REG</div>
                  <div className="stat-val" style={{ color: '#60a5fa' }}>
                    {target.reg} ({formatProb(target.games, target.reg)})
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">合算</div>
                  <div className="stat-val" style={{ color: '#34d399' }}>
                    {formatProb(target.games, target.big + target.reg)}
                  </div>
                </div>
              </div>
            )}

            {!spec && (
              <div className="muted" style={{ fontSize: '0.72rem', marginTop: '8px', textAlign: 'center' }}>
                ※この機種は設定確率テーブル未登録のため、数値表示のみ対応しています。
              </div>
            )}

            {spec && res && (() => {
              const signal = getQuantSignal(res.expectedPayout, res.lowSettingProb, target.games);
              const confidencePct = Math.min(100, Math.round((target.games / 4000) * 100));
              const gaugePct = Math.min(100, Math.max(0, ((res.expectedPayout - 95) / 20) * 100));
              const maxProb = Math.max(...res.probs);
              const sim = simulateRemainingBalance(spec, res, simGames, 1000);
              const scaleMax = simGames >= 4000 ? 5000 : 3000;
              const toPct = (v: number) =>
                Math.min(100, Math.max(0, ((v + scaleMax) / (scaleMax * 2)) * 100));
              const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);

              return (
                <div
                  style={{
                    marginTop: '10px',
                    padding: '12px',
                    borderRadius: '10px',
                    background: '#0b1120',
                    border: '1px solid #1e293b',
                  }}
                >
                  <div className="row space-between" style={{ marginBottom: '8px' }}>
                    <span style={{ fontSize: '0.74rem', letterSpacing: '0.06em', color: '#38bdf8', fontWeight: 700 }}>
                      QUANT ANALYSIS ({prior.toUpperCase()})
                    </span>
                    <span
                      style={{
                        fontSize: '0.74rem',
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

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(4, 1fr)',
                      gap: '5px',
                      marginBottom: '10px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ background: '#111827', padding: '6px 2px', borderRadius: '6px' }}>
                      <div style={{ fontSize: '0.64rem', color: '#94a3b8' }}>期待割</div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: res.expectedPayout >= 100 ? '#34d399' : '#f87171' }}>
                        {res.expectedPayout.toFixed(1)}%
                      </div>
                    </div>
                    <div style={{ background: '#111827', padding: '6px 2px', borderRadius: '6px' }}>
                      <div style={{ fontSize: '0.64rem', color: '#94a3b8' }}>期待設定</div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#f8fafc' }}>
                        {res.expectedSetting.toFixed(2)}
                      </div>
                    </div>
                    <div style={{ background: '#111827', padding: '6px 2px', borderRadius: '6px' }}>
                      <div style={{ fontSize: '0.64rem', color: '#94a3b8' }}>4以上率</div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#fbbf24' }}>
                        {res.setting4PlusProb.toFixed(1)}%
                      </div>
                    </div>
                    <div style={{ background: '#111827', padding: '6px 2px', borderRadius: '6px' }}>
                      <div style={{ fontSize: '0.64rem', color: '#94a3b8' }}>低設定残存</div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: res.lowSettingProb >= 50 ? '#f87171' : '#38bdf8' }}>
                        {res.lowSettingProb.toFixed(1)}%
                      </div>
                    </div>
                  </div>

                  <div style={{ marginBottom: '10px' }}>
                    <div className="row space-between" style={{ fontSize: '0.66rem', color: '#94a3b8', marginBottom: '3px' }}>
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
                      <div style={{ position: 'absolute', left: '25%', top: 0, bottom: 0, width: '2px', background: '#f8fafc' }} />
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: `repeat(${res.settings.length}, 1fr)`,
                      gap: '4px',
                      marginBottom: '10px',
                    }}
                  >
                    {res.probs.map((p, idx) => {
                      const st = res.settings[idx];
                      const isPeak = p === maxProb && p > 0;
                      return (
                        <div key={st} style={{ textAlign: 'center', fontSize: '0.68rem' }}>
                          <div
                            style={{
                              height: '36px',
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
                          <div
                            className="muted"
                            style={{
                              fontWeight: isPeak ? 700 : 400,
                              color: isPeak ? '#38bdf8' : undefined,
                              whiteSpace: 'nowrap',
                              marginTop: '2px',
                            }}
                          >
                            設定{st}
                          </div>
                          <div style={{ fontWeight: isPeak ? 700 : 400 }}>{p.toFixed(0)}%</div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="row space-between" style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                    <span>サンプル収束度 ({target.games}G / 4,000G目安)</span>
                    <span>{confidencePct}%</span>
                  </div>
                  <div style={{ height: '4px', background: '#1e293b', borderRadius: '2px', marginTop: '3px', overflow: 'hidden' }}>
                    <div style={{ width: `${confidencePct}%`, height: '100%', background: '#38bdf8' }} />
                  </div>

                  <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid #1e293b' }}>
                    <div className="row space-between mb-8">
                      <div className="row" style={{ gap: '4px' }}>
                        <span style={{ fontSize: '0.68rem', color: '#94a3b8' }}>残りG予測:</span>
                        {SIM_GAME_OPTIONS.map((gOpt) => (
                          <button
                            key={gOpt}
                            className="btn-sm"
                            style={{
                              minHeight: '28px',
                              padding: '2px 7px',
                              fontSize: '0.68rem',
                              background: simGames === gOpt ? '#0284c7' : '#1e293b',
                            }}
                            onClick={() => {
                              vibrateTap();
                              setSimGames(gOpt);
                            }}
                          >
                            {gOpt}G
                          </button>
                        ))}
                      </div>
                      <span style={{ fontSize: '0.72rem', color: sim.winRate >= 50 ? '#34d399' : '#f87171', fontWeight: 700 }}>
                        勝率 {sim.winRate.toFixed(1)}%
                      </span>
                    </div>

                    <div style={{ position: 'relative', height: '12px', background: '#1e293b', borderRadius: '6px', marginBottom: '5px' }}>
                      <div
                        style={{
                          position: 'absolute',
                          left: `${toPct(sim.p10)}%`,
                          width: `${Math.max(2, toPct(sim.p90) - toPct(sim.p10))}%`,
                          top: '2px',
                          bottom: '2px',
                          borderRadius: '4px',
                          background: 'linear-gradient(90deg, rgba(244,63,94,0.75), rgba(56,189,248,0.85), rgba(16,185,129,0.85))',
                        }}
                      />
                      <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: '1px', background: 'rgba(248,250,252,0.55)' }} />
                      <div
                        style={{
                          position: 'absolute',
                          left: `${toPct(sim.median)}%`,
                          top: '-1px',
                          bottom: '-1px',
                          width: '3px',
                          transform: 'translateX(-50%)',
                          background: '#fbbf24',
                          borderRadius: '2px',
                        }}
                      />
                    </div>

                    <div className="row space-between" style={{ fontSize: '0.66rem', color: '#94a3b8' }}>
                      <span>下振れ(10%): <strong style={{ color: '#f87171' }}>{fmt(sim.p10)}枚</strong></span>
                      <span>中央値: <strong style={{ color: '#fbbf24' }}>{fmt(sim.median)}枚</strong></span>
                      <span>上振れ(90%): <strong style={{ color: '#34d399' }}>{fmt(sim.p90)}枚</strong></span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </>
        )}
      </div>
    );
  };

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

      {/* 機種選択モーダル */}
      {pickerTarget && (
        <MachinePickerModal
          machines={guideMachines}
          recentNames={recentMachineNames}
          currentName={pickerTarget === 'vacant' ? vacMachine : machine}
          onSelect={handlePickMachine}
          onInspect={(gm) => {
            vibrateTap();
            setInspectMachine(gm);
          }}
          onClose={() => setPickerTarget(null)}
        />
      )}

      {/* 機種早見表閲覧モーダル */}
      {inspectMachine && (
        <MachineInfoModal
          machine={inspectMachine}
          onClose={() => setInspectMachine(null)}
        />
      )}

      {/* 機種変更時のデータリセット確認モーダル（3択） */}
      {pendingMachine && (
        <div className="modal-overlay" onClick={() => setPendingMachine(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="row space-between mb-8">
              <strong style={{ fontSize: '0.96rem', color: '#fbbf24' }}>🔄 機種変更の確認</strong>
              <button
                type="button"
                className="btn-sm"
                style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                onClick={() => setPendingMachine(null)}
              >
                閉じる
              </button>
            </div>
            <div style={{ fontSize: '0.82rem', color: '#f1f5f9', lineHeight: 1.55, marginBottom: '8px' }}>
              現在の台（<strong>{machine}{unitNo ? ` #${unitNo}` : ''}</strong>）に入力データがあります。<br />
              <strong>「{pendingMachine.name}」</strong>へ変更する際、前の台のデータをどうしますか？
            </div>
            <div
              className="muted mb-12"
              style={{
                fontSize: '0.72rem',
                background: '#0b1120',
                padding: '7px 9px',
                borderRadius: '8px',
                border: '1px solid var(--border)',
              }}
            >
              ※リセット対象：台番・総回転数・ボーナス数・確定演出・ひとことメモ（稼働店舗と状態は維持され、チャットへの自動投稿は行いません）
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => handleConfirmMachineChange(true)}
              >
                🔄 リセットして機種変更
              </button>
              <button
                type="button"
                className="btn-sm"
                style={{ minHeight: '42px', fontSize: '0.82rem', background: '#1e293b' }}
                onClick={() => handleConfirmMachineChange(false)}
              >
                📋 データを残して機種変更
              </button>
              <button
                type="button"
                className="btn-sm"
                style={{ minHeight: '40px', fontSize: '0.8rem', background: 'transparent', color: '#94a3b8' }}
                onClick={() => {
                  vibrateTap();
                  setPendingMachine(null);
                }}
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ⚡ ライブ速報履歴モーダル（直近15件） */}
      {showEventsModal && (
        <div className="modal-overlay" onClick={() => setShowEventsModal(false)}>
          <div
            className="modal-box"
            style={{ maxHeight: '84vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row space-between mb-12">
              <strong style={{ fontSize: '0.96rem', color: '#fbbf24' }}>⚡ ライブ速報（直近15件）</strong>
              <button
                type="button"
                className="btn-sm"
                style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                onClick={() => setShowEventsModal(false)}
              >
                閉じる
              </button>
            </div>
            {liveEvents.length === 0 ? (
              <div className="muted" style={{ textAlign: 'center', fontSize: '0.78rem', padding: '18px 8px' }}>
                まだ速報はありません。ボーナス加算や確定演出・休憩の動きがあると自動でここに記録されます。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {liveEvents.map((ev) => {
                  const icon =
                    ev.kind === 'big'
                      ? '🔴'
                      : ev.kind === 'reg'
                        ? '🔵'
                        : ev.kind === 'at'
                          ? '⚡'
                          : ev.kind === 'confirm'
                            ? '🏆'
                            : ev.kind === 'break'
                              ? '☕'
                              : '🟢';
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        vibrateTap();
                        setShowEventsModal(false);
                        if (ev.uid === uid) {
                          setShowMyAnalysis(true);
                        } else if (members.some((m) => m.uid === ev.uid)) {
                          setSelectedUid(ev.uid);
                        }
                      }}
                      style={{
                        width: '100%',
                        minHeight: '38px',
                        padding: '7px 10px',
                        borderRadius: '8px',
                        background: '#0b1120',
                        border: '1px solid #1e293b',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        textAlign: 'left',
                        fontSize: '0.78rem',
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 0, color: '#f1f5f9', lineHeight: 1.4 }}>
                        <span style={{ marginRight: '5px' }}>{icon}</span>
                        <span style={{ color: '#38bdf8', fontWeight: 700, marginRight: '6px', fontVariantNumeric: 'tabular-nums' }}>
                          [{ev.time}]
                        </span>
                        <strong style={{ marginRight: '5px' }}>{ev.name}</strong>
                        <span>{ev.text}</span>
                      </div>
                      <span style={{ fontSize: '0.64rem', color: '#64748b', flexShrink: 0 }}>詳細▶</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 自分の詳細分析モーダル（実戦サポコクピットから起動） */}
      {showMyAnalysis && (
        <div className="modal-overlay" onClick={() => setShowMyAnalysis(false)}>
          <div
            className="modal-box"
            style={{ maxHeight: '88vh', overflowY: 'auto', padding: '10px' }}
            onClick={(e) => e.stopPropagation()}
          >
            {renderDetailCard(myStatusObj, true, () => setShowMyAnalysis(false))}
          </div>
        </div>
      )}

      {/* 空き台登録モーダル（案A：チャットへ空き台カード投稿） */}
      {showVacantModal && joinedRoom && (() => {
        const vSpec = findSpecForMachine(vacMachine);
        const vGuide = findGuideByName(vacMachine);
        const vIsAT = vSpec
          ? vSpec.type === 'AT'
          : vGuide
            ? vGuide.category === 'smart_at' || vGuide.category === 'medal_at'
            : false;
        return (
          <div className="modal-overlay" onClick={() => setShowVacantModal(false)}>
            <form className="modal-box" onClick={(e) => e.stopPropagation()} onSubmit={handlePostVacantCard}>
              <div className="row space-between mb-12">
                <strong style={{ fontSize: '0.96rem', color: '#34d399' }}>🎯 空き台(良台)をチャットへ共有</strong>
                <button
                  type="button"
                  className="btn-sm"
                  style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                  onClick={() => setShowVacantModal(false)}
                >
                  閉じる
                </button>
              </div>

              <div className="row mb-8">
                <div style={{ flex: 1 }}>
                  <label className="label">店舗名（任意）</label>
                  <input
                    type="text"
                    placeholder="例：新開地店"
                    value={vacStore}
                    onChange={(e) => setVacStore(e.target.value)}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">台番（必須）</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="例：824"
                    value={vacUnitNo}
                    onChange={(e) => setVacUnitNo(e.target.value.replace(/[^0-9]/g, ''))}
                    required
                  />
                </div>
              </div>

              <div className="mb-8">
                <label className="label">機種名</label>
                <button
                  type="button"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    width: '100%',
                    minHeight: '42px',
                    textAlign: 'left',
                  }}
                  onClick={() => {
                    vibrateTap();
                    setPickerTarget('vacant');
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                    {vacMachine}
                  </span>
                  <span style={{ fontSize: '0.72rem', color: '#38bdf8', flexShrink: 0, marginLeft: 'auto', whiteSpace: 'nowrap' }}>機種選択 ▼</span>
                </button>
              </div>

              <div className="row mb-8" style={{ gap: '6px' }}>
                <div style={{ flex: 1 }}>
                  <label className="label">{vIsAT ? '通常G' : '総回転数'}</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="2500"
                    value={vacGames}
                    onChange={(e) => setVacGames(e.target.value.replace(/[^0-9]/g, ''))}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">{vIsAT ? vSpec?.hitLabel || '初当り' : 'BIG'}</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="10"
                    value={vacBig}
                    onChange={(e) => setVacBig(e.target.value.replace(/[^0-9]/g, ''))}
                  />
                </div>
                {!vIsAT && (
                  <div style={{ flex: 1 }}>
                    <label className="label">REG</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      placeholder="9"
                      value={vacReg}
                      onChange={(e) => setVacReg(e.target.value.replace(/[^0-9]/g, ''))}
                    />
                  </div>
                )}
              </div>

              <div className="mb-12">
                <label className="label">ひとことメモ（任意）</label>
                <input
                  type="text"
                  placeholder="例：REG先行、角2、空き立て"
                  value={vacMemo}
                  onChange={(e) => setVacMemo(e.target.value)}
                />
              </div>

              <button type="submit" className="btn-primary">
                🎯 空き台カードをチャットへ投稿
              </button>
            </form>
          </div>
        );
      })()}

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

      {/* 現場コール発信モーダル */}
      {showCallModal && joinedRoom && (
        <div className="modal-overlay" onClick={() => setShowCallModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="row space-between mb-12">
              <strong style={{ fontSize: '0.96rem', color: '#fbbf24' }}>📢 現場コール（全員バナー通知）</strong>
              <button
                className="btn-sm"
                style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                onClick={() => setShowCallModal(false)}
              >
                閉じる
              </button>
            </div>
            <div className="muted" style={{ fontSize: '0.74rem', marginBottom: '10px' }}>
              全メンバーの画面上部に目立つバナーを表示します（15分で自動消去）。
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px' }}>
              {FIELD_CALL_PRESETS.map((p, idx) => (
                <button
                  key={p.label}
                  type="button"
                  style={{
                    minHeight: '42px',
                    justifyContent: 'flex-start',
                    padding: '8px 12px',
                    background:
                      callPresetIdx === idx ? 'linear-gradient(180deg, #d97706, #b45309)' : '#0b1120',
                    borderColor: callPresetIdx === idx ? '#fbbf24' : 'var(--border)',
                  }}
                  onClick={() => {
                    vibrateTap();
                    setCallPresetIdx(idx);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="mb-12">
              <label className="label">ひとこと補足（任意）</label>
              <input
                type="text"
                placeholder={FIELD_CALL_PRESETS[callPresetIdx]?.placeholder || '例：マイジャグ 811番'}
                value={callNoteDraft}
                onChange={(e) => setCallNoteDraft(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn-primary"
              style={{ background: 'linear-gradient(180deg, #f59e0b, #d97706)' }}
              onClick={handleSendFieldCall}
            >
              📢 全員へコールを発信
            </button>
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
                title="タップでQR招待・コードコピーを開く"
                onClick={() => {
                  vibrateTap();
                  setShowQrModal(true);
                }}
                style={{
                  minHeight: '24px',
                  padding: '1px 7px',
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  borderRadius: '6px',
                  background: 'rgba(56, 189, 248, 0.16)',
                  border: '1px solid rgba(56, 189, 248, 0.55)',
                  color: '#38bdf8',
                  whiteSpace: 'nowrap',
                }}
              >
                {joinedRoom} ▾QR
              </button>
            )}
          </div>
          <div style={{ fontSize: '0.64rem', color: '#94a3b8', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            実戦サポート＆コミュニケーションツール
          </div>
        </div>

        <div className="row" style={{ gap: '4px', flexShrink: 0 }}>
          {joinedRoom && (
            <>
              <button
                className="btn-sm"
                title="全員へ現場コールを発信"
                style={{
                  padding: '6px 8px',
                  fontSize: '0.74rem',
                  whiteSpace: 'nowrap',
                  background: 'linear-gradient(180deg, #f59e0b, #d97706)',
                }}
                onClick={() => {
                  vibrateTap();
                  setShowCallModal(true);
                }}
              >
                📢 コール
              </button>

              <button className="btn-sm" style={{ whiteSpace: 'nowrap', padding: '6px 8px' }} onClick={handleLeave}>
                退出
              </button>
            </>
          )}
          <button
            className="btn-sm"
            title="設定・ガイド・履歴"
            style={{ minWidth: '34px', padding: '6px 8px' }}
            onClick={() => {
              vibrateTap();
              setShowHelp(true);
            }}
          >
            ⚙️
          </button>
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
            <label className="label">初期の配分前提（ルーム作成後いつでも変更可）</label>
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

          {/* 現場コール受信バナー（15分で自動非表示） */}
          {activeCall && nowMs - activeCall.createdAtMs < CALL_EXPIRE_MS && (() => {
            const respEntries = Object.entries(activeCall.responses || {});
            const goingNames = respEntries.filter(([, r]) => r.action === 'going').map(([, r]) => r.name);
            const okNames = respEntries.filter(([, r]) => r.action === 'ok').map(([, r]) => r.name);
            const myAction = activeCall.responses?.[uid]?.action;
            return (
              <div
                className="island-bar"
                style={{
                  borderColor: '#f59e0b',
                  background: 'rgba(245, 158, 11, 0.16)',
                  marginBottom: '8px',
                }}
              >
                <div className="row space-between" style={{ gap: '6px', marginBottom: '4px' }}>
                  <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#fde68a' }}>
                    📢 {activeCall.label}
                    <span style={{ fontSize: '0.72rem', fontWeight: 500, color: '#cbd5e1', marginLeft: '6px' }}>
                      ({activeCall.fromName})
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-sm"
                    style={{ minHeight: '26px', padding: '2px 7px', fontSize: '0.68rem', flexShrink: 0 }}
                    onClick={handleDismissFieldCall}
                  >
                    完了・閉じる
                  </button>
                </div>
                {activeCall.note && (
                  <div style={{ fontSize: '0.8rem', color: '#f8fafc', fontWeight: 700, marginBottom: '6px' }}>
                    📝 {activeCall.note}
                  </div>
                )}
                <div className="row space-between" style={{ gap: '6px', flexWrap: 'wrap' }}>
                  <div className="row" style={{ gap: '6px' }}>
                    <button
                      type="button"
                      className="btn-sm"
                      style={{
                        minHeight: '32px',
                        padding: '4px 10px',
                        fontSize: '0.76rem',
                        background: myAction === 'going' ? '#059669' : '#1e293b',
                        borderColor: myAction === 'going' ? '#34d399' : undefined,
                      }}
                      onClick={() => handleRespondFieldCall('going')}
                    >
                      🙋 向かう {goingNames.length > 0 ? `(${goingNames.length})` : ''}
                    </button>
                    <button
                      type="button"
                      className="btn-sm"
                      style={{
                        minHeight: '32px',
                        padding: '4px 10px',
                        fontSize: '0.76rem',
                        background: myAction === 'ok' ? '#0284c7' : '#1e293b',
                        borderColor: myAction === 'ok' ? '#38bdf8' : undefined,
                      }}
                      onClick={() => handleRespondFieldCall('ok')}
                    >
                      👍 了解 {okNames.length > 0 ? `(${okNames.length})` : ''}
                    </button>
                  </div>
                  {(goingNames.length > 0 || okNames.length > 0) && (
                    <div style={{ fontSize: '0.7rem', color: '#fde68a' }}>
                      {goingNames.length > 0 && <span>🙋 {goingNames.join('・')} </span>}
                      {okNames.length > 0 && <span>👍 {okNames.join('・')}</span>}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* 上部固定3タブ（稼働 / 実戦サポ / チャット） */}
          <div className="tab-bar" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <button
              className={`tab-btn ${activeTab === 'board' ? 'active' : ''}`}
              style={{ fontSize: '0.82rem', padding: '6px 4px' }}
              onClick={() => {
                vibrateTap();
                setActiveTab('board');
              }}
            >
              📊 稼働 ({members.length})
            </button>
            <button
              className={`tab-btn ${activeTab === 'support' ? 'active' : ''}`}
              style={{ fontSize: '0.82rem', padding: '6px 4px' }}
              onClick={() => {
                vibrateTap();
                setActiveTab('support');
              }}
            >
              🛠 実戦サポ
            </button>
            <button
              className={`tab-btn ${activeTab === 'chat' ? 'active' : ''}`}
              style={{ fontSize: '0.82rem', padding: '6px 4px' }}
              onClick={() => {
                vibrateTap();
                setActiveTab('chat');
              }}
            >
              💬 チャット
              {unreadMsgCount > 0 && <span className="unread-dot">{unreadMsgCount}</span>}
            </button>
          </div>

          {activeTab === 'board' ? (
            <>
              {/* コントロールバー（配分前提切替） */}
              <div className="row space-between mb-8" style={{ flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: '4px',
                    width: '186px',
                    flexShrink: 0,
                  }}
                >
                  {PRIOR_LABELS.map((p) => {
                    const isActive = prior === p.mode;
                    return (
                      <button
                        key={p.mode}
                        className="btn-sm"
                        style={{
                          width: '100%',
                          padding: '5px 2px',
                          fontSize: '0.74rem',
                          background: isActive
                            ? 'linear-gradient(180deg, #d97706, #b45309)'
                            : '#1e293b',
                          borderColor: isActive ? '#f59e0b' : '#334155',
                          color: isActive ? '#fff' : '#cbd5e1',
                        }}
                        onClick={() => handleChangePrior(p.mode)}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                <span className="muted" style={{ fontSize: '0.68rem', whiteSpace: 'nowrap' }}>
                  ※設定分析に反映（全員同期）
                </span>
              </div>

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

              {/* ⚡ ライブ速報バー（1行ティッカー：タップで直近15件履歴モーダル） */}
              <button
                type="button"
                onClick={() => {
                  vibrateTap();
                  setShowEventsModal(true);
                }}
                style={{
                  width: '100%',
                  minHeight: '32px',
                  padding: '5px 9px',
                  marginBottom: '6px',
                  borderRadius: '8px',
                  background: liveEvents.length > 0 ? 'rgba(14, 165, 233, 0.12)' : '#0b1120',
                  border: liveEvents.length > 0 ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  textAlign: 'left',
                  fontSize: '0.72rem',
                }}
              >
                <div
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    color: liveEvents.length > 0 ? '#e0f2fe' : '#94a3b8',
                    flex: 1,
                    minWidth: 0,
                  }}
                >
                  {liveEvents.length > 0 ? (
                    <>
                      <span style={{ color: '#fbbf24', fontWeight: 800, marginRight: '5px' }}>⚡</span>
                      <span style={{ color: '#38bdf8', fontWeight: 700, marginRight: '5px', fontVariantNumeric: 'tabular-nums' }}>
                        {liveEvents[0].time}
                      </span>
                      <strong style={{ marginRight: '4px' }}>{liveEvents[0].name}</strong>
                      {liveEvents[0].text}
                    </>
                  ) : (
                    '⚡ ライブ速報：ボーナスや確定演出・休憩の動きがここに表示されます'
                  )}
                </div>
                <span style={{ fontSize: '0.64rem', color: '#38bdf8', fontWeight: 700, flexShrink: 0, whiteSpace: 'nowrap' }}>
                  {liveEvents.length > 0 ? `履歴(${liveEvents.length}) ▶` : '履歴 ▶'}
                </span>
              </button>

              {/* 上部：参加者の稼働LIVEバー（タップで以前の参加者稼働詳細カードを開く）＋ 全員一覧 */}
              <div className="row space-between" style={{ gap: '6px', marginBottom: '6px', alignItems: 'stretch' }}>
                <div
                  style={{
                    display: 'flex',
                    gap: '6px',
                    overflowX: 'auto',
                    flex: 1,
                    padding: '2px 0',
                    WebkitOverflowScrolling: 'touch',
                  }}
                >
                  {allMembersOrdered.map((m) => {
                    const isSelfCard = m.uid === uid;
                    const spec = findSpecForMachine(m.machine);
                    const gm = findGuideByName(m.machine);
                    const mIsAT = spec
                      ? spec.type === 'AT'
                      : gm
                        ? gm.category === 'smart_at' || gm.category === 'medal_at'
                        : false;
                    const isHidden = !isSelfCard && Boolean(m.hideStats);
                    const badge = isHidden ? '' : formatConfirmBadge(m.confirmMin);
                    const isSelected = selectedUid === m.uid;

                    return (
                      <button
                        key={m.uid}
                        type="button"
                        onClick={() => {
                          vibrateTap();
                          setSelectedUid(isSelected ? null : m.uid);
                        }}
                        style={{
                          flex: '0 0 auto',
                          minHeight: 'auto',
                          padding: '5px 9px',
                          borderRadius: '8px',
                          textAlign: 'left',
                          background: isSelected
                            ? 'rgba(56,189,248,0.22)'
                            : isSelfCard
                              ? 'rgba(16,185,129,0.12)'
                              : '#0f172a',
                          border: isSelected
                            ? '1px solid #38bdf8'
                            : isSelfCard
                              ? '1px solid rgba(16,185,129,0.65)'
                              : '1px solid #334155',
                          opacity: m.status === 'done' ? 0.6 : 1,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.72rem', fontWeight: 700, color: '#f8fafc' }}>
                          {isSelfCard && (
                            <span
                              style={{
                                fontSize: '0.58rem',
                                padding: '0px 4px',
                                borderRadius: '3px',
                                background: '#10b981',
                                color: '#052e16',
                                fontWeight: 800,
                              }}
                            >
                              自分
                            </span>
                          )}
                          <span>
                            {m.status === 'break' ? '☕' : m.status === 'done' ? '🏁' : '🟢'} {m.name}
                          </span>
                          {badge && (
                            <span
                              style={{
                                fontSize: '0.6rem',
                                padding: '0px 4px',
                                borderRadius: '3px',
                                background: m.confirmMin >= 6 ? '#10b981' : '#d97706',
                                color: '#fff',
                              }}
                            >
                              {badge}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#cbd5e1', marginTop: '2px', whiteSpace: 'nowrap' }}>
                          {isHidden ? (
                            <span style={{ color: '#94a3b8' }}>🙈 数値ひかえめ</span>
                          ) : mIsAT ? (
                            <>
                              <span>{m.games}G</span>
                              <span style={{ marginLeft: '5px', color: '#fb7185', fontWeight: 700 }}>
                                初{m.big}
                              </span>
                            </>
                          ) : (
                            <>
                              <span>{m.games}G</span>
                              <span style={{ marginLeft: '5px', color: '#fb7185', fontWeight: 700 }}>
                                B{m.big}
                              </span>
                              <span style={{ marginLeft: '4px', color: '#60a5fa', fontWeight: 700 }}>
                                R{m.reg}
                              </span>
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {allMembersOrdered.length > 0 && (
                  <button
                    type="button"
                    className="btn-sm"
                    style={{
                      flexShrink: 0,
                      padding: '4px 8px',
                      fontSize: '0.7rem',
                      whiteSpace: 'nowrap',
                      background: showMemberTable ? '#7c3aed' : '#1e293b',
                      borderColor: showMemberTable ? '#a855f7' : undefined,
                    }}
                    onClick={() => {
                      vibrateTap();
                      setShowMemberTable((v) => !v);
                    }}
                  >
                    {showMemberTable ? '一覧 ▲' : '全員一覧 ▼'}
                  </button>
                )}
              </div>

              {/* オンデマンド展開：全員の比較一覧表（自分を最上段に表示） */}
              {showMemberTable && allMembersOrdered.length > 0 && (
                <div className="card" style={{ padding: '8px', overflowX: 'auto', borderColor: '#7c3aed' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border)', color: '#94a3b8', textAlign: 'left' }}>
                        <th style={{ padding: '6px 4px' }}>メンバー / 台</th>
                        <th style={{ padding: '6px 4px' }}>G数 / B・R</th>
                        <th style={{ padding: '6px 4px', textAlign: 'right' }}>期待割</th>
                        <th style={{ padding: '6px 4px', textAlign: 'center' }}>判定</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allMembersOrdered.map((m) => {
                        const isSelfRow = m.uid === uid;
                        const spec = findSpecForMachine(m.machine);
                        const gm = findGuideByName(m.machine);
                        const mIsAT = spec
                          ? spec.type === 'AT'
                          : gm
                            ? gm.category === 'smart_at' || gm.category === 'medal_at'
                            : false;
                        const isHidden = !isSelfRow && Boolean(m.hideStats);
                        const allowed = spec ? getAllowedSettings(spec.settings, m.confirmMin) : undefined;
                        const res =
                          isHidden || !spec
                            ? null
                            : estimateSettings(spec, m.games, m.big, m.reg, {
                                prior,
                                allowedSettings: allowed,
                              });
                        const badge = isHidden ? '' : formatConfirmBadge(m.confirmMin);
                        const stInfo = getStatusInfo(m.status);
                        const sig = res ? getQuantSignal(res.expectedPayout, res.lowSettingProb, m.games) : null;
                        const isSelected = selectedUid === m.uid;

                        return (
                          <tr
                            key={m.uid}
                            onClick={() => {
                              vibrateTap();
                              setSelectedUid(isSelected ? null : m.uid);
                            }}
                            style={{
                              borderBottom: '1px solid #1e293b',
                              background: isSelected
                                ? 'rgba(56,189,248,0.16)'
                                : isSelfRow
                                  ? 'rgba(16,185,129,0.1)'
                                  : 'transparent',
                              opacity: m.status === 'done' ? 0.6 : 1,
                              cursor: 'pointer',
                            }}
                          >
                            <td style={{ padding: '8px 4px' }}>
                              <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                                {isSelfRow && (
                                  <span
                                    style={{
                                      fontSize: '0.6rem',
                                      padding: '0px 4px',
                                      borderRadius: '3px',
                                      background: '#10b981',
                                      color: '#052e16',
                                      fontWeight: 800,
                                    }}
                                  >
                                    自分
                                  </span>
                                )}
                                <span>{m.name}</span>
                                <span
                                  className="status-badge"
                                  style={{ color: stInfo.color, background: stInfo.bg }}
                                >
                                  {stInfo.label}
                                </span>
                                {m.store && <span className="store-badge">{m.store}</span>}
                                {badge && (
                                  <span
                                    style={{
                                      fontSize: '0.62rem',
                                      padding: '1px 4px',
                                      borderRadius: '4px',
                                      background: m.confirmMin >= 6 ? '#10b981' : '#d97706',
                                      color: '#fff',
                                    }}
                                  >
                                    {badge}
                                  </span>
                                )}
                              </div>
                              <div
                                className="muted"
                                style={{
                                  fontSize: '0.66rem',
                                  maxWidth: '150px',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {m.machine} {m.unitNo ? `#${m.unitNo}` : ''}
                                {m.status === 'break' && m.breakStart
                                  ? ` (戻${calcReturnHHMM(m.breakStart, m.breakMins)})`
                                  : ''}
                              </div>
                              {m.note && (
                                <div
                                  style={{
                                    fontSize: '0.64rem',
                                    color: '#cbd5e1',
                                    maxWidth: '150px',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  📝 {m.note}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: '8px 4px', whiteSpace: 'nowrap' }}>
                              {m.hideStats ? (
                                <span className="muted" style={{ fontSize: '0.7rem' }}>非公開</span>
                              ) : (
                                <>
                                  <div>{m.games}G</div>
                                  <div style={{ fontSize: '0.7rem' }}>
                                    {mIsAT ? (
                                      <span style={{ color: '#fb7185' }}>初{m.big}</span>
                                    ) : (
                                      <>
                                        <span style={{ color: '#fb7185' }}>B{m.big}</span>{' '}
                                        <span style={{ color: '#60a5fa' }}>R{m.reg}</span>
                                      </>
                                    )}
                                  </div>
                                </>
                              )}
                            </td>
                            <td
                              style={{
                                padding: '8px 4px',
                                textAlign: 'right',
                                fontWeight: 700,
                                color: res && res.expectedPayout >= 100 ? '#34d399' : '#f87171',
                              }}
                            >
                              {res ? `${res.expectedPayout.toFixed(1)}%` : '---'}
                            </td>
                            <td style={{ padding: '8px 4px', textAlign: 'center' }}>
                              {sig ? (
                                <span
                                  style={{
                                    fontSize: '0.65rem',
                                    padding: '2px 6px',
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
              )}

              {/* タップした参加者の稼働詳細カード（以前の仕様） */}
              {selectedMember &&
                renderDetailCard(selectedMember, selectedMember.uid === uid, () => setSelectedUid(null))}

              {/* 同一機種の島合算バー */}
              {islandSummaries.map((isl) => (
                <div key={isl.machine} className="island-bar row space-between">
                  <div>
                    <strong style={{ color: '#38bdf8' }}>🏝 {isl.machine}</strong> ({isl.count}台合算)
                  </div>
                  <div style={{ whiteSpace: 'nowrap' }}>
                    計{isl.totalGames}G / <strong style={{ color: '#34d399' }}>{isl.probText}</strong>
                    {isl.avgPayout !== null && (
                      <span>
                        {' '}
                        / 平均{' '}
                        <strong style={{ color: isl.avgPayout >= 100 ? '#34d399' : '#f87171' }}>
                          {isl.avgPayout.toFixed(1)}%
                        </strong>
                      </span>
                    )}
                  </div>
                </div>
              ))}

              {/* メイン画面：自分の稼働状況＆各機能ハブ */}
              <div className="card mine">
                {/* 稼働店舗名・状態 */}
                <div className="row mb-8">
                  <div style={{ flex: 1.3 }}>
                    <label className="label">稼働店舗</label>
                    <input
                      type="text"
                      placeholder="例：新開地店"
                      value={store}
                      onFocus={() => {
                        focusedStatRef.current = 'store';
                      }}
                      onChange={(e) => setStore(e.target.value)}
                      onBlur={() => {
                        if (focusedStatRef.current === 'store') focusedStatRef.current = null;
                        syncMyStatus();
                      }}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label className="label">状態</label>
                    <select
                      value={status}
                      onChange={(e) => {
                        const prevSt = status;
                        const nextSt = e.target.value as PlayStatus;
                        setStatus(nextSt);
                        const nextBreakStart =
                          nextSt === 'break' ? breakStart || getNowHHMM() : '';
                        setBreakStart(nextBreakStart);
                        syncMyStatus({ status: nextSt, breakStart: nextBreakStart });
                        if (nextSt === 'break' && prevSt !== 'break') {
                          const ret = calcReturnHHMM(nextBreakStart, breakMins);
                          recordLiveEvent('break', `休憩入り（戻り予定 ${ret}）`);
                        } else if (nextSt === 'playing' && prevSt === 'break') {
                          recordLiveEvent('resume', `稼働再開（${machine}）`);
                        }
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

                {/* 稼働機種名（機種選択モーダル）＋ 台番 */}
                <div className="row mb-8" style={{ alignItems: 'flex-end' }}>
                  <div style={{ flex: 2.2, minWidth: 0 }}>
                    <label className="label">稼働機種名</label>
                    <div className="row" style={{ gap: '5px' }}>
                      <button
                        type="button"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          flex: 1,
                          minWidth: 0,
                          minHeight: '42px',
                          textAlign: 'left',
                          overflow: 'hidden',
                        }}
                        onClick={() => {
                          vibrateTap();
                          setPickerTarget('main');
                        }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                          {machine}
                        </span>
                        <span style={{ fontSize: '0.72rem', color: '#38bdf8', flexShrink: 0, marginLeft: 'auto', whiteSpace: 'nowrap' }}>機種選択 ▼</span>
                      </button>
                      {currentGuide && (
                        <button
                          type="button"
                          className="btn-sm"
                          title="この機種の早見表を見る"
                          style={{ minHeight: '42px', minWidth: '38px', padding: '4px 6px' }}
                          onClick={() => {
                            vibrateTap();
                            setInspectMachine(currentGuide);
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
                      inputMode="numeric"
                      pattern="[0-9]*"
                      placeholder={unitNo || '811'}
                      value={unitNoInput}
                      onFocus={() => {
                        focusedStatRef.current = 'unitNo';
                        setUnitNoInput('');
                      }}
                      onChange={(e) => setUnitNoInput(e.target.value.replace(/[^0-9]/g, ''))}
                      onBlur={() => {
                        if (focusedStatRef.current === 'unitNo') focusedStatRef.current = null;
                        const nextUnit = unitNoInput.trim() === '' ? unitNo : unitNoInput.trim();
                        setUnitNo(nextUnit);
                        setUnitNoInput(nextUnit);
                        syncMyStatus({ unitNo: nextUnit });
                      }}
                    />
                  </div>
                </div>

                {/* 現在の状況欄（総回転数・ボーナス数：省力化直接入力） */}
                <div
                  className="mb-8"
                  style={{
                    background: '#0b1120',
                    padding: '9px 10px',
                    borderRadius: '10px',
                    border: '1px solid #1e293b',
                  }}
                >
                  <div className="row space-between mb-8">
                    <span className="label" style={{ margin: 0 }}>現在の状況（仲間カードへ共有）</span>
                    <button
                      type="button"
                      className="btn-sm"
                      style={{
                        minHeight: '26px',
                        padding: '2px 8px',
                        fontSize: '0.7rem',
                        background: 'linear-gradient(180deg, #0ea5e9, #0284c7)',
                      }}
                      onClick={() => {
                        vibrateTap();
                        commitStatsInputs();
                        triggerToast('✅ 現在の状況を同期しました');
                      }}
                    >
                      同期
                    </button>
                  </div>

                  <div className="row mb-8" style={{ gap: '6px' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <label className="label" style={{ color: gamesHighlight ? '#fbbf24' : undefined }}>
                        {isAT ? '通常G数' : '総回転数'}
                        {gamesHighlight ? ' (更新)' : ''}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        placeholder={String(games)}
                        value={gamesInput}
                        style={{
                          borderColor: gamesHighlight ? '#f59e0b' : undefined,
                          boxShadow: gamesHighlight ? '0 0 0 2px rgba(245, 158, 11, 0.35)' : undefined,
                          transition: 'border-color 0.2s, box-shadow 0.2s',
                        }}
                        onFocus={() => {
                          focusedStatRef.current = 'games';
                          setGamesHighlight(false);
                          setGamesInput('');
                        }}
                        onChange={(e) => setGamesInput(e.target.value.replace(/[^0-9]/g, ''))}
                        onBlur={() => {
                          if (focusedStatRef.current === 'games') focusedStatRef.current = null;
                          commitStatsInputs('games');
                        }}
                      />
                    </div>
                    <div style={{ flex: 1.15, minWidth: 0 }}>
                      <label className="label">{isAT ? currentSpec?.hitLabel || '初当り' : 'BIG'}</label>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          placeholder={String(big)}
                          value={bigInput}
                          style={{ flex: 1, minWidth: 0 }}
                          onFocus={() => {
                            focusedStatRef.current = 'big';
                            setBigInput('');
                          }}
                          onChange={(e) => setBigInput(e.target.value.replace(/[^0-9]/g, ''))}
                          onBlur={() => {
                            if (focusedStatRef.current === 'big') focusedStatRef.current = null;
                            commitStatsInputs('big');
                          }}
                        />
                        <button
                          type="button"
                          className="btn-sm"
                          title={`${isAT ? currentSpec?.hitLabel || '初当り' : 'BIG'}を+1して即時同期`}
                          style={{
                            minWidth: '34px',
                            padding: '0 6px',
                            fontSize: '0.76rem',
                            fontWeight: 800,
                            background: 'linear-gradient(180deg, #e11d48, #be123c)',
                            flexShrink: 0,
                          }}
                          onClick={() => handleQuickBonusAdd('big')}
                        >
                          +1
                        </button>
                      </div>
                    </div>
                    {!isAT && (
                      <div style={{ flex: 1.15, minWidth: 0 }}>
                        <label className="label">REG</label>
                        <div style={{ display: 'flex', gap: '4px' }}>
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            placeholder={String(reg)}
                            value={regInput}
                            style={{ flex: 1, minWidth: 0 }}
                            onFocus={() => {
                              focusedStatRef.current = 'reg';
                              setRegInput('');
                            }}
                            onChange={(e) => setRegInput(e.target.value.replace(/[^0-9]/g, ''))}
                            onBlur={() => {
                              if (focusedStatRef.current === 'reg') focusedStatRef.current = null;
                              commitStatsInputs('reg');
                            }}
                          />
                          <button
                            type="button"
                            className="btn-sm"
                            title="REGを+1して即時同期"
                            style={{
                              minWidth: '34px',
                              padding: '0 6px',
                              fontSize: '0.76rem',
                              fontWeight: 800,
                              background: 'linear-gradient(180deg, #0284c7, #0369a1)',
                              flexShrink: 0,
                            }}
                            onClick={() => handleQuickBonusAdd('reg')}
                          >
                            +1
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* リアルタイム簡易判定バー */}
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '6px',
                      fontSize: '0.74rem',
                      paddingTop: '6px',
                      borderTop: '1px solid #1e293b',
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                      <span>
                        合算 <strong style={{ color: '#34d399' }}>{myProbText}</strong>
                      </span>
                      {myEstimate && (
                        <>
                          <span>
                            期待割{' '}
                            <strong style={{ color: myEstimate.expectedPayout >= 100 ? '#34d399' : '#f87171' }}>
                              {myEstimate.expectedPayout.toFixed(1)}%
                            </strong>
                          </span>
                          <span style={{ color: '#fbbf24' }}>
                            4+ {myEstimate.setting4PlusProb.toFixed(0)}%
                          </span>
                        </>
                      )}
                    </div>
                    {mySignal ? (
                      <span
                        style={{
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          padding: '1px 7px',
                          borderRadius: '999px',
                          color: mySignal.color,
                          background: mySignal.bg,
                        }}
                      >
                        {mySignal.label}
                      </span>
                    ) : !currentSpec ? (
                      <span className="muted" style={{ fontSize: '0.66rem' }}>確率表未登録</span>
                    ) : null}
                  </div>
                </div>

                {/* ひとことメモ欄 */}
                <div className="mb-8">
                  <label className="label">ひとことメモ（仲間カードへ共有）</label>
                  <input
                    type="text"
                    placeholder="例：直撃1回、高設定示唆強×2、ぶどう良好"
                    value={note}
                    onFocus={() => {
                      focusedStatRef.current = 'note';
                    }}
                    onChange={(e) => setNote(e.target.value)}
                    onBlur={() => {
                      if (focusedStatRef.current === 'note') focusedStatRef.current = null;
                      syncMyStatus();
                    }}
                  />
                </div>

                {/* 確定・公開切替 */}
                <div className="row space-between mb-8" style={{ flexWrap: 'wrap', gap: '6px' }}>
                  <div className="row" style={{ gap: '6px' }}>
                    <select
                      value={confirmMin}
                      style={{ minHeight: '36px', padding: '4px 8px', fontSize: '0.78rem', width: 'auto' }}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setConfirmMin(val);
                        syncMyStatus({ confirmMin: val });
                        if (val >= 2 && !hideStats) {
                          const badge = formatConfirmBadge(val);
                          if (badge) recordLiveEvent('confirm', `${machine}で${badge}`);
                        }
                      }}
                    >
                      <option value={0}>確定なし</option>
                      <option value={2}>設定2以上</option>
                      <option value={4}>設定4以上</option>
                      <option value={5}>設定5以上</option>
                      <option value={6}>設定6濃厚</option>
                    </select>

                    <button
                      type="button"
                      className="btn-sm"
                      style={{
                        minHeight: '36px',
                        padding: '4px 8px',
                        fontSize: '0.74rem',
                        background: hideStats ? '#475569' : '#1e293b',
                        borderColor: hideStats ? '#94a3b8' : undefined,
                        whiteSpace: 'nowrap',
                      }}
                      onClick={() => {
                        vibrateTap();
                        const next = !hideStats;
                        setHideStats(next);
                        syncMyStatus({ hideStats: next });
                      }}
                    >
                      {hideStats ? '🙈 数値ひかえめ' : '👁 数値公開中'}
                    </button>
                  </div>

                  <button
                    className="btn-sm"
                    style={{ minHeight: '36px', background: '#7f1d1d', whiteSpace: 'nowrap' }}
                    onClick={handleRelocateReset}
                  >
                    台移動リセット
                  </button>
                </div>

                {/* 共有アクションバー（2ボタン） */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, 1fr)',
                    gap: '6px',
                    paddingTop: '8px',
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  <button
                    type="button"
                    className="btn-sm"
                    style={{
                      minHeight: '38px',
                      background: '#1e293b',
                      borderColor: 'rgba(16, 185, 129, 0.5)',
                    }}
                    onClick={() => {
                      vibrateTap();
                      setVacStore(store || roomDefaultStore);
                      setShowVacantModal(true);
                    }}
                  >
                    🎯 空き台(良台)登録
                  </button>
                  <button
                    type="button"
                    className="btn-sm"
                    style={{
                      minHeight: '38px',
                      background: 'linear-gradient(180deg, #10b981, #059669)',
                    }}
                    onClick={handleShareMyBattleCard}
                  >
                    💬 戦況をチャットへ共有
                  </button>
                </div>
              </div>

              {isRoomCreator && (
                <button
                  className="btn-sm"
                  style={{ width: '100%', marginTop: '4px', background: '#1e293b' }}
                  onClick={handleCopySummary}
                >
                  {summaryCopied ? '✅ 本日のまとめをコピーしました' : '📋 本日の稼働まとめをコピー（開設者限定）'}
                </button>
              )}
            </>
          ) : activeTab === 'support' ? (
            <SupportTab
              totalInvestYen={totalInvestYen}
              onChangeTotalInvest={handleChangeTotalInvest}
              store={store || roomDefaultStore}
              machine={machine}
              unitNo={unitNo}
              currentGames={liveG}
              currentBig={liveB}
              currentReg={liveR}
              isAT={isAT}
              probText={myProbText}
              expectedPayout={myEstimate ? myEstimate.expectedPayout : null}
              signalLabel={mySignal ? mySignal.label : null}
              signalColor={mySignal ? mySignal.color : null}
              playStatus={status}
              breakStart={breakStart}
              breakMins={breakMins}
              onVibrate={vibrateTap}
              onToast={triggerToast}
              onOpenMyAnalysis={() => {
                commitStatsInputs();
                setShowMyAnalysis(true);
              }}
            />
          ) : (
            /* 以前のチャットタブ（写真共有＋戦況カード＋スタンプ＋個別DM） */
            <div
              className="chat-box"
              style={{
                height: 'auto',
                maxHeight: 'none',
                minHeight: 'calc(100dvh - 190px)',
                overflow: 'visible',
                paddingBottom: '88px',
              }}
            >
              <div className="chat-header row space-between">
                <span>💬 ライブチャット ({joinedRoom})</span>
                {chatTargetUid !== 'ALL' && (
                  <span style={{ fontSize: '0.72rem', color: '#c084fc' }}>🔒 個別送信モード</span>
                )}
              </div>
              <div
                className="chat-list"
                style={{
                  height: 'auto',
                  maxHeight: 'none',
                  overflowY: 'visible',
                  paddingBottom: '16px',
                }}
              >
                {visibleMessages.length === 0 ? (
                  <div className="muted" style={{ textAlign: 'center', marginTop: '24px' }}>
                    下の 📷（写真）や 😀（スタンプ）から送るか、コメントを入力してください
                  </div>
                ) : (
                  visibleMessages.map((msg) => {
                    const isMine = msg.uid === uid;
                    const isPrivate = Boolean(msg.toUid);
                    const card = msg.battleCard;
                    const vCard = msg.vacantCard;
                    const cardGuide = card
                      ? findGuideByName(card.machine)
                      : vCard
                        ? findGuideByName(vCard.machine)
                        : undefined;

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

                        {vCard ? (
                          <div
                            style={{
                              maxWidth: '90%',
                              background: '#0f172a',
                              border: vCard.claimedBy
                                ? '1px solid #475569'
                                : '1px solid rgba(16, 185, 129, 0.75)',
                              borderRadius: '12px',
                              padding: '10px 12px',
                              textAlign: 'left',
                              opacity: vCard.claimedBy ? 0.72 : 1,
                            }}
                          >
                            <div className="row space-between" style={{ gap: '6px', marginBottom: '4px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                                <span
                                  style={{
                                    fontSize: '0.66rem',
                                    fontWeight: 800,
                                    padding: '1px 6px',
                                    borderRadius: '4px',
                                    background: vCard.claimedBy ? '#334155' : 'rgba(16,185,129,0.2)',
                                    color: vCard.claimedBy ? '#cbd5e1' : '#34d399',
                                  }}
                                >
                                  {vCard.claimedBy ? `✅ 確保済 (${vCard.claimedBy})` : '🎯 空き台情報'}
                                </span>
                                {vCard.store && <span className="store-badge">{vCard.store}</span>}
                                <strong style={{ fontSize: '0.88rem', color: '#f8fafc' }}>#{vCard.unitNo}</strong>
                              </div>
                              {cardGuide && (
                                <button
                                  type="button"
                                  className="btn-sm"
                                  style={{ minHeight: '22px', padding: '1px 5px', fontSize: '0.68rem', flexShrink: 0 }}
                                  onClick={() => {
                                    vibrateTap();
                                    setInspectMachine(cardGuide);
                                  }}
                                >
                                  📖
                                </button>
                              )}
                            </div>

                            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#cbd5e1', marginBottom: '6px' }}>
                              {vCard.machine}
                            </div>

                            <div
                              style={{
                                fontSize: '1.08rem',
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
                              <span>{vCard.games}G</span>
                              {vCard.isAT ? (
                                <span style={{ color: '#fb7185' }}>
                                  {vCard.hitLabel || '初当り'} {vCard.big}
                                </span>
                              ) : (
                                <span>
                                  <span style={{ color: '#fb7185' }}>B{vCard.big}</span>{' '}
                                  <span style={{ color: '#60a5fa' }}>R{vCard.reg}</span>
                                </span>
                              )}
                              <span style={{ color: '#34d399' }}>{vCard.probText}</span>
                            </div>

                            {vCard.expectedPayout !== null && (
                              <div
                                style={{
                                  display: 'flex',
                                  gap: '10px',
                                  fontSize: '0.72rem',
                                  color: '#cbd5e1',
                                  background: '#0b1120',
                                  padding: '5px 8px',
                                  borderRadius: '6px',
                                  marginBottom: '6px',
                                }}
                              >
                                <span>
                                  期待割:{' '}
                                  <strong style={{ color: vCard.expectedPayout >= 100 ? '#34d399' : '#f87171' }}>
                                    {vCard.expectedPayout.toFixed(1)}%
                                  </strong>
                                </span>
                                <span>
                                  4以上:{' '}
                                  <strong style={{ color: '#fbbf24' }}>
                                    {vCard.setting4PlusProb !== null ? `${vCard.setting4PlusProb.toFixed(0)}%` : '---'}
                                  </strong>
                                </span>
                              </div>
                            )}

                            {vCard.memo && (
                              <div style={{ fontSize: '0.74rem', color: '#e2e8f0', marginBottom: '8px' }}>
                                📝 {vCard.memo}
                              </div>
                            )}

                            <button
                              type="button"
                              className="btn-sm"
                              style={{
                                width: '100%',
                                minHeight: '34px',
                                background: vCard.claimedBy
                                  ? '#334155'
                                  : 'linear-gradient(180deg, #10b981, #059669)',
                              }}
                              onClick={() => handleToggleVacantClaim(msg)}
                            >
                              {vCard.claimedBy ? '空きに戻す' : '✅ 確保済にする'}
                            </button>
                          </div>
                        ) : card ? (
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

                            <div
                              style={{
                                fontSize: '1.08rem',
                                fontWeight: 800,
                                fontVariantNumeric: 'tabular-nums',
                                color: '#f8fafc',
                                marginBottom: '8px',
                                lineHeight: 1.35,
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'baseline',
                                gap: '8px',
                              }}
                            >
                              <span>{card.games}G</span>
                              {card.isAT ? (
                                <span style={{ color: '#fb7185' }}>
                                  {card.hitLabel || '初当り'} {card.big}
                                </span>
                              ) : (
                                <span>
                                  <span style={{ color: '#fb7185' }}>B{card.big}</span>{' '}
                                  <span style={{ color: '#60a5fa' }}>R{card.reg}</span>
                                </span>
                              )}
                              <span style={{ color: '#34d399' }}>{card.probText}</span>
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
                        {/* 投稿タイプ別 1タップリアクション（戦況カード・写真・確定スタンプのみ表示） */}
                        {(card || msg.imageData || msg.isConfirm) && (
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: '4px',
                              marginTop: '4px',
                              justifyContent: isMine ? 'flex-end' : 'flex-start',
                            }}
                          >
                            {(card
                              ? CARD_REACTIONS
                              : msg.imageData
                                ? MSG_REACTIONS
                                : CONFIRM_REACTIONS
                            ).map((r) => {
                              const voters = msg.reactions?.[r.key] || {};
                              const count = Object.values(voters).filter(Boolean).length;
                              const active = Boolean(voters[uid]);
                              return (
                                <button
                                  key={r.key}
                                  type="button"
                                  onClick={() => handleToggleReaction(msg, r.key, Boolean(card))}
                                  style={{
                                    minHeight: '24px',
                                    padding: '2px 7px',
                                    fontSize: '0.68rem',
                                    borderRadius: '999px',
                                    background: active ? 'rgba(56,189,248,0.22)' : 'rgba(15,23,42,0.85)',
                                    border: active ? '1px solid #38bdf8' : '1px solid #334155',
                                    color: active ? '#e0f2fe' : '#94a3b8',
                                  }}
                                >
                                  {r.label}
                                  {count > 0 && (
                                    <span style={{ marginLeft: '3px', fontWeight: 800, color: '#f8fafc' }}>
                                      {count}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <div className="msg-time">{formatTime(msg.createdAt)}</div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {/* 画面下部固定のチャット入力エリア */}
              <div
                style={{
                  position: 'fixed',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  maxWidth: '560px',
                  margin: '0 auto',
                  zIndex: 40,
                  background: '#0f172a',
                  borderTop: '1px solid var(--border)',
                  padding: '8px 10px calc(8px + env(safe-area-inset-bottom))',
                  boxShadow: '0 -4px 16px rgba(0, 0, 0, 0.45)',
                }}
              >
              {showStamps && (
                <div className="stamp-drawer">
                  <div className="muted" style={{ fontSize: '0.68rem' }}>確定報告（ベイズ連動）</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '5px' }}>
                    {CONFIRM_STAMPS.map((cs) => (
                      <button
                        key={cs.label}
                        className="stamp-btn"
                        style={{ borderColor: '#f59e0b', color: '#fde68a' }}
                        onClick={() => handleConfirmStamp(cs.label, cs.minSetting)}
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

              {showPhotoMenu && (
                <div className="stamp-drawer">
                  <div className="muted" style={{ fontSize: '0.68rem' }}>
                    写真を送信（自動で縮小・圧縮されます）
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn-sm"
                      style={{
                        minHeight: '44px',
                        fontSize: '0.82rem',
                        background: 'linear-gradient(180deg, #0ea5e9, #0284c7)',
                      }}
                      onClick={() => {
                        vibrateTap();
                        setShowPhotoMenu(false);
                        cameraInputRef.current?.click();
                      }}
                    >
                      📷 カメラで撮影
                    </button>
                    <button
                      type="button"
                      className="btn-sm"
                      style={{
                        minHeight: '44px',
                        fontSize: '0.82rem',
                        background: '#1e293b',
                      }}
                      onClick={() => {
                        vibrateTap();
                        setShowPhotoMenu(false);
                        libraryInputRef.current?.click();
                      }}
                    >
                      🖼️ ライブラリから選択
                    </button>
                  </div>
                </div>
              )}

              {/* 隠しの写真選択インプット（カメラ撮影 / ライブラリ選択） */}
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={handleSelectPhoto}
              />
              <input
                ref={libraryInputRef}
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
                  title="写真を送る（カメラ撮影／ライブラリ選択）"
                  style={{
                    minWidth: '38px',
                    minHeight: '44px',
                    fontSize: '1.05rem',
                    padding: '4px',
                    background: showPhotoMenu ? '#0284c7' : undefined,
                  }}
                  onClick={() => {
                    vibrateTap();
                    setShowStamps(false);
                    setShowPhotoMenu((v) => !v);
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
                    setShowPhotoMenu(false);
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
                  placeholder={chatTargetUid === 'ALL' ? '全員へ...' : '個別...'}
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
            </div>
          )}
        </>
      )}
    </div>
  );
}
