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
    title: '1. 基本操作と3タブの役割',
    body: [
      '・📊 稼働：共有メモ・連絡、仲間のLIVEバー、自分の台入力・リアルタイム判定を確認します。',
      '・🎯 空き台：見つけた良さそうな空き台をストックし、台移動の候補として共有します。',
      '・💬 チャット：仲間との連絡・スタンプ報告・個別メッセージ（DM）を行います。',
      '・ヘッダー左のルームコードはタップでコピーでき、右上の「QR招待」からQRコード・招待URLで仲間を直接招待できます。',
    ],
  },
  {
    id: 'live',
    title: '2. 自分の入力・仲間LIVEバー・数値ひかえめ',
    body: [
      '・自分の入力パネルでは、店舗・状態・機種・台番・メモを「台・状態 ▼」に折りたたんで省スペースで入力できます。',
      '・入力パネル内に自分の合算・期待割・判定がリアルタイム表示され、「詳細分析 ▼」でクオンツ分析を開閉できます。',
      '・画面上部のLIVEバーには仲間の「G数・B/R（AT機は初当り数）」が並び、タップで個別の詳細分析を開けます。右端の「全員一覧 ▼」で比較表を展開できます。',
      '・入力パネル下部の「🙈 数値ひかえめ」をONにすると、仲間側のLIVEバー・一覧・詳細・島合算から自分の数値と判定を伏せられます（自分の画面では通常通り分析可能です）。',
    ],
  },
  {
    id: 'bayes',
    title: '3. ベイズ設定推測と事前分布の使い分け',
    body: [
      '・通常日：低設定の比率が高い前提で厳しめに判定します（序盤の上振れ誤認を防止）。',
      '・特定日：高設定の投入をある程度見込んだ前提で判定します。',
      '・均等：全設定をフラットに扱い、目の前の数値のみから推測します。',
      '・確定演出：チャットで確定スタンプを押すか、入力パネルで設定すると、それ未満の設定を0%に除外して再計算します。',
    ],
  },
  {
    id: 'vacant',
    title: '4. 空き台候補ボードの使い方',
    body: [
      '・良さそうな空き台を見つけたら「🎯 空き台」タブから台番・G数・当たり回数を登録します。',
      '・登録すると期待割と4以上率が自動計算され、全員の画面上部に通知が届きます。',
      '・誰かが確保したら「確保済にする」を押すことで、重複確保を防げます。',
    ],
  },
  {
    id: 'status',
    title: '5. 店舗共有・共有メモ・休憩メモ',
    body: [
      '・「📌 共有メモ・連絡」には集合時間などの連絡事項やホール傾向をピン留めして全員で共有できます（最終更新時刻と更新者名を自動表示）。',
      '・ルーム開設時に設定した店舗名は、「QR招待」や招待URLから参加した仲間にも自動で引き継がれます。',
      '・よく行く店舗は履歴に自動保存され、ワンタップで再入力できます。',
      '・昼食などで離席する際は「台・状態 ▼」からステータスを「☕ 休憩中」にし、制限時間（30〜60分）を選ぶと戻り予定時刻が表示されます。',
    ],
  },
];

const VERSION_HISTORY = [
  {
    ver: 'v1.4.0',
    date: '2026-12-27',
    items: [
      'ヘッダーに現在のルームコード（招待コード）を常時バッジ表示（タップでコピー対応）',
      'ヘッダー右上に「QR招待」モーダルを追加し、QRコード・招待URL・招待コードで仲間へ共有可能に',
      '「共有メモ・連絡」に最終更新時刻と更新者名の表示を追加（稼働まとめコピーにも反映）',
      '詳細分析画面の上部ヘッダーを2段構成に整理し、右端「閉じる」ボタンの折り返しズレを修正',
      'PWA マニフェストのアイコン設定（maskable 対応）を最適化し、Android ホーム画面の丸形アイコン表示に対応',
    ],
  },
  {
    ver: 'v1.3.0',
    date: '2026-12-27',
    items: [
      '「ホール傾向メモ」を連絡事項にも使いやすい「共有メモ・連絡」へ名称変更',
      '自分の入力エリアと仲間のエリアを分離し、入力パネル内にリアルタイム判定と「詳細分析 ▼」を統合',
      '店舗・状態・機種・台番・挙動メモを「台・状態 ▼」に折りたたみ可能に改善',
      '画面上部に仲間のG数・B/R（AT機は初当り数）を表示するLIVEバーと、オンデマンドの「全員一覧 ▼」を追加',
      '仲間側への数値・判定・島合算の公開をワンタップで伏せられる「数値ひかえめ」モードを追加',
      'ブラウザの自動翻訳による表示崩れを防止（notranslate対応）',
    ],
  },
  {
    ver: 'v1.2.0',
    date: '2026-12-27',
    items: [
      'バイブレーション ON/OFF 切替、画面スリープ防止（Wake Lock）ON/OFF を追加',
      'ルーム開設時の店舗名・配分初期セットと、参加者への店舗名自動引き継ぎを追加',
      '過去に入力した店舗名の履歴保存＆ワンタップ選択（最大10件）を追加',
      'ホール全体傾向のピン留めボード（折りたたみ式）を追加',
      '自分の台への「示唆・挙動 1行メモ」を追加',
      'ホーム画面追加・全画面起動用の Web App Manifest に対応',
    ],
  },
  {
    ver: 'v1.1.0',
    date: '2026-12-27',
    items: [
      '3タブ構成（稼働 / 空き台 / チャット）へ刷新',
      '空き台（良台）候補ボードと確保済管理を追加',
      '稼働店舗の共有・稼働ステータス・休憩時間メモを追加',
      '重要イベント3種（確定報告・個別DM・空き台追加）のトースト通知を追加',
      '開閉式スタンプドロワー（16種）と開設者限定「本日の稼働まとめコピー」を追加',
    ],
  },
  {
    ver: 'v1.0.0',
    date: '2026-12-27',
    items: [
      '事前分布（通常日/特定日/均等）同期と確定演出フィルタ連動',
      'QUANT ANALYSIS（期待割ゲージ・設定1〜6ヒストグラム・モンテカルロ収支予測）',
      '空き台直接入力・同一機種の島合算・個別DM・オフライン永続化を実装',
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
