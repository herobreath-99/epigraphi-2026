import { describe, it, expect } from "vitest";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { isSupabaseConfigured, requireSupabaseClient, supabase } from "@/integrations/supabase/client";
import {
  formatSupabaseAuthError,
  signInWithGoogleSupabase,
  signInWithSupabase,
  signUpWithSupabase,
  toAppUserFromSupabase,
} from "@/lib/supabaseAuth";

describe("Supabase Auth Module (Mock-Free)", () => {
  it("never falls back to a localStorage mock client when env vars are unset", async () => {
    if (!isSupabaseConfigured) {
      expect(supabase).toBeNull();
      expect(() => requireSupabaseClient()).toThrow(/VITE_SUPABASE_URL/);

      const signInRes = await signInWithSupabase("test@example.com", "Password123");
      expect(signInRes.user).toBeNull();
      expect(signInRes.error?.message).toContain("VITE_SUPABASE_URL");

      const signUpRes = await signUpWithSupabase("test@example.com", "Password123", "Researcher");
      expect(signUpRes.user).toBeNull();
      expect(signUpRes.error?.message).toContain("VITE_SUPABASE_URL");

      const googleRes = await signInWithGoogleSupabase();
      expect(googleRes.error?.message).toContain("VITE_SUPABASE_URL");
    }
  });

  it("maps Supabase Auth user records cleanly to AppUser", () => {
    const sbUser = {
      id: "550e8400-e29b-41d4-a716-446655440000",
      email: "researcher@epigraphi.dz",
      email_confirmed_at: "2026-12-23T12:00:00Z",
      user_metadata: {
        full_name: "Dr. Amine",
        avatar_url: "https://example.com/avatar.png",
      },
    } as unknown as SupabaseUser;

    const appUser = toAppUserFromSupabase(sbUser);
    expect(appUser).toEqual({
      id: "550e8400-e29b-41d4-a716-446655440000",
      uid: "550e8400-e29b-41d4-a716-446655440000",
      email: "researcher@epigraphi.dz",
      displayName: "Dr. Amine",
      photoURL: "https://example.com/avatar.png",
      emailVerified: true,
      user_metadata: {
        full_name: "Dr. Amine",
        avatar_url: "https://example.com/avatar.png",
      },
    });
    expect(toAppUserFromSupabase(null)).toBeNull();
  });

  it("formats Supabase Auth error messages into clear localized guidance", () => {
    expect(formatSupabaseAuthError(new Error("Invalid login credentials")).message).toContain("بيانات الدخول");
    expect(formatSupabaseAuthError(new Error("Email not confirmed")).message).toContain("تأكيد بريدك");
    expect(formatSupabaseAuthError(new Error("User already registered")).message).toContain("مسجل مسبقاً");
    expect(formatSupabaseAuthError(new Error("Provider is not enabled")).message).toContain("Supabase Auth");
    expect(formatSupabaseAuthError(new Error("Redirect URL is not allowed")).message).toContain("Redirect URLs");
    expect(formatSupabaseAuthError(new Error("Rate limit exceeded")).message).toContain("المسموح به");
  });

  it("verifies Supabase access tokens on the backend and checks admin role from user_roles", async () => {
    const { verifySupabaseAccessToken } = await import("../../server/phase10Billing");
    const mockFetch = async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth/v1/user")) {
        return new Response(
          JSON.stringify({
            id: "11111111-1111-1111-1111-111111111111",
            email: "admin-role@epigraphi.dz",
            email_confirmed_at: "2026-12-23T12:00:00Z",
            user_metadata: { full_name: "Epigraphi Admin" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/rest/v1/user_roles")) {
        return new Response(JSON.stringify([{ role: "admin" }]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("Not found", { status: 404 });
    };

    const caller = await verifySupabaseAccessToken("sb-valid-token", {
      supabaseUrl: "https://example.supabase.co",
      serviceRoleKey: "test-service-key",
      fetchFn: mockFetch as typeof fetch,
    });
    expect(caller).toEqual({
      uid: "11111111-1111-1111-1111-111111111111",
      email: "admin-role@epigraphi.dz",
      emailVerified: true,
      name: "Epigraphi Admin",
      isAdmin: true,
    });

    await expect(
      verifySupabaseAccessToken("sb-bad-token", {
        supabaseUrl: "https://example.supabase.co",
        supabaseApiKey: "sb_publishable_test",
        fetchFn: (async () => new Response("Unauthorized", { status: 401 })) as typeof fetch,
      }),
    ).rejects.toThrow(/Invalid or expired Supabase authentication token/);
  });
});
