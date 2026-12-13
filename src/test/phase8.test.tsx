import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LanguageProvider } from "@/i18n/LanguageContext";
import * as firestoreStore from "@/lib/firestoreStore";
import { computeSha256Hex, validateBackupPayload } from "@/lib/backupAndAudit";
import LegalPage from "@/pages/LegalPage";
import LaunchReadinessPage from "@/pages/LaunchReadinessPage";

const mockAuthState = {
  user: {
    uid: "learner-1",
    email: "learner@epigraphi.dz",
    displayName: "Meriem Haddad",
    photoURL: null,
  },
  loading: false,
  signOut: vi.fn(),
};

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockAuthState,
}));

describe("Phase 8 — Legal Governance, Backups & Production Launch Readiness", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockAuthState.user = {
      uid: "learner-1",
      email: "learner@epigraphi.dz",
      displayName: "Meriem Haddad",
      photoURL: null,
    };
  });

  it("1. Renders public Privacy & Legal pages cleanly without Academy claims", () => {
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={["/privacy"]}>
          <Routes>
            <Route path="/privacy" element={<LegalPage />} />
          </Routes>
        </MemoryRouter>
      </LanguageProvider>,
    );

    expect(screen.getByRole("heading", { name: /سياسة الخصوصية|Privacy Policy/i })).toBeInTheDocument();
    expect(screen.getByText(/Firebase Authentication/i)).toBeInTheDocument();
    expect(screen.queryByText(/Certificate Verification|بوابة التحقق من الشهادات/i)).not.toBeInTheDocument();
  });

  it("2. Denies non-admin access to Launch Readiness Console & verifies SHA-256 backup validator", async () => {
    vi.spyOn(firestoreStore, "checkIsAdmin").mockResolvedValue(false);
    vi.spyOn(firestoreStore, "ensureWallet").mockResolvedValue({
      userId: "learner-1",
      balance: 5,
      totalCredited: 5,
      totalSpent: 0,
      updatedAt: "2026-11-23T00:00:00Z",
    });
    vi.spyOn(firestoreStore, "subscribeWallet").mockReturnValue(() => undefined);

    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={["/admin/launch"]}>
          <Routes>
            <Route path="/admin/launch" element={<LaunchReadinessPage />} />
          </Routes>
        </MemoryRouter>
      </LanguageProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Admin Access Required \(403\)/i)).toBeInTheDocument();
    });

    const sampleData = { profile: null, scans: [], folders: [] };
    const hash = await computeSha256Hex(JSON.stringify(sampleData));
    const validBackup = JSON.stringify({
      schemaVersion: "epigraphi-backup-v1",
      exportedAt: "2026-11-23T00:00:00Z",
      userId: "learner-1",
      email: "learner@epigraphi.dz",
      integritySha256: hash,
      data: sampleData,
    });
    const okRes = await validateBackupPayload(validBackup);
    expect(okRes.valid).toBe(true);
    expect(okRes.checksumVerified).toBe(true);

    const tamperedBackup = validBackup.replace('"scans":[]', '"scans":[{"id":"fake"}]');
    const badRes = await validateBackupPayload(tamperedBackup);
    expect(badRes.valid).toBe(false);
    expect(badRes.checksumVerified).toBe(false);
  });

  it("3. Verifies SEO robots.txt disallows private routes, sitemap.xml lists legal routes, and Firestore rules exclude Academy", () => {
    const robots = readFileSync(resolve(process.cwd(), "public/robots.txt"), "utf8");
    expect(robots).toContain("Disallow: /dashboard");
    expect(robots).toContain("Disallow: /wallet");
    expect(robots).toContain("Disallow: /passport");
    expect(robots).toContain("Disallow: /admin");
    expect(robots).not.toContain("/academy");

    const sitemap = readFileSync(resolve(process.cwd(), "public/sitemap.xml"), "utf8");
    expect(sitemap).toContain("<loc>/legal</loc>");
    expect(sitemap).not.toContain("/academy");
    expect(sitemap).not.toContain("/dashboard");
    expect(sitemap).not.toContain("/passport");

    const rules = readFileSync(resolve(process.cwd(), "firestore.rules"), "utf8");
    expect(rules).not.toContain("match /academy_");
    expect(rules).toContain("match /launch_audit_snapshots/{snapshotId}");

    const blueprint = readFileSync(resolve(process.cwd(), "firebase-blueprint.json"), "utf8");
    expect(blueprint).not.toContain('"AcademyLesson"');
    expect(blueprint).not.toContain('"AcademyCertificate"');
    expect(blueprint).toContain('"LaunchAuditSnapshot"');
  });

  it("4. Renders Dashboard and AppShell navigation cleanly without any AI Restoration Lab links, routes, or server endpoints", async () => {
    const { default: Dashboard } = await import("@/pages/Dashboard");
    vi.spyOn(firestoreStore, "listUserScans").mockResolvedValue([]);
    vi.spyOn(firestoreStore, "checkIsAdmin").mockResolvedValue(false);

    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
          </Routes>
        </MemoryRouter>
      </LanguageProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/مختبر النقوش|Inscription Lab/i).length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.queryByText(/مختبر الترميم|AI Restoration Lab|Labo de Restauration/i)).not.toBeInTheDocument();

    const appSource = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
    expect(appSource).not.toContain("RestorationLab");
    expect(appSource).not.toContain('"/restoration"');

    const serverSource = readFileSync(resolve(process.cwd(), "server.ts"), "utf8");
    expect(serverSource).not.toContain("/api/restoration");
    expect(serverSource).not.toContain("createRestorationRouter");
  });
});

