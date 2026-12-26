/** Run with `npm run test:rules` (starts the Firestore emulator; needs Java). */
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { afterAll, beforeAll, describe, it } from "vitest";

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-cafe", firestore: { rules: readFileSync("firestore.rules", "utf8") } });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, role, disabled] of [["admin", "admin", false], ["staff", "staff", false], ["alice", "client", false], ["bob", "client", false], ["gone", "admin", true], ["demoted", "client", false]] as const) {
      await setDoc(doc(db, "users", uid), { role, disabled, creditBalanceCents: 0 });
    }
    await setDoc(doc(db, "orders", "o1"), { uid: "alice" });
    await setDoc(doc(db, "order_costs", "o1"), { costCents: 1 });
    await setDoc(doc(db, "system_config", "product_api"), { source: "internal" });
  });
});
afterAll(() => env?.cleanup());
const as = (uid: string, role: string) => env.authenticatedContext(uid, { role }).firestore();

describe("security rules", () => {
  it("lets clients read only their own data", async () => {
    await assertSucceeds(getDoc(doc(as("alice", "client"), "orders/o1")));
    await assertSucceeds(getDocs(query(collection(as("alice", "client"), "orders"), where("uid", "==", "alice"))));
    await assertFails(getDoc(doc(as("bob", "client"), "orders/o1")));
    await assertFails(getDoc(doc(as("bob", "client"), "users/alice")));
  });
  it("forbids every client write, including self-promotion", async () => {
    await assertFails(updateDoc(doc(as("alice", "client"), "users/alice"), { role: "admin" }));
    await assertFails(updateDoc(doc(as("alice", "client"), "users/alice"), { creditBalanceCents: 99999 }));
    await assertFails(setDoc(doc(as("admin", "admin"), "ledger_entries/x"), { uid: "admin" }));
  });
  it("keeps costs and config from staff", async () => {
    await assertSucceeds(getDoc(doc(as("staff", "staff"), "orders/o1")));
    await assertFails(getDoc(doc(as("staff", "staff"), "order_costs/o1")));
    await assertFails(getDoc(doc(as("staff", "staff"), "system_config/product_api")));
    await assertSucceeds(getDoc(doc(as("admin", "admin"), "order_costs/o1")));
  });
  it("ignores stale or forged claims", async () => {
    await assertFails(getDoc(doc(as("demoted", "admin"), "order_costs/o1")));
    await assertFails(getDoc(doc(as("gone", "admin"), "order_costs/o1")));
    await assertFails(getDoc(doc(as("bob", "admin"), "orders/o1")));
  });
});
