import { useState, useEffect, useContext, ReactNode } from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User as FirebaseUser,
} from "firebase/auth";
import { auth, googleProvider } from "@/lib/firebase";
import { ensureUserProfile } from "@/lib/firestoreStore";
import { isSupabaseConfigured, supabase } from "@/integrations/supabase/client";
import {
  resendSupabaseVerificationEmail,
  signInWithGoogleSupabase,
  signInWithSupabase,
  signOutSupabase,
  signUpWithSupabase,
  toAppUserFromSupabase,
} from "@/lib/supabaseAuth";
import { AuthContext, type AppUser } from "./authContext";

export type { AppUser, AuthContextType } from "./authContext";

const REQUESTED_AUTH_PROVIDER = (import.meta.env.VITE_AUTH_PROVIDER as string | undefined)?.trim().toLowerCase();

export const ACTIVE_AUTH_PROVIDER: "supabase" | "firebase" =
  REQUESTED_AUTH_PROVIDER === "supabase"
    ? "supabase"
    : REQUESTED_AUTH_PROVIDER === "firebase"
    ? "firebase"
    : isSupabaseConfigured
    ? "supabase"
    : "firebase";

function toAppUser(fbUser: FirebaseUser | null): AppUser | null {
  if (!fbUser) return null;
  return {
    id: fbUser.uid,
    uid: fbUser.uid,
    email: fbUser.email,
    displayName: fbUser.displayName,
    photoURL: fbUser.photoURL,
    emailVerified: fbUser.emailVerified,
    user_metadata: {
      full_name: fbUser.displayName ?? undefined,
      avatar_url: fbUser.photoURL ?? undefined,
    },
  };
}

export function formatFirebaseAuthError(err: unknown): Error {
  const code = (err as { code?: string } | null)?.code;
  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return new Error("تم إغلاق نافذة تسجيل الدخول بحساب Google قبل إتمام العملية.");
    case "auth/popup-blocked":
      return new Error("تم حظر النافذة المنبثقة من المتصفح. يرجى السماح بالنوافذ المنبثقة والمحاولة مجدداً.");
    case "auth/unauthorized-domain":
      return new Error("النطاق الحالي غير مصرح له في إعدادات Firebase Auth (Authorized Domains).");
    case "auth/operation-not-allowed":
    case "auth/admin-restricted-operation":
      return new Error(
        "تسجيل الدخول أو إنشاء الحساب بالبريد الإلكتروني غير مفعّل حالياً في Firebase Console (Email/Password Provider disabled). يرجى المتابعة باستخدام زر Google أو تفعيل مزوّد البريد من وحدة تحكم Firebase.",
      );
    case "auth/email-already-in-use":
      return new Error("هذا البريد الإلكتروني مسجل مسبقاً. يرجى تسجيل الدخول أو استخدام حساب Google.");
    case "auth/invalid-email":
      return new Error("صيغة البريد الإلكتروني غير صحيحة.");
    case "auth/weak-password":
      return new Error("كلمة المرور ضعيفة جداً. يجب أن تتكون من 6 أحرف على الأقل.");
    case "auth/account-exists-with-different-credential":
      return new Error("يوجد حساب مرتبط بهذا البريد الإلكتروني بطريقة دخول مختلفة. جرّب تسجيل الدخول عبر Google.");
    case "auth/user-disabled":
      return new Error("تم تعطيل هذا الحساب من طرف الإدارة.");
    case "auth/too-many-requests":
      return new Error("تم تجاوز عدد المحاولات المسموح به مؤقتاً. يرجى الانتظار قليلاً ثم إعادة المحاولة.");
    case "auth/network-request-failed":
      return new Error("تعذر الاتصال بخدمة المصادقة. تحقق من الاتصال بالإنترنت.");
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return new Error("بيانات الدخول غير صحيحة.");
    default:
      return err instanceof Error ? err : new Error(String(err));
  }
}

async function safeEnsureUserProfile(fbUser: FirebaseUser): Promise<void> {
  try {
    await ensureUserProfile(fbUser);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes("client is offline") || msg.toLowerCase().includes("unavailable")) {
      console.warn("User profile sync deferred until Firestore reconnects:", msg);
      return;
    }
    console.error("Failed to ensure user profile:", err);
  }
}

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (ACTIVE_AUTH_PROVIDER === "supabase") {
      if (!supabase) {
        setUser(null);
        setFirebaseUser(null);
        setLoading(false);
        return;
      }

      let active = true;
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (!active) return;
          setFirebaseUser(null);
          setUser(toAppUserFromSupabase(data.session?.user ?? null));
          setLoading(false);
        })
        .catch(() => {
          if (!active) return;
          setUser(null);
          setLoading(false);
        });

      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!active) return;
        setFirebaseUser(null);
        setUser(toAppUserFromSupabase(session?.user ?? null));
        setLoading(false);
      });

      return () => {
        active = false;
        sub.subscription.unsubscribe();
      };
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      setUser(toAppUser(fbUser));
      setLoading(false);
      if (fbUser && fbUser.emailVerified) {
        await safeEnsureUserProfile(fbUser);
      }
    });

    const handleOnline = () => {
      const current = auth.currentUser;
      if (current && current.emailVerified) {
        void safeEnsureUserProfile(current);
      }
    };
    window.addEventListener("online", handleOnline);

    return () => {
      unsubscribe();
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  const signUp = async (email: string, password: string, fullName?: string) => {
    if (ACTIVE_AUTH_PROVIDER === "supabase") {
      const res = await signUpWithSupabase(email, password, fullName);
      if (res.user) {
        setUser(res.user);
      }
      return { error: res.error, needsVerification: res.needsVerification };
    }

    try {
      const cleanEmail = email.trim();
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      if (fullName?.trim()) {
        await updateProfile(cred.user, { displayName: fullName.trim() });
        await cred.user.reload().catch(() => undefined);
      }
      const activeUser = auth.currentUser ?? cred.user;
      setFirebaseUser(activeUser);
      setUser(toAppUser(activeUser));

      if (activeUser.emailVerified) {
        await safeEnsureUserProfile(activeUser);
        return { error: null, needsVerification: false };
      }

      await sendEmailVerification(activeUser).catch((err) => {
        console.warn("Could not send verification email:", err);
      });
      return { error: null, needsVerification: true };
    } catch (err) {
      return { error: formatFirebaseAuthError(err) };
    }
  };

  const signIn = async (email: string, password: string) => {
    if (ACTIVE_AUTH_PROVIDER === "supabase") {
      const res = await signInWithSupabase(email, password);
      if (res.user) {
        setUser(res.user);
      }
      return { error: res.error };
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      setFirebaseUser(cred.user);
      setUser(toAppUser(cred.user));
      if (cred.user.emailVerified) {
        await safeEnsureUserProfile(cred.user);
      }
      return { error: null };
    } catch (err) {
      return { error: formatFirebaseAuthError(err) };
    }
  };

  const signInWithGoogle = async () => {
    if (ACTIVE_AUTH_PROVIDER === "supabase") {
      return signInWithGoogleSupabase();
    }

    try {
      const cred = await signInWithPopup(auth, googleProvider);
      setFirebaseUser(cred.user);
      setUser(toAppUser(cred.user));
      await safeEnsureUserProfile(cred.user);
      return { error: null };
    } catch (err) {
      return { error: formatFirebaseAuthError(err) };
    }
  };

  const refreshUser = async (): Promise<boolean> => {
    if (ACTIVE_AUTH_PROVIDER === "supabase") {
      if (!supabase) return false;
      const { data } = await supabase.auth.refreshSession();
      const sbUser = data.session?.user ?? (await supabase.auth.getUser()).data.user;
      const appUser = toAppUserFromSupabase(sbUser ?? null);
      setUser(appUser);
      return Boolean(appUser?.emailVerified);
    }

    const current = auth.currentUser;
    if (!current) return false;
    await current.reload();
    await current.getIdToken(true);
    const refreshed = auth.currentUser;
    setFirebaseUser(refreshed);
    setUser(toAppUser(refreshed));
    if (refreshed?.emailVerified) {
      await safeEnsureUserProfile(refreshed);
      return true;
    }
    return false;
  };

  const resendVerificationEmail = async () => {
    if (ACTIVE_AUTH_PROVIDER === "supabase") {
      if (!user?.email) {
        return { error: new Error("لا توجد جلسة مستخدم نشطة.") };
      }
      return resendSupabaseVerificationEmail(user.email);
    }

    const current = auth.currentUser;
    if (!current) {
      return { error: new Error("لا توجد جلسة مستخدم نشطة.") };
    }
    try {
      await sendEmailVerification(current);
      return { error: null };
    } catch (err) {
      return { error: formatFirebaseAuthError(err) };
    }
  };

  const signOut = async () => {
    if (ACTIVE_AUTH_PROVIDER === "supabase") {
      await signOutSupabase();
      setUser(null);
      setFirebaseUser(null);
      return;
    }
    await firebaseSignOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        firebaseUser,
        authProvider: ACTIVE_AUTH_PROVIDER,
        loading,
        signUp,
        signIn,
        signInWithGoogle,
        refreshUser,
        resendVerificationEmail,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
};
