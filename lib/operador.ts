// Leitura da carteirinha BORA: o QR é o link pessoal /r/{codigo}.
export type DoorVisit = { at: string; city: string; uf: string; spot: string | null; via: "gps" | "unit" };

export type DoorMember = {
  id: string;
  bora_number: number;
  first_name: string;
  last_name: string;
  city: string;
  state: string;
  photo_url: string | null;
  referral_code: string;
  founder: boolean;
  created_at: string;
  anonymized: boolean;
  phone_tail: string | null;
  last_checkin: string | null;
  checkins: DoorVisit[];
};

export type DoorHit = Pick<DoorMember, "id" | "bora_number" | "first_name" | "last_name" | "city" | "state" | "photo_url" | "referral_code" | "founder" | "anonymized">;

/** Token seguro para o `or` do PostgREST: sem vírgula, parêntese ou curingas do ilike. */
export function searchToken(raw: string): string {
  return raw.replace(/[%_,.()]/g, " ").replace(/[^A-Za-zÀ-ÿ0-9]/g, " ").trim();
}

export function parseCardScan(raw: string): string {
  const t = raw.trim();
  if (!t) return "";
  try {
    const u = new URL(t);
    const m = u.pathname.match(/\/r\/([A-Za-z0-9]+)/i);
    if (m) return m[1];
  } catch {
    /* não é URL */
  }
  const path = t.match(/(?:^|\/)r\/([A-Za-z0-9]+)/i);
  if (path) return path[1];
  return t.replace(/^#/, "").trim();
}

export function phoneTail(phone: string | null | undefined) {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.length < 4) return null;
  return d.slice(-4);
}
