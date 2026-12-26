/**
 * Deterministic, idempotent demo data: fixed ids, fixed timestamps, `set` (overwrite).
 * Targets the emulators by default. For a real DEMO project pass --allow-production.
 * The ledger is consistent with every seeded balance.
 */
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { buildSeed } from "./seedData.js";

const emulated = !!process.env.FIRESTORE_EMULATOR_HOST && !!process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!emulated && !process.argv.includes("--allow-production")) {
  console.error("Refusing to seed a non-emulator project. Start the emulators or pass --allow-production.");
  process.exit(1);
}
const projectId = process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "demo-cafe";
initializeApp(emulated ? { projectId } : { projectId, credential: applicationDefault() });
const db = getFirestore();
const auth = getAuth();
const { docs, users } = buildSeed(process.env.SEED_ANCHOR ?? "2026-12-01T09:00:00.000Z");

for (const u of users) {
  // Demo people have no password and cannot be signed into on a real project.
  await auth.getUser(u.uid).catch(async (e) => {
    if (e.code !== "auth/user-not-found") throw e;
    await auth.createUser({ uid: u.uid, email: u.email, displayName: u.displayName, emailVerified: true });
  });
  await auth.setCustomUserClaims(u.uid, { role: u.role });
}
for (let i = 0; i < docs.length; i += 400) {
  const batch = db.batch();
  for (const [path, data] of docs.slice(i, i + 400)) batch.set(db.doc(path), data);
  await batch.commit();
}
console.log(`Seeded ${users.length} users and ${docs.length} documents into ${projectId}.`);
