import { createContext, type Context } from "react";
import type { User as FirebaseUser } from "firebase/auth";

export interface AppUser {
  id: string;
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  user_metadata: {
    full_name?: string;
    avatar_url?: string;
  };
}

export interface AuthContextType {
  user: AppUser | null;
  firebaseUser: FirebaseUser | null;
  authProvider?: "supabase" | "firebase";
  loading: boolean;
  signUp: (email: string, password: string, fullName?: string) => Promise<{ error: Error | null; needsVerification?: boolean }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signInWithGoogle: () => Promise<{ error: Error | null }>;
  refreshUser: () => Promise<boolean>;
  resendVerificationEmail: () => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AUTH_CONTEXT_KEY = Symbol.for("epigraphi.AuthContext");
const globalStore = globalThis as typeof globalThis & {
  [AUTH_CONTEXT_KEY]?: Context<AuthContextType | undefined>;
};

export const AuthContext: Context<AuthContextType | undefined> =
  globalStore[AUTH_CONTEXT_KEY] ??
  (globalStore[AUTH_CONTEXT_KEY] = createContext<AuthContextType | undefined>(undefined));
