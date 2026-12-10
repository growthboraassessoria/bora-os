// Centro de cada UF para a câmera do mapa. Aproximação do centro geográfico, não da capital.
import { US_STATE_CAM, US_STATE_NAMES } from "./us-names";

export type StateCam = { uf: string; name: string; lat: number; lng: number; zoom: number };

export const WORLD_CAM = { lat: -14.2, lng: -52.9, zoom: 3.55, tilt: 18, heading: -28 };
export const BRAZIL_CAM = { lat: -14.2, lng: -51.5, zoom: 4.55, tilt: 28, heading: -12 };

export const UFS = ["AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT","PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO"];

export const STATE_CAM: Record<string, StateCam> = {
  AC: { uf: "AC", name: "Acre", lat: -9.02, lng: -70.81, zoom: 6.6 },
  AL: { uf: "AL", name: "Alagoas", lat: -9.57, lng: -36.55, zoom: 8.1 },
  AM: { uf: "AM", name: "Amazonas", lat: -4.25, lng: -64.85, zoom: 5.6 },
  AP: { uf: "AP", name: "Amapá", lat: 1.41, lng: -51.77, zoom: 6.7 },
  BA: { uf: "BA", name: "Bahia", lat: -12.58, lng: -41.70, zoom: 6.3 },
  CE: { uf: "CE", name: "Ceará", lat: -5.20, lng: -39.53, zoom: 7.0 },
  DF: { uf: "DF", name: "Distrito Federal", lat: -15.78, lng: -47.93, zoom: 10.2 },
  ES: { uf: "ES", name: "Espírito Santo", lat: -19.57, lng: -40.63, zoom: 7.6 },
  GO: { uf: "GO", name: "Goiás", lat: -15.83, lng: -49.84, zoom: 6.5 },
  MA: { uf: "MA", name: "Maranhão", lat: -5.42, lng: -45.44, zoom: 6.3 },
  MG: { uf: "MG", name: "Minas Gerais", lat: -18.51, lng: -44.09, zoom: 6.3 },
  MS: { uf: "MS", name: "Mato Grosso do Sul", lat: -20.51, lng: -54.54, zoom: 6.4 },
  MT: { uf: "MT", name: "Mato Grosso", lat: -12.64, lng: -55.91, zoom: 5.9 },
  PA: { uf: "PA", name: "Pará", lat: -3.79, lng: -52.48, zoom: 5.7 },
  PB: { uf: "PB", name: "Paraíba", lat: -7.12, lng: -36.72, zoom: 7.8 },
  PE: { uf: "PE", name: "Pernambuco", lat: -8.32, lng: -37.91, zoom: 7.2 },
  PI: { uf: "PI", name: "Piauí", lat: -7.39, lng: -42.90, zoom: 6.5 },
  PR: { uf: "PR", name: "Paraná", lat: -24.63, lng: -51.55, zoom: 6.8 },
  RJ: { uf: "RJ", name: "Rio de Janeiro", lat: -22.25, lng: -42.66, zoom: 7.6 },
  RN: { uf: "RN", name: "Rio Grande do Norte", lat: -5.83, lng: -36.59, zoom: 7.8 },
  RO: { uf: "RO", name: "Rondônia", lat: -10.91, lng: -62.80, zoom: 6.5 },
  RR: { uf: "RR", name: "Roraima", lat: 1.99, lng: -61.33, zoom: 6.5 },
  RS: { uf: "RS", name: "Rio Grande do Sul", lat: -29.75, lng: -53.37, zoom: 6.5 },
  SC: { uf: "SC", name: "Santa Catarina", lat: -27.25, lng: -50.47, zoom: 7.1 },
  SE: { uf: "SE", name: "Sergipe", lat: -10.57, lng: -37.39, zoom: 8.4 },
  SP: { uf: "SP", name: "São Paulo", lat: -22.26, lng: -48.72, zoom: 6.7 },
  TO: { uf: "TO", name: "Tocantins", lat: -10.16, lng: -48.33, zoom: 6.3 },
};

export function stateName(uf: string) {
  return STATE_CAM[uf]?.name ?? US_STATE_NAMES[uf] ?? uf;
}

export function stateCam(uf: string): StateCam | undefined {
  if (STATE_CAM[uf]) return STATE_CAM[uf];
  const us = US_STATE_CAM[uf];
  if (!us) return undefined;
  return { uf, name: stateName(uf), ...us };
}

export { US_STATE_NAMES, US_UFS, US_CAM, US_STATE_CAM } from "./us-names";

export function altitudeForZoom(zoom: number) {
  return Math.round(4.2e7 / Math.pow(2, zoom - 1));
}

function foldName(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

const NAME_TO_UF: Record<string, string> = {
  ...Object.fromEntries(Object.values(STATE_CAM).map((s) => [foldName(s.name), s.uf])),
  ...Object.fromEntries(Object.entries(US_STATE_NAMES).map(([uf, name]) => [foldName(name), uf])),
};

/** UF a partir do geocoder do Google (sigla, nome por extenso e país). */
export function ufFromLabel(short: string, long: string, country?: string) {
  const s = short.trim().toUpperCase();
  const c = (country ?? "").trim().toUpperCase();
  const us = c === "US" || c === "USA" || c === "UNITED STATES" || c === "UNITED STATES OF AMERICA";
  if (us && US_STATE_NAMES[`US-${s}`]) return `US-${s}`;
  if (!us && STATE_CAM[s]) return s;
  return NAME_TO_UF[foldName(long)] ?? NAME_TO_UF[foldName(short)] ?? (STATE_CAM[s] ? s : null);
}

export function foldPlace(s: string) {
  return foldName(s);
}
