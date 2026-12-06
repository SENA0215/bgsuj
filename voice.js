// 現段階ではマイク許可の取得・解除までです。
// 近距離の人同士をつなぐWebRTC音声通話は、シグナリングサーバー設定を追加する次段階で実装します。
export async function requestMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("このブラウザではマイクを利用できません。HTTPSで開いてください。");
  }
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
}
