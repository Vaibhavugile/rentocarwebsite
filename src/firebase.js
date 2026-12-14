

import { initializeApp } from "firebase/app";
import { getAuth,GoogleAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyDMgtzCP0-BAFWSF6NDxgU58f4cW6SHjAE",
  authDomain: "carrental-fd6eb.firebaseapp.com",
  projectId: "carrental-fd6eb",
  storageBucket: "carrental-fd6eb.firebasestorage.app",
  messagingSenderId: "113294411058",
  appId: "1:113294411058:web:6b7d35cc3a00098f92032b",
  measurementId: "G-JGHD0BX5E2"
};


const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();

export const storage = getStorage(app);
export default app;

// =========================================================
// FIREBASE CONFIG
// =========================================================
// 1. Go to https://console.firebase.google.com
// 2. Create a project (or use an existing one)
// 3. Project settings -> General -> "Your apps" -> Web app (</>)
// 4. Copy the config object Firebase gives you and paste the
//    values below in place of the placeholders.
// 5. In the Firebase console, also enable:
//      - Authentication -> Sign-in method -> Email/Password
//      - Firestore Database -> Create database
//      - Storage -> Get started
// 6. Create your first admin user:
//      Authentication -> Users -> Add user (email + password)
//      This is the login you will use for /admin/login
// =========================================================




