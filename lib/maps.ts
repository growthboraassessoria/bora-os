"use client";
// Carrega a API JavaScript do Google Maps uma vez. Sem chave, o mapa da missão mostra o aviso e para.

export type GLatLng = { lat: () => number; lng: () => number };

export type GMaps = {
  Map: new (el: HTMLElement, opts: Record<string, unknown>) => GMap;
  LatLng: new (lat: number, lng: number) => GLatLng;
  LatLngBounds: new () => { extend: (ll: { lat: number; lng: number } | GLatLng) => void };
  OverlayView: { new (): GOverlay; preventMapHitsAndGesturesFrom: (el: HTMLElement) => void };
  importLibrary: (name: string) => Promise<Record<string, unknown>>;
  event: {
    addListenerOnce: (t: unknown, n: string, fn: () => void) => void;
    addListener: (t: unknown, n: string, fn: (...args: unknown[]) => void) => { remove: () => void };
  };
};

export type GMap = {
  setOptions: (opts: Record<string, unknown>) => void;
  moveCamera: (cam: Record<string, unknown>) => void;
  setZoom: (z: number) => void;
  panTo: (ll: { lat: number; lng: number }) => void;
  fitBounds: (b: unknown, padding?: number | Record<string, number>) => void;
  getTilt: () => number;
  getHeading: () => number;
  getZoom: () => number | undefined;
  getCenter: () => { lat: () => number; lng: () => number } | undefined;
  addListener: (name: string, fn: (...args: unknown[]) => void) => { remove: () => void };
};

type GOverlay = {
  setMap: (map: GMap | null) => void;
  getPanes: () => { overlayMouseTarget: HTMLElement } | null;
  getProjection: () => { fromLatLngToDivPixel: (ll: GLatLng) => { x: number; y: number } | null };
};

type W = typeof window & { google?: { maps?: GMaps }; gm_authFailure?: () => void; __bosMapsReady?: () => void };

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";
let promise: Promise<GMaps> | null = null;

export function mapsKey() {
  return KEY;
}

export function loadMaps(): Promise<GMaps> {
  if (promise) return promise;
  const w = window as W;
  promise = new Promise((resolve, reject) => {
    const fail = (why: string) => {
      promise = null;
      reject(new Error(why));
    };
    w.gm_authFailure = () => fail("chave recusada pelo Google");
    const timer = setTimeout(() => fail("tempo esgotado ao carregar o mapa"), 10000);
    w.__bosMapsReady = async () => {
      try {
        await w.google?.maps?.importLibrary("maps");
        clearTimeout(timer);
        resolve(w.google!.maps as GMaps);
      } catch (e) {
        clearTimeout(timer);
        fail((e as Error).message);
      }
    };
    if (w.google?.maps?.importLibrary) return void w.__bosMapsReady();
    if (!KEY) {
      clearTimeout(timer);
      return fail("sem chave do Google Maps");
    }
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(KEY)}&v=weekly&loading=async&callback=__bosMapsReady&language=pt-BR&region=BR`;
    s.async = true;
    s.onerror = () => {
      clearTimeout(timer);
      fail("o script da API não carregou");
    };
    document.head.appendChild(s);
  });
  return promise;
}

export async function loadMaps3d() {
  const maps = await loadMaps();
  try {
    return await Promise.race([
      maps.importLibrary("maps3d"),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
  } catch {
    return null;
  }
}
