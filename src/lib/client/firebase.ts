"use client";
import { getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";

let cache: { auth: Auth; db: Firestore } | null = null;

/** Lazy so that `next build` works without Firebase credentials. */
export function firebase() {
  if (cache) return cache;
  const app = getApps()[0] ?? initializeApp({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  });
  cache = { auth: getAuth(app), db: getFirestore(app) };
  if (process.env.NEXT_PUBLIC_USE_EMULATORS === "true") {
    connectAuthEmulator(cache.auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(cache.db, "127.0.0.1", 8080);
  }
  return cache;
}
