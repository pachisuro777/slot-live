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
      '・📊 稼働：共有メモ・連絡、参加者のLIVEバー、自分のメイン稼働画面（店舗・機種・台番・状況・メモ・各機能ランチャー）を表示します。',
      '・🛠 実戦サポ：簡易収支＆損益分岐、汎用カウンター、天井必要投資概算、休憩・閉店残り時間など個人用の実戦サポート機能です（端末内保存・非共有）。',
      '・💬 チャット：仲間との連絡・写真共有・戦況カード・1タップリアクション・スタンプ・個別メッセージ（DM）を行います。',
      '・ヘッダー左のルームコードはタップでコピーでき、右上の「📖」で機種早見表検索、「📢」で現場コール、「QR招待」で仲間を招待できます。',
    ],
  },
  {
    id: 'main',
    title: '2. 自分のメイン画面・参加者カード・機種選択',
    body: [
      '・メイン画面の「機種選択 ▼」から、よみ・略称検索（例: ほくと / まいじゃぐ）や5区分カテゴリで素早く機種を選べます。入力データがある状態で別機種を選ぶと、リセットするか・データを残すか・キャンセルするかの確認画面が表示されます。',
      '・総回転数・ボーナス数・ひとことメモを入力して同期すると、参加者のLIVEバーや詳細カードに共有されます（都度カウント不要の省力入力）。',
      '・上部の参加者チップ（または「全員一覧 ▼」）をタップすると、その参加者の稼働状況とクオンツ分析を確認できます。',
      '・メイン画面下部の「📊 自分の詳細分析」「💬 戦況をチャットへ共有」から各機能を呼び出せます。「🙈 数値ひかえめ」で他人への数値公開を伏せることも可能です。',
    ],
  },
  {
    id: 'chat',
    title: '3. チャットの写真共有・戦況カード・リアクション',
    body: [
      '・チャット入力欄左の「📷」ボタンから「📷 カメラで撮影」または「🖼️ ライブラリから選択」を選び、プレミア画面やデータカウンタの写真を自動圧縮して送信できます（タップで拡大表示）。',
      '・メイン画面の「💬 戦況をチャットへ共有」を押すと、現在の数値と一言判定がまとまった戦況カードをチャットへ投稿し、自動でチャットタブへ移動します。',
      '・チャット内の戦況カードには「🟢 続行 / 🟡 様子見 / 🔴 ヤメ」（1人1票）、写真には「🔥 ナイス / 🎊 おめ / 👀 見た / 🙏 ファイト」、確定報告スタンプには「🎊 おめ / 🔥 ナイス」で1タップリアクションできます（通常メッセージは非表示）。',
      '・「😀」ボタンから確定報告スタンプを送ると、自分の台のベイズ推定にも自動反映されます。',
    ],
  },
  {
    id: 'call',
    title: '4. 現場コール（全員バナー通知）の使い方',
    body: [
      '・ヘッダー右上の「📢」ボタンから「🎯 良台空きあり！」「👀 ちょっと来て」「☕ 飯・休憩合流」のいずれか（＋任意の1行補足）を全メンバーの画面最上部へバナー通知できます。',
      '・受信側のバナーで「🙋 向かう」「👍 了解」を1タップすると応答者の名前がリアルタイム表示され、すれ違いを防げます。',
      '・コールは「完了・閉じる」で手動解除でき、発信から15分経過すると自動で非表示になります。',
    ],
  },
  {
    id: 'guide',
    title: '5. 機種早見表・空き台情報・共有メモ',
    body: [
      '・ヘッダー右上の「📖」、機種選択画面の「📖」、稼働画面の「📖」から、打ち方・ペナルティ・天井・リセット・ヤメ時・設定示唆を確認できます。',
      '・「📌 共有メモ・連絡」には集合時間やホール傾向をピン留めでき、最終更新時刻と更新者名が自動表示されます。',
      '・「🎯 空き台」タブ（空き台情報）へ良台を登録すると期待割が自動計算され、全員へ通知が届きます。',
    ],
  },
];

const VERSION_HISTORY = [
  {
    ver: 'v2.5.1',
    date: '2026-12',
    items: [
      '実収支モーダルに「0戻し」ボタン（現金投資・持ちメダル）および「収支入力をすべて0にリセット」ボタンを追加',
      '「戦況をチャットへ共有」ボタン押下時に、送信内容を確認するダイアログを表示するように改善',
      '稼働タブ上部の「通常日／特定日／平均」ボタンを均等幅・アンバー系配色（メイン3タブと区別）へ変更し、「※設定分析に反映（全員同期）」を明記',
      'ヘッダーを整理：重複していた早見表アイコンを削除、現場コールを「📢 コール」表記に変更し、「⚙️」を「退出」の右端へ移動',
    ],
  },
  {
    ver: 'v2.5.0',
    date: '2026-12',
    items: [
      '「🛠 実戦サポ」Phase 2 の4ツールを追加：実測ベースメモ（天井計算へワンタップ反映）、初当り履歴ミニログ（サマリー自動連動）、期待値・時給簡易チェッカー、非等価ホール持ち玉vs現金ギャップ計算',
      'バージョン履歴の日付表記を更新年月（YYYY-MM）へ統一',
    ],
  },
  {
    ver: 'v2.4.0',
    date: '2026-12',
    items: [
      '「🛠 実戦サポ」を「上段：常設コクピット（4パネル＋クイック操作バー）」＋「下段：タイルメニュー（モーダル展開）」の2層構造へ刷新',
      '各ツールの自由な表示ON/OFFおよび1タッププリセット（すべて／Aタイプ用／AT機用）を追加',
      '新機能を追加：端数メダル＆換金単位チェッカー、天井到達後の閉店欠損チェック、当日の台移動ミニ履歴（サマリー自動連動）、ヤメ時・帰宅前チェックリスト',
    ],
  },
  {
    ver: 'v2.3.4',
    date: '2026-12',
    items: [
      '空き台登録モーダルの見出しを「🎯 空き台(良台)をチャットへ共有」へ統一',
      '稼働タブおよび空き台登録モーダルの「台番」入力欄を数字テンキー（inputMode="numeric"）＋タップ時一時クリア＆元値復元に対応',
      '「🛠 実戦サポ」タブ内の全数値入力欄（持ちメダル・BIG/REG払出・AT間G・有利区間差枚・天井現在G/目標G・ベース）もタップ時一時クリア＆元値復元へ統一修正',
    ],
  },
  {
    ver: 'v2.3.3',
    date: '2026-12',
    items: [
      '総回転数・BIG・REGを連続入力する際、直前の同期処理でフォーカス中の枠に元の数値が書き戻される不具合を修正',
      '稼働タブ下部のボタン名称を「🎯 空き台(良台)登録」へ変更',
    ],
  },
  {
    ver: 'v2.3.2',
    date: '2026-12',
    items: [
      '稼働タブの人数表記と一致するよう、自分のカードをLIVEバー左端・全員一覧の最上段に表示（「自分」バッジと緑枠で他メンバーと区別）',
    ],
  },
  {
    ver: 'v2.3.1',
    date: '2026-12',
    items: [
      'チャット入力欄の下部固定化に伴い、チャット表示枠が途中で切れていた高さ制限を解除し、画面最下部まで繋がるよう修正',
      '稼働タブ下部の「🎯 空き台登録」と「💬 戦況をチャットへ共有」の配置を上下入れ替え',
    ],
  },
  {
    ver: 'v2.3.0',
    date: '2026-12',
    items: [
      '「🛠 実戦サポ」を大幅強化：貯メダル再プレイ枠管理、軍資金上限アラート、ぶどう逆算ツール（Aタイプ）、AT間ハマり＆スルー回数メモ、当日サマリーワンタップコピーを追加',
      'チャットの入力欄（写真・スタンプ・テキスト送信）を画面最下部に常時固定表示へ改善',
      'ヘッダー上段を整理し、「QR招待」ボタンを招待コードバッジ（タップでQR招待モーダル表示）へ統合',
    ],
  },
  {
    ver: 'v2.2.0',
    date: '2026-12',
    items: [
      '3タブ構成を「📊 稼働 / 🛠 実戦サポ / 💬 チャット」へ刷新（個人用サポート機能をメインタブ化）',
      '「🛠 実戦サポ」タブを新設（簡易収支＆損益分岐、汎用ワンタップカウンター、天井・ゾーン必要投資概算、休憩・閉店残り時間チェック）',
      '稼働タブ下部に「📝 個人スロメモ」を追加（本日の総投資クイック加算・時刻付きクイックログ／実戦サポの収支チェッカーと自動連動・完全非共有）',
      '空き台機能を稼働タブの「🎯 空き台登録」へ移設し、チャットへ確保ボタン付き「空き台カード」として共有する方式へ統合',
    ],
  },
  {
    ver: 'v2.1.3',
    date: '2026-12',
    items: [
      '総回転数・BIG（初当り）・REGの入力欄をタップ時に一時クリアし、元の数値を薄いプレースホルダー表示する方式へ改善（未入力で離れると元の数値へ自動復元）',
    ],
  },
  {
    ver: 'v2.1.2',
    date: '2026-12',
    items: [
      '入力データがある状態で別機種へ変更する際、3択の確認モーダル（リセットして機種変更／データを残して機種変更／キャンセル）を表示するように改善',
      '機種変更時のリセットはチャット自動投稿を行わず、台番・総回転数・ボーナス数・確定演出・ひとことメモのみを静かにクリアする仕様に統一',
      '既存の「台移動リセット」ボタンでも台番が合わせてリセットされるように修正',
    ],
  },
  {
    ver: 'v2.1.1',
    date: '2026-12',
    items: [
      'チャットの通常メッセージ・通常スタンプから1タップリアクションを非表示にし、画面を整理',
      'リアクション対象を「戦況カード（続行/様子見/ヤメ）」「写真（ナイス/おめ/見た/ファイト）」「確定報告スタンプ（おめ/ナイス）」に限定',
    ],
  },
  {
    ver: 'v2.1.0',
    date: '2026-12',
    items: [
      '空き台タブ内の見出しを「🎯 空き台情報」へ変更（タブ幅折り返し防止のためタブ名は維持）',
      '戦況カード・空き台カード内のG数・BIG・REG（初当り）・合算の数値を大きく太字（等幅数字）に改善',
      'チャットに投稿タイプ別1タップリアクションを追加（戦況カード：続行/様子見/ヤメ、写真・通常：ナイス/おめ/見た/ファイト）',
      'ヘッダーに「📢 現場コール」機能を追加（良台空きあり/ちょっと来て/飯・休憩合流を全員バナー通知＆向かう/了解で1タップ応答・15分自動消去）',
    ],
  },
  {
    ver: 'v2.0.3',
    date: '2026-12',
    items: [
      '「戦況をチャットへ共有」送信時に任意項目（台番・メモ等）が未入力でもエラーにならないよう修正',
      '戦況カードの共有成功後、自動で「💬 チャット」タブへ切り替わるように改善',
    ],
  },
  {
    ver: 'v2.0.2',
    date: '2026-12',
    items: [
      'チャットの「📷」ボタンから「📷 カメラで撮影」と「🖼️ ライブラリから選択」を2択で選べるメニューを追加',
    ],
  },
  {
    ver: 'v2.0.1',
    date: '2026-12',
    items: [
      '3タブ構成（稼働 / 空き台 / チャット）を維持しつつ、メイン画面（店舗・機種・台番・現在状況・ひとことメモ・機能ランチャー）へ整理',
      '参加者カードをタップした際の表示を、以前の「稼働状況＋クオンツ分析」へ復元（右上に📖早見表ボタンを併設）',
      '機種選択画面の名称を「機種選択」へ統一（よみ検索・5区分・最近選んだ機種・📖早見表連動）',
      'タイトル下に日本語サブタイトル「実戦サポート＆コミュニケーションツール」を追加',
      'チャットタブに写真共有（自動縮小・JPEG圧縮＋タップ拡大）と戦況カード共有を追加',
    ],
  },
  {
    ver: 'v1.4.0',
    date: '2026-12',
    items: [
      'ヘッダーに現在のルームコード（招待コード）を常時バッジ表示（タップでコピー対応）',
      'ヘッダー右上に「QR招待」モーダルを追加し、QRコード・招待URL・招待コードで仲間へ共有可能に',
      '「共有メモ・連絡」に最終更新時刻と更新者名の表示を追加、詳細画面ヘッダー修正・PWAアイコン最適化',
    ],
  },
  {
    ver: 'v1.3.0',
    date: '2026-12',
    items: [
      '「ホール傾向メモ」を「共有メモ・連絡」へ名称変更、数値ひかえめモード・notranslate対応',
    ],
  },
  {
    ver: 'v1.0.0 - v1.2.0',
    date: '2026-12',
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
