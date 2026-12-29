import { useState } from 'react';

export interface PersonalMemoLog {
  id: string;
  time: string;
  text: string;
}

interface PersonalMemoModalProps {
  totalInvestYen: number;
  onChangeTotalInvest: (nextYen: number) => void;
  onVibrate: () => void;
  onClose: () => void;
}

const LOG_STORAGE_KEY = 'sl_personal_memo_logs';

const QUICK_MEMO_TAGS = [
  '示唆確認',
  '天井到達',
  'ハマり',
  'ヤメ時検討',
  '挙動良好',
  '移動検討',
];

function getNowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function loadLogs(): PersonalMemoLog[] {
  try {
    const raw = localStorage.getItem(LOG_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function PersonalMemoModal({
  totalInvestYen,
  onChangeTotalInvest,
  onVibrate,
  onClose,
}: PersonalMemoModalProps) {
  const [logs, setLogs] = useState<PersonalMemoLog[]>(() => loadLogs());
  const [draft, setDraft] = useState<string>('');

  const saveLogs = (next: PersonalMemoLog[]) => {
    setLogs(next);
    try {
      localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleAddInvest = (deltaYen: number) => {
    onVibrate();
    onChangeTotalInvest(Math.max(0, totalInvestYen + deltaYen));
  };

  const handleResetInvest = () => {
    if (totalInvestYen === 0) return;
    if (!window.confirm('本日の総投資を 0円 にリセットしますか？')) return;
    onVibrate();
    onChangeTotalInvest(0);
  };

  const handleAddLog = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onVibrate();
    const item: PersonalMemoLog = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      time: getNowHHMM(),
      text: trimmed,
    };
    saveLogs([item, ...logs].slice(0, 50));
    setDraft('');
  };

  const handleDeleteLog = (id: string) => {
    onVibrate();
    saveLogs(logs.filter((l) => l.id !== id));
  };

  const handleClearLogs = () => {
    if (logs.length === 0) return;
    if (!window.confirm('時刻付きメモをすべて消去しますか？')) return;
    onVibrate();
    saveLogs([]);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-box"
        style={{ maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row space-between mb-8">
          <strong style={{ fontSize: '0.96rem', color: '#38bdf8' }}>
            📝 個人スロメモ（端末内保存・非共有）
          </strong>
          <button
            type="button"
            className="btn-sm"
            style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
            onClick={onClose}
          >
            閉じる
          </button>
        </div>

        {/* 本日の総投資（実戦サポと共通連動） */}
        <div
          className="mb-12"
          style={{
            background: '#0b1120',
            border: '1px solid var(--border)',
            borderRadius: '10px',
            padding: '10px',
          }}
        >
          <div className="row space-between mb-8">
            <span className="label" style={{ margin: 0 }}>
              💴 本日の総投資（実戦サポと自動連動）
            </span>
            <button
              type="button"
              className="btn-sm"
              style={{ minHeight: '26px', padding: '2px 8px', fontSize: '0.68rem', background: '#334155' }}
              onClick={handleResetInvest}
            >
              リセット
            </button>
          </div>
          <div
            style={{
              fontSize: '1.35rem',
              fontWeight: 900,
              fontVariantNumeric: 'tabular-nums',
              color: '#f8fafc',
              marginBottom: '8px',
            }}
          >
            ¥{totalInvestYen.toLocaleString()}
            <span className="muted" style={{ fontSize: '0.78rem', fontWeight: 600, marginLeft: '6px' }}>
              ({(totalInvestYen / 1000).toFixed(totalInvestYen % 1000 === 0 ? 0 : 1)}k)
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
            <button type="button" className="btn-sm" style={{ minHeight: '38px' }} onClick={() => handleAddInvest(1000)}>
              +1k
            </button>
            <button type="button" className="btn-sm" style={{ minHeight: '38px' }} onClick={() => handleAddInvest(2000)}>
              +2k
            </button>
            <button
              type="button"
              className="btn-sm"
              style={{ minHeight: '38px', background: 'linear-gradient(180deg, #0ea5e9, #0284c7)' }}
              onClick={() => handleAddInvest(5000)}
            >
              +5k
            </button>
            <button
              type="button"
              className="btn-sm"
              style={{ minHeight: '38px', background: '#475569' }}
              onClick={() => handleAddInvest(-1000)}
            >
              -1k
            </button>
          </div>
        </div>

        {/* 時刻付きクイックメモ */}
        <div className="mb-8">
          <div className="row space-between mb-8">
            <span className="label" style={{ margin: 0 }}>🕒 時刻付きクイックメモ</span>
            {logs.length > 0 && (
              <button
                type="button"
                className="btn-sm"
                style={{ minHeight: '24px', padding: '1px 7px', fontSize: '0.68rem', background: '#334155' }}
                onClick={handleClearLogs}
              >
                全クリア
              </button>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '5px', marginBottom: '8px' }}>
            {QUICK_MEMO_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                className="btn-sm"
                style={{ minHeight: '34px', fontSize: '0.74rem', background: '#1e293b' }}
                onClick={() => handleAddLog(tag)}
              >
                ＋ {tag}
              </button>
            ))}
          </div>
          <form
            className="row"
            style={{ gap: '6px' }}
            onSubmit={(e) => {
              e.preventDefault();
              handleAddLog(draft);
            }}
          >
            <input
              type="text"
              placeholder="自由メモ（例：終了画面デフォルト×3）"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button
              type="submit"
              className="btn-sm"
              style={{
                minHeight: '42px',
                padding: '6px 12px',
                background: 'linear-gradient(180deg, #10b981, #059669)',
                whiteSpace: 'nowrap',
              }}
            >
              記録
            </button>
          </form>
        </div>

        {/* メモ履歴 */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '5px',
            minHeight: '100px',
          }}
        >
          {logs.length === 0 ? (
            <div className="muted" style={{ textAlign: 'center', padding: '16px 8px', fontSize: '0.76rem' }}>
              まだメモはありません。上のボタンか入力欄から時刻付きで残せます。
            </div>
          ) : (
            logs.map((l) => (
              <div
                key={l.id}
                className="row space-between"
                style={{
                  background: '#0b1120',
                  border: '1px solid #1e293b',
                  borderRadius: '8px',
                  padding: '6px 9px',
                  gap: '8px',
                }}
              >
                <div style={{ fontSize: '0.78rem', color: '#f1f5f9', wordBreak: 'break-word', flex: 1 }}>
                  <span style={{ color: '#38bdf8', fontWeight: 700, marginRight: '6px', fontVariantNumeric: 'tabular-nums' }}>
                    [{l.time}]
                  </span>
                  {l.text}
                </div>
                <button
                  type="button"
                  className="btn-sm"
                  style={{ minHeight: '24px', minWidth: '24px', padding: '0 6px', fontSize: '0.7rem', background: 'transparent', color: '#94a3b8' }}
                  onClick={() => handleDeleteLog(l.id)}
                >
                  ✕
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
