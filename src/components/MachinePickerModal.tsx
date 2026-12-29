import { useMemo, useState } from 'react';
import {
  CAT_LABEL_MAP,
  findSpecForMachine,
  GUIDE_CATEGORIES,
  normSearch,
  type GuideCategory,
  type GuideMachine,
} from '../guideData';

interface MachinePickerModalProps {
  machines: GuideMachine[];
  recentNames: string[];
  currentName: string;
  onSelect: (machine: GuideMachine) => void;
  onInspect: (machine: GuideMachine) => void;
  onClose: () => void;
}

export default function MachinePickerModal({
  machines,
  recentNames,
  currentName,
  onSelect,
  onInspect,
  onClose,
}: MachinePickerModalProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | GuideCategory>('all');
  const [onlyBayes, setOnlyBayes] = useState(false);

  const recentMachines = useMemo(() => {
    const map = new Map(machines.map((m) => [m.name, m]));
    return recentNames.map((n) => map.get(n)).filter((m): m is GuideMachine => Boolean(m));
  }, [machines, recentNames]);

  const filtered = useMemo(() => {
    const tokens = query
      .trim()
      .split(/[\s\u3000]+/)
      .map(normSearch)
      .filter(Boolean);

    return machines.filter((m) => {
      if (category !== 'all' && m.category !== category) return false;
      if (onlyBayes && !findSpecForMachine(m.name)) return false;
      if (tokens.length > 0) {
        const hay = normSearch(m.name) + ' ' + m.aliases.map(normSearch).join(' ');
        for (const t of tokens) {
          if (!hay.includes(t)) return false;
        }
      }
      return true;
    });
  }, [machines, category, onlyBayes, query]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-box"
        style={{ maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row space-between mb-8">
          <strong style={{ fontSize: '0.96rem', color: '#38bdf8' }}>
            🎰 機種選択ピッカー ({filtered.length}件)
          </strong>
          <button className="btn-sm" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={onClose}>
            閉じる
          </button>
        </div>

        {/* 検索入力 */}
        <div className="row mb-8" style={{ gap: '6px' }}>
          <input
            type="search"
            autoFocus
            placeholder="機種名・よみ・略称（例: ほくと / まいじゃぐ / おきどき）"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button className="btn-sm" onClick={() => setQuery('')}>
              ✕
            </button>
          )}
        </div>

        {/* 5区分カテゴリタブ */}
        <div
          style={{
            display: 'flex',
            gap: '5px',
            overflowX: 'auto',
            paddingBottom: '6px',
            marginBottom: '6px',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {GUIDE_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className="btn-sm"
              style={{
                flex: '0 0 auto',
                minHeight: '30px',
                padding: '3px 9px',
                fontSize: '0.72rem',
                borderRadius: '999px',
                background: category === c.id ? '#0284c7' : '#0f172a',
              }}
              onClick={() => setCategory(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* 判定対応フィルタ */}
        <div className="row space-between mb-8">
          <span className="muted" style={{ fontSize: '0.7rem' }}>
            タップで選択 ／ 📖で打ち方・天井・示唆を確認
          </span>
          <button
            type="button"
            className="btn-sm"
            style={{
              minHeight: '26px',
              padding: '2px 8px',
              fontSize: '0.68rem',
              background: onlyBayes ? '#059669' : '#1e293b',
            }}
            onClick={() => setOnlyBayes((v) => !v)}
          >
            {onlyBayes ? '📊 判定対応のみ:ON' : '📊 判定対応のみ:OFF'}
          </button>
        </div>

        {/* 最近使った機種 */}
        {!query.trim() && category === 'all' && !onlyBayes && recentMachines.length > 0 && (
          <div className="mb-8">
            <div className="muted" style={{ fontSize: '0.68rem', marginBottom: '4px' }}>
              最近選んだ機種
            </div>
            <div style={{ display: 'flex', gap: '5px', overflowX: 'auto', paddingBottom: '2px' }}>
              {recentMachines.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="btn-sm"
                  style={{
                    flex: '0 0 auto',
                    minHeight: '28px',
                    padding: '3px 8px',
                    fontSize: '0.72rem',
                    background: m.name === currentName ? 'rgba(56,189,248,0.2)' : '#0b1120',
                    borderColor: m.name === currentName ? '#38bdf8' : undefined,
                  }}
                  onClick={() => onSelect(m)}
                >
                  {m.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 機種リスト */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '5px',
            paddingRight: '2px',
          }}
        >
          {filtered.length === 0 ? (
            <div className="muted" style={{ textAlign: 'center', padding: '20px 8px', fontSize: '0.8rem' }}>
              該当する機種がありません
            </div>
          ) : (
            filtered.map((m) => {
              const hasSpec = Boolean(findSpecForMachine(m.name));
              const isCurrent = m.name === currentName;
              return (
                <div
                  key={m.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: isCurrent ? 'rgba(56,189,248,0.16)' : '#0b1120',
                    border: isCurrent ? '1px solid #38bdf8' : '1px solid #1e293b',
                    borderRadius: '8px',
                    padding: '7px 8px',
                  }}
                >
                  <div
                    style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
                    onClick={() => onSelect(m)}
                  >
                    <div
                      style={{
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        color: '#f8fafc',
                        wordBreak: 'break-word',
                      }}
                    >
                      {m.name}
                    </div>
                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '3px' }}>
                      <span
                        style={{
                          fontSize: '0.62rem',
                          padding: '1px 5px',
                          borderRadius: '4px',
                          background: '#1e293b',
                          color: '#94a3b8',
                        }}
                      >
                        {CAT_LABEL_MAP[m.category]}
                      </span>
                      {hasSpec && (
                        <span
                          style={{
                            fontSize: '0.62rem',
                            padding: '1px 5px',
                            borderRadius: '4px',
                            background: 'rgba(16,185,129,0.16)',
                            color: '#34d399',
                          }}
                        >
                          📊判定可
                        </span>
                      )}
                      {m.penaltyLevel === 'ban' && (
                        <span
                          style={{
                            fontSize: '0.62rem',
                            padding: '1px 5px',
                            borderRadius: '4px',
                            background: '#991b1b',
                            color: '#fff',
                          }}
                        >
                          ペナ厳禁
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-sm"
                    title="機種早見表を見る"
                    style={{
                      flexShrink: 0,
                      minWidth: '34px',
                      minHeight: '34px',
                      padding: '4px 6px',
                      fontSize: '0.85rem',
                    }}
                    onClick={() => onInspect(m)}
                  >
                    📖
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
