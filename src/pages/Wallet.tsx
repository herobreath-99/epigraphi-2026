import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Coins,
  Copy,
  Check,
  Upload,
  Send,
  ShieldCheck,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  Receipt,
  AlertTriangle,
  History,
  Crown,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  CCP_BENEFICIARY_INFO,
  CREDIT_PACKAGES,
  checkIsAdmin,
  ensureWallet,
  listAllCcpRequestsAdmin,
  listUserCcpRequests,
  listWalletTransactions,
  reviewCcpRequestAdmin,
  submitCcpRequest,
  subscribeWallet,
  type CcpRequestRecord,
  type CreditPackage,
  type WalletRecord,
  type WalletTransactionRecord,
} from "@/lib/firestoreStore";
import { toast } from "sonner";
import { AnimatePresence, motion } from "framer-motion";
import { SectionFadeIn } from "@/components/layout/PageTransition";

const Wallet = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, lang, dir } = useLanguage();

  const [wallet, setWallet] = useState<WalletRecord | null>(null);
  const [transactions, setTransactions] = useState<WalletTransactionRecord[]>([]);
  const [myRequests, setMyRequests] = useState<CcpRequestRecord[]>([]);
  const [adminRequests, setAdminRequests] = useState<CcpRequestRecord[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  const [selectedPkg, setSelectedPkg] = useState<CreditPackage>(CREDIT_PACKAGES[0]);
  const [ccpReference, setCcpReference] = useState("");
  const [senderAccount, setSenderAccount] = useState("");
  const [receiptNote, setReceiptNote] = useState("");
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [previewReceiptModal, setPreviewReceiptModal] = useState<string | null>(null);

  const loadWalletData = useCallback(async () => {
    if (!user?.uid) return;
    setLoading(true);
    try {
      const [w, txList, reqList, adminFlag] = await Promise.all([
        ensureWallet(user.uid),
        listWalletTransactions(user.uid),
        listUserCcpRequests(user.uid),
        checkIsAdmin({ uid: user.uid, email: user.email }),
      ]);
      setWallet(w);
      setTransactions(txList);
      setMyRequests(reqList);
      setIsAdmin(adminFlag);
      if (adminFlag) {
        const allReqs = await listAllCcpRequestsAdmin();
        setAdminRequests(allReqs);
      }
    } catch (err) {
      console.error("Failed to load wallet data:", err);
      toast.error(lang === "ar" ? "تعذر تحميل بيانات المحفظة." : "Failed to load wallet data.");
    } finally {
      setLoading(false);
    }
  }, [user?.uid, user?.email, lang]);

  useEffect(() => {
    loadWalletData();
  }, [loadWalletData]);

  useEffect(() => {
    if (!user?.uid) return;
    const unsub = subscribeWallet(user.uid, (w) => {
      if (w) setWallet(w);
    });
    return () => unsub();
  }, [user?.uid]);

  const copyValue = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1800);
      toast.success(t("common", "copied"));
    } catch {
      toast.error(lang === "ar" ? "تعذر النسخ" : "Copy failed");
    }
  };

  const handleReceiptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error(lang === "ar" ? "يرجى اختيار صورة واضحة لوصل التحويل." : "Please upload an image receipt.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setReceiptPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitCcp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) return;
    if (!ccpReference.trim()) {
      toast.error(lang === "ar" ? "أدخل رقم العملية أو مرجع التحويل البريدي." : "Enter the CCP transfer reference.");
      return;
    }

    setSubmitting(true);
    try {
      await submitCcpRequest(user.uid, {
        userEmail: user.email,
        userName: user.displayName,
        packageId: selectedPkg.id,
        credits: selectedPkg.credits,
        amountDzd: selectedPkg.amountDzd,
        reference: ccpReference.trim(),
        senderAccount: senderAccount.trim() || null,
        receiptNote: receiptNote.trim() || null,
        receiptImageUrl: receiptPreview,
      });
      toast.success(
        lang === "ar"
          ? "تم إرسال طلب شحن CCP للمراجعة اليدوية بنجاح."
          : lang === "fr"
          ? "Demande CCP envoyée pour vérification manuelle."
          : "CCP recharge request submitted for manual review.",
      );
      setCcpReference("");
      setSenderAccount("");
      setReceiptNote("");
      setReceiptPreview(null);
      await loadWalletData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit request");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminReview = async (reqId: string, decision: "approved" | "rejected") => {
    if (!user?.uid) return;
    setReviewingId(reqId);
    try {
      await reviewCcpRequestAdmin(user.uid, reqId, decision, adminNotes[reqId] || undefined);
      toast.success(
        decision === "approved"
          ? lang === "ar"
            ? "تم قبول الطلب وإضافة الرصيد للمستخدم."
            : "Request approved and credits added."
          : lang === "ar"
          ? "تم رفض الطلب."
          : "Request rejected.",
      );
      await loadWalletData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Review action failed");
    } finally {
      setReviewingId(null);
    }
  };

  const statusBadge = (status: CcpRequestRecord["status"]) => {
    if (status === "approved") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          <CheckCircle2 className="w-3 h-3" />
          {lang === "ar" ? "مقبول" : lang === "fr" ? "Approuvé" : "Approved"}
        </span>
      );
    }
    if (status === "rejected") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30">
          <XCircle className="w-3 h-3" />
          {lang === "ar" ? "مرفوض" : lang === "fr" ? "Rejeté" : "Rejected"}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
        <Clock className="w-3 h-3" />
        {lang === "ar" ? "قيد المراجعة" : lang === "fr" ? "En attente" : "Pending"}
      </span>
    );
  };

  return (
    <AppShell
      title={t("nav", "wallet")}
      subtitle={
        lang === "ar"
          ? "إدارة رصيد التحليلات وطلبات الدفع اليدوي عبر CCP"
          : lang === "fr"
          ? "Gestion des crédits d'analyse et demandes de rechargement CCP"
          : "Manage AI analysis credits & manual Algérie Poste CCP verification"
      }
    >
      <div className="space-y-6" dir={dir}>
        {/* Bridge to Phase 10 Commercial Subscriptions & Chargily Credits */}
        <div className="epigraphi-glass p-4 flex flex-wrap items-center justify-between gap-3 border border-[#D5A644]/30">
          <div className="flex items-center gap-2.5 text-xs">
            <Crown className="w-5 h-5 text-[#FFD36B] shrink-0" />
            <div>
              <p className="font-bold text-[#F3DDAA]">
                {lang === "ar"
                  ? "الاشتراكات الشهرية وحزم Credits الإلكترونية (Chargily Pay V2)"
                  : "Commercial Subscriptions & Instant Chargily Pay Credits"}
              </p>
              <p className="text-[#B5A58E]">
                {lang === "ar"
                  ? "هذه الصفحة خاصة بمحفظة CCP اليدوية والرصيد الترحيبي القديم، بينما تُدار الباقات و Credits هنا:"
                  : "This page manages legacy manual CCP transfers. For active plans & instant Chargily credits, open Subscriptions or Credits:"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate("/subscriptions")}
              className="gold-cta h-9 px-3.5 rounded-xl text-xs font-bold"
            >
              {lang === "ar" ? "الباقات والاشتراكات" : "Subscriptions"}
            </button>
            <button
              type="button"
              onClick={() => navigate("/credits")}
              className="epigraphi-btn-secondary h-9 px-3.5 text-xs font-bold"
            >
              {lang === "ar" ? "حزم Credits" : "Commercial Credits"}
            </button>
          </div>
        </div>

        {/* Top Wallet Balance Overview */}
        <SectionFadeIn delay={0.02}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="epigraphi-glass-gold p-5 flex items-center justify-between">
            <div>
              <p className="text-xs text-[#B5A58E]">
                {lang === "ar" ? "الرصيد الحالي المتاح" : lang === "fr" ? "Solde disponible" : "Available Balance"}
              </p>
              <p className="text-3xl font-mono font-bold text-[#FFD36B] tabular-nums mt-1">
                {wallet ? wallet.balance : "—"}
              </p>
              <p className="text-[11px] text-[#D5A644] mt-1">
                {lang === "ar" ? "1 رصيد = 1 تحليل رؤية AI كامل" : "1 credit = 1 full Vision AI analysis"}
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#FFD36B]/25 to-[#A87532]/20 border border-[#FFD36B]/45 flex items-center justify-center shadow-[0_0_20px_rgba(255,211,107,0.16)]">
              <Coins className="w-6 h-6 text-[#FFD36B]" />
            </div>
          </div>

          <div className="epigraphi-glass p-5 flex flex-col justify-center">
            <p className="text-xs text-[#B5A58E]">
              {lang === "ar" ? "إجمالي الأرصدة المضافة" : lang === "fr" ? "Total crédité" : "Total Credited"}
            </p>
            <p className="text-2xl font-mono font-bold text-[#FFF8E9] tabular-nums mt-1">
              {wallet ? wallet.totalCredited : "—"}
            </p>
            <p className="text-[11px] text-[#B5A58E] mt-1">
              {lang === "ar" ? "شامل الرصيد الترحيبي وطلبات CCP المقبولة" : "Includes welcome credits & approved CCP top-ups"}
            </p>
          </div>

          <div className="epigraphi-glass p-5 flex flex-col justify-center">
            <p className="text-xs text-[#B5A58E]">
              {lang === "ar" ? "الأرصدة المستخدمة" : lang === "fr" ? "Crédits utilisés" : "Credits Spent"}
            </p>
            <p className="text-2xl font-mono font-bold text-[#FFF8E9] tabular-nums mt-1">
              {wallet ? wallet.totalSpent : "—"}
            </p>
            <p className="text-[11px] text-[#B5A58E] mt-1">
              {lang === "ar" ? "يُسترجع الرصيد تلقائياً عند تعثر التحليل" : "Auto-refunded if AI analysis fails"}
            </p>
          </div>
        </div>
        </SectionFadeIn>

        {/* Packages Selection + CCP Beneficiary Details & Form */}
        <SectionFadeIn delay={0.06}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Packages & Algérie Poste CCP Info */}
          <div className="lg:col-span-5 space-y-4">
            <div className="epigraphi-glass p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#F3DDAA]">
                {lang === "ar" ? "1. اختر باقة الرصيد (DZD)" : lang === "fr" ? "1. Choisir un pack (DZD)" : "1. Select Credit Package (DZD)"}
              </h2>
              <div className="space-y-2.5">
                {CREDIT_PACKAGES.map((pkg) => {
                  const selected = selectedPkg.id === pkg.id;
                  return (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => setSelectedPkg(pkg)}
                      className={`w-full text-start p-3.5 rounded-xl border transition-all ${
                        selected
                          ? "bg-gradient-to-br from-[#302014]/90 to-[#1B120D]/90 border-[#FFD36B]/70 shadow-[0_0_24px_rgba(255,211,107,0.12)]"
                          : "bg-[#0B0908]/55 border-[#D5A644]/20 hover:border-[#D5A644]/45"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#FFF8E9]">
                          {lang === "fr" ? pkg.nameFr : lang === "en" ? pkg.nameEn : pkg.nameAr}
                        </span>
                        <span className="font-mono text-xs font-bold text-[#F3DDAA] bg-[#302014] px-2.5 py-1 rounded-lg border border-[#D5A644]/35">
                          {pkg.amountDzd} DZD
                        </span>
                      </div>
                      <p className="text-xs text-[#B5A58E] mt-1">
                        {lang === "fr" ? pkg.descFr : lang === "en" ? pkg.descEn : pkg.descAr}
                      </p>
                      <p className="text-[11px] font-mono text-[#FFD36B] mt-1.5">
                        +{pkg.credits} {t("common", "credits")}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* CCP Transfer Coordinates */}
            <div className="epigraphi-glass p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#F3DDAA]">
                {lang === "ar" ? "2. بيانات الحساب البريدي (CCP / RIP)" : lang === "fr" ? "2. Coordonnées CCP / RIP" : "2. CCP / RIP Beneficiary Details"}
              </h2>

              <div className="space-y-2 text-xs">
                {[
                  { key: "name", label: lang === "ar" ? "اسم الحساب" : "Account Name", value: CCP_BENEFICIARY_INFO.accountName },
                  {
                    key: "ccp",
                    label: lang === "ar" ? "رقم CCP + المفتاح" : "CCP + Key",
                    value: `${CCP_BENEFICIARY_INFO.ccpNumber} / ${CCP_BENEFICIARY_INFO.ccpKey}`,
                  },
                  { key: "rip", label: "RIP (BaridiMob)", value: CCP_BENEFICIARY_INFO.rip },
                  { key: "office", label: lang === "ar" ? "المركز البريدي" : "Post Office", value: CCP_BENEFICIARY_INFO.office },
                ].map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-2 bg-[#0B0908]/70 border border-[#D5A644]/20 hover:border-[#D5A644]/40 rounded-xl px-3 py-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] text-[#B5A58E]">{row.label}</p>
                      <p className="font-mono text-xs text-[#FFF8E9] truncate">{row.value}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyValue(row.key, row.value)}
                      className="p-1.5 rounded-lg hover:bg-[#302014]/60 text-[#FFD36B] shrink-0 transition-colors"
                      aria-label={`Copy ${row.label}`}
                    >
                      {copiedField === row.key ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                ))}
              </div>

              <div className="rounded-xl bg-amber-950/35 border border-amber-500/30 p-3 flex items-start gap-2.5 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p>
                  {lang === "ar"
                    ? "ملاحظة شفافية: الدفع عبر بريدي موب (BaridiMob) أو CCP يتم التحقق منه يدوياً من طرف إدارة المنصة ولا يُفعّل تلقائياً فور الإرسال."
                    : lang === "fr"
                    ? "Note : Les virements CCP / BaridiMob sont vérifiés manuellement par l'administration avant l'ajout des crédits."
                    : "Transparency notice: CCP / BaridiMob transfers are not auto-verified via bank API; platform admin manually reviews your receipt before crediting."}
                </p>
              </div>
            </div>
          </div>

          {/* CCP Receipt Submission Form */}
          <form onSubmit={handleSubmitCcp} className="lg:col-span-7 epigraphi-glass p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-[#D5A644]/15 pb-3">
              <div>
                <h2 className="text-sm font-bold text-[#F3DDAA]">
                  {lang === "ar" ? "3. إرسال وصل التحويل للمراجعة" : lang === "fr" ? "3. Soumettre le reçu de paiement" : "3. Submit CCP Transfer Confirmation"}
                </h2>
                <p className="text-xs text-[#B5A58E] mt-0.5">
                  {lang === "fr" ? selectedPkg.nameFr : lang === "en" ? selectedPkg.nameEn : selectedPkg.nameAr} —{" "}
                  <span className="text-[#FFD36B] font-mono">
                    {selectedPkg.credits} {t("common", "credits")} ({selectedPkg.amountDzd} DZD)
                  </span>
                </p>
              </div>
              <Receipt className="w-5 h-5 text-[#FFD36B]" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="text-xs text-[#B5A58E] block mb-1.5">
                  {lang === "ar" ? "رقم المرجع / العملية (إلزامي) *" : "Transfer Reference ID *"}
                </label>
                <input
                  type="text"
                  required
                  value={ccpReference}
                  onChange={(e) => setCcpReference(e.target.value)}
                  placeholder={lang === "ar" ? "مثال: CCP-2026-88412" : "e.g. CCP-2026-88412"}
                  className="w-full h-11 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 px-3.5 text-sm text-[#FFF8E9] font-mono outline-none focus:border-[#FFD36B]/70 transition-colors"
                />
              </div>

              <div>
                <label className="text-xs text-[#B5A58E] block mb-1.5">
                  {lang === "ar" ? "حساب المرسل (CCP / RIP) — اختياري" : "Sender Account (Optional)"}
                </label>
                <input
                  type="text"
                  value={senderAccount}
                  onChange={(e) => setSenderAccount(e.target.value)}
                  placeholder="00799999..."
                  className="w-full h-11 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 px-3.5 text-sm text-[#FFF8E9] font-mono outline-none focus:border-[#FFD36B]/70 transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-[#B5A58E] block mb-1.5">
                {lang === "ar" ? "ملاحظات التحويل (التاريخ / الولاية / مكتب البريد)" : "Transfer Details / Notes"}
              </label>
              <textarea
                rows={2}
                value={receiptNote}
                onChange={(e) => setReceiptNote(e.target.value)}
                placeholder={lang === "ar" ? "مثال: تم التحويل بتاريخ اليوم من مكتب بريد باتنة" : "Transfer date, post office, etc."}
                className="w-full rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 p-3 text-sm text-[#FFF8E9] outline-none focus:border-[#FFD36B]/70 transition-colors"
              />
            </div>

            <div>
              <label className="text-xs text-[#B5A58E] block mb-1.5">
                {lang === "ar" ? "صورة الوصل البريدي أو لقطة BaridiMob" : "Upload Receipt Image (CCP / BaridiMob Screenshot)"}
              </label>
              <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#D5A644]/35 bg-[#0B0908]/55 p-4 cursor-pointer hover:border-[#FFD36B]/65 hover:bg-[#302014]/35 transition-colors">
                {receiptPreview ? (
                  <div className="flex items-center gap-3 w-full">
                    <img
                      src={receiptPreview}
                      alt="Receipt preview"
                      className="w-16 h-16 rounded-lg object-cover border border-[#D5A644]/40"
                    />
                    <div className="text-start flex-1 min-w-0">
                      <p className="text-xs font-semibold text-[#F3DDAA]">
                        {lang === "ar" ? "تم إرفاق صورة الوصل" : "Receipt image attached"}
                      </p>
                      <p className="text-[11px] text-[#B5A58E]">
                        {lang === "ar" ? "اضغط لتغيير الصورة" : "Click to replace image"}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-center">
                    <Upload className="w-5 h-5 text-[#FFD36B]" />
                    <span className="text-xs text-[#FFF8E9]">
                      {lang === "ar" ? "اختر صورة وصل CCP أو لقطة الشاشة" : "Select receipt photo"}
                    </span>
                    <span className="text-[10px] text-[#B5A58E]">PNG, JPG — يتم ضغطها تلقائياً للحفظ</span>
                  </div>
                )}
                <input type="file" accept="image/*" className="hidden" onChange={handleReceiptUpload} />
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="gold-cta w-full h-12 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>
                {lang === "ar"
                  ? "إرسال طلب الشحن للمراجعة"
                  : lang === "fr"
                  ? "Soumettre la demande CCP"
                  : "Submit CCP Recharge Request"}
              </span>
            </button>
          </form>
        </div>
        </SectionFadeIn>

        {/* Admin CCP Review Queue (Visible strictly to admin users) */}
        {isAdmin && (
          <SectionFadeIn delay={0.08}>
          <section className="epigraphi-glass-gold p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-[#D5A644]/20 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#FFD36B]" />
                <div>
                  <h2 className="text-sm font-bold text-[#F3DDAA]">
                    {lang === "ar" ? "لوحة مراجعة طلبات CCP (الإدارة)" : "Admin CCP Verification Queue"}
                  </h2>
                  <p className="text-xs text-[#B5A58E]">
                    {lang === "ar"
                      ? "مراجعة طلبات الباحثين وإضافة الأرصدة عند التحقق من التحويل البريدي"
                      : "Review researcher CCP transfers and atomically credit approved balances"}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-[#302014] text-[#F3DDAA] border border-[#D5A644]/35">
                {adminRequests.filter((r) => r.status === "pending").length}{" "}
                {lang === "ar" ? "قيد الانتظار" : "pending"}
              </span>
            </div>

            {adminRequests.length === 0 ? (
              <p className="text-xs text-[#B5A58E] py-3">
                {lang === "ar" ? "لا توجد طلبات شحن مسجلة حالياً." : "No CCP requests submitted yet."}
              </p>
            ) : (
              <div className="space-y-3">
                {adminRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-xl border border-[#D5A644]/22 bg-[#0B0908]/75 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-[#FFF8E9]">
                            {req.userName || req.userEmail || req.userId}
                          </span>
                          {statusBadge(req.status)}
                        </div>
                        <p className="text-xs font-mono text-[#B5A58E]">
                          Ref: <span className="text-[#F3DDAA]">{req.reference}</span> •{" "}
                          {req.credits} {t("common", "credits")} • {req.amountDzd} DZD
                        </p>
                        {req.userEmail && <p className="text-[11px] text-[#B5A58E]">{req.userEmail}</p>}
                        {req.receiptNote && <p className="text-xs text-[#FFF8E9]/85">{req.receiptNote}</p>}
                      </div>

                      {req.receiptImageUrl && (
                        <button
                          type="button"
                          onClick={() => setPreviewReceiptModal(req.receiptImageUrl)}
                          className="shrink-0 group"
                        >
                          <img
                            src={req.receiptImageUrl}
                            alt="CCP receipt"
                            className="w-16 h-16 rounded-lg object-cover border border-[#C69A48]/40 group-hover:opacity-80"
                          />
                        </button>
                      )}
                    </div>

                    {req.status === "pending" && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          value={adminNotes[req.id] || ""}
                          onChange={(e) => setAdminNotes((prev) => ({ ...prev, [req.id]: e.target.value }))}
                          placeholder={lang === "ar" ? "ملاحظة الإدارة (اختياري)..." : "Optional admin note..."}
                          className="flex-1 h-9 rounded-lg border border-[#D5A644]/25 bg-[#1B120D] px-3 text-xs text-[#FFF8E9] outline-none focus:border-[#FFD36B]/65"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={reviewingId === req.id}
                            onClick={() => handleAdminReview(req.id, "approved")}
                            className="px-3.5 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                          >
                            {reviewingId === req.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            <span>{lang === "ar" ? "موافقة وشحن" : "Approve"}</span>
                          </button>
                          <button
                            type="button"
                            disabled={reviewingId === req.id}
                            onClick={() => handleAdminReview(req.id, "rejected")}
                            className="px-3.5 h-9 rounded-lg bg-rose-700/80 hover:bg-rose-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{lang === "ar" ? "رفض" : "Reject"}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
          </SectionFadeIn>
        )}

        {/* Two Columns: My CCP Requests + Transaction Ledger */}
        <SectionFadeIn delay={0.1}>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* User CCP Requests */}
          <div className="epigraphi-glass p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#FFD36B]" />
              <span>{lang === "ar" ? "طلبات الشحن الخاصة بك" : "Your CCP Requests"}</span>
            </h3>

            {loading ? (
              <div className="py-6 flex justify-center">
                <Loader2 className="w-5 h-5 text-[#FFD36B] animate-spin" />
              </div>
            ) : myRequests.length === 0 ? (
              <p className="text-xs text-[#B5A58E] py-4">
                {lang === "ar" ? "لم ترسل أي طلب شحن CCP بعد." : "No CCP recharge requests submitted yet."}
              </p>
            ) : (
              <div className="space-y-2.5">
                {myRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/60 p-3 flex items-center justify-between gap-3 hover:border-[#D5A644]/40 transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-semibold text-[#FFF8E9]">{req.reference}</span>
                        {statusBadge(req.status)}
                      </div>
                      <p className="text-[11px] text-[#B5A58E]">
                        +{req.credits} {t("common", "credits")} • {req.amountDzd} DZD •{" "}
                        {new Date(req.createdAt).toLocaleDateString()}
                      </p>
                      {req.adminNote && <p className="text-[11px] text-[#F3DDAA]">Note: {req.adminNote}</p>}
                    </div>
                    {req.receiptImageUrl && (
                      <button
                        type="button"
                        onClick={() => setPreviewReceiptModal(req.receiptImageUrl)}
                        className="shrink-0"
                      >
                        <img
                          src={req.receiptImageUrl}
                          alt="Receipt"
                          className="w-11 h-11 rounded-lg object-cover border border-[#D5A644]/35 hover:border-[#FFD36B]/70 transition-colors"
                        />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Wallet Ledger */}
          <div className="epigraphi-glass p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
              <History className="w-4 h-4 text-[#FFD36B]" />
              <span>{lang === "ar" ? "سجل حركات المحفظة" : "Credit Ledger"}</span>
            </h3>

            {loading ? (
              <div className="py-6 flex justify-center">
                <Loader2 className="w-5 h-5 text-[#FFD36B] animate-spin" />
              </div>
            ) : transactions.length === 0 ? (
              <p className="text-xs text-[#B5A58E] py-4">
                {lang === "ar" ? "لا توجد عمليات مسجلة بعد." : "No transactions recorded yet."}
              </p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pe-1">
                {transactions.map((tx) => {
                  const positive = tx.creditsDelta >= 0;
                  return (
                    <div
                      key={tx.id}
                      className="rounded-xl border border-[#D5A644]/18 bg-[#0B0908]/60 px-3.5 py-2.5 flex items-center justify-between gap-3 hover:border-[#D5A644]/35 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#FFF8E9] truncate">{tx.description}</p>
                        <p className="text-[10px] font-mono text-[#B5A58E]">
                          {new Date(tx.createdAt).toLocaleString()} • Bal: {tx.balanceAfter}
                        </p>
                      </div>
                      <span
                        className={`font-mono text-sm font-bold tabular-nums shrink-0 ${
                          positive ? "text-emerald-300" : "text-amber-300"
                        }`}
                      >
                        {positive ? `+${tx.creditsDelta}` : tx.creditsDelta}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        </SectionFadeIn>

        {/* Receipt Zoom Modal */}
        <AnimatePresence>
          {previewReceiptModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-50 bg-[#0B0908]/90 backdrop-blur-md flex items-center justify-center p-4"
              onClick={() => setPreviewReceiptModal(null)}
            >
              <motion.img
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                src={previewReceiptModal}
                alt="CCP receipt enlarged"
                className="max-h-[85vh] max-w-full rounded-2xl border border-[#FFD36B]/45 shadow-[0_25px_70px_rgba(0,0,0,0.85)]"
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </AppShell>
  );
};

export default Wallet;
