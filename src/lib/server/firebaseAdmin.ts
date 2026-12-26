import "server-only";
import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

function app() {
  const existing = getApps()[0];
  if (existing) return existing;
  const projectId = process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (process.env.FIRESTORE_EMULATOR_HOST) return initializeApp({ projectId });
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  return initializeApp({
    projectId,
    credential: json ? cert(JSON.parse(Buffer.from(json, "base64").toString("utf8"))) : applicationDefault(),
  });
}

export const adminAuth = () => getAuth(app());
export const adminDb = () => getFirestore(app());
