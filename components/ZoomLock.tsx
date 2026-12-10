"use client";
// Zoom travado, como num app de iOS ou de macOS.
// Celular: o Safari do iPhone ignora o `user-scalable=no` do viewport desde o iOS 10 (a pinça continua dando zoom).
// Por isso, três camadas: o viewport (layout.tsx), o `touch-action: pan-x pan-y` (globals.css, tira pinça e toque
// duplo) e, aqui, o bloqueio dos eventos de gesto do Safari (gesturestart/change/end), que o iOS respeita.
// Computador: pinça do trackpad (no Safari vira evento de gesto; no Chrome/Edge/Firefox, rolagem com Ctrl),
// Ctrl + rolagem do mouse e Cmd/Ctrl + "+" / "−". O Cmd/Ctrl + 0 fica livre: só volta ao tamanho normal.
// Os mapas do Google tratam a própria pinça/rolagem antes (no elemento do mapa), então seguem com zoom.
import { useEffect } from "react";

const ZOOM_KEYS = new Set(["=", "+", "-", "_", "NumpadAdd", "NumpadSubtract", "Equal", "Minus"]);

export function ZoomLock() {
  useEffect(() => {
    const stop = (e: Event) => e.preventDefault();
    const wheel = (e: WheelEvent) => { if (e.ctrlKey) e.preventDefault(); };
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && (ZOOM_KEYS.has(e.key) || ZOOM_KEYS.has(e.code))) e.preventDefault();
    };
    const opts: AddEventListenerOptions = { passive: false };
    const gestures = ["gesturestart", "gesturechange", "gestureend"] as const;
    gestures.forEach((t) => document.addEventListener(t, stop, opts));
    window.addEventListener("wheel", wheel, opts);
    window.addEventListener("keydown", key);
    return () => {
      gestures.forEach((t) => document.removeEventListener(t, stop, opts));
      window.removeEventListener("wheel", wheel, opts);
      window.removeEventListener("keydown", key);
    };
  }, []);
  return null;
}
