
import { fb } from "./firebase-config.js";

export function startChat(db, onMessages) {
  const messagesRef = fb.collection(db, "worldMessages");

  const messagesQuery = fb.query(
    messagesRef,
    fb.orderBy("createdAt", "desc"),
    fb.limit(40)
  );

  return fb.onSnapshot(
    messagesQuery,
    snapshot => {
      const messages = snapshot.docs
        .map(item => ({
          id: item.id,
          ...item.data()
        }))
        .reverse();

      onMessages(messages);
    },
    error => console.error("チャットエラー:", error)
  );
}

export async function sendChat(db, name, text) {
  const clean = text.trim().slice(0, 300);

  if (!clean) return;

  await fb.addDoc(
    fb.collection(db, "worldMessages"),
    {
      name: String(name).slice(0, 24),
      text: clean,
      createdAt: fb.serverTimestamp()
    }
  );
}
