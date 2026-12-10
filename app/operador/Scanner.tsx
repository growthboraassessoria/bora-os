"use client";
import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { X } from "lucide-react";

export function Scanner({ onResult, onClose, title = "Ler carteirinha", hint = "Enquadra o QR da carteirinha no quadrado." }: { onResult: (text: string) => void; onClose: () => void; title?: string; hint?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    let dead = false;

    const tick = () => {
      if (dead) return;
      if (video.readyState >= 2) {
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (w && h) {
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0);
            const img = ctx.getImageData(0, 0, w, h);
            const code = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
            if (code?.data) {
              onResult(code.data);
              return;
            }
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } });
        if (dead) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();
        raf = requestAnimationFrame(tick);
      } catch {
        setErr("Não deu para abrir a câmera. No iPhone: Ajustes → Safari → Câmera, ou use o botão abaixo.");
      }
    })();

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onResult]);

  function fromFile(file: File) {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const c = canvasRef.current;
      if (!c) return;
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, img.width, img.height);
      const code = jsQR(data.data, img.width, img.height);
      URL.revokeObjectURL(url);
      if (code?.data) onResult(code.data);
      else setErr("Não achei um QR nessa foto. Tenta de novo, de frente para a carteirinha.");
    };
    img.src = url;
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={title}>
      <div className="pt-safe flex items-center justify-between px-4 py-3">
        <p className="text-[16px] font-semibold">{title}</p>
        <button type="button" onClick={onClose} className="press grid h-10 w-10 place-items-center rounded-full bg-white/10" aria-label="Fechar">
          <X size={18} />
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        <video ref={videoRef} className="h-full w-full object-cover" playsInline muted autoPlay />
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="h-[220px] w-[220px] rounded-[28px] border-2 border-[#CEFF00] shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
        </div>
        <canvas ref={canvasRef} className="hidden" />
      </div>
      <div className="pb-safe space-y-3 px-5 py-4 text-center">
        <p className="text-[14px] text-white/70">{err ?? hint}</p>
        <label className="press inline-flex h-12 items-center justify-center rounded-full bg-white/10 px-5 text-[15px]">
          Tirar foto
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) fromFile(f); }} />
        </label>
      </div>
    </div>
  );
}
