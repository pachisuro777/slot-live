import { MACHINE_SPECS, type MachineSpec } from './bayes';

export type GuideCategory = 'smart_at' | 'medal_at' | 'juggler' | 'okislo' | 'other_a';

export interface GuideMachine {
  id: string;
  name: string;
  aliases: string[];
  category: GuideCategory;
  specLine: string;
  status: string;
  updatedAt: string;
  penaltyLevel: 'none' | 'caution' | 'ban';
  penaltyNote: string;
  normalPlay: string;
  bonusAtPlay: string;
  ceilNormal: string;
  ceilReset: string;
  aimGuide: string;
  quitBase: string;
  quitCheck: string;
  hints: string;
}

export const GUIDE_CATEGORIES: { id: 'all' | GuideCategory; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'smart_at', label: 'スマスロAT' },
  { id: 'medal_at', label: '6.5・メダルAT' },
  { id: 'juggler', label: 'ジャグラー' },
  { id: 'okislo', label: '沖スロ' },
  { id: 'other_a', label: 'その他A・BT' },
];

export const CAT_LABEL_MAP: Record<GuideCategory, string> = {
  smart_at: 'スマスロAT',
  medal_at: '6.5号機・メダルAT',
  juggler: 'ジャグラー',
  okislo: '沖スロ',
  other_a: 'その他A・BT',
};

export function normSearch(str: string): string {
  return String(str || '')
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/Ⅵ/g, '6')
    .replace(/Ⅴ/g, '5')
    .replace(/Ⅳ/g, '4')
    .replace(/Ⅲ/g, '3')
    .replace(/Ⅱ/g, '2')
    .replace(/Ⅰ/g, '1')
    .replace(/[\s\u3000（）()・\-_～〜：:…/／！!？?†＆&]/g, '')
    .toLowerCase();
}

function guessCategoryFromName(name: string, specType?: string): GuideCategory {
  if (name.includes('ジャグラー')) return 'juggler';
  if (/沖ドキ|ハナハナ|沖スロ|チバリヨ|南国育ち|ハイビ|-30/.test(name)) return 'okislo';
  if (specType === 'A') return 'other_a';
  return 'smart_at';
}

// bayes.ts の MACHINE_SPECS と正規化名で自動照合
export function findSpecForMachine(machineName: string): MachineSpec | undefined {
  const exact = MACHINE_SPECS.find((s) => s.name === machineName);
  if (exact) return exact;
  const target = normSearch(machineName);
  if (!target) return undefined;
  return MACHINE_SPECS.find((s) => normSearch(s.name) === target);
}

// guide-data.json 未配置時でも動作するよう MACHINE_SPECS からフォールバック生成
export function buildFallbackGuideMachines(): GuideMachine[] {
  return MACHINE_SPECS.map((s) => ({
    id: `spec_${s.id}`,
    name: s.name,
    aliases: [],
    category: guessCategoryFromName(s.name, s.type),
    specLine: s.type === 'AT' ? 'AT機（設定推測対応）' : 'Aタイプ（設定推測対応）',
    status: 'verified',
    updatedAt: '',
    penaltyLevel: 'none',
    penaltyNote: '',
    normalPlay: '',
    bonusAtPlay: '',
    ceilNormal: '',
    ceilReset: '',
    aimGuide: '',
    quitBase: '',
    quitCheck: '',
    hints: '',
  }));
}

export async function loadGuideMachines(): Promise<{ machines: GuideMachine[]; loadedFromJson: boolean }> {
  const fallback = buildFallbackGuideMachines();
  try {
    const base = import.meta.env.BASE_URL || './';
    const url = `${base.endsWith('/') ? base : base + '/'}guide-data.json`;
    const res = await fetch(url);
    if (!res.ok) return { machines: fallback, loadedFromJson: false };
    const json = await res.json();
    const rawList: unknown[] = Array.isArray(json)
      ? json
      : json && Array.isArray(json.machines)
        ? json.machines
        : [];
    if (rawList.length === 0) return { machines: fallback, loadedFromJson: false };

    const list: GuideMachine[] = [];
    const seenNorm = new Set<string>();

    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const name = String(r.name || '').trim();
      if (!name || r.status === 'archived') continue;
      const k = normSearch(name);
      if (!k || seenNorm.has(k)) continue;
      seenNorm.add(k);

      const catRaw = String(r.category || '');
      const category: GuideCategory =
        catRaw === 'smart_at' ||
        catRaw === 'medal_at' ||
        catRaw === 'juggler' ||
        catRaw === 'okislo' ||
        catRaw === 'other_a'
          ? catRaw
          : guessCategoryFromName(name);

      const penRaw = String(r.penaltyLevel || '');
      const penaltyLevel: 'none' | 'caution' | 'ban' =
        penRaw === 'ban' || penRaw === 'caution' ? penRaw : 'none';

      list.push({
        id: String(r.id || `g_${list.length}`),
        name,
        aliases: Array.isArray(r.aliases) ? r.aliases.map(String) : [],
        category,
        specLine: String(r.specLine || ''),
        status: String(r.status || 'draft'),
        updatedAt: String(r.updatedAt || ''),
        penaltyLevel,
        penaltyNote: String(r.penaltyNote || ''),
        normalPlay: String(r.normalPlay || ''),
        bonusAtPlay: String(r.bonusAtPlay || ''),
        ceilNormal: String(r.ceilNormal || ''),
        ceilReset: String(r.ceilReset || ''),
        aimGuide: String(r.aimGuide || ''),
        quitBase: String(r.quitBase || ''),
        quitCheck: String(r.quitCheck || ''),
        hints: String(r.hints || ''),
      });
    }

    // MACHINE_SPECS にあって guide-data.json に無い機種も先頭に補完
    for (const fb of fallback) {
      const k = normSearch(fb.name);
      if (!seenNorm.has(k)) {
        seenNorm.add(k);
        list.unshift(fb);
      }
    }

    return { machines: list, loadedFromJson: true };
  } catch {
    return { machines: fallback, loadedFromJson: false };
  }
}

export function loadRecentMachineNames(): string[] {
  try {
    const raw = localStorage.getItem('sl_recent_machines');
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x.trim()) : [];
  } catch {
    return [];
  }
}

export function rememberRecentMachine(name: string): string[] {
  const trimmed = name.trim();
  if (!trimmed) return loadRecentMachineNames();
  const prev = loadRecentMachineNames();
  const next = [trimmed, ...prev.filter((x) => x !== trimmed)].slice(0, 8);
  try {
    localStorage.setItem('sl_recent_machines', JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
