
import { fb } from "./firebase-config.js";

const WORLD_ID = "main";
export const VOICE_RADIUS = 18;

export function startMultiplayer(db, uid, onPlayers, playerName) {
  const playersRef = fb.collection(
    db, "worlds", WORLD_ID, "players"
  );

  const myRef = fb.doc(
    db, "worlds", WORLD_ID, "players", uid
  );

  let position = { x: 0, z: 3 };
  let voiceEnabled = false;
  let lastWrite = 0;
  let stopped = false;

  async function publish(force = false) {
    if (stopped) return;

    const now = Date.now();

    if (!force && now - lastWrite < 1000) return;

    lastWrite = now;

    try {
      await fb.setDoc(myRef, {
        name: playerName,
        x: position.x,
        z: position.z,
        voiceEnabled,
        clientTime: now,
        updatedAt: fb.serverTimestamp()
      }, { merge: true });
    } catch (error) {
      console.error("位置同期エラー:", error);
    }
  }

  const unsubscribe = fb.onSnapshot(
    playersRef,
    snapshot => {
      const now = Date.now();
      const players = [];

      snapshot.forEach(item => {
        if (item.id === uid) return;

        const data = item.data();

        if (now - (data.clientTime || 0) > 25000) return;

        players.push({
          uid: item.id,
          name: data.name || "ゲスト",
          x: Number(data.x) || 0,
          z: Number(data.z) || 0,
          voiceEnabled: data.voiceEnabled === true
        });
      });

      onPlayers(players);
    },
    error => console.error("プレイヤー取得エラー:", error)
  );

  function updatePosition(nextPosition) {
    position = {
      x: nextPosition.x,
      z: nextPosition.y
    };

    publish();
  }

  function setVoiceEnabled(enabled) {
    voiceEnabled = enabled;
    return publish(true);
  }

  function stop() {
    stopped = true;
    unsubscribe();
    fb.deleteDoc(myRef).catch(() => {});
  }

  publish(true);

  return {
    updatePosition,
    setVoiceEnabled,
    stop
  };
}
