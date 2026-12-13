import { getApps, initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  if (typeof window === "undefined") {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        useFetchStreams: false,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: "select_account",
});

export function isFirestoreOfflineError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  const msg = (error instanceof Error ? error.message : String(error ?? "")).toLowerCase();
  return (
    code === "unavailable" ||
    msg.includes("the client is offline") ||
    msg.includes("client is offline") ||
    msg.includes("could not reach cloud firestore backend")
  );
}

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function isTestRuntime(): boolean {
  if (typeof import.meta !== "undefined") {
    const mode = (import.meta as { env?: { MODE?: string } }).env?.MODE;
    if (mode === "test") return true;
  }
  return typeof process !== "undefined" && Boolean(process.env?.VITEST);
}

if (typeof window !== "undefined" && !isTestRuntime()) {
  const win = window as Window & { __epigraphiFirestoreOnlineHooked?: boolean };
  if (!win.__epigraphiFirestoreOnlineHooked) {
    win.__epigraphiFirestoreOnlineHooked = true;
    window.addEventListener("online", () => {
      void enableNetwork(db).catch(() => undefined);
    });
  }
}

async function testConnection() {
  if (isTestRuntime()) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;

  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (!isFirestoreOfflineError(error)) return;
    try {
      await enableNetwork(db).catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await getDocFromServer(doc(db, "test", "connection"));
    } catch (retryError) {
      if (
        typeof navigator !== "undefined" &&
        navigator.onLine !== false &&
        retryError instanceof Error &&
        retryError.message.includes("the client is offline")
      ) {
        console.error("Please check your Firebase configuration.");
      }
    }
  }
}

void testConnection();
