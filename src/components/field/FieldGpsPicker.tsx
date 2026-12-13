import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed, Loader2, MapPin, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { FieldCoordinateStatus } from "@/lib/offlineFieldStore";
import { useLanguage } from "@/i18n/LanguageContext";

interface FieldGpsPickerProps {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  coordinateStatus: FieldCoordinateStatus;
  capturedAt: string;
  onUpdateCoords: (patch: {
    latitude: number;
    longitude: number;
    accuracyMeters?: number | null;
    coordinateStatus: FieldCoordinateStatus;
    capturedAt?: string;
  }) => void;
}

const FieldGpsPicker = ({
  latitude,
  longitude,
  accuracyMeters,
  coordinateStatus,
  capturedAt,
  onUpdateCoords,
}: FieldGpsPickerProps) => {
  const { lang } = useLanguage();
  const miniMapRef = useRef<HTMLDivElement>(null);
  const mapObjRef = useRef<L.Map | null>(null);
  const pinRef = useRef<L.Marker | null>(null);

  const [capturing, setCapturing] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  useEffect(() => {
    if (!miniMapRef.current || mapObjRef.current) return;
    const map = L.map(miniMapRef.current, { zoomControl: true }).setView([latitude, longitude], 11);
    mapObjRef.current = map;

    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "&copy; Esri",
        maxZoom: 18,
      },
    ).addTo(map);

    const icon = L.divIcon({
      className: "",
      html: `<div style="width:18px;height:18px;border-radius:50%;background:#FFD36B;border:2px solid #0B0908;box-shadow:0 0 12px rgba(255,211,107,0.85);"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });
    const pin = L.marker([latitude, longitude], { icon, draggable: true }).addTo(map);
    pinRef.current = pin;

    pin.on("dragend", () => {
      const ll = pin.getLatLng();
      onUpdateCoords({
        latitude: Number(ll.lat.toFixed(6)),
        longitude: Number(ll.lng.toFixed(6)),
        accuracyMeters,
        coordinateStatus: "human_reviewed",
      });
    });

    map.on("click", (evt: L.LeafletMouseEvent) => {
      onUpdateCoords({
        latitude: Number(evt.latlng.lat.toFixed(6)),
        longitude: Number(evt.latlng.lng.toFixed(6)),
        accuracyMeters,
        coordinateStatus: "human_reviewed",
      });
    });

    return () => {
      map.remove();
      mapObjRef.current = null;
      pinRef.current = null;
    };
    // Initialize map once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (pinRef.current) {
      pinRef.current.setLatLng([latitude, longitude]);
    }
    if (mapObjRef.current) {
      mapObjRef.current.setView([latitude, longitude], Math.max(mapObjRef.current.getZoom(), 11));
    }
  }, [latitude, longitude]);

  const captureGpsNow = () => {
    if (!navigator.geolocation) {
      setGpsError(lang === "ar" ? "GPS غير متاح في المتصفح." : "Geolocation unsupported.");
      return;
    }
    setGpsError(null);
    setCapturing(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onUpdateCoords({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracyMeters: Math.round(pos.coords.accuracy),
          coordinateStatus: "gps_estimated",
          capturedAt: new Date().toISOString(),
        });
        setCapturing(false);
      },
      (err) => {
        setGpsError(
          err.code === 1
            ? lang === "ar"
              ? "تم رفض إذن GPS — عدّل الإحداثيات يدوياً على الخريطة المصغرة."
              : "GPS denied — adjust coordinates manually on mini map."
            : lang === "ar"
            ? "تعذر التقاط إشارة GPS."
            : "Could not read GPS signal.",
        );
        setCapturing(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const isWeakSignal = typeof accuracyMeters === "number" && accuracyMeters > 50;

  return (
    <div className="epigraphi-glass p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#FFD36B]" />
            <span>{lang === "ar" ? "الموقع الجغرافي الدقيق والتحقق" : "GPS Capture & Coordinate Verification"}</span>
          </h3>
          <p className="text-[11px] text-[#B5A58E]">
            {lang === "ar"
              ? "انقر على الخريطة المصغرة أو اسحب المؤشر لتصحيح النقطة بعد الحفظ."
              : "Click mini-map or drag marker to refine exact findspot coordinates."}
          </p>
        </div>

        <button
          type="button"
          onClick={captureGpsNow}
          disabled={capturing}
          className="gold-cta min-h-[44px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5"
        >
          {capturing ? <Loader2 className="w-4 h-4 animate-spin" /> : <LocateFixed className="w-4 h-4" />}
          <span>{lang === "ar" ? "التقاط GPS الحالي" : "Capture GPS Now"}</span>
        </button>
      </div>

      {gpsError && (
        <p className="text-xs text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-xl px-3 py-2">
          {gpsError}
        </p>
      )}

      {isWeakSignal && (
        <div className="rounded-xl bg-amber-950/45 border border-amber-500/40 px-3 py-2 text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            {lang === "ar"
              ? `إشارة GPS ضعيفة نسبياً (الخطأ المحتمل ±${accuracyMeters}م) — راجع النقطة يدوياً على الخريطة.`
              : `Weak GPS signal (±${accuracyMeters}m accuracy) — please verify marker manually.`}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <label className="space-y-1">
          <span className="text-[11px] text-[#B5A58E]">{lang === "ar" ? "خط العرض (Lat)" : "Latitude"}</span>
          <input
            type="number"
            step="0.000001"
            value={latitude}
            onChange={(e) =>
              onUpdateCoords({
                latitude: Number(e.target.value) || 0,
                longitude,
                accuracyMeters,
                coordinateStatus: "human_reviewed",
              })
            }
            className="w-full h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-3 font-mono text-[#FFF8E9]"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[11px] text-[#B5A58E]">{lang === "ar" ? "خط الطول (Lng)" : "Longitude"}</span>
          <input
            type="number"
            step="0.000001"
            value={longitude}
            onChange={(e) =>
              onUpdateCoords({
                latitude,
                longitude: Number(e.target.value) || 0,
                accuracyMeters,
                coordinateStatus: "human_reviewed",
              })
            }
            className="w-full h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-3 font-mono text-[#FFF8E9]"
          />
        </label>

        <div className="space-y-1">
          <span className="text-[11px] text-[#B5A58E]">{lang === "ar" ? "حالة الإحداثيات" : "Coordinate Status"}</span>
          <button
            type="button"
            onClick={() =>
              onUpdateCoords({
                latitude,
                longitude,
                accuracyMeters,
                coordinateStatus:
                  coordinateStatus === "human_reviewed" ? "gps_estimated" : "human_reviewed",
              })
            }
            className={`w-full h-11 rounded-xl border px-3 text-xs font-semibold flex items-center justify-center gap-1.5 ${
              coordinateStatus === "human_reviewed"
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                : "bg-sky-500/15 border-sky-500/40 text-sky-200"
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              {coordinateStatus === "human_reviewed"
                ? lang === "ar" ? "مُراجَعة بشرياً" : "Human Reviewed"
                : coordinateStatus === "site_approximate"
                ? lang === "ar" ? "تقريبية للموقع" : "Site Approximate"
                : lang === "ar" ? "GPS مُقدَّرة" : "GPS Estimated"}
            </span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between text-[11px] font-mono text-[#B5A58E]">
        <span>
          {typeof accuracyMeters === "number"
            ? lang === "ar" ? `دقة القياس: ±${accuracyMeters}م` : `GPS Accuracy: ±${accuracyMeters}m`
            : lang === "ar" ? "بدون قياس دقة جهاز" : "Manual/Preset Coords"}
        </span>
        <span>
          {lang === "ar" ? "وقت الالتقاط:" : "Timestamp:"} {new Date(capturedAt).toLocaleString()}
        </span>
      </div>

      <div
        ref={miniMapRef}
        className="w-full h-44 rounded-xl overflow-hidden border border-[#D5A644]/30 bg-[#0B0908]"
      />
    </div>
  );
};

export default FieldGpsPicker;
