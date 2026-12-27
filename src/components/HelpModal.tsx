import { useState } from 'react';

interface HelpModalProps {
  onClose: () => void;
}

const GUIDE_SECTIONS = [
  {
    id: 'basic',
    title: '1. 基本操作と3タブの役割',
    body: [
      '・📊 稼働：メンバー全員の稼働状況・島合算・自分の台入力・クオンツ分析を確認します。',
      '・🎯 空き台：見つけた良さそうな空き台をストックし、台移動の候補として共有します。',
      '・💬 チャット：仲間との連絡・スタンプ報告・個別メッセージ（DM）を行います。',
    ],
  },
  {
    id: 'bayes',
    title: '2. ベイズ設定推測と事前分布の使い分け',
    body: [
      '・通常日：低設定の比率が高い前提で厳しめに判定します（序盤の上振れ誤認を防止）。',
      '・特定日：高設定の投入をある程度見込んだ前提で判定します。',
      '・均等：全設定をフラットに扱い、目の前の数値のみから推測します。',
      '・確定演出：チャットで確定スタンプを押すか、入力パネルで設定すると、それ未満の設定を0%に除外して再計算します。',
    ],
  },
  {
    id: 'vacant',
    title: '3. 空き台候補ボードの使い方',
    body: [
      '・良さそうな空き台を見つけたら「🎯 空き台」タブから台番・G数・当たり回数を登録します。',
      '・登録すると期待割と4以上率が自動計算され、全員の画面上部に通知が届きます。',
      '・誰かが確保したら「確保済にする」を押すことで、重複確保を防げます。',
    ],
  },
  {
    id: 'status',
    title: '4. 稼働店舗の共有と休憩タイマーメモ',
    body: [
      '・入力パネルの「稼働店舗」を入れておくと、近隣店舗へ移動した際も居場所が一覧に表示されます。',
      '・昼食などで離席する際はステータスを「☕ 休憩中」にし、店舗の休憩制限（30〜60分）を選ぶと、戻り予定時刻が自動計算されます。',
    ],
  },
];

const VERSION_HISTORY = [
  {
    ver: 'v1.1.0',
    date: '2026-12-27',
    items: [
      '3タブ構成（稼働 / 空き台 / チャット）へ刷新',
      '空き台（良台）候補ボードと確保済管理を追加',
      '稼働店舗の共有・稼働ステータス・休憩時間メモを追加',
      '重要イベント3種（確定報告・個別DM・空き台追加）のトースト通知を追加',
      '開閉式スタンプドロワー（16種）を追加',
      'ルーム開設者限定の「本日の稼働まとめコピー」機能を追加',
      '使い方ガイド＆バージョン履歴モーダルを追加',
    ],
  },
  {
    ver: 'v1.0.0',
    date: '2026-12-27',
    items: [
      '2タブ構成・モバイル向け大型ボタンUIを実装',
      '事前分布（通常日/特定日/均等）同期と確定演出フィルタ連動',
      'QUANT ANALYSIS（期待割ゲージ・設定1〜6ヒストグラム・モンテカルロ収支予測）',
      '空き台直接入力・同一機種の島合算・個別DM・オフライン永続化を実装',
    ],
  },
];

export default function HelpModal({ onClose }: HelpModalProps) {
  const [openId, setOpenId] = useState<string | null>('basic');

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="row space-between mb-12">
          <strong style={{ fontSize: '1rem', color: '#38bdf8' }}>📖 ガイド ＆ 更新履歴</strong>
          <button className="btn-sm" onClick={onClose}>
            閉じる
          </button>
        </div>

        <div className="mb-12">
          <div className="label" style={{ marginBottom: '6px' }}>使い方ガイド</div>
          {GUIDE_SECTIONS.map((sec) => {
            const isOpen = openId === sec.id;
            return (
              <div
                key={sec.id}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  marginBottom: '6px',
                  overflow: 'hidden',
                  background: '#0b1120',
                }}
              >
                <button
                  style={{
                    width: '100%',
                    minHeight: '42px',
                    textAlign: 'left',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    borderRadius: 0,
                    border: 'none',
                    boxShadow: 'none',
                    background: isOpen ? 'rgba(14,165,233,0.16)' : 'transparent',
                    fontSize: '0.84rem',
                  }}
                  onClick={() => setOpenId(isOpen ? null : sec.id)}
                >
                  <span>{sec.title}</span>
                  <span>{isOpen ? '▲' : '▼'}</span>
                </button>
                {isOpen && (
                  <div style={{ padding: '8px 12px 10px', fontSize: '0.78rem', color: '#cbd5e1', lineHeight: 1.55 }}>
                    {sec.body.map((line, i) => (
                      <div key={i} style={{ marginBottom: '4px' }}>
                        {line}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div>
          <div className="label" style={{ marginBottom: '6px' }}>バージョン履歴</div>
          {VERSION_HISTORY.map((v) => (
            <div
              key={v.ver}
              style={{
                background: '#0b1120',
                border: '1px solid var(--border)',
                borderRadius: '10px',
                padding: '10px 12px',
                marginBottom: '8px',
                fontSize: '0.78rem',
              }}
            >
              <div className="row space-between mb-8">
                <strong style={{ color: '#34d399' }}>{v.ver}</strong>
                <span className="muted" style={{ fontSize: '0.72rem' }}>{v.date}</span>
              </div>
              <ul style={{ margin: 0, paddingLeft: '18px', color: '#cbd5e1' }}>
                {v.items.map((item, idx) => (
                  <li key={idx} style={{ marginBottom: '2px' }}>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}