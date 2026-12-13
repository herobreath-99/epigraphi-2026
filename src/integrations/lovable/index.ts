import { signInWithPopup } from "firebase/auth";
import type { OAuthProvider } from "@lovable.dev/cloud-auth-js";
import { auth, googleProvider } from "@/lib/firebase";
import { ensureUserProfile } from "@/lib/firestoreStore";

type SignInOptions = {
  redirect_uri?: string;
  extraParams?: Record<string, string>;
};

export const lovable = {
  auth: {
    signInWithOAuth: async (provider: OAuthProvider, _opts?: SignInOptions) => {
      if (provider !== "google") {
        return { redirected: false, error: new Error(`Unsupported OAuth provider: ${provider}`) };
      }

      try {
        const cred = await signInWithPopup(auth, googleProvider);
        await ensureUserProfile(cred.user).catch((err) => {
          console.warn("Deferred profile sync after Google OAuth:", err);
        });
        return { redirected: false, error: null, user: cred.user };
      } catch (e) {
        return { redirected: false, error: e instanceof Error ? e : new Error(String(e)) };
      }
    },
  },
};
