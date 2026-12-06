import { collection, doc, setDoc, deleteDoc, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export function startMultiplayer(db, uid, onPlayers) {
  if (!db || !uid) return { updatePosition() {}, stop() {} };
  const playersRef = collection(db, "worldPlayers");
  const myRef = doc(db, "worldPlayers", uid);
  let latest = { x: 0, y: 0 }, lastWrite = 0;
  const unsubscribe = onSnapshot(playersRef, snapshot => {
    const players = [];
    snapshot.forEach(item => { if (item.id !== uid) players.push({ id: item.id, ...item.data() }); });
    onPlayers(players);
  }, error => console.error("プレイヤー同期エラー:", error));
  const updatePosition = position => {
    latest = position;
    const now = Date.now();
    if (now - lastWrite < 1000) return;
    lastWrite = now;
    setDoc(myRef, { x: latest.x, y: latest.y, name: "ゲスト", updatedAt: serverTimestamp() }, { merge: true })
      .catch(error => console.error("位置情報の保存に失敗:", error));
  };
  const stop = () => { unsubscribe(); deleteDoc(myRef).catch(() => {}); };
  addEventListener("beforeunload", stop, { once: true });
  return { updatePosition, stop };
}
