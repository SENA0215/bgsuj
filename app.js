import { createWorld } from "./world.js";
import { db, auth, configured, signInAnonymously } from "./firebase-config.js";
import { startMultiplayer } from "./multiplayer.js";
import { requestMicrophone } from "./voice.js";
import { startChat, sendChat } from "./chat.js";

const $ = id => document.getElementById(id);
let uid = null, microphoneStream = null, stopChat = () => {}, multiplayer = null;
function notice(message) {
  const el = $("notice"); el.textContent = message; el.style.display = "block";
  clearTimeout(notice.timer); notice.timer = setTimeout(() => el.style.display = "none", 3500);
}
function showPlayers(players) {
  const list = $("nearbyList");
  if (!players.length) { list.textContent = "近くに他のプレイヤーはいません。"; return; }
  list.replaceChildren(...players.map(player => {
    const row = document.createElement("div"); row.className = "nearby-person";
    row.textContent = "🟢 " + (player.name || "ゲスト"); return row;
  }));
}
const world = createWorld($("game"), position => multiplayer?.updatePosition(position));

async function connect() {
  if (!configured) {
    $("connectionStatus").textContent = "🟡 Firebase未設定・ローカルモード";
    notice("3Dワールドは遊べます。オンライン機能にはFirebase設定が必要です。");
    return;
  }
  try {
    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;
    $("connectionStatus").textContent = "🟢 オンライン接続中";
    multiplayer = startMultiplayer(db, uid, showPlayers);
    stopChat = startChat(db, uid, renderMessages);
  } catch (error) {
    console.error(error);
    $("connectionStatus").textContent = "🔴 接続できません";
    notice("Firebase接続に失敗しました。設定と認証を確認してください。");
  }
}
function renderMessages(messages) {
  const box = $("messages"); box.replaceChildren();
  for (const message of messages) {
    const item = document.createElement("div"); item.className = "message";
    const author = document.createElement("small"); author.textContent = message.name || "ゲスト";
    const body = document.createElement("div"); body.textContent = message.text || "";
    item.append(author, body); box.append(item);
  }
  box.scrollTop = box.scrollHeight;
}
$("voiceBtn").addEventListener("click", async () => {
  if (microphoneStream) {
    microphoneStream.getTracks().forEach(track => track.stop()); microphoneStream = null;
    $("voiceBtn").textContent = "🎙️ マイクON"; notice("マイクをOFFにしました。"); return;
  }
  try {
    microphoneStream = await requestMicrophone();
    $("voiceBtn").textContent = "🔇 マイクOFF";
    notice("マイクを許可しました。近距離ボイス通話はWebRTC実装後に利用できます。");
  } catch (error) { notice(error.message || "マイクを利用できませんでした。"); }
});
$("chatBtn").addEventListener("click", () => { $("chatPanel").hidden = !$("chatPanel").hidden; });
$("closeChat").addEventListener("click", () => $("chatPanel").hidden = true);
$("mapBtn").addEventListener("click", () => notice("マップ機能は次のアップデートで追加します。"));
$("chatForm").addEventListener("submit", async event => {
  event.preventDefault();
  const input = $("chatInput"), value = input.value;
  if (!value.trim()) return;
  try { await sendChat(db, "ゲスト", value); input.value = ""; }
  catch (error) { notice(error.message); }
});
addEventListener("beforeunload", () => {
  stopChat(); multiplayer?.stop();
  microphoneStream?.getTracks().forEach(track => track.stop());
});
connect();
