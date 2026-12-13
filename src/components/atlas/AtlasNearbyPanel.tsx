import { useMemo, useState } from "react";
import { Compass, LocateFixed, Loader2, ShieldCheck } from "lucide-react";
import { distanceM } from "@/data/sites";
import type { AtlasMarkerItem } from "./atlasClustering";
import { useLanguage } from "@/i18n/LanguageContext";

interface AtlasNearbyPanelProps {
  userPos: { lat: number; lng: number; accuracy?: number | null; updatedAt?: string } | null;
  locating: boolean;
  geoError: string | null;
  markers: AtlasMarkerItem[];
  onRequestLocation: () => void;
  onSelectMarker: (marker: AtlasMarkerItem) => void;
}

const AtlasNearbyPanel = ({
  userPos,
  locating,
  geoError,
  markers,
  onRequestLocation,
  onSelectMarker,
}: AtlasNearbyPanelProps) => {
  const { lang } = useLanguage();
  const [radiusKm, setRadiusKm] = useState(80);
  const [sortBy, setSortBy] = useState<"distance" | "kind" | "recent">("distance");

  const nearbyList = useMemo(() => {
    if (!userPos) return [];
    const maxMeters = radiusKm * 1000;
    const withDist = markers
      .map((m) => ({
        marker: m,
        dist: distanceM(userPos.lat, userPos.lng, m.lat, m.lng),
      }))
      .filter((entry) => entry.dist <= maxMeters);

    withDist.sort((a, b) => {
      if (sortBy === "distance") return a.dist - b.dist;
      if (sortBy === "kind") return a.marker.kind.localeCompare(b.marker.kind);
      return b.marker.updatedAt > a.marker.updatedAt ? 1 : -1;
    });
    return withDist.slice(0, 12);
  }, [userPos, markers, radiusKm, sortBy]);

  const formatDist = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

  return (
    <div className="epigraphi-glass p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#FFD36B]" />
            <span>{lang === "ar" ? "اكتشف ما حولك" : lang === "fr" ? "Découvrir à proximité" : "Discover Nearby"}</span>
          </h3>
          <p className="text-[11px] text-[#B5A58E]">
            {lang === "ar"
              ? "يُطلب إذن الموقع صراحةً لحساب المسافات محلياً دون تخزين موقعك الشخصي."
              : "Location permission is requested only on click; personal coordinates are never stored."}
          </p>
        </div>

        <button
          type="button"
          onClick={onRequestLocation}
          disabled={locating}
          className="gold-cta px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 min-h-[40px]"
        >
          {locating ? <Loader2 className="w-4 h-4 animate-spin" /> : <LocateFixed className="w-4 h-4" />}
          <span>{userPos ? (lang === "ar" ? "تحديث موقعي" : "Refresh Location") : (lang === "ar" ? "السماح بالموقع" : "Enable Nearby")}</span>
        </button>
      </div>

      {geoError && (
        <div className="rounded-xl bg-amber-950/35 border border-amber-500/30 px-3 py-2 text-xs text-amber-200">
          {geoError} —{" "}
          {lang === "ar"
            ? "يمكنك البحث واختيار أي ولاية أو موقع أثري يدوياً من الخريطة."
            : "You can still search and select any Algerian site manually."}
        </div>
      )}

      {userPos && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-[#0B0908]/75 border border-[#D5A644]/18 rounded-xl p-3">
            <div className="flex items-center gap-3 flex-1 min-w-[200px]">
              <span className="text-[#B5A58E] shrink-0">
                {lang === "ar" ? `نطاق البحث: ${radiusKm} كم` : `Radius: ${radiusKm} km`}
              </span>
              <input
                type="range"
                min={5}
                max={300}
                step={5}
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value))}
                className="flex-1 accent-[#D5A644]"
                aria-label="Search radius kilometers"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "distance" | "kind" | "recent")}
                className="h-9 rounded-lg bg-[#140F0C] border border-[#D5A644]/25 px-2.5 text-xs text-[#FFF8E9]"
              >
                <option value="distance">{lang === "ar" ? "الأقرب مسافةً" : "Nearest First"}</option>
                <option value="kind">{lang === "ar" ? "حسب النوع" : "By Type"}</option>
                <option value="recent">{lang === "ar" ? "الأحدث تحديثاً" : "Recently Updated"}</option>
              </select>
              <span className="text-[10px] font-mono text-[#B5A58E] flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-sky-400" />
                {typeof userPos.accuracy === "number" ? `±${Math.round(userPos.accuracy)}m` : "GPS"}
              </span>
            </div>
          </div>

          {nearbyList.length === 0 ? (
            <p className="text-xs text-[#B5A58E]">
              {lang === "ar"
                ? `لا توجد مواقع أو نقوش ضمن ${radiusKm} كم حالياً — وسّع نطاق البحث.`
                : `No documented sites or inscriptions within ${radiusKm} km — increase radius.`}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {nearbyList.map(({ marker, dist }) => (
                <button
                  key={marker.uid}
                  type="button"
                  onClick={() => onSelectMarker(marker)}
                  className="text-start p-2.5 rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 hover:border-[#FFD36B]/60 transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#F3DDAA] truncate">{marker.title}</span>
                    <span className="text-[11px] font-mono text-sky-300 shrink-0 tabular-nums">
                      {formatDist(dist)}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#B5A58E] truncate">
                    {marker.kind === "archaeological_site"
                      ? lang === "ar" ? "مركز موقع أثري (تقريبي)" : "Site Center (Approx)"
                      : marker.kind === "accepted_field_discovery"
                      ? lang === "ar" ? "اكتشاف ميداني مقبول" : "Accepted Field Discovery"
                      : lang === "ar" ? "سجل خاص / قيد التحقق" : "Private / Pending"}
                  </p>
                </button>
              ))}
            </div>
          )}

          {userPos.updatedAt && (
            <p className="text-[10px] text-[#B5A58E]/75 font-mono">
              {lang === "ar" ? "آخر تحديث للموقع:" : "Last updated:"}{" "}
              {new Date(userPos.updatedAt).toLocaleTimeString()}
            </p>
          )}
        </>
      )}
    </div>
  );
};

export default AtlasNearbyPanel;
