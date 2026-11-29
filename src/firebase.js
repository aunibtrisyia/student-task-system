import { initializeApp } from "firebase/app";

import {
  getAuth,
  connectAuthEmulator
} from "firebase/auth";

import {
  getFirestore,
  connectFirestoreEmulator
} from "firebase/firestore";

import {
  getFunctions,
  connectFunctionsEmulator
} from "firebase/functions";

// Your Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyB_xl1CFe-oa0DTVuAO3dQz2oi3Vx6zp2c",
  authDomain: "student-task-system-lab-6d76f.firebaseapp.com",
  projectId: "student-task-system-lab-6d76f",
  storageBucket: "student-task-system-lab-6d76f.firebasestorage.app",
  messagingSenderId: "672687065594",
  appId: "1:672687065594:web:3bbaf12490243235607c43"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase services
export const auth = getAuth(app);
export const db = getFirestore(app);

export const functions = getFunctions(
  app,
  "asia-southeast1"
);

// Connect to local Firebase emulators
if (import.meta.env.DEV) {
  connectAuthEmulator(
    auth,
    "http://127.0.0.1:9099"
  );

  connectFirestoreEmulator(
    db,
    "127.0.0.1",
    8080
  );

  connectFunctionsEmulator(
    functions,
    "127.0.0.1",
    5001
  );
}