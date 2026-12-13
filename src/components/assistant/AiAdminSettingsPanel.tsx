import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  DEFAULT_AI_SETTINGS,
  getGlobalAiSettings,
  listAiUsageLogs,
  saveGlobalAiSettingsAdmin,
  type AiSettingsRecord,
  type AiUsageLogRecord,
} from "@/lib/phase7Store";
import { testEpigraphiAiConnection, type AiConnectionDiagnostics } from "@/lib/epigraphiApi";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";

interface AiAdminSettingsPanelProps {
  adminUserId: string;
}

export default function AiAdminSettingsPanel({ adminUserId }: AiAdminSettingsPanelProps) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const [settings, setSettings] = useState<AiSettingsRecord>(DEFAULT_AI_SETTINGS);
  const [logs, setLogs] = useState<AiUsageLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [diagnostics, setDiagnostics] = useState<AiConnectionDiagnostics | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cfg, usageLogs] = await Promise.all([
        getGlobalAiSettings(),
        listAiUsageLogs(adminUserId, true).catch(() => []),
      ]);
      setSettings(cfg);
      setLogs(usageLogs);
    } finally {
      setLoading(false);
    }
  }, [adminUserId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveGlobalAiSettingsAdmin(adminUserId, {
        enabled: settings.enabled,
        defaultModel: settings.defaultModel,
        maxResponseMode: settings.maxResponseMode,
        freeChatEnabled: settings.freeChatEnabled,
        toolCreditCost: settings.toolCreditCost,
        dailyFreeLimitPerUser: settings.dailyFreeLimitPerUser,
        enableLocalRag: settings.enableLocalRag,
        enableEdcsRag: settings.enableEdcsRag,
        enableCommunityRag: settings.enableCommunityRag,
        showBetaBanner: settings.showBetaBanner,
      });
      toast.success(isAr ? "تم حفظ إعدادات المساعد الذكي بنجاح." : "AI settings saved globally.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save AI settings");
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      const result = await testEpigraphiAiConnection(settings.defaultModel);
      setDiagnostics(result);
      if (result.geminiOk) {
        toast.success(isAr ? "الاتصال المباشر بنموذج Gemini يعمل بنجاح." : "Live Gemini connection succeeded.");
      } else {
        toast.error(result.geminiError || "Gemini connection test failed");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Diagnostics failed");
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="epigraphi-glass p-8 flex justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#FFD36B]" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="epigraphi-glass p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D5A644]/15 pb-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#FFD36B]" />
            <div>
              <h3 className="text-sm font-bold text-[#F3DDAA]">
                {isAr ? "إدارة Epigraphi AI والاتصال (للمشرف)" : "Epigraphi AI Admin Controls & Live Health"}
              </h3>
              <p className="text-[11px] text-[#B5A58E]">
                {isAr
                  ? "مفتاح Gemini API محفوظ حصرياً على الخادم ولا يظهر أو يُخزّن في الواجهة."
                  : "GEMINI_API_KEY lives strictly server-side in environment variables and is never rendered in UI."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing}
            className="epigraphi-btn-secondary flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5 text-[#FFD36B]" />}
            <span>{isAr ? "فحص الاتصال الحي (Gemini + EDCS)" : "Live Ping Test (Gemini + EDCS)"}</span>
          </button>
        </div>

        {diagnostics && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/70 p-3.5 text-xs">
            <div className="flex items-start gap-2.5">
              {diagnostics.geminiOk ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-semibold text-[#FFF8E9]">
                  Gemini ({diagnostics.activeModel}) ·{" "}
                  <span className="font-mono tabular-nums">
                    {diagnostics.geminiLatencyMs !== null ? `${diagnostics.geminiLatencyMs}ms` : "—"}
                  </span>
                </p>
                <p className="text-[11px] text-[#B5A58E]">
                  {diagnostics.geminiOk
                    ? isAr
                      ? "مفتاح الخادم نشط والنموذج يستجيب."
                      : "Server key verified & model responsive."
                    : diagnostics.geminiError}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              {diagnostics.edcsOk ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-semibold text-[#FFF8E9]">
                  EDCS Live Corpus ·{" "}
                  <span className="font-mono tabular-nums">
                    {diagnostics.edcsLatencyMs !== null ? `${diagnostics.edcsLatencyMs}ms` : "—"}
                  </span>
                </p>
                <p className="text-[11px] text-[#B5A58E]">
                  {diagnostics.edcsOk
                    ? isAr
                      ? "قاعدة EDCS متصلة وجاهزة للاسترجاع."
                      : "edcs.hist.uzh.ch reachable for live grounding."
                    : diagnostics.edcsError}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <label className="flex items-center justify-between gap-3 rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/60 px-3.5 py-2.5">
            <span className="text-[#FFF8E9]">{isAr ? "تفعيل المساعد الذكي عالمياً" : "Enable Epigraphi AI Globally"}</span>
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => setSettings((s) => ({ ...s, enabled: e.target.checked }))}
              className="accent-[#FFD36B] w-4 h-4"
            />
          </label>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/60 px-3.5 py-2.5">
            <span className="text-[#FFF8E9]">{isAr ? "الدردشة العامة مجانية" : "Free General Chat"}</span>
            <input
              type="checkbox"
              checked={settings.freeChatEnabled}
              onChange={(e) => setSettings((s) => ({ ...s, freeChatEnabled: e.target.checked }))}
              className="accent-[#FFD36B] w-4 h-4"
            />
          </label>

          <div className="space-y-1.5">
            <span className="text-[#B5A58E] block">{isAr ? "النموذج الافتراضي" : "Default Gemini Model"}</span>
            <select
              value={settings.defaultModel}
              onChange={(e) =>
                setSettings((s) => ({ ...s, defaultModel: e.target.value as AiSettingsRecord["defaultModel"] }))
              }
              className="w-full h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/85 px-3 text-[#FFF8E9]"
            >
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (Balanced Epigraphic Core)</option>
              <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Fast Assistant)</option>
              <option value="gemini-4-neon">gemini-4-neon (Deep Reasoning)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <span className="text-[#B5A58E] block">{isAr ? "طول وتفصيل الإجابة" : "Response Depth Mode"}</span>
            <select
              value={settings.maxResponseMode}
              onChange={(e) =>
                setSettings((s) => ({ ...s, maxResponseMode: e.target.value as AiSettingsRecord["maxResponseMode"] }))
              }
              className="w-full h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/85 px-3 text-[#FFF8E9]"
            >
              <option value="concise">{isAr ? "مختصر ومباشر" : "Concise"}</option>
              <option value="balanced">{isAr ? "متوازن علمياً" : "Balanced"}</option>
              <option value="scholarly_detailed">{isAr ? "تحليل أكاديمي مفصل" : "Scholarly Detailed"}</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <span className="text-[#B5A58E] block">
              {isAr ? "تكلفة الأدوات البحثية المتخصصة (رصيد)" : "Specialized Tool Credit Cost (0 = Free)"}
            </span>
            <input
              type="number"
              min={0}
              max={10}
              value={settings.toolCreditCost}
              onChange={(e) => setSettings((s) => ({ ...s, toolCreditCost: Number(e.target.value || 0) }))}
              className="w-full h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/85 px-3 font-mono tabular-nums text-[#FFF8E9]"
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-[#B5A58E] block">
              {isAr ? "الحد اليومي لكل مستخدم" : "Daily Request Cap Per User"}
            </span>
            <input
              type="number"
              min={1}
              max={500}
              value={settings.dailyFreeLimitPerUser}
              onChange={(e) => setSettings((s) => ({ ...s, dailyFreeLimitPerUser: Number(e.target.value || 80) }))}
              className="w-full h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/85 px-3 font-mono tabular-nums text-[#FFF8E9]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2">
          <label className="flex items-center justify-between gap-2 rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/60 px-3 py-2">
            <span>{isAr ? "استرجاع محلي (RAG)" : "Local Archive & Sites RAG"}</span>
            <input
              type="checkbox"
              checked={settings.enableLocalRag}
              onChange={(e) => setSettings((s) => ({ ...s, enableLocalRag: e.target.checked }))}
              className="accent-[#FFD36B]"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/60 px-3 py-2">
            <span>{isAr ? "ربط EDCS المباشر" : "Live EDCS Grounding"}</span>
            <input
              type="checkbox"
              checked={settings.enableEdcsRag}
              onChange={(e) => setSettings((s) => ({ ...s, enableEdcsRag: e.target.checked }))}
              className="accent-[#FFD36B]"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/60 px-3 py-2">
            <span>{isAr ? "استرجاع المجتمع العلمي" : "Published Community RAG"}</span>
            <input
              type="checkbox"
              checked={settings.enableCommunityRag}
              onChange={(e) => setSettings((s) => ({ ...s, enableCommunityRag: e.target.checked }))}
              className="accent-[#FFD36B]"
            />
          </label>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="gold-cta h-10 px-5 rounded-xl text-xs font-bold flex items-center gap-2"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{isAr ? "حفظ الإعدادات" : "Save AI Configuration"}</span>
          </button>
        </div>
      </div>

      {/* Recent Usage & Error Telemetry for Admins */}
      <div className="epigraphi-glass p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-[#F3DDAA]">
            <Database className="w-4 h-4 text-[#FFD36B]" />
            <span>{isAr ? "سجل استخدام المساعد والأخطاء (آخر 120 عملية)" : "Recent AI Usage & Error Logs"}</span>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="text-xs text-[#B5A58E] hover:text-[#FFD36B] flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isAr ? "تحديث" : "Refresh"}</span>
          </button>
        </div>
        {logs.length === 0 ? (
          <p className="text-xs text-[#B5A58E] py-4 text-center">
            {isAr ? "لا توجد عمليات مسجلة بعد." : "No AI usage entries recorded yet."}
          </p>
        ) : (
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-start text-[11px]">
              <thead>
                <tr className="border-b border-[#D5A644]/20 text-[#B5A58E]">
                  <th className="py-2 px-2 text-start">Tool</th>
                  <th className="py-2 px-2 text-start">Model</th>
                  <th className="py-2 px-2 text-start">Status</th>
                  <th className="py-2 px-2 text-start">Credits</th>
                  <th className="py-2 px-2 text-start">Sources</th>
                  <th className="py-2 px-2 text-start">Time</th>
                </tr>
              </thead>
              <tbody>
                {logs.slice(0, 25).map((l) => (
                  <tr key={l.id} className="border-b border-[#D5A644]/10 text-[#FFF8E9]">
                    <td className="py-1.5 px-2 font-mono">{l.tool}</td>
                    <td className="py-1.5 px-2 font-mono text-[#B5A58E]">{l.model}</td>
                    <td className="py-1.5 px-2">
                      <span
                        className={
                          l.status === "success"
                            ? "text-emerald-300"
                            : l.status === "refunded"
                            ? "text-amber-300"
                            : "text-rose-300"
                        }
                      >
                        {l.status}
                      </span>
                    </td>
                    <td className="py-1.5 px-2 font-mono tabular-nums">{l.creditsCharged}</td>
                    <td className="py-1.5 px-2 font-mono tabular-nums">{l.sourceCount}</td>
                    <td className="py-1.5 px-2 font-mono text-[#B5A58E]">{l.createdAt.slice(0, 16).replace("T", " ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
