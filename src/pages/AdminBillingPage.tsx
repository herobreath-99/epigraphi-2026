import { useEffect, useState } from "react";
import { Loader2, Lock } from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import AdminBillingPanel from "@/components/admin/AdminBillingPanel";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { checkIsAdmin } from "@/lib/firestoreStore";

const AdminBillingPage = () => {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const [checking, setChecking] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!user?.uid) {
      setChecking(false);
      return;
    }
    checkIsAdmin({ uid: user.uid, email: user.email })
      .then(setIsAdmin)
      .catch(() => setIsAdmin(false))
      .finally(() => setChecking(false));
  }, [user?.uid, user?.email]);

  return (
    <AppShell
      title={lang === "ar" ? "إدارة الاشتراكات والدفع (Chargily)" : "Billing & Subscriptions Admin"}
      subtitle={
        lang === "ar"
          ? "تعديل الباقات والحزم، متابعة المدفوعات و Webhooks، وعزل إيرادات TEST عن LIVE"
          : "Manage plans & credit packs, inspect Chargily V2 orders/webhooks, and audit commercial revenue"
      }
    >
      {checking ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-8 h-8 text-[#FFD36B] animate-spin" />
        </div>
      ) : !isAdmin ? (
        <div className="max-w-lg mx-auto epigraphi-glass p-6 text-center space-y-2">
          <Lock className="w-8 h-8 text-amber-300 mx-auto" />
          <p className="text-sm font-bold text-[#FFF8E9]">
            {lang === "ar" ? "صلاحيات الإدارة مطلوبة" : "Administrator Access Required"}
          </p>
        </div>
      ) : (
        <AdminBillingPanel />
      )}
    </AppShell>
  );
};

export default AdminBillingPage;
