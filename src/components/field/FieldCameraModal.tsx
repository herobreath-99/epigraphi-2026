import { useEffect, useRef, useState } from "react";
import {
  Camera,
  SwitchCamera,
  Flashlight,
  Upload,
  CheckCircle2,
  Trash2,
  ShieldAlert,
  Video,
} from "lucide-react";
import { computePerceptualHash } from "@/lib/perceptualHash";
import type { FieldMediaRole, OfflineFieldMediaItem } from "@/lib/offlineFieldStore";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";

interface FieldCameraModalProps {
  localId: string;
  mediaItems: OfflineFieldMediaItem[];
  onChangeMedia: (items: OfflineFieldMediaItem[]) => void;
}

const MAX_PHOTOS = 10;

const FieldCameraModal = ({ localId, mediaItems, onChangeMedia }: FieldCameraModalProps) => {
  const { lang } = useLanguage();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [selectedRole, setSelectedRole] = useState<FieldMediaRole>("overview");
  const [pendingPreview, setPendingPreview] = useState<{
    dataUrl: string;
    width: number;
    height: number;
    mimeType: string;
  } | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
    setStream(null);
    setCameraOpen(false);
    setTorchOn(false);
    setTorchSupported(false);
  };

  useEffect(() => {
    return () => {
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [stream]);

  const startCamera = async (mode: "environment" | "user") => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(lang === "ar" ? "الكاميرا غير مدعومة في هذا المتصفح." : "Camera API unavailable.");
      return;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      setStream(nextStream);
      setCameraOpen(true);
      setFacingMode(mode);

      const track = nextStream.getVideoTracks()[0];
      const caps = track?.getCapabilities ? (track.getCapabilities() as { torch?: boolean }) : {};
      setTorchSupported(Boolean(caps?.torch));

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = nextStream;
          videoRef.current.play().catch(() => undefined);
        }
      });
    } catch {
      setCameraError(
        lang === "ar"
          ? "تعذر فتح الكاميرا — يمكنك رفع الصور مباشرة من المعرض."
          : "Could not access camera — use photo upload instead.",
      );
    }
  };

  const toggleTorch = async () => {
    const track = stream?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      toast.error(lang === "ar" ? "الفلاش غير مدعوم على هذه العدسة" : "Torch unavailable on this lens.");
    }
  };

  const captureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    // Preserve full resolution original DataURL (no destructive filter/resize!)
    const dataUrl = canvas.toDataURL("image/jpeg", 0.94);
    setPendingPreview({ dataUrl, width: w, height: h, mimeType: "image/jpeg" });
  };

  const commitPreview = async () => {
    if (!pendingPreview) return;
    if (mediaItems.length >= MAX_PHOTOS) {
      toast.error(lang === "ar" ? `الحد الأقصى ${MAX_PHOTOS} وسائط لكل سجل` : `Max ${MAX_PHOTOS} items per record`);
      return;
    }
    const pHash = await computePerceptualHash(pendingPreview.dataUrl);
    const nextItem: OfflineFieldMediaItem = {
      mediaId: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      localId,
      role: selectedRole,
      mimeType: pendingPreview.mimeType,
      originalDataUrl: pendingPreview.dataUrl,
      perceptualHash: pHash,
      width: pendingPreview.width,
      height: pendingPreview.height,
      caption: null,
      capturedAt: new Date().toISOString(),
    };
    onChangeMedia([...mediaItems, nextItem]);
    setPendingPreview(null);
    toast.success(lang === "ar" ? "تم حفظ اللقطة الأصلية بدقتها الكاملة" : "Original full-res frame saved");
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const nextList = [...mediaItems];

    for (const file of Array.from(files)) {
      if (nextList.length >= MAX_PHOTOS) break;

      if (file.type.startsWith("video/")) {
        if (file.size > 15 * 1024 * 1024) {
          toast.error(
            lang === "ar"
              ? "حجم الفيديو يتجاوز 15MB — يرجى قص مقطع ميداني قصير (أقل من 15MB)."
              : "Video exceeds 15MB limit — please capture a shorter field clip.",
          );
          continue;
        }
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.readAsDataURL(file);
        });
        nextList.push({
          mediaId: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          localId,
          role: "video_poster",
          mimeType: file.type,
          originalDataUrl: dataUrl,
          perceptualHash: null,
          caption: file.name,
          capturedAt: new Date().toISOString(),
        });
        continue;
      }

      if (!file.type.startsWith("image/")) continue;
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.readAsDataURL(file);
      });
      const pHash = await computePerceptualHash(dataUrl);
      nextList.push({
        mediaId: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        localId,
        role: selectedRole,
        mimeType: file.type || "image/jpeg",
        originalDataUrl: dataUrl,
        perceptualHash: pHash,
        caption: file.name,
        capturedAt: new Date().toISOString(),
      });
    }

    onChangeMedia(nextList);
  };

  const removeMedia = (mediaId: string) => {
    onChangeMedia(mediaItems.filter((m) => m.mediaId !== mediaId));
  };

  const roleLabels: Record<FieldMediaRole, string> = {
    overview: lang === "ar" ? "صورة عامة للموقع/الحجر" : "Site Overview",
    closeup: lang === "ar" ? "تفاصيل الحروف عن قرب" : "Letter Close-Up",
    raking_light: lang === "ar" ? "إضاءة جانبية مائلة" : "Raking Light",
    scale: lang === "ar" ? "مع مقياس سنتيمتري" : "With Scale Bar",
    video_poster: lang === "ar" ? "مقطع فيديو قصير" : "Field Video",
  };

  return (
    <div className="epigraphi-glass p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#FFD36B]" />
            <span>{lang === "ar" ? "التوثيق البصري الميداني والكاميرا" : "Field Camera & Multi-Media Capture"}</span>
          </h3>
          <p className="text-[11px] text-[#B5A58E]">
            {lang === "ar"
              ? "يتم حفظ الصور الأصلية بدقتها الكاملة محلياً دون أي تعديل قسري."
              : "Unmodified high-resolution originals are preserved locally alongside perceptual hashes."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedRole}
            onChange={(e) => setSelectedRole(e.target.value as FieldMediaRole)}
            className="h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/30 px-3 text-xs text-[#FFF8E9]"
            aria-label="Capture framing role"
          >
            <option value="overview">{roleLabels.overview}</option>
            <option value="closeup">{roleLabels.closeup}</option>
            <option value="raking_light">{roleLabels.raking_light}</option>
            <option value="scale">{roleLabels.scale}</option>
          </select>

          <button
            type="button"
            onClick={() => (cameraOpen ? stopCamera() : startCamera("environment"))}
            className="gold-cta min-h-[44px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5"
          >
            <Camera className="w-4 h-4" />
            <span>{cameraOpen ? (lang === "ar" ? "إغلاق الكاميرا" : "Close Camera") : (lang === "ar" ? "تشغيل الكاميرا الميدانية" : "Open Field Camera")}</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="epigraphi-btn-secondary min-h-[44px] px-4 text-xs flex items-center gap-1.5"
          >
            <Upload className="w-4 h-4 text-[#FFD36B]" />
            <span>{lang === "ar" ? "رفع صور / فيديو" : "Upload Photos / Clip"}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*"
            onChange={(e) => {
              void handleFilesSelected(e.target.files);
              e.target.value = "";
            }}
            className="hidden"
          />
        </div>
      </div>

      {/* Photography & Heritage Preservation Guidelines */}
      <div className="rounded-xl bg-[#0B0908]/75 border border-amber-500/25 px-3 py-2 text-[11px] text-amber-200 flex items-start gap-2">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <span>
          {lang === "ar"
            ? "إرشادات التصوير الميداني: 1) صورة عامة للموقع + صور قريبة متعامدة للحروف. 2) التقط في ضوء منتشر وتجنب الظلال القاسية. 3) ممنوع لمس النقش أو تنظيفه أو حكّه."
            : "Field Protocol: 1) Capture wide context + perpendicular letter close-ups. 2) Prefer diffused light over harsh midday shadows. 3) Never touch, chalk, or clean stone."}
        </span>
      </div>

      {cameraError && (
        <p className="text-xs text-amber-300 bg-amber-950/40 border border-amber-500/35 rounded-xl px-3 py-2">
          {cameraError}
        </p>
      )}

      {/* Live Camera Viewport */}
      {cameraOpen && !pendingPreview && (
        <div className="relative rounded-2xl overflow-hidden border border-[#D5A644]/40 bg-black">
          <video ref={videoRef} playsInline muted className="w-full max-h-[380px] object-contain mx-auto" />
          <div className="p-3 bg-[#0B0908]/90 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => startCamera(facingMode === "environment" ? "user" : "environment")}
              className="epigraphi-btn-secondary min-h-[44px] px-3.5 text-xs flex items-center gap-1.5"
            >
              <SwitchCamera className="w-4 h-4" />
              <span>{lang === "ar" ? "تبديل الكاميرا" : "Switch Lens"}</span>
            </button>

            <button
              type="button"
              onClick={captureFrame}
              className="gold-cta min-h-[48px] px-6 rounded-2xl text-sm font-bold flex items-center gap-2"
            >
              <Camera className="w-4 h-4" />
              <span>{lang === "ar" ? "التقاط صورة" : "Capture Photo"}</span>
            </button>

            {torchSupported && (
              <button
                type="button"
                onClick={toggleTorch}
                className={`epigraphi-btn-secondary min-h-[44px] px-3.5 text-xs flex items-center gap-1.5 ${
                  torchOn ? "border-[#FFD36B] text-[#FFD36B]" : ""
                }`}
              >
                <Flashlight className="w-4 h-4" />
                <span>{torchOn ? (lang === "ar" ? "إطفاء الفلاش" : "Flash On") : (lang === "ar" ? "الفلاش" : "Torch")}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Instant Capture Preview Before Save */}
      {pendingPreview && (
        <div className="rounded-2xl border border-[#FFD36B]/50 bg-[#0B0908]/95 p-3 space-y-3">
          <img
            src={pendingPreview.dataUrl}
            alt="Capture Preview"
            className="w-full max-h-[320px] object-contain rounded-xl"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono text-[#B5A58E]">
              {pendingPreview.width}×{pendingPreview.height} • {roleLabels[selectedRole]}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPendingPreview(null)}
                className="epigraphi-btn-secondary min-h-[44px] px-4 text-xs"
              >
                {lang === "ar" ? "إعادة الالتقاط" : "Retake"}
              </button>
              <button
                type="button"
                onClick={() => void commitPreview()}
                className="gold-cta min-h-[44px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{lang === "ar" ? "اعتماد اللقطة في السجل" : "Keep Photo"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <canvas ref={canvasRef} className="hidden" />

      {/* Captured Multi-Media Grid */}
      {mediaItems.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {mediaItems.map((m, idx) => (
            <div
              key={m.mediaId}
              className="rounded-xl overflow-hidden border border-[#D5A644]/30 bg-[#0B0908]/80 flex flex-col"
            >
              <div className="relative h-28 bg-black flex items-center justify-center">
                {m.mimeType.startsWith("video/") ? (
                  <div className="text-center p-2 text-[#FFD36B] space-y-1">
                    <Video className="w-6 h-6 mx-auto" />
                    <p className="text-[10px] truncate max-w-[120px]">{m.caption || "Video Clip"}</p>
                  </div>
                ) : (
                  <img
                    src={m.originalDataUrl || m.thumbnailUrl || ""}
                    alt={`Capture ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                )}
                <button
                  type="button"
                  onClick={() => removeMedia(m.mediaId)}
                  aria-label="Remove media"
                  className="absolute top-1.5 end-1.5 w-7 h-7 rounded-full bg-black/80 text-red-400 hover:text-red-300 flex items-center justify-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="p-2 text-[10px] space-y-0.5">
                <p className="font-semibold text-[#F3DDAA] truncate">{roleLabels[m.role]}</p>
                {m.perceptualHash && (
                  <p className="font-mono text-[#B5A58E] truncate">dHash: {m.perceptualHash}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default FieldCameraModal;
