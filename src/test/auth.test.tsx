import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { LanguageProvider } from "@/i18n/LanguageContext";
import { AuthContext, type AuthContextType } from "@/hooks/authContext";
import { formatFirebaseAuthError } from "@/hooks/useAuth";
import Login from "@/pages/Login";

function createMockAuth(overrides: Partial<AuthContextType> = {}): AuthContextType {
  return {
    user: null,
    firebaseUser: null,
    loading: false,
    signUp: vi.fn().mockResolvedValue({ error: null, needsVerification: true }),
    signIn: vi.fn().mockResolvedValue({ error: null }),
    signInWithGoogle: vi.fn().mockResolvedValue({ error: null }),
    refreshUser: vi.fn().mockResolvedValue(true),
    resendVerificationEmail: vi.fn().mockResolvedValue({ error: null }),
    signOut: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function renderLogin(authValue: AuthContextType) {
  return render(
    <MemoryRouter>
      <LanguageProvider>
        <AuthContext.Provider value={authValue}>
          <Login />
        </AuthContext.Provider>
      </LanguageProvider>
    </MemoryRouter>,
  );
}

describe("Firebase Auth Error Formatting & Login Flows", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("maps Firebase Auth error codes to clear localized messages", () => {
    expect(formatFirebaseAuthError({ code: "auth/operation-not-allowed" }).message).toContain(
      "Email/Password Provider disabled",
    );
    expect(formatFirebaseAuthError({ code: "auth/popup-blocked" }).message).toContain("النافذة المنبثقة");
    expect(formatFirebaseAuthError({ code: "auth/popup-closed-by-user" }).message).toContain("Google");
    expect(formatFirebaseAuthError({ code: "auth/unauthorized-domain" }).message).toContain("Authorized Domains");
    expect(formatFirebaseAuthError({ code: "auth/email-already-in-use" }).message).toContain("مسجل مسبقاً");
    expect(formatFirebaseAuthError({ code: "auth/weak-password" }).message).toContain("6 أحرف");
  });

  it("invokes signInWithGoogle and renders inline alert if Google sign-in fails", async () => {
    const signInWithGoogle = vi
      .fn()
      .mockResolvedValue({ error: new Error("Popup blocked by browser") });
    renderLogin(createMockAuth({ signInWithGoogle }));

    const googleBtn = screen.getByRole("button", { name: /Google/i });
    fireEvent.click(googleBtn);

    await waitFor(() => {
      expect(signInWithGoogle).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("alert")).toHaveTextContent("Popup blocked by browser");
    });
  });

  it("invokes signIn on form submit and signUp when switched to registration mode", async () => {
    const signIn = vi.fn().mockResolvedValue({ error: null });
    const signUp = vi.fn().mockResolvedValue({ error: null, needsVerification: true });
    renderLogin(createMockAuth({ signIn, signUp }));

    const emailInput = screen.getByPlaceholderText("explorer@epigraphi.dz");
    const passwordInput = screen.getByPlaceholderText("••••••••");

    fireEvent.change(emailInput, { target: { value: "researcher@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "Secret123" } });
    fireEvent.click(screen.getByRole("button", { name: /تسجيل الدخول|INITIATE LOGIN|CONNEXION/i }));

    await waitFor(() => {
      expect(signIn).toHaveBeenCalledWith("researcher@example.com", "Secret123");
    });

    // Switch to Sign-Up
    fireEvent.click(screen.getByRole("button", { name: /جديد في المهمة|New researcher|Nouveau chercheur/i }));
    const nameInput = screen.getByPlaceholderText(/Ahmed Ben Ali|أحمد بن علي/i);
    fireEvent.change(nameInput, { target: { value: "Dr. Karim" } });
    fireEvent.click(screen.getByRole("button", { name: /إنشاء حساب|Create Account|Créer un compte/i }));

    await waitFor(() => {
      expect(signUp).toHaveBeenCalledWith("researcher@example.com", "Secret123", "Dr. Karim");
    });
  });

  it("correctly distinguishes Firestore offline/unavailable errors from permission-denied", async () => {
    const { isFirestoreOfflineError } = await import("@/lib/firebase");
    expect(isFirestoreOfflineError(new Error("Failed to get document because the client is offline."))).toBe(true);
    expect(isFirestoreOfflineError({ code: "unavailable", message: "Backend unavailable" })).toBe(true);
    expect(isFirestoreOfflineError({ code: "permission-denied", message: "Missing or insufficient permissions." })).toBe(false);
  });

  it("initializes Firestore bound to the configured named database ID", async () => {
    const { db, auth } = await import("@/lib/firebase");
    const cfg = (await import("../../firebase-applet-config.json")).default;
    expect(auth).toBeDefined();
    expect(db).toBeDefined();
    expect((db as unknown as { _databaseId?: { database?: string } })._databaseId?.database).toBe(
      cfg.firestoreDatabaseId,
    );
  });
});
