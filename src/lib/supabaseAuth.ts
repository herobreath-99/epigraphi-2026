import type { User as SupabaseUser } from "@supabase/supabase-js";
import { isSupabaseConfigured, requireSupabaseClient } from "@/integrations/supabase/client";
import type { AppUser } from "@/hooks/authContext";

export function toAppUserFromSupabase(sbUser: SupabaseUser | null): AppUser | null {
  if (!sbUser) return null;
  const meta = (sbUser.user_metadata ?? {}) as Record<string, unknown>;
  const fullName =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    null;
  const avatarUrl =
    (typeof meta.avatar_url === "string" && meta.avatar_url.trim()) ||
    (typeof meta.picture === "string" && meta.picture.trim()) ||
    null;

  return {
    id: sbUser.id,
    uid: sbUser.id,
    email: sbUser.email ?? null,
    displayName: fullName,
    photoURL: avatarUrl,
    emailVerified: Boolean(sbUser.email_confirmed_at || sbUser.confirmed_at),
    user_metadata: {
      full_name: fullName ?? undefined,
      avatar_url: avatarUrl ?? undefined,
    },
  };
}

export function formatSupabaseAuthError(err: unknown): Error {
  const rawMessage = err instanceof Error ? err.message : String((err as { message?: string } | null)?.message ?? err);
  const lower = rawMessage.toLowerCase();

  if (lower.includes("not configured") || lower.includes("غير مهيّأة")) {
    return new Error(
      "خدمة المصادقة الجديدة (Supabase) غير مهيّأة بعد. يرجى ضبط VITE_SUPABASE_URL و VITE_SUPABASE_PUBLISHABLE_KEY.",
    );
  }
  if (lower.includes("invalid login credentials")) {
    return new Error("بيانات الدخول غير صحيحة. تحقق من البريد الإلكتروني وكلمة المرور.");
  }
  if (lower.includes("email not confirmed")) {
    return new Error("يرجى تأكيد بريدك الإلكتروني أولاً عبر رابط التفعيل المرسل إليك.");
  }
  if (lower.includes("user already registered") || lower.includes("already been registered")) {
    return new Error("هذا البريد الإلكتروني مسجل مسبقاً. يرجى تسجيل الدخول أو استخدام حساب Google.");
  }
  if (lower.includes("password should be at least") || lower.includes("weak password")) {
    return new Error("كلمة المرور ضعيفة جداً. يجب أن تتكون من 6 أحرف على الأقل.");
  }
  if (lower.includes("unable to validate email") || lower.includes("invalid format")) {
    return new Error("صيغة البريد الإلكتروني غير صحيحة.");
  }
  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return new Error("تم تجاوز عدد المحاولات المسموح به مؤقتاً. يرجى الانتظار قليلاً ثم إعادة المحاولة.");
  }
  if (lower.includes("provider is not enabled")) {
    return new Error("مزوّد تسجيل الدخول (Google أو البريد الإلكتروني) غير مفعّل بعد في لوحة Supabase Auth.");
  }
  if (lower.includes("redirect") && lower.includes("not allowed")) {
    return new Error("رابط العودة غير مسموح به في إعدادات Supabase Auth (Redirect URLs).");
  }
  if (lower.includes("failed to fetch") || lower.includes("network")) {
    return new Error("تعذر الاتصال بخدمة المصادقة. تحقق من الاتصال بالإنترنت.");
  }
  return new Error(rawMessage || "حدث خطأ غير متوقع أثناء المصادقة.");
}

export async function signUpWithSupabase(email: string, password: string, fullName?: string) {
  try {
    const client = requireSupabaseClient();
    const redirectTo = typeof window !== "undefined" ? `${window.location.origin}/dashboard` : undefined;
    const { data, error } = await client.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: redirectTo,
        data: fullName?.trim() ? { full_name: fullName.trim() } : undefined,
      },
    });
    if (error) return { user: null, error: formatSupabaseAuthError(error), needsVerification: false };
    const appUser = toAppUserFromSupabase(data.user);
    const needsVerification = Boolean(data.user && !data.session && !data.user.email_confirmed_at);
    return { user: appUser, error: null, needsVerification };
  } catch (err) {
    return { user: null, error: formatSupabaseAuthError(err), needsVerification: false };
  }
}

export async function signInWithSupabase(email: string, password: string) {
  try {
    const client = requireSupabaseClient();
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { user: null, error: formatSupabaseAuthError(error) };
    return { user: toAppUserFromSupabase(data.user), error: null };
  } catch (err) {
    return { user: null, error: formatSupabaseAuthError(err) };
  }
}

export async function signInWithGoogleSupabase() {
  try {
    const client = requireSupabaseClient();
    const redirectTo = typeof window !== "undefined" ? `${window.location.origin}/dashboard` : undefined;
    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        queryParams: {
          access_type: "offline",
          prompt: "select_account",
        },
      },
    });
    if (error) return { error: formatSupabaseAuthError(error) };
    return { error: null };
  } catch (err) {
    return { error: formatSupabaseAuthError(err) };
  }
}

export async function resetPasswordWithSupabase(email: string) {
  try {
    const client = requireSupabaseClient();
    const redirectTo = typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined;
    const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    if (error) return { error: formatSupabaseAuthError(error) };
    return { error: null };
  } catch (err) {
    return { error: formatSupabaseAuthError(err) };
  }
}

export async function updatePasswordWithSupabase(password: string) {
  try {
    const client = requireSupabaseClient();
    const { error } = await client.auth.updateUser({ password });
    if (error) return { error: formatSupabaseAuthError(error) };
    return { error: null };
  } catch (err) {
    return { error: formatSupabaseAuthError(err) };
  }
}

export async function resendSupabaseVerificationEmail(email: string) {
  try {
    const client = requireSupabaseClient();
    const redirectTo = typeof window !== "undefined" ? `${window.location.origin}/dashboard` : undefined;
    const { error } = await client.auth.resend({
      type: "signup",
      email: email.trim(),
      options: { emailRedirectTo: redirectTo },
    });
    if (error) return { error: formatSupabaseAuthError(error) };
    return { error: null };
  } catch (err) {
    return { error: formatSupabaseAuthError(err) };
  }
}

export async function getSupabaseAccessToken(): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const client = requireSupabaseClient();
    const { data } = await client.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export async function signOutSupabase() {
  if (!isSupabaseConfigured) return;
  const client = requireSupabaseClient();
  await client.auth.signOut();
}
