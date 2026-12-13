import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  Loader2,
  LocateFixed,
  Search,
  X,
  MapPin,
  Landmark,
  Compass,
  WifiOff,
  SlidersHorizontal,
} from "lucide-react";
import { AnimatePresence } from "framer-motion";
import AppShell from "@/components/layout/AppShell";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import { useRegisterAssistantContext } from "@/contexts/AssistantContext";
import {
  listPublicFieldRecords,
  listUserFieldRecords,
  listUserScans,
  type FieldRecord,
  type ScanRecord,
} from "@/lib/firestoreStore";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { distanceM, findCoordsForScan } from "@/data/sites";
import {
  SITE_PROFILES,
  findSiteSlugFromName,
  type CivilizationLayerId,
  type ScriptLayerId,
} from "@/data/algeriaAtlasData";
import { clusterAtlasMarkers, type AtlasMarkerItem } from "@/components/atlas/atlasClustering";
import AtlasLayerPanel, { type AtlasLayerFilterState } from "@/components/atlas/AtlasLayerPanel";
import AtlasNearbyPanel from "@/components/atlas/AtlasNearbyPanel";
import AtlasMarkerCard from "@/components/atlas/AtlasMarkerCard";

function inferCivsFromText(text: string): CivilizationLayerId[] {
  const low = text.toLowerCase();
  const out: CivilizationLayerId[] = [];
  if (low.includes("roman") || low.includes("latin")) out.push("roman");
  if (low.includes("numid")) out.push("numidian");
  if (low.includes("libyco-punic")) out.push("libyco_punic");
  if (low.includes("punic")) out.push("punic");
  if (low.includes("byzant") || low.includes("christian")) out.push("byzantine");
  if (low.includes("islam") || low.includes("kufic") || low.includes("arabic")) out.push("islamic");
  return out.length > 0 ? out : ["roman"];
}

function inferScriptsFromText(text: string): ScriptLayerId[] {
  const low = text.toLowerCase();
  const out: ScriptLayerId[] = [];
  if (low.includes("latin")) out.push("latin");
  if (low.includes("punic")) out.push("punic");
  if (low.includes("libyc") || low.includes("tifinagh") || low.includes("berber")) out.push("libyco_berber");
  if (low.includes("greek") || low.includes("grec")) out.push("greek");
  if (low.includes("arabic") || low.includes("kufic")) out.push("arabic");
  return out.length > 0 ? out : ["unknown"];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const MapPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { t, lang, dir } = useLanguage();

  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const clusterLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const userCircleRef = useRef<L.Circle | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);

  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  const [scans, setScans] = useState<ScanRecord[]>([]);
  const [publicFieldRecords, setPublicFieldRecords] = useState<FieldRecord[]>([]);
  const [myFieldRecords, setMyFieldRecords] = useState<FieldRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [zoomLevel, setZoomLevel] = useState(6);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [userPos, setUserPos] = useState<{
    lat: number;
    lng: number;
    accuracy?: number | null;
    updatedAt?: string;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [layersOpen, setLayersOpen] = useState(true);
  const [nearbyOpen, setNearbyOpen] = useState(false);
  const [filters, setFilters] = useState<AtlasLayerFilterState>({
    civilizations: [],
    scripts: [],
    showArchaeologicalSites: true,
    showAcceptedDiscoveries: true,
    showVerifiedInscriptions: true,
    showMyRecordsAndScans: true,
  });

  const [selectedMarker, setSelectedMarker] = useState<AtlasMarkerItem | null>(null);

  useRegisterAssistantContext({
    contextType: "atlas",
    refId: selectedMarker?.uid ?? null,
    title: selectedMarker?.title ?? "Algeria Archaeological Atlas",
    site: selectedMarker?.title ?? null,
    scriptType: selectedMarker?.scripts?.join(", ") || null,
    extra: {
      searchQuery: searchQuery || undefined,
      civilizationFilters: filters.civilizations,
      scriptFilters: filters.scripts,
    },
  });

  useEffect(() => {
    const onUp = () => setOnline(true);
    const onDown = () => setOnline(false);
    window.addEventListener("online", onUp);
    window.addEventListener("offline", onDown);
    return () => {
      window.removeEventListener("online", onUp);
      window.removeEventListener("offline", onDown);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const tasks: Promise<unknown>[] = [
      listPublicFieldRecords()
        .then((rows) => {
          if (!cancelled) setPublicFieldRecords(rows);
        })
        .catch(() => undefined),
    ];

    if (user?.uid) {
      tasks.push(
        listUserScans(user.uid)
          .then((rows) => {
            if (!cancelled) setScans(rows);
          })
          .catch(() => undefined),
        listUserFieldRecords(user.uid)
          .then((rows) => {
            if (!cancelled) setMyFieldRecords(rows);
          })
          .catch(() => undefined),
      );
    }

    Promise.all(tasks).finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  // Build unified normalized Atlas markers preserving strict distinction between sites, accepted finds, verified inscriptions, and private scans
  const allMarkers = useMemo<AtlasMarkerItem[]>(() => {
    const out: AtlasMarkerItem[] = [];

    // 1. Known Archaeological Sites (center coords)
    for (const site of SITE_PROFILES) {
      out.push({
        uid: `site:${site.slug}`,
        kind: "archaeological_site",
        isPrivateUserItem: false,
        lat: site.lat,
        lng: site.lng,
        title: lang === "ar" ? site.name : site.nameEn,
        subtitle: lang === "fr" ? site.descFr : lang === "en" ? site.descEn : site.desc,
        civilizations: site.civilizations,
        scripts: site.scripts,
        siteSlug: site.slug,
        siteRecord: site,
        updatedAt: "2026-01-01T00:00:00.000Z",
      });
    }

    // 2. Public Accepted Field Discoveries (strictly visibility == 'public' && reviewStatus == 'accepted')
    const seenFieldIds = new Set<string>();
    for (const rec of publicFieldRecords) {
      if (rec.visibility !== "public" || rec.reviewStatus !== "accepted") continue;
      seenFieldIds.add(rec.id);
      const isVerified = rec.verificationLabel === "verified";
      out.push({
        uid: `field:${rec.id}`,
        kind: isVerified ? "published_reference" : "accepted_field_discovery",
        isPrivateUserItem: false,
        lat: rec.latitude,
        lng: rec.longitude,
        title: rec.title,
        subtitle: [rec.siteName, rec.scriptType, rec.periodEstimate].filter(Boolean).join(" • "),
        civilizations: inferCivsFromText(`${rec.civilization || ""} ${rec.scriptType || ""}`),
        scripts: inferScriptsFromText(`${rec.scriptType || ""} ${rec.language || ""}`),
        siteSlug: rec.siteSlug || findSiteSlugFromName(rec.siteName),
        fieldRecord: rec,
        updatedAt: rec.updatedAt,
      });
    }

    // 3. Private Owner Field Records (only visible to owner)
    for (const rec of myFieldRecords) {
      if (seenFieldIds.has(rec.id)) continue;
      out.push({
        uid: `my-field:${rec.id}`,
        kind: "pending_verification",
        isPrivateUserItem: true,
        lat: rec.latitude,
        lng: rec.longitude,
        title: rec.title,
        subtitle: [rec.siteName, rec.reviewStatus].filter(Boolean).join(" • "),
        civilizations: inferCivsFromText(`${rec.civilization || ""} ${rec.scriptType || ""}`),
        scripts: inferScriptsFromText(`${rec.scriptType || ""} ${rec.language || ""}`),
        siteSlug: rec.siteSlug || findSiteSlugFromName(rec.siteName),
        fieldRecord: rec,
        updatedAt: rec.updatedAt,
      });
    }

    // 4. User's own Geo-Linked Lab Scans (never public)
    for (const scan of scans) {
      const coords = findCoordsForScan(scan);
      if (!coords) continue;
      out.push({
        uid: `scan:${scan.id}`,
        kind: "pending_verification",
        isPrivateUserItem: true,
        lat: coords[0],
        lng: coords[1],
        title: scan.title || scan.fragment_id || "Saved Scan",
        subtitle: [scan.site || scan.region, scan.script_type || scan.analysis?.writingSystem]
          .filter(Boolean)
          .join(" • "),
        civilizations: inferCivsFromText(`${scan.script_type || ""} ${scan.analysis?.estimatedPeriod || ""}`),
        scripts: inferScriptsFromText(`${scan.script_type || ""} ${scan.analysis?.writingSystem || ""}`),
        siteSlug: findSiteSlugFromName(scan.site || scan.analysis?.site),
        scanRecord: scan,
        updatedAt: scan.updated_at || scan.created_at,
      });
    }

    return out;
  }, [publicFieldRecords, myFieldRecords, scans, lang]);

  const filteredMarkers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allMarkers.filter((m) => {
      if (m.kind === "archaeological_site" && !filters.showArchaeologicalSites) return false;
      if (m.kind === "accepted_field_discovery" && !filters.showAcceptedDiscoveries) return false;
      if (m.kind === "published_reference" && !filters.showVerifiedInscriptions) return false;
      if (m.isPrivateUserItem && !filters.showMyRecordsAndScans) return false;

      if (
        filters.civilizations.length > 0 &&
        !filters.civilizations.some((c) => m.civilizations.includes(c))
      ) {
        return false;
      }

      if (filters.scripts.length > 0 && !filters.scripts.some((s) => m.scripts.includes(s))) {
        return false;
      }

      if (!q) return true;
      const hay = [
        m.title,
        m.subtitle,
        m.siteSlug,
        m.fieldRecord?.digitalPassportId,
        m.fieldRecord?.extractedTextHint,
        m.scanRecord?.fragment_id,
        m.scanRecord?.analysis?.ocrOriginalText,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [allMarkers, filters, searchQuery]);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;
    const map = L.map(mapRef.current, { zoomControl: false }).setView([35.85, 5.4], 6);
    mapInstanceRef.current = map;

    L.control.zoom({ position: "topright" }).addTo(map);
    L.control.scale({ position: "bottomleft", imperial: false, maxWidth: 140 }).addTo(map);

    const satelliteLayer = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { attribution: "&copy; Esri", maxZoom: 18 },
    );
    satelliteLayer.addTo(map);

    clusterLayerRef.current = L.layerGroup().addTo(map);
    map.on("zoomend", () => {
      setZoomLevel(map.getZoom());
    });

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      clusterLayerRef.current = null;
    };
  }, []);

  // Render clustered markers cleanly
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = clusterLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const clusters = clusterAtlasMarkers(filteredMarkers, zoomLevel);

    clusters.forEach((node) => {
      if (node.items.length > 1) {
        const clusterIcon = L.divIcon({
          className: "",
          html: `<div style="min-width:34px;height:34px;padding:0 6px;border-radius:999px;background:linear-gradient(135deg,#F3DDAA,#D5A644);color:#0B0908;font-family:JetBrains Mono,monospace;font-size:12px;font-weight:800;border:2px solid #0B0908;box-shadow:0 0 18px rgba(213,166,68,0.65);display:flex;align-items:center;justify-content:center;cursor:pointer;">${node.items.length}</div>`,
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        });
        const cm = L.marker([node.lat, node.lng], { icon: clusterIcon }).addTo(layer);
        cm.on("click", () => {
          map.setView([node.lat, node.lng], Math.min(13, map.getZoom() + 2));
        });
        return;
      }

      const item = node.items[0];
      const isSelected = selectedMarker?.uid === item.uid;
      const color =
        item.kind === "archaeological_site"
          ? "#D5A644"
          : item.kind === "published_reference"
          ? "#10B981"
          : item.kind === "accepted_field_discovery"
          ? "#38BDF8"
          : "#F59E0B";

      const haloHtml = isSelected
        ? `<span style="position:absolute;inset:-5px;border-radius:999px;border:2px solid ${color};pointer-events:none;"></span>`
        : "";

      const shapeHtml =
        item.kind === "archaeological_site"
          ? `<div style="position:relative;width:26px;height:26px;display:flex;align-items:center;justify-content:center;cursor:pointer;">${haloHtml}<svg viewBox="0 0 24 24" width="24" height="24" style="filter:drop-shadow(0 0 8px rgba(213,166,68,0.75));"><polygon points="12,2 21,7.5 19,17.5 12,22 5,17.5 3,7.5" fill="#1B120D" stroke="${color}" stroke-width="2"/><circle cx="12" cy="12" r="3.5" fill="#F3DDAA"/></svg></div>`
          : `<div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;cursor:pointer;">${haloHtml}<svg viewBox="0 0 24 24" width="22" height="22" style="filter:drop-shadow(0 0 8px ${color});"><rect x="4" y="4" width="16" height="16" rx="5" fill="#0B0908" stroke="${color}" stroke-width="2"/><circle cx="12" cy="12" r="3.5" fill="${color}"/></svg></div>`;

      const icon = L.divIcon({
        className: "",
        html: shapeHtml,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
        popupAnchor: [0, -12],
      });

      const marker = L.marker([item.lat, item.lng], { icon }).addTo(layer);
      marker.bindTooltip(escapeHtml(item.title), { direction: "top", offset: [0, -10] });
      marker.on("click", () => {
        setSelectedMarker(item);
        map.setView([item.lat, item.lng], Math.max(map.getZoom(), 11));
      });
    });
  }, [filteredMarkers, zoomLevel, selectedMarker]);

  // Handle incoming focusSite navigation state
  useEffect(() => {
    const state = location.state as { focusSite?: string } | null;
    const focus = state?.focusSite?.trim().toLowerCase();
    const map = mapInstanceRef.current;
    if (!focus || !map) return;

    const match = allMarkers.find(
      (m) =>
        m.siteSlug === focus ||
        m.title.toLowerCase().includes(focus) ||
        focus.includes(m.siteSlug || "___"),
    );
    if (match) {
      map.setView([match.lat, match.lng], 12);
      setSelectedMarker(match);
    }
  }, [location.state, allMarkers]);

  // Draw geodesic reference line when user position & selected marker exist
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (routeLineRef.current) {
      routeLineRef.current.remove();
      routeLineRef.current = null;
    }
    if (!map || !selectedMarker || !userPos) return;

    const from: [number, number] = [userPos.lat, userPos.lng];
    const to: [number, number] = [selectedMarker.lat, selectedMarker.lng];
    routeLineRef.current = L.polyline([from, to], {
      color: "#FFD36B",
      weight: 3,
      dashArray: "8 6",
      opacity: 0.85,
    }).addTo(map);
  }, [selectedMarker, userPos]);

  const handleLocateMe = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!navigator.geolocation) {
      setGeoError(lang === "ar" ? "تحديد الموقع غير مدعوم في هذا المتصفح." : "Geolocation unsupported.");
      return;
    }
    setGeoError(null);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        const snapshot = {
          lat: latitude,
          lng: longitude,
          accuracy,
          updatedAt: new Date().toISOString(),
        };
        setUserPos(snapshot);

        if (map) {
          if (userMarkerRef.current) userMarkerRef.current.remove();
          if (userCircleRef.current) userCircleRef.current.remove();

          const userIcon = L.divIcon({
            className: "",
            html: `<div style="width:16px;height:16px;border-radius:50%;background:#38BDF8;border:3px solid #fff;box-shadow:0 0 12px rgba(56,189,248,0.8);"></div>`,
            iconSize: [16, 16],
            iconAnchor: [8, 8],
          });

          userMarkerRef.current = L.marker([latitude, longitude], { icon: userIcon }).addTo(map);
          userCircleRef.current = L.circle([latitude, longitude], {
            radius: Math.min(accuracy || 500, 3000),
            color: "#38BDF8",
            fillColor: "#38BDF8",
            fillOpacity: 0.08,
            weight: 1,
          }).addTo(map);

          map.setView([latitude, longitude], 10);
        }

        setLocating(false);
        setNearbyOpen(true);
      },
      (err) => {
        setGeoError(
          err.code === 1
            ? lang === "ar"
              ? "تم رفض إذن الموقع الجغرافي — يمكنك الاستكشاف يدوياً بالبحث والمواقع."
              : "Geolocation permission denied — you can still explore sites manually."
            : lang === "ar"
            ? "تعذر تحديد موقعك الحالي."
            : "Could not determine your location.",
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }, [lang]);

  const selectedDistance =
    selectedMarker && userPos
      ? distanceM(userPos.lat, userPos.lng, selectedMarker.lat, selectedMarker.lng)
      : null;

  const focusSiteMarker = (slug: string) => {
    const match = allMarkers.find((m) => m.uid === `site:${slug}`);
    if (!match) return;
    setSelectedMarker(match);
    mapInstanceRef.current?.setView([match.lat, match.lng], 12);
  };

  return (
    <AppShell
      title={t("map", "title")}
      subtitle={t("map", "subtitle")}
      headerActions={
        <button
          type="button"
          onClick={() => navigate("/field-explorer")}
          className="gold-cta px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5"
        >
          <Compass className="w-3.5 h-3.5" />
          <span>{lang === "ar" ? "المستكشف الميداني" : lang === "fr" ? "Explorateur Terrain" : "Field Explorer"}</span>
        </button>
      }
    >
      <div className="space-y-4" dir={dir}>
        {!online && (
          <div className="rounded-xl bg-amber-950/45 border border-amber-500/40 px-4 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                {lang === "ar"
                  ? "أنت غير متصل بالإنترنت: قد لا تظهر بلاطات الخريطة دون اتصال. يمكنك مواصلة التوثيق الميداني وحفظ المسودات في المستكشف الميداني."
                  : "Offline mode: Map tiles may be unavailable offline. You can continue offline documentation safely in Field Explorer."}
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate("/field-explorer")}
              className="epigraphi-btn-secondary px-3 py-1.5 text-xs shrink-0"
            >
              {lang === "ar" ? "فتح التوثيق الميداني" : "Open Field Explorer"}
            </button>
          </div>
        )}

        {/* Search + Control Bar */}
        <SectionFadeIn className="epigraphi-glass p-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#FFD36B]/80 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  lang === "ar"
                    ? "ابحث باسم الموقع الأثري، نوع الخط، الرقم الرقمي، أو نص النقش..."
                    : lang === "fr"
                    ? "Rechercher un site, écriture, identifiant ou inscription..."
                    : "Search site, script, digital ID, or epigraphic text..."
                }
                className="w-full h-11 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 ps-10 pe-9 text-sm text-[#FFF8E9] placeholder:text-[#B5A58E]/55 outline-none focus:border-[#FFD36B]/70 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-[#B5A58E] hover:text-[#FFD36B]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setLayersOpen((v) => !v)}
                className="epigraphi-btn-secondary h-11 px-3.5 text-xs flex items-center gap-1.5"
              >
                <SlidersHorizontal className="w-4 h-4 text-[#FFD36B]" />
                <span>{lang === "ar" ? "الطبقات" : "Layers"}</span>
              </button>

              <button
                type="button"
                onClick={() => setNearbyOpen((v) => !v)}
                className="epigraphi-btn-secondary h-11 px-3.5 text-xs flex items-center gap-1.5"
              >
                <Compass className="w-4 h-4 text-[#FFD36B]" />
                <span>{lang === "ar" ? "اكتشف ما حولك" : "Discover Nearby"}</span>
              </button>

              <button
                type="button"
                onClick={handleLocateMe}
                disabled={locating}
                className="epigraphi-btn-secondary h-11 px-4 text-xs flex items-center gap-2 disabled:opacity-50"
              >
                {locating ? <Loader2 className="w-4 h-4 animate-spin text-[#FFD36B]" /> : <LocateFixed className="w-4 h-4 text-[#FFD36B]" />}
                <span>{lang === "ar" ? "تحديد موقعي" : "Locate Me"}</span>
              </button>
            </div>
          </div>

          {layersOpen && <AtlasLayerPanel filters={filters} onChange={setFilters} />}

          {/* Legend & Telemetry Counts */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#B5A58E] tabular-nums">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C69A48] inline-block" />
                {lang === "ar" ? "مواقع أثرية" : "Sites"}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981] inline-block" />
                {lang === "ar" ? "موثقة" : "Verified"}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#38BDF8] inline-block" />
                {lang === "ar" ? "اكتشافات مقبولة" : "Accepted"}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#F59E0B] inline-block" />
                {lang === "ar" ? "سجلات خاصة / قيد التحقق" : "Private / Pending"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span>{lang === "ar" ? `المعروض: ${filteredMarkers.length}` : `Visible: ${filteredMarkers.length}`}</span>
              {loading && <Loader2 className="w-3.5 h-3.5 text-[#FFD36B] animate-spin" />}
            </div>
          </div>
        </SectionFadeIn>

        {/* Nearby Explorer Drawer */}
        {nearbyOpen && (
          <AtlasNearbyPanel
            userPos={userPos}
            locating={locating}
            geoError={geoError}
            markers={filteredMarkers}
            onRequestLocation={handleLocateMe}
            onSelectMarker={(m) => {
              setSelectedMarker(m);
              mapInstanceRef.current?.setView([m.lat, m.lng], 12);
            }}
          />
        )}

        {/* Map Canvas */}
        <div className="relative rounded-2xl overflow-hidden border border-[#D5A644]/35 bg-[#0B0908] h-[54vh] min-h-[390px] lg:h-[62vh] 3xl:h-[66vh] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(243,221,170,0.14)]">
          <div ref={mapRef} className="absolute inset-0 z-0" />
          <AnimatePresence>
            {selectedMarker && (
              <AtlasMarkerCard
                marker={selectedMarker}
                distanceMeters={selectedDistance}
                userPos={userPos}
                onClose={() => {
                  setSelectedMarker(null);
                  if (routeLineRef.current) {
                    routeLineRef.current.remove();
                    routeLineRef.current = null;
                  }
                }}
              />
            )}
          </AnimatePresence>
        </div>

        {/* Documented Site Directory Cards with Direct Site Profile Links */}
        <SectionFadeIn delay={0.05} className="space-y-2.5">
          <p className="text-xs font-semibold text-[#F3DDAA] flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#FFD36B]" />
            <span>
              {lang === "ar"
                ? "ملفات المواقع الأثرية الجزائرية الموثقة"
                : lang === "fr"
                ? "Dossiers des sites archéologiques algériens"
                : "Documented Algerian Site Profiles"}
            </span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 3xl:grid-cols-5 gap-3">
            {SITE_PROFILES.map((site) => {
              const isSelected = selectedMarker?.siteSlug === site.slug;
              return (
                <div
                  key={site.slug}
                  className={`p-3 rounded-xl border transition-all flex flex-col justify-between gap-2 ${
                    isSelected
                      ? "epigraphi-glass-gold border-[#FFD36B]/70"
                      : "epigraphi-glass"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[#F3DDAA] truncate">
                        {lang === "ar" ? site.name : site.nameEn}
                      </p>
                      <span className="text-[10px] font-mono text-[#B5A58E] shrink-0">{site.wilaya}</span>
                    </div>
                    <p className="text-[11px] text-[#B5A58E] truncate mt-0.5">{site.type}</p>
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => focusSiteMarker(site.slug)}
                      className="flex-1 epigraphi-btn-secondary py-1.5 text-[11px] flex items-center justify-center gap-1"
                    >
                      <MapPin className="w-3 h-3 text-[#FFD36B]" />
                      <span>{lang === "ar" ? "على الخريطة" : "Focus"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/sites/${site.slug}`)}
                      className="flex-1 gold-cta py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1"
                    >
                      <Landmark className="w-3 h-3" />
                      <span>{lang === "ar" ? "ملف الموقع" : "Site Dossier"}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </SectionFadeIn>
      </div>
    </AppShell>
  );
};

export default MapPage;
