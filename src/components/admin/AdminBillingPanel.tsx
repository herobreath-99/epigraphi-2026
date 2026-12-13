import { useEffect, useState } from "react";
import {
  Crown,
  Receipt,
  Webhook,
  ShieldCheck,
  RefreshCw,
  Save,
  Loader2,
  AlertTriangle,
  Users,
  SlidersHorizontal,
  Plus,
  Search,
  Lock,
} from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  getAdminBillingDashboard,
  reconcileOrderAdmin,
  updateAdminSubscriptionSettings,
  upsertAdminBillingPlan,
  type AdminBillingDashboardDTO,
  type SubscriptionPlanDTO,
} from "@/lib/phase10BillingClient";
import { toast } from "sonner";

type AdminTab = "overview" | "plans" | "subscribers" | "orders" | "settings";

export default function AdminBillingPanel() {
  const { lang, dir } = useLanguage();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [data, setData] = useState<AdminBillingDashboardDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  const [planDrafts, setPlanDrafts] = useState<Record<string, Partial<SubscriptionPlanDTO>>>({});
  const [showNewPlanForm, setShowNewPlanForm] = useState(false);
  const [newPlan, setNewPlan] = useState<Partial<SubscriptionPlanDTO>>({
    slug: "",
    nameAr: "",
    nameFr: "",
    nameEn: "",
    descriptionAr: "",
    descriptionFr: "",
    descriptionEn: "",
    monthlyPriceDzd: 1000,
    annualPriceDzd: 10000,
    monthlyQuota: 10,
    annualMonthlyQuota: 10,
    featuresAr: [],
    featuresFr: [],
    featuresEn: [],
    isFeatured: false,
    badgeAr: "",
    badgeFr: "",
    badgeEn: "",
    isActive: true,
    displayOrder: 4,
  });

  // Search & filter state
  const [subscriberSearch, setSubscriberSearch] = useState("");
  const [subscriberStatusFilter, setSubscriberStatusFilter] = useState<string>("ALL");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("ALL");

  // Settings draft state
  const [trialEnabled, setTrialEnabled] = useState(true);
  const [trialCount, setTrialCount] = useState(1);
  const [systemEnabled, setSystemEnabled] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = await getAdminBillingDashboard();
      setData(res);
      const pMap: Record<string, Partial<SubscriptionPlanDTO>> = {};
      for (const p of res.plans) pMap[p.id] = { ...p };
      setPlanDrafts(pMap);

      if (res.settings) {
        setTrialEnabled(res.settings.trialEnabled);
        setTrialCount(res.settings.trialTranslationCount);
        setSystemEnabled(res.settings.subscriptionSystemEnabled);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load admin subscription dashboard");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const handleSavePlan = async (planId: string) => {
    const draft = planDrafts[planId];
    if (!draft) return;
    setSavingId(planId);
    try {
      await upsertAdminBillingPlan({ ...draft, id: planId });
      toast.success(lang === "ar" ? "تم حفظ تعديلات الباقة" : "Subscription plan updated");
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save plan");
    } finally {
      setSavingId(null);
    }
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlan.slug?.trim() || !newPlan.nameEn?.trim()) {
      toast.error(lang === "ar" ? "أدخل المعرف (slug) واسم الباقة" : "Plan slug and name are required");
      return;
    }
    setSavingId("NEW_PLAN");
    try {
      await upsertAdminBillingPlan(newPlan);
      toast.success(lang === "ar" ? "تم إنشاء الباقة الجديدة" : "New plan created");
      setShowNewPlanForm(false);
      setNewPlan({
        slug: "",
        nameAr: "",
        nameFr: "",
        nameEn: "",
        descriptionAr: "",
        descriptionFr: "",
        descriptionEn: "",
        monthlyPriceDzd: 1000,
        annualPriceDzd: 10000,
        monthlyQuota: 10,
        annualMonthlyQuota: 10,
        featuresAr: [],
        featuresFr: [],
        featuresEn: [],
        isFeatured: false,
        badgeAr: "",
        badgeFr: "",
        badgeEn: "",
        isActive: true,
        displayOrder: (data?.plans.length ?? 3) + 1,
      });
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create plan");
    } finally {
      setSavingId(null);
    }
  };

  const handleReconcile = async (orderId: string) => {
    setSavingId(orderId);
    try {
      await reconcileOrderAdmin(orderId);
      toast.success(lang === "ar" ? "تمت مطابقة الطلب وتفعيله" : "Order reconciled successfully");
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reconciliation failed");
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await updateAdminSubscriptionSettings({
        trialEnabled,
        trialTranslationCount: Math.max(0, Math.min(10, Number(trialCount) || 1)),
        subscriptionSystemEnabled: systemEnabled,
      });
      toast.success(lang === "ar" ? "تم حفظ إعدادات نظام الاشتراكات" : "Subscription settings updated");
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSavingSettings(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="py-12 flex justify-center">
        <Loader2 className="w-8 h-8 text-[#FFD36B] animate-spin" />
      </div>
    );
  }

  const rev = data?.revenueSummary;

  const filteredSubs = (data?.subscriptions || []).filter((sub) => {
    const q = subscriberSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      sub.userId.toLowerCase().includes(q) ||
      sub.planNameEn.toLowerCase().includes(q) ||
      sub.planNameAr.toLowerCase().includes(q);
    const matchesStatus = subscriberStatusFilter === "ALL" || sub.status === subscriberStatusFilter;
    return matchesSearch && matchesStatus;
  });

  const filteredTrials = (data?.freeTrials || []).filter((tr) => {
    const q = subscriberSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(tr.user_id || "").toLowerCase().includes(q) ||
      String(tr.email || "").toLowerCase().includes(q) ||
      String(tr.status || "").toLowerCase().includes(q)
    );
  });

  const filteredOrders = (data?.paymentOrders || []).filter((ord) => {
    const q = orderSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      ord.id.toLowerCase().includes(q) ||
      ord.userId.toLowerCase().includes(q) ||
      (ord.userEmail || "").toLowerCase().includes(q);
    const matchesStatus = orderStatusFilter === "ALL" || ord.status === orderStatusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-5" dir={dir}>
      {/* Sub-navigation Tabs (Clean 5 V2 Tabs — zero Credits/Wallet tabs) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[#D5A644]/25 bg-[#120D0A] p-1">
          {(
            [
              { id: "overview", label: lang === "ar" ? "الإيرادات والمؤشرات" : "Revenue & Health", icon: ShieldCheck },
              { id: "plans", label: lang === "ar" ? "إدارة الباقات" : "Plans CRUD", icon: Crown },
              { id: "subscribers", label: lang === "ar" ? "المشتركون والتجربة" : "Subscribers & Trials", icon: Users },
              { id: "orders", label: lang === "ar" ? "المدفوعات و Webhooks" : "Orders & Webhooks", icon: Receipt },
              { id: "settings", label: lang === "ar" ? "الإعدادات والتدقيق" : "Settings & Audit", icon: SlidersHorizontal },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                tab === item.id
                  ? "bg-gradient-to-r from-[#F3DDAA] via-[#FFD36B] to-[#D5A644] text-[#0B0908]"
                  : "text-[#B5A58E] hover:text-[#FFF8E9]"
              }`}
            >
              <item.icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={loadDashboard}
          className="epigraphi-btn-secondary h-9 px-3 text-xs flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>{lang === "ar" ? "تحديث" : "Refresh"}</span>
        </button>
      </div>

      {/* 1. Overview & Strict Test vs Live Revenue Separation */}
      {tab === "overview" && rev && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-emerald-500/35 bg-[#120D0A] p-4 space-y-1">
              <p className="text-xs text-[#B5A58E]">
                {lang === "ar" ? "الإيرادات الحقيقية (LIVE LOCKED)" : "Confirmed LIVE Revenue (DZD)"}
              </p>
              <p className="text-2xl font-mono font-extrabold text-emerald-300 tabular-nums">
                {rev.confirmedLiveRevenueDzd.toLocaleString()} DZD
              </p>
              <p className="text-[11px] font-mono text-[#B5A58E]">
                {rev.confirmedLiveOrdersCount} live PAID order(s) • Test excluded
              </p>
            </div>

            <div className="rounded-xl border border-amber-500/35 bg-[#120D0A] p-4 space-y-1">
              <p className="text-xs text-[#B5A58E]">
                {lang === "ar" ? "مدفوعات وضع الاختبار (TEST MODE)" : "Test Mode Paid Volume (Excluded)"}
              </p>
              <p className="text-2xl font-mono font-extrabold text-amber-300 tabular-nums">
                {rev.testModeVolumeDzd.toLocaleString()} DZD
              </p>
              <p className="text-[11px] font-mono text-[#B5A58E]">
                {rev.testModePaidOrdersCount} test order(s) • Non-revenue
              </p>
            </div>

            <div className="rounded-xl border border-[#D5A644]/25 bg-[#120D0A] p-4 space-y-1">
              <p className="text-xs text-[#B5A58E]">{lang === "ar" ? "طلبات قيد الانتظار / مرفوضة" : "Pending / Failed Orders"}</p>
              <p className="text-2xl font-mono font-extrabold text-[#FFF8E9] tabular-nums">
                {rev.pendingOrdersCount} / {rev.failedOrCancelledCount}
              </p>
              <p className="text-[11px] font-mono text-[#B5A58E]">Awaiting webhook or cancelled</p>
            </div>

            <div className="rounded-xl border border-[#D5A644]/25 bg-[#120D0A] p-4 space-y-1">
              <p className="text-xs text-[#B5A58E]">{lang === "ar" ? "طلبات تحتاج مطابقة" : "Needs Reconciliation"}</p>
              <p className="text-2xl font-mono font-extrabold text-[#FFD36B] tabular-nums">
                {rev.needsReconciliationCount}
              </p>
              <p className="text-[11px] text-[#B5A58E]">Inspect in Orders tab</p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 text-xs text-amber-100 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-amber-200">
                CHARGILY_MODE = "TEST" · CHARGILY_LIVE_ENABLED = false · LIVE_PAYMENT_ACTIVATION_APPROVED = false
              </p>
              <p>
                {lang === "ar"
                  ? "نظام الدفع مقفول حصرياً على وضع الاختبار (TEST MODE ONLY). أي محاولة استخدام مفتاح live_ أو Webhook حقيقي تُرفض برمز 403 CHARGILY_LIVE_MODE_LOCKED."
                  : "Payment gateway is strictly locked to TEST MODE ONLY until explicit user approval. Any live_ key or live webhook returns HTTP 403 CHARGILY_LIVE_MODE_LOCKED."}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 2. Plans CRUD */}
      {tab === "plans" && data && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#F3DDAA]">
              {lang === "ar" ? "تعديل وإنشاء الباقات (Dynamic DB Catalog)" : "Subscription Plans Catalog"}
            </h3>
            <button
              type="button"
              onClick={() => setShowNewPlanForm((v) => !v)}
              className="epigraphi-btn-secondary h-9 px-3 text-xs flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5 text-[#FFD36B]" />
              <span>{lang === "ar" ? "إضافة باقة جديدة" : "Create New Plan"}</span>
            </button>
          </div>

          {showNewPlanForm && (
            <form onSubmit={handleCreatePlan} className="rounded-2xl border border-[#FFD36B]/45 bg-[#120D0A] p-5 space-y-3 text-xs">
              <h4 className="font-bold text-[#FFD36B]">
                {lang === "ar" ? "إنشاء باقة اشتراك جديدة" : "Create New Subscription Plan"}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  placeholder="slug (e.g. institution)"
                  value={newPlan.slug || ""}
                  onChange={(e) => setNewPlan((p) => ({ ...p, slug: e.target.value }))}
                  className="h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 text-[#FFF8E9] font-mono"
                />
                <input
                  type="text"
                  required
                  placeholder="Name (AR)"
                  value={newPlan.nameAr || ""}
                  onChange={(e) => setNewPlan((p) => ({ ...p, nameAr: e.target.value }))}
                  className="h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 text-[#FFF8E9]"
                />
                <input
                  type="text"
                  required
                  placeholder="Name (FR)"
                  value={newPlan.nameFr || ""}
                  onChange={(e) => setNewPlan((p) => ({ ...p, nameFr: e.target.value }))}
                  className="h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 text-[#FFF8E9]"
                />
                <input
                  type="text"
                  required
                  placeholder="Name (EN)"
                  value={newPlan.nameEn || ""}
                  onChange={(e) => setNewPlan((p) => ({ ...p, nameEn: e.target.value }))}
                  className="h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 text-[#FFF8E9]"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <input
                  type="number"
                  min={1}
                  value={newPlan.monthlyPriceDzd ?? 1000}
                  onChange={(e) => setNewPlan((p) => ({ ...p, monthlyPriceDzd: Number(e.target.value) }))}
                  placeholder="Monthly DZD"
                  className="h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 font-mono text-[#FFD36B]"
                />
                <input
                  type="number"
                  min={1}
                  value={newPlan.annualPriceDzd ?? 10000}
                  onChange={(e) => setNewPlan((p) => ({ ...p, annualPriceDzd: Number(e.target.value) }))}
                  placeholder="Annual DZD"
                  className="h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 font-mono text-[#FFD36B]"
                />
                <input
                  type="number"
                  min={1}
                  value={newPlan.monthlyQuota ?? 10}
                  onChange={(e) => setNewPlan((p) => ({ ...p, monthlyQuota: Number(e.target.value) }))}
                  placeholder="Monthly Quota"
                  className="h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 font-mono text-[#FFF8E9]"
                />
                <input
                  type="number"
                  min={1}
                  value={newPlan.annualMonthlyQuota ?? 10}
                  onChange={(e) => setNewPlan((p) => ({ ...p, annualMonthlyQuota: Number(e.target.value) }))}
                  placeholder="Annual Monthly Quota"
                  className="h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 font-mono text-[#FFF8E9]"
                />
              </div>
              <button
                type="submit"
                disabled={savingId === "NEW_PLAN"}
                className="gold-cta h-9 px-4 rounded-xl font-bold"
              >
                {savingId === "NEW_PLAN" ? "Creating..." : lang === "ar" ? "حفظ الباقة الجديدة" : "Create Plan"}
              </button>
            </form>
          )}

          {data.plans.map((plan) => {
            const draft = planDrafts[plan.id] || plan;
            return (
              <div key={plan.id} className="rounded-2xl border border-[#D5A644]/25 bg-[#120D0A] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-mono text-[#D5A644]">
                      {plan.id} · {plan.slug}
                    </span>
                    <h3 className="text-base font-bold text-[#FFF8E9]">{draft.nameAr || draft.nameEn}</h3>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-[#F3DDAA]">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.isFeatured)}
                        onChange={(e) =>
                          setPlanDrafts((prev) => ({ ...prev, [plan.id]: { ...draft, isFeatured: e.target.checked } }))
                        }
                      />
                      <span>{lang === "ar" ? "باقة مميزة" : "Featured"}</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.isActive)}
                        onChange={(e) =>
                          setPlanDrafts((prev) => ({ ...prev, [plan.id]: { ...draft, isActive: e.target.checked } }))
                        }
                      />
                      <span>{lang === "ar" ? "نشطة" : "Active"}</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Name (AR)</label>
                    <input
                      type="text"
                      value={draft.nameAr || ""}
                      onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [plan.id]: { ...draft, nameAr: e.target.value } }))}
                      className="w-full h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 text-[#FFF8E9]"
                    />
                  </div>
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Name (FR)</label>
                    <input
                      type="text"
                      value={draft.nameFr || ""}
                      onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [plan.id]: { ...draft, nameFr: e.target.value } }))}
                      className="w-full h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 text-[#FFF8E9]"
                    />
                  </div>
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Name (EN)</label>
                    <input
                      type="text"
                      value={draft.nameEn || ""}
                      onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [plan.id]: { ...draft, nameEn: e.target.value } }))}
                      className="w-full h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 text-[#FFF8E9]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Monthly Price (DZD)</label>
                    <input
                      type="number"
                      min={1}
                      value={draft.monthlyPriceDzd ?? 0}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [plan.id]: { ...draft, monthlyPriceDzd: Number(e.target.value) },
                        }))
                      }
                      className="w-full h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 font-mono text-[#FFD36B]"
                    />
                  </div>
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Annual Price (DZD)</label>
                    <input
                      type="number"
                      min={1}
                      value={draft.annualPriceDzd ?? 0}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [plan.id]: { ...draft, annualPriceDzd: Number(e.target.value) },
                        }))
                      }
                      className="w-full h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 font-mono text-[#FFD36B]"
                    />
                  </div>
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Monthly Quota</label>
                    <input
                      type="number"
                      min={1}
                      value={draft.monthlyQuota ?? 1}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [plan.id]: { ...draft, monthlyQuota: Number(e.target.value) },
                        }))
                      }
                      className="w-full h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 font-mono text-[#FFF8E9]"
                    />
                  </div>
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Annual Monthly Quota</label>
                    <input
                      type="number"
                      min={1}
                      value={draft.annualMonthlyQuota ?? 1}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [plan.id]: { ...draft, annualMonthlyQuota: Number(e.target.value) },
                        }))
                      }
                      className="w-full h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 font-mono text-[#FFF8E9]"
                    />
                  </div>
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Order</label>
                    <input
                      type="number"
                      min={1}
                      value={draft.displayOrder ?? 1}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [plan.id]: { ...draft, displayOrder: Number(e.target.value) },
                        }))
                      }
                      className="w-full h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 font-mono text-[#FFF8E9]"
                    />
                  </div>
                </div>

                {/* Badges */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Badge (AR)</label>
                    <input
                      type="text"
                      value={draft.badgeAr || ""}
                      onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [plan.id]: { ...draft, badgeAr: e.target.value } }))}
                      className="w-full h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 text-[#FFF8E9]"
                    />
                  </div>
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Badge (FR)</label>
                    <input
                      type="text"
                      value={draft.badgeFr || ""}
                      onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [plan.id]: { ...draft, badgeFr: e.target.value } }))}
                      className="w-full h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 text-[#FFF8E9]"
                    />
                  </div>
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Badge (EN)</label>
                    <input
                      type="text"
                      value={draft.badgeEn || ""}
                      onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [plan.id]: { ...draft, badgeEn: e.target.value } }))}
                      className="w-full h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-3 text-[#FFF8E9]"
                    />
                  </div>
                </div>

                {/* Features Textareas (one per line) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Features (AR, 1/line)</label>
                    <textarea
                      rows={3}
                      value={(draft.featuresAr || []).join("\n")}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [plan.id]: { ...draft, featuresAr: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) },
                        }))
                      }
                      className="w-full rounded-lg border border-[#D5A644]/25 bg-[#0B0908] p-2.5 text-[#FFF8E9]"
                    />
                  </div>
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Features (FR, 1/line)</label>
                    <textarea
                      rows={3}
                      value={(draft.featuresFr || []).join("\n")}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [plan.id]: { ...draft, featuresFr: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) },
                        }))
                      }
                      className="w-full rounded-lg border border-[#D5A644]/25 bg-[#0B0908] p-2.5 text-[#FFF8E9]"
                    />
                  </div>
                  <div>
                    <label className="text-[#B5A58E] block mb-1">Features (EN, 1/line)</label>
                    <textarea
                      rows={3}
                      value={(draft.featuresEn || []).join("\n")}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [plan.id]: { ...draft, featuresEn: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) },
                        }))
                      }
                      className="w-full rounded-lg border border-[#D5A644]/25 bg-[#0B0908] p-2.5 text-[#FFF8E9]"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingId === plan.id}
                    onClick={() => handleSavePlan(plan.id)}
                    className="gold-cta h-9 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    {savingId === plan.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{lang === "ar" ? "حفظ تعديلات الباقة" : "Save Plan"}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 3. Subscribers & Free Trials */}
      {tab === "subscribers" && data && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#B5A58E] absolute start-3 top-2.5" />
              <input
                type="text"
                value={subscriberSearch}
                onChange={(e) => setSubscriberSearch(e.target.value)}
                placeholder={lang === "ar" ? "ابحث بمعرف المستخدم أو البريد أو الباقة..." : "Search UID, email, or plan..."}
                className="w-full h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908] ps-9 pe-3 text-[#FFF8E9]"
              />
            </div>
            <select
              value={subscriberStatusFilter}
              onChange={(e) => setSubscriberStatusFilter(e.target.value)}
              className="h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908] px-3 text-[#FFF8E9]"
            >
              <option value="ALL">ALL STATUSES</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="SCHEDULED">SCHEDULED</option>
              <option value="EXPIRED">EXPIRED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
          </div>

          <div className="rounded-2xl border border-[#D5A644]/22 bg-[#120D0A] p-4 space-y-2">
            <h3 className="font-bold text-[#F3DDAA]">
              {lang === "ar" ? "الاشتراكات المسجلة" : "Subscriptions"} ({filteredSubs.length})
            </h3>
            {filteredSubs.length === 0 ? (
              <p className="text-[#B5A58E]">{lang === "ar" ? "لا توجد اشتراكات مطابقة." : "No matching subscriptions."}</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {filteredSubs.map((sub) => (
                  <div
                    key={sub.id}
                    className="rounded-xl border border-[#D5A644]/15 bg-[#0B0908]/70 p-3 flex flex-wrap justify-between gap-2"
                  >
                    <div>
                      <p className="font-mono text-[#FFF8E9]">
                        {sub.userId} · {sub.planNameEn} ({sub.billingCycle})
                      </p>
                      <p className="text-[11px] font-mono text-[#B5A58E]">
                        {sub.startsAt.slice(0, 10)} → {sub.expiresAt.slice(0, 10)} • Rem:{" "}
                        {sub.currentPeriod?.quotaRemaining ?? "—"}/{sub.monthlyQuota}
                        {sub.nextQuotaResetAt ? ` • Reset: ${sub.nextQuotaResetAt.slice(0, 10)}` : ""}
                      </p>
                    </div>
                    <span className="font-mono px-2 py-0.5 rounded bg-[#302014] text-[#FFD36B] h-fit">{sub.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#D5A644]/22 bg-[#120D0A] p-4 space-y-2">
            <h3 className="font-bold text-[#F3DDAA]">
              {lang === "ar" ? "حالة الترجمة المجانية للمستخدمين" : "Account Free Trials"} ({filteredTrials.length})
            </h3>
            {filteredTrials.length === 0 ? (
              <p className="text-[#B5A58E]">{lang === "ar" ? "لا توجد سجلات تجارب مطابقة." : "No matching free trial records."}</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {filteredTrials.map((tr) => (
                  <div
                    key={String(tr.user_id)}
                    className="rounded-xl border border-[#D5A644]/15 bg-[#0B0908]/70 p-3 flex flex-wrap justify-between gap-2 font-mono text-[11px]"
                  >
                    <div>
                      <p className="text-[#FFF8E9]">
                        {String(tr.user_id)} {tr.email ? `(${String(tr.email)})` : ""}
                      </p>
                      <p className="text-[#B5A58E]">
                        Attempts: {String(tr.attempts_count ?? 0)} {tr.used_at ? `• Used: ${String(tr.used_at).slice(0, 16)}` : ""}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-[#1B120D] border border-[#D5A644]/25 text-[#F3DDAA] h-fit">
                      {String(tr.status)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. Orders & Webhook Events */}
      {tab === "orders" && data && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#B5A58E] absolute start-3 top-2.5" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder={lang === "ar" ? "ابحث برقم الطلب أو المستخدم..." : "Search order ID, UID, or email..."}
                className="w-full h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908] ps-9 pe-3 text-[#FFF8E9]"
              />
            </div>
            <select
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value)}
              className="h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908] px-3 text-[#FFF8E9]"
            >
              <option value="ALL">ALL ORDERS</option>
              <option value="PAID">PAID</option>
              <option value="PENDING">PENDING</option>
              <option value="FAILED">FAILED</option>
              <option value="CANCELLED">CANCELLED</option>
              <option value="EXPIRED">EXPIRED</option>
            </select>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[#D5A644]/22 bg-[#120D0A] p-4 space-y-2">
              <h3 className="font-bold text-[#F3DDAA] flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-[#FFD36B]" />
                <span>Payment Orders ({filteredOrders.length})</span>
              </h3>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {filteredOrders.map((ord) => (
                  <div key={ord.id} className="rounded-xl border border-[#D5A644]/15 bg-[#0B0908]/75 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#FFF8E9]">{ord.id}</span>
                      <span className="font-mono text-[#FFD36B]">
                        {ord.amountDzd.toLocaleString()} DZD ({ord.mode.toUpperCase()})
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-[#B5A58E]">
                      User: {ord.userId} • Status: {ord.status} • Fulfillment: {ord.fulfillmentStatus}
                    </p>
                    {ord.status === "PAID" && ord.fulfillmentStatus !== "fulfilled" && (
                      <button
                        type="button"
                        disabled={savingId === ord.id}
                        onClick={() => handleReconcile(ord.id)}
                        className="epigraphi-btn-secondary h-8 px-3 text-[11px]"
                      >
                        Reconcile Paid Order
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[#D5A644]/22 bg-[#120D0A] p-4 space-y-2">
              <h3 className="font-bold text-[#F3DDAA] flex items-center gap-1.5">
                <Webhook className="w-4 h-4 text-[#FFD36B]" />
                <span>Chargily Webhook Events ({data.paymentEvents.length})</span>
              </h3>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {data.paymentEvents.map((ev) => (
                  <div key={String(ev.id)} className="rounded-xl border border-[#D5A644]/15 bg-[#0B0908]/75 p-3 font-mono text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-[#FFF8E9]">{String(ev.event_type)}</span>
                      <span className={Number(ev.signature_valid) ? "text-emerald-300" : "text-rose-300"}>
                        sig={Number(ev.signature_valid) ? "VALID" : "INVALID"}
                      </span>
                    </div>
                    <p className="text-[#B5A58E] truncate">
                      evt: {String(ev.event_id)} · ord: {String(ev.order_id || "—")}
                    </p>
                    {ev.processing_error && <p className="text-rose-300">err: {String(ev.processing_error)}</p>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Settings & Audit Trail */}
      {tab === "settings" && data && (
        <div className="space-y-4 text-xs">
          <form onSubmit={handleSaveSettings} className="rounded-2xl border border-[#D5A644]/25 bg-[#120D0A] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-[#F3DDAA] flex items-center gap-1.5">
                <SlidersHorizontal className="w-4 h-4 text-[#FFD36B]" />
                <span>{lang === "ar" ? "إعدادات نظام الاشتراكات V2" : "Subscription V2 Global Settings"}</span>
              </h3>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-950/35 font-mono text-[11px] text-amber-200">
                <Lock className="w-3 h-3" />
                <span>CHARGILY_MODE: TEST (LOCKED)</span>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <label className="rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/75 p-3.5 flex items-center justify-between gap-2">
                <span className="text-[#FFF8E9] font-semibold">
                  {lang === "ar" ? "تفعيل نظام الاشتراكات" : "Subscription System Enabled"}
                </span>
                <input
                  type="checkbox"
                  checked={systemEnabled}
                  onChange={(e) => setSystemEnabled(e.target.checked)}
                />
              </label>

              <label className="rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/75 p-3.5 flex items-center justify-between gap-2">
                <span className="text-[#FFF8E9] font-semibold">
                  {lang === "ar" ? "تفعيل الترجمة المجانية الواحدة" : "Account Free Trial Enabled"}
                </span>
                <input
                  type="checkbox"
                  checked={trialEnabled}
                  onChange={(e) => setTrialEnabled(e.target.checked)}
                />
              </label>

              <div className="rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/75 p-3.5 flex items-center justify-between gap-2">
                <span className="text-[#FFF8E9] font-semibold">
                  {lang === "ar" ? "عدد الترجمات التجريبية" : "Trial Quota Count"}
                </span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={trialCount}
                  onChange={(e) => setTrialCount(Number(e.target.value))}
                  className="w-20 h-8 rounded-lg border border-[#D5A644]/30 bg-[#120D0A] px-2 font-mono text-center text-[#FFD36B]"
                />
              </div>
            </div>

            <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-3 flex items-center gap-2 text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
              <span>
                {lang === "ar"
                  ? "الدفع الحقيقي (LIVE MODE) مقفول برمجياً على الخادم ولن يتم تفعيله إلا بعد موافقتك الصريحة وتمرير التحقق الكامل."
                  : "Chargily Live Mode is code-locked (CHARGILY_LIVE_ENABLED = false) and cannot be toggled from UI."}
              </span>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="gold-cta h-9 px-4 rounded-xl font-bold inline-flex items-center gap-1.5"
            >
              {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{lang === "ar" ? "حفظ الإعدادات" : "Save Settings"}</span>
            </button>
          </form>

          <div className="rounded-2xl border border-[#D5A644]/22 bg-[#120D0A] p-4 space-y-2">
            <h3 className="font-bold text-[#F3DDAA]">
              {lang === "ar" ? "سجل التدقيق المالي والاشتراكات" : "Billing & Subscription Audit Trail"} ({data.auditLogs.length})
            </h3>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {data.auditLogs.map((log) => (
                <div key={String(log.id)} className="rounded-xl border border-[#D5A644]/15 bg-[#0B0908]/75 p-3 font-mono text-[11px]">
                  <div className="flex justify-between text-[#F3DDAA]">
                    <span>{String(log.action)}</span>
                    <span className="text-[#B5A58E]">{String(log.created_at).slice(0, 19)}</span>
                  </div>
                  <p className="text-[#B5A58E]">
                    Actor: {String(log.actor_id)} • Entity: {String(log.entity_type)}:{String(log.entity_id)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
