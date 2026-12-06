
import { createWorld } from "./world.js";
import {
  connectFirebase,
  fb
} from "./firebase-config.js";

import { startMultiplayer, VOICE_RADIUS } from "./multiplayer.js";
import { ProximityVoice } from "./voice.js";
import { startChat, sendChat } from "./chat.js";

const $ = id => document.getElementById(id);

let multiplayer = null;
let voice = null;
let db = null;
let stopChat = null;

let guestName = localStorage.getItem("hima-name");

if (!guestName) {
  guestName = "ゲスト" + Math.floor(1000 + Math.random() * 9000);
  localStorage.setItem("hima-name", guestName);
}

$("playerName").textContent = guestName;

function notice(message) {
  const element = $("notice");

  element.textContent = message;
  element.style.display = "block";

  clearTimeout(notice.timer);

  notice.timer = setTimeout(() => {
    element.style.display = "none";
  }, 3500);
}

function renderNearby(players) {
  const list = $("nearbyList");
  const pos = world.getPosition();

  const nearby = players
    .map(player => ({
      ...player,
      distance: Math.hypot(
        pos.x - player.x,
        pos.z - player.z
      )
    }))
    .filter(player => player.distance <= VOICE_RADIUS)
    .sort((a, b) => a.distance - b.distance);

  list.replaceChildren();

  if (!nearby.length) {
    list.textContent = "近くにプレイヤーはいません。";
    return;
  }

  for (const player of nearby) {
    const row = document.createElement("div");
    row.className = "nearby-person";

    const name = document.createElement("strong");
    name.textContent = "🟢 " + player.name;

    const detail = document.createElement("div");
    detail.textContent =
      Math.round(player.distance) + "m相当・" +
      (player.voiceEnabled ? "🎙️ VC参加中" : "VC OFF");

    row.append(name, detail);
    list.appendChild(row);
  }
}

const world = createWorld(
  $("game"),
  position => multiplayer?.updatePosition(position)
);

function renderMessages(messages) {
  const box = $("messages");

  box.replaceChildren();

  for (const message of messages) {
    const item = document.createElement("div");
    item.className = "message";

    const author = document.createElement("small");
    author.textContent = message.name || "ゲスト";

    const body = document.createElement("div");
    body.textContent = message.text || "";

    item.append(author, body);
    box.append(item);
  }

  box.scrollTop = box.scrollHeight;
}

async function boot() {
  $("connectionStatus").textContent = "🌐 接続中...";

  try {
    const result = await connectFirebase();

    if (!result.configured) {
      $("connectionStatus").textContent = "🟡 Firebase設定待ち";
      $("playerState").textContent = "ローカルワールド";
      notice("Firebaseを設定するとオンライン機能が有効になります。");
      return;
    }

    db = result.db;

    $("connectionStatus").textContent = "🟢 オンライン";
    $("playerState").textContent = "オンライン広場に参加中";

    multiplayer = startMultiplayer(
      db,
      result.uid,
      players => {
        renderNearby(players);
        voice?.updatePlayers(players);
      },
      guestName
    );

    voice = new ProximityVoice(
      db,
      result.uid,
      () => world.getPosition(),
      message => notice(message),
      enabled => multiplayer.setVoiceEnabled(enabled)
    );

    stopChat = startChat(db, renderMessages);

  } catch (error) {
    console.error("初期化エラー:", error);

    $("connectionStatus").textContent = "🔴 接続エラー";

    notice(
      "Firebase接続に失敗しました。設定・匿名認証・Firestoreルールを確認してください。"
    );
  }
}

$("voiceBtn").addEventListener("click", async () => {
  if (!voice) {
    notice("先にFirebaseを設定してください。");
    return;
  }

  try {
    if (voice.enabled) {
      await voice.disable();
      $("voiceBtn").textContent = "🎙️ ボイスON";
    } else {
      await voice.enable();
      $("voiceBtn").textContent = "🔇 ボイスOFF";
    }
  } catch (error) {
    notice(error.message || "マイクを利用できませんでした。");
  }
});

$("chatBtn").addEventListener("click", () => {
  $("chatPanel").hidden = !$("chatPanel").hidden;
});

$("closeChat").addEventListener("click", () => {
  $("chatPanel").hidden = true;
});

$("mapBtn").addEventListener("click", () => {
  notice("現在地のマップ機能は次のアップデートで追加します。");
});

$("chatForm").addEventListener("submit", async event => {
  event.preventDefault();

  const input = $("chatInput");
  const text = input.value.trim();

  if (!text) return;

  if (!db) {
    notice("Firebase設定が必要です。");
    return;
  }

  try {
    await sendChat(db, guestName, text);
    input.value = "";
  } catch (error) {
    console.error(error);
    notice("メッセージを送信できませんでした。");
  }
});

addEventListener("beforeunload", () => {
  stopChat?.();
  voice?.stop();
  multiplayer?.stop();
});

boot();
