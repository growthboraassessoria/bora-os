// Aliases de utm_source: o filtro "instagram" também pega "ig", etc.
export const UTM_SOURCE_GROUPS: { id: string; label: string; aliases: string[] }[] = [
  { id: "instagram", label: "Instagram", aliases: ["instagram", "ig"] },
  { id: "meta", label: "Meta / Facebook", aliases: ["meta", "facebook", "fb"] },
  { id: "whatsapp", label: "WhatsApp", aliases: ["whatsapp", "wa"] },
  { id: "google", label: "Google", aliases: ["google", "gads", "adwords"] },
  { id: "tiktok", label: "TikTok", aliases: ["tiktok", "tt"] },
  { id: "youtube", label: "YouTube", aliases: ["youtube", "yt"] },
  { id: "threads", label: "Threads", aliases: ["threads"] },
  { id: "linkedin", label: "LinkedIn", aliases: ["linkedin"] },
  { id: "(direto)", label: "(direto)", aliases: ["(direto)"] },
];

/** Expande um valor do filtro para a lista de utm_source equivalentes. */
export function expandUtmSource(source: string | null | undefined): string[] | null {
  if (!source) return null;
  const key = source.toLowerCase();
  const group = UTM_SOURCE_GROUPS.find((g) => g.id === key || g.aliases.includes(key));
  if (group) return group.aliases;
  return [source];
}

export function utmSourceLabel(source: string | null | undefined) {
  if (!source) return "(direto)";
  const group = UTM_SOURCE_GROUPS.find((g) => g.aliases.includes(source.toLowerCase()));
  return group?.label ?? source;
}
