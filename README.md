# HIMA WORLD

GitHub Pagesで公開する3Dソーシャルワールドの初期版です。

## ファイル
- `index.html` : 画面
- `style.css` : デザイン
- `app.js` : アプリ起動・UI制御
- `world.js` : Three.jsの3Dワールドと移動
- `firebase-config.js` : Firebase接続設定
- `multiplayer.js` : プレイヤー位置の同期
- `chat.js` : ワールドチャット
- `voice.js` : マイク許可の取得
- `firestore.rules` : Firestoreルール

## GitHub Pages
1. すべてのファイルをリポジトリのルート（最上位）にアップロードします。
2. Settings → Pages → Deploy from a branch → `main` / `/(root)` を選択します。
3. 保存後、表示されるGitHub Pages URLを開きます。

## Firebaseオンライン機能の設定
1. Firebase ConsoleでプロジェクトとWebアプリを作成します。
2. Authenticationで匿名ログインを有効にします。
3. Firestore Databaseを作成します。
4. Webアプリの設定値を `firebase-config.js` に貼り付けます。
5. `firestore.rules` のルールをFirestoreのRulesに公開します。
6. Firebase Authenticationの承認済みドメインにGitHub Pagesのホスト名を追加します。

Firebase未設定でも3Dの街と移動は動きます。オンライン同期とチャットはFirebase設定後に利用できます。

## ボイスチャットについて
この初期版はマイク許可の取得・解除までです。近くの人同士の実際の音声通話にはWebRTCの接続処理とシグナリング機能が必要で、まだ実装されていません。マイク許可を得ただけで音声が他人に送信されることはありません。
