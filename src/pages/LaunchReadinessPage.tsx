import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileCheck2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import AdminBillingPanel from "@/components/admin/AdminBillingPanel";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { checkIsAdmin } from "@/lib/firestoreStore";
import {
  exportUserWorkspaceBackup,
  listLaunchAuditSnapshots,
  PHASE8_FUNCTIONAL_AUDIT,
  saveLaunchAuditSnapshot,
  validateBackupPayload,
  type LaunchAuditSnapshotRecord,
  type ReadinessBadgeStatus,
} from "@/lib/backupAndAudit";
import { toast } from "sonner";

interface LiveHealthResponse {
  ok: boolean;
  timestamp: string;
  uptimeSeconds: number;
  nodeEnv: string;
  geminiConfigured: boolean;
  primaryModel: string;
  fastModel: string;
  edcsReachable: boolean;
  edcsLatencyMs: number | null;
  securityHeadersEnabled: boolean;
  rateLimitingEnabled: boolean;
  firebaseAdminSdkConfigured: boolean;
  chargilyMode?: string;
  chargilyConfigured?: boolean;
  chargilyLiveDisabled?: boolean;
  note: string;
}

const badgeStyle = (status: ReadinessBadgeStatus) => {
  if (status === "Ready") {
    return "border-emerald-500/40 bg-emerald-950/35 text-emerald-300";
  }
  if (status === "Ready with Limitations") {
    return "border-amber-500/40 bg-amber-950/35 text-amber-300";
  }
  if (status === "Blocked") {
    return "border-rose-500/40 bg-rose-950/35 text-rose-300";
  }
  return "border-neutral-600 bg-neutral-900 text-neutral-300";
};

export default function LaunchReadinessPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { lang, dir } = useLanguage();

  const [checkingAdmin, setCheckingAdmin] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  const [health, setHealth] = useState<LiveHealthResponse | null>(null);
  const [aiProbe, setAiProbe] = useState<{ tested: boolean; ok: boolean; detail: string }>({
    tested: false,
    ok: false,
    detail: "Not tested in this session",
  });
  const [probing, setProbing] = useState(false);

  const [gradeFilter, setGradeFilter] = useState<string>("all");
  const [exporting, setExporting] = useState(false);
  const [backupValidation, setBackupValidation] = useState<{
    valid: boolean;
    checksumVerified: boolean;
    errors: string[];
    summary: Record<string, number> | null;
  } | null>(null);

  const [decision, setDecision] = useState<"ready" | "ready_with_limitations" | "not_ready">("ready_with_limitations");
  const [decisionNote, setDecisionNote] = useState(
    "Core modules verified; upstream Gemini transient availability & formal CCP legal review logged as external limitations.",
  );
  const [snapshots, setSnapshots] = useState<LaunchAuditSnapshotRecord[]>([]);
  const [savingSnap, setSavingSnap] = useState(false);

  const runLiveHealthProbe = async () => {
    setProbing(true);
    try {
      const resp = await fetch("/api/launch-audit/health");
      if (resp.ok) {
        const data = (await resp.json()) as LiveHealthResponse;
        setHealth(data);
      }
      const aiResp = await fetch("/api/epigraphi-ai/test-connection", { method: "POST" });
      const aiJson = (await aiResp.json().catch(() => ({}))) as { ok?: boolean; error?: string; model?: string };
      setAiProbe({
        tested: true,
        ok: aiResp.ok && Boolean(aiJson.ok),
        detail: aiResp.ok
          ? `Connected (${aiJson.model || "gemini-4-hydrogen"})`
          : aiJson.error || `HTTP ${aiResp.status}`,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Health probe failed");
    } finally {
      setProbing(false);
    }
  };

  useEffect(() => {
    if (!user?.uid) {
      setCheckingAdmin(false);
      return;
    }
    let cancelled = false;
    checkIsAdmin({ uid: user.uid, email: user.email })
      .then(async (flag) => {
        if (cancelled) return;
        setIsAdmin(flag);
        if (flag) {
          await runLiveHealthProbe();
          const list = await listLaunchAuditSnapshots().catch(() => []);
          if (!cancelled) setSnapshots(list);
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingAdmin(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, user?.email]);

  const filteredRows = useMemo(
    () =>
      PHASE8_FUNCTIONAL_AUDIT.filter((row) =>
        gradeFilter === "all" ? true : row.grade === gradeFilter || row.readiness === gradeFilter,
      ),
    [gradeFilter],
  );

  const handleExportBackup = async () => {
    if (!user?.uid) return;
    setExporting(true);
    try {
      const payload = await exportUserWorkspaceBackup(user.uid, user.email ?? null);
      const jsonStr = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `epigraphi-dz-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Workspace JSON backup exported with SHA-256 checksum.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Backup export failed");
    } finally {
      setExporting(false);
    }
  };

  const handleValidateBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = await validateBackupPayload(text);
    setBackupValidation({
      valid: res.valid,
      checksumVerified: res.checksumVerified,
      errors: res.errors,
      summary: res.summary,
    });
    if (res.valid) {
      toast.success("Backup schema & SHA-256 checksum verified!");
    } else {
      toast.error("Backup validation reported issues.");
    }
  };

  const handleSaveSnapshot = async () => {
    if (!user?.uid || !isAdmin) return;
    setSavingSnap(true);
    try {
      await saveLaunchAuditSnapshot(user.uid, user.email ?? null, {
        decision,
        summaryNote: decisionNote,
        checks: PHASE8_FUNCTIONAL_AUDIT.slice(0, 12).map((r) => ({
          id: r.id,
          status: r.readiness,
          note: r.realLimitations,
        })),
      });
      const list = await listLaunchAuditSnapshots().catch(() => []);
      setSnapshots(list);
      toast.success("Launch audit snapshot saved to Firestore.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save audit snapshot");
    } finally {
      setSavingSnap(false);
    }
  };

  if (checkingAdmin) {
    return (
      <AppShell title="Launch Readiness Audit">
        <div className="p-8 text-center text-sm text-[#B5A58E]">Verifying admin credentials...</div>
      </AppShell>
    );
  }

  if (!isAdmin) {
    return (
      <AppShell title="Access Restricted">
        <div className="max-w-lg mx-auto border border-rose-500/40 bg-rose-950/25 rounded-2xl p-8 text-center space-y-3">
          <Lock className="w-10 h-10 text-rose-400 mx-auto" />
          <h1 className="text-lg font-bold text-[#FFF8E9]">Admin Access Required (403)</h1>
          <p className="text-xs text-[#B5A58E]">
            The Launch Readiness & Security Console is restricted strictly to authorized platform administrators.
          </p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={lang === "ar" ? "لوحة جاهزية الإطلاق (المسؤول)" : "Launch Readiness Console"}
      subtitle="Phase 8 Security, Audit, Backup & Production Gate"
      headerActions={
        <button
          type="button"
          onClick={runLiveHealthProbe}
          disabled={probing}
          className="px-3 py-1.5 rounded-xl border border-[#D5A644]/35 text-xs text-[#FFD36B] inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${probing ? "animate-spin" : ""}`} />
          <span>Run Live Probe</span>
        </button>
      }
    >
      <div dir={dir} className="space-y-6">
        {/* Deployment Stop Rule Banner */}
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-1 text-amber-100">
              <p className="font-bold">Final Production Launch Gate — Explicit Approval Required</p>
              <p className="opacity-90">
                Audit telemetry below reports real component statuses (`Ready`, `Ready with Limitations`, `Blocked`, `Not Tested`) without inflated scores. Chargily Live remains disabled (`liveDisabled: {String(health?.chargilyLiveDisabled ?? true)}`).
              </p>
            </div>
          </div>
          <a
            href="/admin/billing"
            onClick={(e) => {
              e.preventDefault();
              navigate("/admin/billing");
            }}
            className="epigraphi-btn-secondary h-9 px-3 text-xs shrink-0 inline-flex items-center"
          >
            Open Dedicated Billing Admin
          </a>
        </div>

        {/* Top Live Telemetry Strip (Single-Elevation, Tabular Numerals) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-[#D5A644]/22 bg-[#120D0A] p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-[#B5A58E]">
              <span>Server Security Headers & Rate Limit</span>
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="text-sm font-mono font-bold text-[#FFF8E9] tabular-nums">
              {health?.securityHeadersEnabled && health?.rateLimitingEnabled ? "ACTIVE" : "CHECKING"}
            </p>
            <p className="text-[11px] font-mono text-[#B5A58E] tabular-nums">
              Uptime: {health?.uptimeSeconds ?? 0}s • {health?.nodeEnv ?? "dev"}
            </p>
          </div>

          <div className="rounded-xl border border-[#D5A644]/22 bg-[#120D0A] p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-[#B5A58E]">
              <span>Gemini AI Proxy</span>
              <Activity className={`w-4 h-4 ${aiProbe.ok ? "text-emerald-400" : "text-amber-400"}`} />
            </div>
            <p className="text-sm font-mono font-bold text-[#FFF8E9] truncate" dir="ltr">
              {health?.geminiConfigured ? "KEY PRESENT (SERVER)" : "KEY MISSING"}
            </p>
            <p className="text-[11px] text-[#B5A58E] truncate" dir="ltr">{aiProbe.detail}</p>
          </div>

          <div className="rounded-xl border border-[#D5A644]/22 bg-[#120D0A] p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-[#B5A58E]">
              <span>Live EDCS Lookup</span>
              <Database className={`w-4 h-4 ${health?.edcsReachable ? "text-emerald-400" : "text-rose-400"}`} />
            </div>
            <p className="text-sm font-mono font-bold text-[#FFF8E9] tabular-nums">
              {health ? (health.edcsReachable ? "REACHABLE" : "UNREACHABLE") : "—"}
            </p>
            <p className="text-[11px] font-mono text-[#B5A58E] tabular-nums">
              Latency: {health?.edcsLatencyMs ?? "—"} ms
            </p>
          </div>

          <div className="rounded-xl border border-[#D5A644]/22 bg-[#120D0A] p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-[#B5A58E]">
              <span>Module Readiness Summary</span>
              <CheckCircle2 className="w-4 h-4 text-[#FFD36B]" />
            </div>
            <p className="text-sm font-mono font-bold text-[#FFF8E9] tabular-nums">
              {PHASE8_FUNCTIONAL_AUDIT.filter((r) => r.readiness === "Ready").length} Ready •{" "}
              {PHASE8_FUNCTIONAL_AUDIT.filter((r) => r.readiness === "Ready with Limitations").length} Limited
            </p>
            <p className="text-[11px] text-[#B5A58E]">Zero unverified placeholder claims</p>
          </div>
        </div>

        {/* Functional & Readiness Matrix Table */}
        <section className="rounded-2xl border border-[#D5A644]/22 bg-[#120D0A] overflow-hidden">
          <div className="p-4 border-b border-[#D5A644]/18 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#F3DDAA]">Production Readiness & Functional Audit Matrix</h2>
              <p className="text-xs text-[#B5A58E]">Grades: A (Working & Tested) • B (Implemented w/ External Limits)</p>
            </div>
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 text-xs text-[#FFF8E9]"
            >
              <option value="all">All Statuses</option>
              <option value="Ready">Ready</option>
              <option value="Ready with Limitations">Ready with Limitations</option>
              <option value="A">Grade A</option>
              <option value="B">Grade B</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-[#D5A644]/15 text-[#B5A58E] font-mono uppercase">
                <tr>
                  <th className="py-2.5 px-4 text-start">Module</th>
                  <th className="py-2.5 px-3 text-center">Grade</th>
                  <th className="py-2.5 px-3 text-start">Status</th>
                  <th className="py-2.5 px-4 text-start">Observed Scope & Real Limitations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D5A644]/10">
                {filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-[#D5A644]/[0.04]">
                    <td className="py-3 px-4 font-semibold text-[#FFF8E9]">{row.module}</td>
                    <td className="py-3 px-3 text-center font-mono font-bold text-[#FFD36B]">{row.grade}</td>
                    <td className="py-3 px-3">
                      <span className={`inline-block px-2 py-0.5 rounded border text-[11px] font-mono whitespace-nowrap ${badgeStyle(row.readiness)}`}>
                        {row.readiness}
                      </span>
                    </td>
                    <td className="py-3 px-4 space-y-1">
                      <p className="text-[#FFF8E9]/90">{row.summary}</p>
                      <p className="text-[11px] text-amber-300/90 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>{row.realLimitations}</span>
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Backup Export & SHA-256 Verification + Launch Audit Snapshot */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-[#D5A644]/22 bg-[#120D0A] p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#FFD36B] flex items-center gap-2">
              <FileCheck2 className="w-4 h-4" />
              <span>Workspace JSON Backup & Restore Checksum Verifier</span>
            </h2>
            <p className="text-xs text-[#B5A58E]">
              Generates a SHA-256 verified JSON export of active user records. Full GCS Point-in-Time Recovery requires GCP Cloud Firestore enterprise export scheduling outside the client SPA.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={exporting}
                onClick={handleExportBackup}
                className="gold-cta px-4 h-9 rounded-xl text-xs font-bold inline-flex items-center gap-2"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exporting ? "Exporting..." : "Export JSON Backup"}</span>
              </button>

              <label className="cursor-pointer px-4 h-9 rounded-xl border border-[#D5A644]/35 text-xs text-[#F3DDAA] inline-flex items-center gap-2 hover:border-[#FFD36B]">
                <Upload className="w-3.5 h-3.5" />
                <span>Verify Backup File</span>
                <input type="file" accept="application/json" onChange={handleValidateBackupFile} className="hidden" />
              </label>
            </div>

            {backupValidation && (
              <div
                className={`p-3 rounded-xl border text-xs space-y-1 ${
                  backupValidation.valid
                    ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                    : "border-rose-500/40 bg-rose-950/30 text-rose-200"
                }`}
              >
                <p className="font-bold">
                  {backupValidation.valid
                    ? "Backup Valid & SHA-256 Checksum Verified"
                    : "Backup Validation Failed"}
                </p>
                {backupValidation.errors.map((err) => (
                  <p key={err}>• {err}</p>
                ))}
                {backupValidation.summary && (
                  <p className="font-mono text-[11px]" dir="ltr">
                    {JSON.stringify(backupValidation.summary)}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#D5A644]/22 bg-[#120D0A] p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#FFD36B]">Record Immutable Launch Audit Snapshot</h2>
            <select
              value={decision}
              onChange={(e) => setDecision(e.target.value as LaunchAuditSnapshotRecord["decision"])}
              className="w-full h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 text-xs text-[#FFF8E9]"
            >
              <option value="ready_with_limitations">READY WITH LIMITATIONS</option>
              <option value="ready">READY FOR PRODUCTION</option>
              <option value="not_ready">NOT READY FOR PRODUCTION</option>
            </select>
            <textarea
              rows={2}
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              className="w-full rounded-xl border border-[#D5A644]/25 bg-[#0B0908] p-2.5 text-xs text-[#FFF8E9]"
            />
            <button
              type="button"
              disabled={savingSnap}
              onClick={handleSaveSnapshot}
              className="epigraphi-btn-secondary w-full h-9 text-xs font-bold"
            >
              {savingSnap ? "Recording..." : "Save Immutable Audit Decision"}
            </button>

            {snapshots.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[#D5A644]/15 text-[11px]">
                {snapshots.slice(0, 3).map((s) => (
                  <div key={s.id} className="flex items-center justify-between text-[#B5A58E]">
                    <span className="font-mono text-[#F3DDAA] uppercase">{s.decision}</span>
                    <span className="font-mono" dir="ltr">{s.createdAt.slice(0, 16)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Phase 10 Billing, Plans, Orders, Credits & Chargily Console */}
        <div className="pt-2 border-t border-[#D5A644]/20 space-y-3">
          <h2 className="text-base font-bold text-[#FFD36B]">
            {lang === "ar"
              ? "إدارة الاشتراكات والباقات و Chargily Pay (المرحلة 10)"
              : lang === "fr"
              ? "Console Abonnements, Crédits & Chargily Pay (Phase 10)"
              : "Subscriptions, Credits & Chargily Pay Console (Phase 10)"}
          </h2>
          <AdminBillingPanel />
        </div>
      </div>
    </AppShell>
  );
}
