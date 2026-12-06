
const configured = false;
const db = null;
const auth = null;

async function signInAnonymously() {
  throw new Error("Firebase未設定");
}

export { db, auth, signInAnonymously, configured };
