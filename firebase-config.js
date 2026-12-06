
import {
  initializeApp,
  getApp,
  getApps
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth,
  signInAnonymously
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  getFirestore,
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "PASTE_API_KEY",
  authDomain: "PASTE_PROJECT_ID.firebaseapp.com",
  projectId: "PASTE_PROJECT_ID",
  storageBucket: "PASTE_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "PASTE_MESSAGING_SENDER_ID",
  appId: "PASTE_APP_ID"
};

export const fb = {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp
};

export function isConfigured() {
  return !Object.values(firebaseConfig).some(
    value => !value || value.startsWith("PASTE_")
  );
}

export async function connectFirebase() {
  if (!isConfigured()) {
    return { configured: false };
  }

  const app = getApps().length
    ? getApp()
    : initializeApp(firebaseConfig);

  const auth = getAuth(app);
  const credential = await signInAnonymously(auth);
  const db = getFirestore(app);

  return {
    configured: true,
    db,
    auth,
    uid: credential.user.uid
  };
}
