// Firebase Consoleで作成したWebアプリの設定値をここに貼り付けてください。
// APIキー等はFirebaseのセキュリティルール・許可ドメイン設定とセットで管理してください。
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const firebaseConfig = {
  apiKey: "ここに_API_KEY",
  authDomain: "ここに_PROJECT_ID.firebaseapp.com",
  projectId: "ここに_PROJECT_ID",
  storageBucket: "ここに_PROJECT_ID.appspot.com",
  messagingSenderId: "ここに_MESSAGING_SENDER_ID",
  appId: "ここに_APP_ID"
};

const configured = !Object.values(firebaseConfig).some(value => String(value).startsWith("ここに"));
let app = null, db = null, auth = null;

if (configured) {
  app = initializeApp(firebaseConfig);
  db = getFirestore(app);
  auth = getAuth(app);
}

export { db, auth, signInAnonymously, configured };
