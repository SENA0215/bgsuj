import { collection, addDoc, query, orderBy, limit, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js"; from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js/10.12.2/build/firebase-firestore.js";

export function startChat(db, uid, onMessages) {
  if (!db) return () => {};
  const messagesRef = collection(db, "worldMessages");
  const q = query(messagesRef, orderBy("createdAt", "desc"), limit(40));
  const unsubscribe = onSnapshot(q, snapshot => {
    const messages = snapshot.docs.map(d => ({ id: d.id, ...d.data() })).reverse();
    onMessages(messages);
  }, error => console.error("チャット読込エラー:", error));
  return unsubscribe;
}

export async function sendChat(db, name, text) {
  const clean = text.trim().slice(0, 300);
  if (!db) throw new Error("Firebaseを設定するとチャットを利用できます。");
  if (!clean) return;
  await addDoc(collection(db, "worldMessages"), {
    name: String(name || "ゲスト").slice(0, 24),
    text: clean,
    createdAt: serverTimestamp()
  });
}
