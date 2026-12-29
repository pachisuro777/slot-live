import { useState } from 'react';

interface HelpModalProps {
  onClose: () => void;
  vibeEnabled: boolean;
  onToggleVibe: () => void;
  wakeLockEnabled: boolean;
  wakeLockSupported: boolean;
  onToggleWakeLock: () => void;
}

const GUIDE_SECTIONS = [
  {
    id: 'basic',
    title: '1. 基本操作と2タブの役割',
    body: [
      '・💬 ライブ：共有メモ・連絡、メンバーの軽量ステータスバー、写真・スタンプ・戦況カードが流れるタイムラインです。',
      '・🎯 空き台候補：見つけた良さそうな空き台をストックし、台移動の候補として共有します。',
      '・ヘッダー左のルームコードはタップでコピーでき、右上の「📖」で機種早見表の検索、「QR招待」で仲間を直接招待できます。',
    ],
  },
  {
    id: 'picker',
    title: '2. 検索付き機種選択ピッカー ＆ 機種早見表',
    body: [
      '・機種選択は「ほくと」「まいじゃぐ」「おきどき」等のよみ・略称検索や5区分カテゴリタブ、最近選んだ機種から素早く選択できます。',
      '・ヘッダー右上の「📖」ボタン、ピッカー内の「📖」ボタン、または仲間のステータス・戦況カードから、その機種の打ち方・ペナルティ・天井・リセット・ヤメ時・設定示唆を確認できます。',
    ],
  },
  {
    id: 'judge',
    title: '3. 簡易設定判定 ＆ 戦況カードの共有',
    body: [
      '・タイムライン右上の「📊 簡易判定・カード」から、①機種名 ②総回転数 ③ボーナス数（AT機は初当り数）を入れるだけで即座にベイズ設定推測と一言判定ができます。',
      '・確率テーブル未登録の機種でも、総回転数・ボーナス数・合算の戦況カードとして共有可能です。',
      '・自分の確認だけで閉じることも、「💬 戦況カードとしてタイムラインへ共有」ボタンで仲間へ投稿することもできます。',
    ],
  },
  {
    id: 'photo',
    title: '4. 写真共有（自動圧縮）とスタンプ・個別DM',
    body: [
      '・チャット入力欄左の「📷」ボタンから、プレミア画面やデータカウンタの写真を送信できます（送信前に自動で縮小・圧縮されます）。',
      '・届いた写真をタップすると大きく拡大表示されます。',
      '・「😀」ボタンから確定報告や連絡スタンプをワンタップ送信でき、宛先を「全員」から特定のメンバーへ変えると個別DMになります。',
    ],
  },
  {
    id: 'status',
    title: '5. ステータス変更・共有メモ・空き台候補',
    body: [
      '・上部ステータスバーの自分のチップ（✎マーク付き）をタップすると、稼働店舗・状態（稼働/休憩/撤収）・機種・台番・休憩戻り時刻を更新できます。',
      '・「📌 共有メモ・連絡」には集合時間などの連絡事項やホール傾向をピン留めして全員で共有できます（最終更新時刻と更新者名を自動表示）。',
      '・「🎯 空き台候補」タブへ良台を登録すると期待割が自動計算され、全員へ通知が届きます。',
    ],
  },
];

const VERSION_HISTORY = [
  {
    ver: 'v2.0.0',
    date: '2026-12-29',
    items: [
      '実証テストを踏まえ、コミュニケーション＆情報共有主軸の2タブ構成（ライブ / 空き台候補）へ刷新',
      'タイトル下に日本語サブタイトル「実戦サポート＆コミュニケーションツール」を追加',
      'オフライン機種早見帳マスター（guide-data.json）連携による検索付き機種選択ピッカー＆機種早見表（打ち方・天井・ヤメ時・示唆）閲覧機能を追加',
      'チャットでの写真共有機能（自動縮小・JPEG圧縮＋タップ拡大表示）を追加',
      '①機種名 ②総回転数 ③ボーナス数だけで即判定できる「簡易設定判定 ＆ 戦況カード投稿」を追加（未登録機種のフォールバック共有にも対応）',
    ],
  },
  {
    ver: 'v1.4.0',
    date: '2026-12-27',
    items: [
      'ヘッダーに現在のルームコード（招待コード）を常時バッジ表示（タップでコピー対応）',
      'ヘッダー右上に「QR招待」モーダルを追加し、QRコード・招待URL・招待コードで仲間へ共有可能に',
      '「共有メモ・連絡」に最終更新時刻と更新者名の表示を追加、詳細画面ヘッダー修正・PWAアイコン最適化',
    ],
  },
  {
    ver: 'v1.3.0',
    date: '2026-12-27',
    items: [
      '「ホール傾向メモ」を「共有メモ・連絡」へ名称変更、notranslate対応',
    ],
  },
  {
    ver: 'v1.0.0 - v1.2.0',
    date: '2026-12-27',
    items: [
      'ベイズ設定推測・空き台候補ボード・ライブチャット・バイブレーション・Wake Lock・Web App Manifest 対応',
    ],
  },
];

export default function HelpModal({
  onClose,
  vibeEnabled,
  onToggleVibe,
  wakeLockEnabled,
  wakeLockSupported,
  onToggleWakeLock,
}: HelpModalProps) {
  const [openId, setOpenId] = useState<string | null>('basic');

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="row space-between mb-12">
          <strong style={{ fontSize: '1rem', color: '#38bdf8' }}>⚙️ 設定 ＆ ガイド</strong>
          <button
            className="btn-sm"
            style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
            onClick={onClose}
          >
            閉じる
          </button>
        </div>

        {/* 端末設定 */}
        <div
          className="mb-12"
          style={{
            background: '#0b1120',
            border: '1px solid var(--border)',
            borderRadius: '10px',
            padding: '10px 12px',
          }}
        >
          <div className="label" style={{ marginBottom: '8px' }}>端末設定（このスマホのみに保存）</div>
          <div className="row space-between mb-8">
            <div>
              <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>📳 タップ時のバイブレーション</div>
              <div className="muted" style={{ fontSize: '0.7rem' }}>ボタン押下時の軽い振動（Android対応）</div>
            </div>
            <button
              className="btn-sm"
              style={{
                minWidth: '72px',
                background: vibeEnabled ? 'linear-gradient(180deg, #10b981, #059669)' : '#334155',
              }}
              onClick={onToggleVibe}
            >
              {vibeEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="row space-between">
            <div>
              <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>☀️ 画面スリープ防止</div>
              <div className="muted" style={{ fontSize: '0.7rem' }}>
                {wakeLockSupported ? '稼働中に画面を点けたままにする' : 'このブラウザは非対応です'}
              </div>
            </div>
            <button
              className="btn-sm"
              disabled={!wakeLockSupported}
              style={{
                minWidth: '72px',
                opacity: wakeLockSupported ? 1 : 0.45,
                background: wakeLockEnabled ? 'linear-gradient(180deg, #0ea5e9, #0284c7)' : '#334155',
              }}
              onClick={onToggleWakeLock}
            >
              {wakeLockEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* 使い方ガイド */}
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

        {/* バージョン履歴 */}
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
