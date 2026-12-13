import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  CheckCheck,
  MessageSquare,
  Users,
  FileCheck2,
  HeartHandshake,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  markAllNotificationsRead,
  markNotificationRead,
  subscribeUserNotifications,
  type UserNotificationRecord,
} from "@/lib/phase7Store";

const PREFS_KEY = "epigraphi-notif-prefs-v1";

interface NotifPrefs {
  comments: boolean;
  groups: boolean;
  peer_review: boolean;
  reactions: boolean;
  moderation: boolean;
}

const DEFAULT_PREFS: NotifPrefs = {
  comments: true,
  groups: true,
  peer_review: true,
  reactions: true,
  moderation: true,
};

function loadPrefs(): NotifPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<NotifPrefs>) };
  } catch {
    return DEFAULT_PREFS;
  }
}

function mapTypeToCategory(type: UserNotificationRecord["type"]): keyof NotifPrefs {
  if (type === "comment" || type === "reply" || type === "mention") return "comments";
  if (type === "group_invite" || type === "group_approved") return "groups";
  if (type === "peer_review_request" || type === "peer_review_comment") return "peer_review";
  if (type === "reaction") return "reactions";
  return "moderation";
}

function getNotifIcon(type: UserNotificationRecord["type"]) {
  if (type === "group_invite" || type === "group_approved") return Users;
  if (type === "peer_review_request" || type === "peer_review_comment") return FileCheck2;
  if (type === "reaction") return HeartHandshake;
  if (type === "moderation") return ShieldAlert;
  return MessageSquare;
}

const NotificationsMenu = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { lang, dir } = useLanguage();
  const isAr = lang === "ar";
  const isFr = lang === "fr";

  const [open, setOpen] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [notifications, setNotifications] = useState<UserNotificationRecord[]>([]);
  const [prefs, setPrefs] = useState<NotifPrefs>(loadPrefs);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user?.uid) {
      setNotifications([]);
      return;
    }
    const unsub = subscribeUserNotifications(user.uid, (items) => {
      setNotifications(items);
    });
    return () => unsub();
  }, [user?.uid]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open]);

  const filtered = useMemo(
    () => notifications.filter((n) => prefs[mapTypeToCategory(n.type)]),
    [notifications, prefs],
  );

  const unreadCount = useMemo(
    () => filtered.filter((n) => !n.read).length,
    [filtered],
  );

  const togglePref = (key: keyof NotifPrefs) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const handleSelectItem = async (item: UserNotificationRecord) => {
    if (!item.read) {
      await markNotificationRead(item.id).catch(() => undefined);
    }
    setOpen(false);
    navigate(item.targetPath || "/community");
  };

  const handleMarkAll = async () => {
    if (!user?.uid || unreadCount === 0) return;
    await markAllNotificationsRead(user.uid).catch(() => undefined);
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={isAr ? "الإشعارات العلمية" : isFr ? "Notifications" : "Notifications"}
        className="relative flex items-center justify-center w-9 h-9 rounded-xl border border-[#D5A644]/28 bg-[#1B120D]/85 text-[#F3DDAA] hover:border-[#FFD36B]/55 hover:text-[#FFD36B] transition-all active:scale-[0.97]"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span
            className="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-md bg-[#FFD36B] text-[#0B0908] text-[10px] font-mono font-bold flex items-center justify-center tabular-nums shadow-[0_0_8px_rgba(255,211,107,0.65)]"
            aria-label={`${unreadCount} unread`}
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          dir={dir}
          className="absolute end-0 mt-2 w-[320px] sm:w-[370px] rounded-2xl border border-[#D5A644]/35 bg-[#120D0A]/98 backdrop-blur-2xl shadow-[0_24px_60px_rgba(0,0,0,0.75)] z-50 overflow-hidden"
        >
          {/* Header */}
          <div className="px-3.5 py-2.5 border-b border-[#D5A644]/20 flex items-center justify-between gap-2 bg-[#1B120D]/90">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#F3DDAA]">
                {isAr ? "الإشعارات والتنبيهات" : isFr ? "Notifications" : "Scientific Alerts"}
              </p>
              <p className="text-[10px] text-[#B5A58E] font-mono tabular-nums">
                {unreadCount > 0
                  ? isAr
                    ? `${unreadCount} غير مقروءة`
                    : `${unreadCount} unread`
                  : isAr
                  ? "لا توجد تنبيهات جديدة"
                  : isFr
                  ? "Tout est lu"
                  : "All caught up"}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowPrefs((p) => !p)}
                title={isAr ? "تفضيلات الإشعارات" : "Alert Preferences"}
                className={`p-1.5 rounded-lg border transition-colors ${
                  showPrefs
                    ? "border-[#FFD36B]/55 bg-[#D5A644]/20 text-[#FFD36B]"
                    : "border-[#D5A644]/20 text-[#B5A58E] hover:text-[#FFF8E9]"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleMarkAll}
                disabled={unreadCount === 0}
                className="px-2 py-1 rounded-lg border border-[#D5A644]/25 bg-[#0B0908]/80 text-[10px] font-semibold text-[#F3DDAA] hover:border-[#FFD36B]/50 disabled:opacity-40 flex items-center gap-1"
              >
                <CheckCheck className="w-3 h-3 text-[#FFD36B]" />
                <span>{isAr ? "قراءة الكل" : isFr ? "Tout lire" : "Mark all"}</span>
              </button>
            </div>
          </div>

          {/* Filter Preferences Drawer */}
          {showPrefs && (
            <div className="px-3.5 py-2.5 border-b border-[#D5A644]/15 bg-[#0B0908]/85 space-y-1.5 text-[11px]">
              <p className="font-semibold text-[#F3DDAA]">
                {isAr ? "تصفية التنبيهات داخل التطبيق:" : isFr ? "Filtrer les alertes :" : "In-app alert filters:"}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ["comments", isAr ? "التعليقات والردود" : isFr ? "Commentaires" : "Comments & Replies"],
                    ["groups", isAr ? "المجموعات البحثية" : isFr ? "Groupes" : "Research Groups"],
                    ["peer_review", isAr ? "مراجعة الأقران" : isFr ? "Évaluation pairs" : "Peer Review"],
                    ["reactions", isAr ? "التفاعلات" : isFr ? "Réactions" : "Reactions"],
                    ["moderation", isAr ? "الإشراف والسلامة" : isFr ? "Modération" : "Moderation"],
                  ] as Array<[keyof NotifPrefs, string]>
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-1.5 text-[#B5A58E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prefs[key]}
                      onChange={() => togglePref(key)}
                      className="accent-[#D5A644]"
                    />
                    <span className="truncate">{label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* List */}
          <div className="max-h-[340px] overflow-y-auto divide-y divide-[#D5A644]/12">
            {filtered.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#B5A58E]">
                {isAr
                  ? "لا توجد إشعارات مسجلة حالياً."
                  : isFr
                  ? "Aucune notification pour le moment."
                  : "No notifications yet."}
              </div>
            ) : (
              filtered.slice(0, 30).map((item) => {
                const Icon = getNotifIcon(item.type);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    className={`w-full text-start px-3.5 py-2.5 flex items-start gap-2.5 transition-colors hover:bg-[#302014]/45 ${
                      !item.read ? "bg-[#D5A644]/[0.07]" : ""
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                        !item.read
                          ? "border-[#FFD36B]/50 bg-[#D5A644]/20 text-[#FFD36B]"
                          : "border-[#D5A644]/20 bg-[#1B120D] text-[#B5A58E]"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#FFF8E9] truncate">{item.title}</p>
                        {!item.read && <span className="w-2 h-2 rounded-full bg-[#FFD36B] shrink-0" />}
                      </div>
                      <p className="text-[11px] text-[#B5A58E] line-clamp-2">{item.body}</p>
                      <p className="text-[10px] font-mono text-[#B5A58E]/70">
                        {item.createdAt.slice(0, 16).replace("T", " ")}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="px-3.5 py-2 border-t border-[#D5A644]/15 bg-[#0B0908]/90 text-[10px] text-[#B5A58E]/80">
            {isAr
              ? "إشعارات فورية داخل التطبيق عبر Firestore (لا توجد إشعارات دفع خارجية للهاتف)."
              : isFr
              ? "Alertes en temps réel dans l'application (pas de push mobile)."
              : "Real-time in-app alerts via Firestore (mobile push is not configured)."}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationsMenu;
