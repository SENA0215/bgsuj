
import { supabase } from "./supabase-config.js";
import { createWorld } from "./world.js";

// =====================================
// HIMA WORLD : Supabase Multiplayer
// =====================================

const $ = id => document.getElementById(id);
const WORLD = "hima-world-main";
const VOICE_RADIUS = 18;
const ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" }
];

const uid = sessionStorage.getItem("hima_uid") ||
  (crypto.randomUUID ? crypto.randomUUID() :
    "guest-" + Math.random().toString(36).slice(2));

sessionStorage.setItem("hima_uid", uid);

let name = localStorage.getItem("hima_name");

if (!name) {
  name = "ゲスト" + Math.floor(1000 + Math.random() * 9000);
  localStorage.setItem("hima_name", name);
}

$("playerName").textContent = name;

let channel;
let connected = false;
let micStream = null;
let voiceEnabled = false;

const players = new Map();
const peers = new Map();
const pendingCandidates = new Map();

let lastPositionSend = 0;
let currentPosition = { x: 0, z: 3 };

function notify(message) {
  const el = $("notice");
  el.textContent = message;
  el.style.display = "block";

  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => {
    el.style.display = "none";
  }, 3500);
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function sendBroadcast(event, payload) {
  if (!connected || !channel) return;

  return channel.send({
    type: "broadcast",
    event,
    payload
  });
}

// =====================================
// 3D WORLD
// =====================================

const world = createWorld(
  $("game"),
  position => {
    currentPosition = {
      x: position.x,
      z: position.y ?? position.z
    };

    updatePosition();
    renderNearby();
    updatePeerVolumes();
    syncVoice();
  }
);

function getPosition() {
  return currentPosition;
}

// =====================================
// PRESENCE
// =====================================

async function updatePresence() {
  if (!connected) return;

  try {
    await channel.track({
      uid,
      name,
      x: currentPosition.x,
      z: currentPosition.z,
      voiceEnabled,
      online: true,
      updatedAt: Date.now()
    });
  } catch (error) {
    console.error("Presence error:", error);
  }
}

function updatePosition() {
  if (!connected) return;

  const now = Date.now();

  if (now - lastPositionSend < 250) return;

  lastPositionSend = now;

  sendBroadcast("position", {
    uid,
    name,
    x: currentPosition.x,
    z: currentPosition.z,
    voiceEnabled,
    time: now
  });
}

function updatePresenceList() {
  if (!channel) return;

  const state = channel.presenceState();
  const next = new Map();

  for (const [key, values] of Object.entries(state)) {
    const data = values[values.length - 1];

    if (!data) continue;

    const playerUid = data.uid || key;

    if (playerUid === uid) continue;

    const old = players.get(playerUid);

    next.set(playerUid, {
      uid: playerUid,
      name: data.name || "ゲスト",
      x: old?.x ?? data.x ?? 0,
      z: old?.z ?? data.z ?? 0,
      voiceEnabled: data.voiceEnabled === true,
      lastSeen: old?.lastSeen || Date.now()
    });
  }

  players.clear();

  for (const [id, player] of next) {
    players.set(id, player);
  }

  renderNearby();
  syncVoice();
}

// =====================================
// NEARBY PLAYERS
// =====================================

function getNearby() {
  return [...players.values()]
    .map(player => ({
      ...player,
      distance: distance(currentPosition, player)
    }))
    .filter(player => player.distance <= VOICE_RADIUS)
    .sort((a, b) => a.distance - b.distance);
}

function renderNearby() {
  const list = $("nearbyList");
  if (!list) return;

  const nearby = getNearby();
  list.replaceChildren();

  if (!nearby.length) {
    list.textContent = "近くにプレイヤーはいません。";
    return;
  }

  for (const player of nearby) {
    const item = document.createElement("div");
    item.className = "nearby-person";

    const title = document.createElement("strong");
    title.textContent = "🟢 " + player.name;

    const status = document.createElement("small");
    status.textContent =
      "距離 " + player.distance.toFixed(1) +
      " / " +
      (player.voiceEnabled ? "🎙️ VC参加中" : "VC OFF");

    item.append(title, status);
    list.appendChild(item);
  }
}

// =====================================
// WEBRTC
// =====================================

function signal(to, kind, callId, data = {}) {
  return sendBroadcast("signal", {
    from: uid,
    to,
    kind,
    callId,
    data
  });
}

function makePeer(remoteUid, callId, caller) {
  const pc = new RTCPeerConnection({
    iceServers: ICE_SERVERS
  });

  const session = {
    pc,
    callId,
    caller,
    audio: null,
    closed: false,
    pending: []
  };

  peers.set(remoteUid, session);

  if (micStream) {
    micStream.getTracks().forEach(track => {
      pc.addTrack(track, micStream);
    });
  }

  pc.onicecandidate = event => {
    if (!event.candidate || session.closed) return;

    signal(
      remoteUid,
      "candidate",
      callId,
      { candidate: event.candidate.toJSON() }
    );
  };

  pc.ontrack = event => {
    if (!session.audio) {
      const audio = document.createElement("audio");

      audio.autoplay = true;
      audio.playsInline = true;
      audio.style.display = "none";

      document.body.appendChild(audio);
      session.audio = audio;
    }

    session.audio.srcObject =
      event.streams[0] || new MediaStream([event.track]);

    updatePeerVolumes();

    session.audio.play().catch(() => {
      notify("画面をタップして音声を有効にしてください。");
    });
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "connected") {
      notify("🔊 プレイヤーと通話中！");
    }

    if (pc.connectionState === "failed") {
      closePeer(remoteUid, false);
    }
  };

  return session;
}

async function flushCandidates(session) {
  const candidates = session.pending.splice(0);

  for (const candidate of candidates) {
    try {
      await session.pc.addIceCandidate(
        new RTCIceCandidate(candidate)
      );
    } catch (error) {
      console.error("ICE error:", error);
    }
  }
}

async function startCall(player) {
  if (peers.has(player.uid)) return;
  if (!voiceEnabled || !player.voiceEnabled) return;

  const callId = crypto.randomUUID();
  const session = makePeer(player.uid, callId, true);

  try {
    const offer = await session.pc.createOffer();

    await session.pc.setLocalDescription(offer);

    await signal(
      player.uid,
      "offer",
      callId,
      { sdp: session.pc.localDescription }
    );
  } catch (error) {
    console.error("Offer error:", error);
    closePeer(player.uid, false);
  }
}

async function handleSignal(message) {
  if (!message || message.to !== uid) return;

  const remoteUid = message.from;
  const player = players.get(remoteUid);

  if (message.kind === "hangup") {
    closePeer(remoteUid, false);
    return;
  }

  if (message.kind === "offer") {
    if (!voiceEnabled || !player?.voiceEnabled) return;

    if (distance(currentPosition, player) > VOICE_RADIUS) return;

    if (peers.has(remoteUid)) {
      const existing = peers.get(remoteUid);

      if (existing.callId === message.callId) return;

      closePeer(remoteUid, false);
    }

    const session = makePeer(
      remoteUid,
      message.callId,
      false
    );

    try {
      await session.pc.setRemoteDescription(
        new RTCSessionDescription(message.data.sdp)
      );

      await flushCandidates(session);

      const answer = await session.pc.createAnswer();

      await session.pc.setLocalDescription(answer);

      await signal(
        remoteUid,
        "answer",
        message.callId,
        { sdp: session.pc.localDescription }
      );
    } catch (error) {
      console.error("Answer error:", error);
      closePeer(remoteUid, false);
    }

    return;
  }

  const session = peers.get(remoteUid);

  if (!session || session.callId !== message.callId) return;

  if (message.kind === "answer") {
    try {
      if (!session.pc.currentRemoteDescription) {
        await session.pc.setRemoteDescription(
          new RTCSessionDescription(message.data.sdp)
        );

        await flushCandidates(session);
      }
    } catch (error) {
      console.error("Remote SDP error:", error);
    }
  }

  if (message.kind === "candidate") {
    const candidate = message.data.candidate;

    if (!session.pc.remoteDescription) {
      session.pending.push(candidate);
    } else {
      session.pc.addIceCandidate(
        new RTCIceCandidate(candidate)
      ).catch(console.error);
    }
  }
}

function closePeer(remoteUid, notifyRemote = true) {
  const session = peers.get(remoteUid);

  if (!session || session.closed) return;

  session.closed = true;

  if (notifyRemote) {
    signal(
      remoteUid,
      "hangup",
      session.callId
    );
  }

  session.pc.close();

  if (session.audio) {
    session.audio.pause();
    session.audio.srcObject = null;
    session.audio.remove();
  }

  peers.delete(remoteUid);
}

function syncVoice() {
  for (const [remoteUid] of peers) {
    const player = players.get(remoteUid);

    if (
      !voiceEnabled ||
      !player ||
      !player.voiceEnabled ||
      distance(currentPosition, player) > VOICE_RADIUS
    ) {
      closePeer(remoteUid);
    }
  }

  if (!voiceEnabled || !connected) return;

  for (const player of getNearby()) {
    if (!player.voiceEnabled) continue;

    // UIDの大小で発信者を一人に決める
    if (uid.localeCompare(player.uid) < 0) {
      startCall(player);
    }
  }
}

function updatePeerVolumes() {
  for (const [remoteUid, session] of peers) {
    if (!session.audio) continue;

    const player = players.get(remoteUid);

    if (!player) {
      session.audio.volume = 0;
      continue;
    }

    const d = distance(currentPosition, player);

    session.audio.volume = Math.max(
      0,
      Math.min(1, 1 - d / VOICE_RADIUS)
    );
  }
}

// =====================================
// MICROPHONE
// =====================================

async function toggleVoice() {
  if (voiceEnabled) {
    voiceEnabled = false;

    for (const [remoteUid] of peers) {
      closePeer(remoteUid);
    }

    micStream?.getTracks().forEach(track => track.stop());
    micStream = null;

    $("voiceBtn").textContent = "🎙️ ボイスON";

    await updatePresence();
    notify("マイクをOFFにしました。");

    return;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    notify("HTTPS対応ブラウザで開いてください。");
    return;
  }

  try {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true
      },
      video: false
    });

    voiceEnabled = true;

    $("voiceBtn").textContent = "🔇 ボイスOFF";

    await updatePresence();

    syncVoice();

    notify("🎙️ 近距離ボイスチャットON！");
  } catch (error) {
    console.error(error);
    notify("マイクを許可してください。");
  }
}

// =====================================
// CHAT
// =====================================

function addChat(name, text, own = false) {
  const box = $("messages");

  if (!box) return;

  const item = document.createElement("div");
  item.className = "message";

  const author = document.createElement("small");
  author.textContent = (own ? "あなた：" : "") + name;

  const body = document.createElement("div");
  body.textContent = text;

  item.append(author, body);
  box.appendChild(item);
  box.scrollTop = box.scrollHeight;
}

// =====================================
// SUPABASE CONNECTION
// =====================================

async function boot() {
  $("connectionStatus").textContent = "🟡 接続中...";

  try {
    channel = supabase.channel(WORLD, {
      config: {
        private: false,
        presence: { key: uid },
        broadcast: { self: false }
      }
    });

    channel
      .on("presence", { event: "sync" }, () => {
        updatePresenceList();
      })
      .on("broadcast", { event: "position" }, ({ payload }) => {
        if (!payload || payload.uid === uid) return;

        const old = players.get(payload.uid);

        players.set(payload.uid, {
          uid: payload.uid,
          name: payload.name || old?.name || "ゲスト",
          x: Number(payload.x) || 0,
          z: Number(payload.z) || 0,
          voiceEnabled:
            payload.voiceEnabled ?? old?.voiceEnabled ?? false,
          lastSeen: Date.now()
        });

        renderNearby();
        updatePeerVolumes();
        syncVoice();
      })
      .on("broadcast", { event: "signal" }, ({ payload }) => {
        handleSignal(payload).catch(console.error);
      })
      .on("broadcast", { event: "chat" }, ({ payload }) => {
        if (!payload || payload.uid === uid) return;

        addChat(
          payload.name || "ゲスト",
          payload.text || ""
        );
      });

    
channel.subscribe(async (status, err) => {
  console.log("[HIMA Realtime]", status, err);

  if (status === "SUBSCRIBED") {
    connected = true;

    $("connectionStatus").textContent = "🟢 オンライン";
    $("playerState").textContent = "ワールド参加中";

    await updatePresence();
    updatePresenceList();

    notify("HIMA WORLDに接続しました！");
  }

  if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
    console.error("Realtime接続エラー:", err);
    console.error("原因詳細:", err?.cause);

    $("connectionStatus").textContent = "🔴 接続エラー";

    notify(
      status + ": " +
      (err?.message || "接続原因を確認してください")
    );
  }

  if (status === "CLOSED") {
    connected = false;
    $("connectionStatus").textContent = "⚪ 接続終了";
  }
});

      if (status === "SUBSCRIBED") {
        connected = true;

        $("connectionStatus").textContent = "🟢 オンライン";
        $("playerState").textContent = "ワールド参加中";

        await updatePresence();
        updatePresenceList();

        notify("HIMA WORLDに接続しました！");
      }

      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        $("connectionStatus").textContent = "🔴 接続エラー";
        notify("Supabaseの接続を確認してください。");
      }
    });

  } catch (error) {
    console.error(error);

    $("connectionStatus").textContent = "🔴 接続失敗";

    notify("SupabaseのURLとPublishable Keyを確認してください。");
  }
}

// =====================================
// UI EVENTS
// =====================================

$("voiceBtn").addEventListener("click", toggleVoice);

$("chatBtn").addEventListener("click", () => {
  $("chatPanel").hidden = !$("chatPanel").hidden;
});

$("closeChat").addEventListener("click", () => {
  $("chatPanel").hidden = true;
});

$("mapBtn").addEventListener("click", () => {
  notify("マップ機能は次の更新で追加します。");
});

$("chatForm").addEventListener("submit", async event => {
  event.preventDefault();

  const input = $("chatInput");
  const text = input.value.trim();

  if (!text || !connected) return;

  input.value = "";

  const payload = {
    uid,
    name,
    text,
    time: Date.now()
  };

  addChat(name, text, true);

  try {
    await sendBroadcast("chat", payload);
  } catch (error) {
    console.error(error);
    notify("メッセージ送信に失敗しました。");
  }
});

// =====================================
// CLEANUP
// =====================================

addEventListener("pagehide", () => {
  for (const [remoteUid] of peers) {
    closePeer(remoteUid, true);
  }

  micStream?.getTracks().forEach(track => track.stop());

  if (channel) {
    channel.untrack();
    supabase.removeChannel(channel);
  }
});

boot();
