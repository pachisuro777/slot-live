export type SupportToolId =
  | 'balance'
  | 'ceiling'
  | 'realBase'
  | 'evHourly'
  | 'gapCalc'
  | 'counter'
  | 'grape'
  | 'smartAt'
  | 'history'
  | 'hitLog'
  | 'slotMemo'
  | 'checklist'
  | 'time';

export type SupportCategoryId = 'calc' | 'record' | 'finish';

export interface SupportToolMeta {
  id: SupportToolId;
  category: SupportCategoryId;
  icon: string;
  label: string;
  shortDesc: string;
  color: string;
}

export interface CounterSlot {
  id: string;
  label: string;
  count: number;
}

export interface UnitHistoryEntry {
  id: string;
  time: string;
  machine: string;
  unitNo: string;
  investYen: number;
  recoverYen: number;
  memo?: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface BaseSample {
  id: string;
  time: string;
  endG: number;
  deltaG: number;
}

export interface HitLogEntry {
  id: string;
  time: string;
  games: number;
  kind: 'BIG' | 'REG' | 'AT' | 'CZ';
  memo?: string;
}

export interface PersonalMemoLog {
  id: string;
  time: string;
  text: string;
}

export const RATE_OPTIONS = [
  { label: '等価 (5.0枚)', yenPerMedal: 20, lendPer1k: 50 },
  { label: '5.2枚', yenPerMedal: 100 / 5.2, lendPer1k: 46 },
  { label: '5.6枚', yenPerMedal: 100 / 5.6, lendPer1k: 46 },
  { label: '6.0枚', yenPerMedal: 100 / 6.0, lendPer1k: 46 },
] as const;

export const EXCHANGE_UNIT_OPTIONS = [1000, 500, 200] as const;

export const SUPPORT_CATEGORIES: { id: SupportCategoryId; label: string }[] = [
  { id: 'calc', label: '収支・計算' },
  { id: 'record', label: 'カウント・記録' },
  { id: 'finish', label: '終了・設定' },
];

export const SUPPORT_TOOLS: SupportToolMeta[] = [
  {
    id: 'balance',
    category: 'calc',
    icon: '💴',
    label: '収支＆端数メダル',
    shortDesc: '交換率・換金単位・軍資金',
    color: '#34d399',
  },
  {
    id: 'ceiling',
    category: 'calc',
    icon: '🎯',
    label: '天井投資＆閉店欠損',
    shortDesc: '必要投資・到達後残り時間',
    color: '#fbbf24',
  },
  {
    id: 'realBase',
    category: 'calc',
    icon: '📏',
    label: '実測ベースメモ',
    shortDesc: '1k回転数平均→天井へ反映',
    color: '#38bdf8',
  },
  {
    id: 'evHourly',
    category: 'calc',
    icon: '⏱',
    label: '期待値・時給チェック',
    shortDesc: '時給換算・閉店消化可否',
    color: '#f59e0b',
  },
  {
    id: 'gapCalc',
    category: 'calc',
    icon: '⚖️',
    label: '持ち玉vs現金ギャップ',
    shortDesc: '非等価ホールの損失目安',
    color: '#f472b6',
  },
  {
    id: 'counter',
    category: 'record',
    icon: '🔢',
    label: '汎用カウンター',
    shortDesc: '3枠小役・示唆カウント',
    color: '#38bdf8',
  },
  {
    id: 'grape',
    category: 'record',
    icon: '🍇',
    label: 'ぶどう逆算設定',
    shortDesc: 'Aタイプ払出枚数調整',
    color: '#a78bfa',
  },
  {
    id: 'smartAt',
    category: 'record',
    icon: '⚡',
    label: 'AT間＆スルー記録',
    shortDesc: 'スルー回数・有利区間差枚',
    color: '#fb7185',
  },
  {
    id: 'hitLog',
    category: 'record',
    icon: '🎰',
    label: '初当り履歴ミニログ',
    shortDesc: '当選G数・平均＆最大ハマり',
    color: '#2dd4bf',
  },
  {
    id: 'history',
    category: 'record',
    icon: '📑',
    label: '台移動ミニ履歴',
    shortDesc: '複数台の収支を合算',
    color: '#60a5fa',
  },
  {
    id: 'slotMemo',
    category: 'record',
    icon: '📝',
    label: '時刻付きスロメモ',
    shortDesc: '示唆・ハマり等の時刻記録',
    color: '#38bdf8',
  },
  {
    id: 'checklist',
    category: 'finish',
    icon: '✅',
    label: 'ヤメ時チェック',
    shortDesc: '忘れ物・引き戻し確認',
    color: '#4ade80',
  },
  {
    id: 'time',
    category: 'finish',
    icon: '⏰',
    label: '閉店時刻設定',
    shortDesc: '閉店・休憩の残り時間',
    color: '#c084fc',
  },
];

export const DEFAULT_VISIBLE_TOOLS: Record<SupportToolId, boolean> = {
  balance: true,
  ceiling: true,
  realBase: true,
  evHourly: true,
  gapCalc: true,
  counter: true,
  grape: true,
  smartAt: true,
  hitLog: true,
  history: true,
  slotMemo: true,
  checklist: true,
  time: true,
};

export const PRESET_VISIBLE_TOOLS: Record<'all' | 'atype' | 'at', Record<SupportToolId, boolean>> = {
  all: {
    balance: true,
    ceiling: true,
    realBase: true,
    evHourly: true,
    gapCalc: true,
    counter: true,
    grape: true,
    smartAt: true,
    hitLog: true,
    history: true,
    slotMemo: true,
    checklist: true,
    time: true,
  },
  atype: {
    balance: true,
    ceiling: false,
    realBase: true,
    evHourly: false,
    gapCalc: true,
    counter: true,
    grape: true,
    smartAt: false,
    hitLog: true,
    history: true,
    slotMemo: true,
    checklist: true,
    time: true,
  },
  at: {
    balance: true,
    ceiling: true,
    realBase: true,
    evHourly: true,
    gapCalc: true,
    counter: true,
    grape: false,
    smartAt: true,
    hitLog: true,
    history: true,
    slotMemo: true,
    checklist: true,
    time: true,
  },
};

export const DEFAULT_COUNTERS: CounterSlot[] = [
  { id: 'c1', label: 'ぶどう', count: 0 },
  { id: 'c2', label: 'レア役', count: 0 },
  { id: 'c3', label: '示唆', count: 0 },
];

export const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: 'chk1', text: 'ICカード・貯メダルカードの抜き忘れ確認', checked: false },
  { id: 'chk2', text: '有利区間・引き戻しゾーン・ヤメ時の確認', checked: false },
  { id: 'chk3', text: 'データカウンタの最終G数・ボーナス記録', checked: false },
  { id: 'chk4', text: 'スマホ・財布・ドリンク等の忘れ物確認', checked: false },
];

export function calcMinutesUntil(targetHHMM: string, now: Date): number | null {
  const parts = targetHHMM.split(':').map(Number);
  if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return null;
  const target = new Date(now);
  target.setHours(parts[0], parts[1], 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 60000);
}

export function calcBreakReturnHHMM(startHHMM: string, mins: number): string {
  const parts = startHHMM.split(':').map(Number);
  if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return '--:--';
  const total = parts[0] * 60 + parts[1] + mins;
  const hh = Math.floor((total % 1440) / 60);
  const mm = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getNowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function safeSetItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage quota / private mode errors
  }
}
