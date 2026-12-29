import { CAT_LABEL_MAP, findSpecForMachine, type GuideMachine } from '../guideData';

interface MachineInfoModalProps {
  machine: GuideMachine;
  onClose: () => void;
}

export default function MachineInfoModal({ machine, onClose }: MachineInfoModalProps) {
  const spec = findSpecForMachine(machine.name);
  const hasPlay = Boolean(
    machine.penaltyLevel !== 'none' || machine.penaltyNote || machine.normalPlay || machine.bonusAtPlay
  );
  const hasCeil = Boolean(machine.ceilNormal || machine.ceilReset || machine.aimGuide);
  const hasQuit = Boolean(machine.quitBase || machine.quitCheck);
  const hasHints = Boolean(machine.hints);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="row space-between mb-8" style={{ alignItems: 'flex-start', gap: '8px' }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <strong style={{ fontSize: '0.96rem', color: '#f8fafc', wordBreak: 'break-word' }}>
              📖 {machine.name}
            </strong>
            <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '4px' }}>
              <span
                style={{
                  fontSize: '0.66rem',
                  padding: '1px 6px',
                  borderRadius: '4px',
                  background: 'rgba(56,189,248,0.16)',
                  color: '#7dd3fc',
                  border: '1px solid rgba(56,189,248,0.4)',
                }}
              >
                {CAT_LABEL_MAP[machine.category]}
              </span>
              {spec && (
                <span
                  style={{
                    fontSize: '0.66rem',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    background: 'rgba(16,185,129,0.16)',
                    color: '#34d399',
                    border: '1px solid rgba(16,185,129,0.45)',
                  }}
                >
                  📊 設定判定対応
                </span>
              )}
              {machine.updatedAt && (
                <span className="muted" style={{ fontSize: '0.66rem' }}>
                  確認日: {machine.updatedAt}
                </span>
              )}
            </div>
          </div>
          <button
            className="btn-sm"
            style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
            onClick={onClose}
          >
            閉じる
          </button>
        </div>

        {machine.specLine && (
          <div
            className="mb-8"
            style={{
              fontSize: '0.76rem',
              color: '#cbd5e1',
              background: '#0b1120',
              padding: '7px 10px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
            }}
          >
            {machine.specLine}
          </div>
        )}

        {!hasPlay && !hasCeil && !hasQuit && !hasHints && (
          <div
            className="muted"
            style={{
              textAlign: 'center',
              padding: '18px 10px',
              fontSize: '0.78rem',
              background: '#0b1120',
              borderRadius: '8px',
              border: '1px dashed var(--border)',
            }}
          >
            この機種の早見表データはまだ登録されていません。
          </div>
        )}

        {hasPlay && (
          <div
            className="mb-8"
            style={{
              background: '#0b1120',
              border: '1px solid var(--border)',
              borderTop: '3px solid #38bdf8',
              borderRadius: '8px',
              padding: '9px 10px',
            }}
          >
            <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#38bdf8', marginBottom: '6px' }}>
              打ち方・変則押しペナルティ
            </div>
            {machine.penaltyLevel === 'ban' && (
              <div
                style={{
                  background: 'rgba(239,68,68,0.16)',
                  border: '1px solid rgba(239,68,68,0.65)',
                  color: '#fecaca',
                  borderRadius: '6px',
                  padding: '6px 8px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  marginBottom: '6px',
                }}
              >
                ⚠ 変則押しペナルティ厳禁{machine.penaltyNote ? `：${machine.penaltyNote}` : ''}
              </div>
            )}
            {machine.penaltyLevel === 'caution' && (
              <div
                style={{
                  background: 'rgba(245,158,11,0.16)',
                  border: '1px solid rgba(245,158,11,0.6)',
                  color: '#fde68a',
                  borderRadius: '6px',
                  padding: '6px 8px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  marginBottom: '6px',
                }}
              >
                ▲ 変則押し注意{machine.penaltyNote ? `：${machine.penaltyNote}` : ''}
              </div>
            )}
            {machine.normalPlay && (
              <div style={{ marginBottom: '6px' }}>
                <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>通常時の打ち方</div>
                <div style={{ fontSize: '0.76rem', color: '#f1f5f9', whiteSpace: 'pre-wrap' }}>
                  {machine.normalPlay}
                </div>
              </div>
            )}
            {machine.bonusAtPlay && (
              <div>
                <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>AT・ボーナス中</div>
                <div style={{ fontSize: '0.76rem', color: '#f1f5f9', whiteSpace: 'pre-wrap' }}>
                  {machine.bonusAtPlay}
                </div>
              </div>
            )}
          </div>
        )}

        {hasCeil && (
          <div
            className="mb-8"
            style={{
              background: '#0b1120',
              border: '1px solid var(--border)',
              borderTop: '3px solid #f59e0b',
              borderRadius: '8px',
              padding: '9px 10px',
            }}
          >
            <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#fbbf24', marginBottom: '6px' }}>
              天井・リセット（朝一）
            </div>
            {machine.ceilNormal && (
              <div style={{ marginBottom: '6px' }}>
                <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>通常天井・恩恵</div>
                <div style={{ fontSize: '0.76rem', color: '#f1f5f9', whiteSpace: 'pre-wrap' }}>
                  {machine.ceilNormal}
                </div>
              </div>
            )}
            {machine.ceilReset && (
              <div style={{ marginBottom: '6px' }}>
                <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>朝一リセット短縮</div>
                <div style={{ fontSize: '0.76rem', color: '#f1f5f9', whiteSpace: 'pre-wrap' }}>
                  {machine.ceilReset}
                </div>
              </div>
            )}
            {machine.aimGuide && (
              <div>
                <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>狙い目目安</div>
                <div style={{ fontSize: '0.76rem', color: '#f1f5f9', whiteSpace: 'pre-wrap' }}>
                  {machine.aimGuide}
                </div>
              </div>
            )}
          </div>
        )}

        {hasQuit && (
          <div
            className="mb-8"
            style={{
              background: '#0b1120',
              border: '1px solid var(--border)',
              borderTop: '3px solid #22c55e',
              borderRadius: '8px',
              padding: '9px 10px',
            }}
          >
            <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#4ade80', marginBottom: '6px' }}>
              ヤメ時
            </div>
            {machine.quitBase && (
              <div style={{ marginBottom: '6px' }}>
                <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>基本ヤメ時</div>
                <div style={{ fontSize: '0.76rem', color: '#f1f5f9', whiteSpace: 'pre-wrap' }}>
                  {machine.quitBase}
                </div>
              </div>
            )}
            {machine.quitCheck && (
              <div>
                <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>前兆・引き戻し確認</div>
                <div style={{ fontSize: '0.76rem', color: '#f1f5f9', whiteSpace: 'pre-wrap' }}>
                  {machine.quitCheck}
                </div>
              </div>
            )}
          </div>
        )}

        {hasHints && (
          <div
            style={{
              background: '#0b1120',
              border: '1px solid var(--border)',
              borderTop: '3px solid #c084fc',
              borderRadius: '8px',
              padding: '9px 10px',
            }}
          >
            <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#d8b4fe', marginBottom: '6px' }}>
              設定示唆・確定演出（要点）
            </div>
            <div style={{ fontSize: '0.76rem', color: '#f1f5f9', whiteSpace: 'pre-wrap' }}>
              {machine.hints}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
