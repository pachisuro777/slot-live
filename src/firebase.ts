import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// ▼ ここから下を書き換えます ▼
const firebaseConfig = {
  apiKey: "AIzaSyBii6aFc5tK36HT4R9LaLu-vt-URVyIiB4",
  authDomain: "slot-live.firebaseapp.com",
  projectId: "slot-live",
  storageBucket: "slot-live.firebasestorage.app",
  messagingSenderId: "219398739927",
  appId: "1:219398739927:web:99ea4f34817455966c1d92"
};
// ▲ ここまでを書き換えます ▲

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export async function ensureAuth(): Promise<string> {
  if (auth.currentUser) {
    return auth.currentUser.uid;
  }
  const credential = await signInAnonymously(auth);
  return credential.user.uid;
}