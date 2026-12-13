import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, setDoc, deleteDoc, collection, query, where, serverTimestamp } from "firebase/firestore";
import fs from "node:fs";

let testEnv: RulesTestEnvironment;

async function setup() {
  testEnv = await initializeTestEnvironment({
    projectId: "epigraphi-security-test",
    firestore: {
      rules: fs.readFileSync("firestore.rules", "utf8"),
    },
  });
}

async function runTests() {
  await setup();
  const aliceDb = testEnv.authenticatedContext("alice_uid", { email: "alice@example.com", email_verified: true }).firestore();
  const bobDb = testEnv.authenticatedContext("bob_uid", { email: "bob@example.com", email_verified: true }).firestore();
  const unverifiedDb = testEnv.authenticatedContext("alice_uid", { email: "alice@example.com", email_verified: false }).firestore();
  const anonDb = testEnv.unauthenticatedContext().firestore();

  // 1-3: Profile isolation
  await assertFails(getDoc(doc(anonDb, "profiles/alice_uid")));
  await assertFails(getDoc(doc(bobDb, "profiles/alice_uid")));
  await assertFails(getDocs(collection(aliceDb, "profiles")));

  // 4-8: Profile validation & spoofing
  await assertFails(setDoc(doc(aliceDb, "profiles/alice_uid"), { userId: "bob_uid", createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(aliceDb, "profiles/alice_uid"), { userId: "alice_uid", isAdmin: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(unverifiedDb, "profiles/alice_uid"), { userId: "alice_uid", createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(aliceDb, "profiles/alice_uid"), { userId: "alice_uid", fullName: "Alice", createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(aliceDb, "profiles/alice_uid"), { userId: "alice_uid", fullName: "A".repeat(121), createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));

  // 9-12: Scans validation & isolation
  await assertFails(setDoc(doc(aliceDb, "scans/bad!id"), { userId: "alice_uid", createdAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(aliceDb, "scans/scan_1"), { userId: "alice_uid", title: "Timgad 1", confidence: 92, createdAt: serverTimestamp() }));
  await assertFails(getDocs(collection(aliceDb, "scans")));
  await assertSucceeds(getDocs(query(collection(aliceDb, "scans"), where("userId", "==", "alice_uid"))));
  await assertFails(deleteDoc(doc(bobDb, "scans/scan_1")));
  await assertFails(setDoc(doc(aliceDb, "scans/scan_2"), { userId: "alice_uid", confidence: 999, createdAt: serverTimestamp() }));

  await testEnv.cleanup();
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
