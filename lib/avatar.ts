import "server-only";
import { adminClient } from "@/lib/supabase/admin";

export function avatarObjectPath(value: string | null | undefined): string | null {
  if (!value || value.startsWith("data:")) return null;
  if (!value.includes("://")) return value.replace(/^\/?avatars\//, "").replace(/^\/+/, "").split("?")[0] || null;
  try {
    const path = new URL(value).pathname;
    const match = path.match(/\/storage\/v1\/object\/(?:public|sign)\/avatars\/(.+)$/);
    return match?.[1] ? decodeURIComponent(match[1]).replace(/^\/+/, "") : null;
  } catch {
    return null;
  }
}

export async function signAvatarRows<T extends { photo_url?: string | null }>(rows: T[], expiresIn = 5 * 60): Promise<T[]> {
  const paths = [...new Set(rows.map((row) => avatarObjectPath(row.photo_url)).filter((path): path is string => !!path))];
  if (!paths.length) return rows.map((row) => ({ ...row, photo_url: null }));

  const { data, error } = await adminClient().storage.from("avatars").createSignedUrls(paths, expiresIn);
  if (error) {
    console.error("[avatars.sign]", error.message);
    return rows.map((row) => ({ ...row, photo_url: null }));
  }
  const signed = new Map<string, string>();
  for (const item of data ?? []) if (item.path && item.signedUrl) signed.set(item.path, item.signedUrl);
  return rows.map((row) => ({ ...row, photo_url: signed.get(avatarObjectPath(row.photo_url) ?? "") ?? null }));
}

export async function removeAvatar(leadId: string, current?: string | null) {
  const paths = new Set([
    `${leadId}.jpg`,
    `${leadId}.jpeg`,
    `${leadId}.png`,
    `${leadId}.webp`,
  ]);
  const stored = avatarObjectPath(current);
  if (stored) paths.add(stored);
  const { error } = await adminClient().storage.from("avatars").remove([...paths]);
  if (error) throw new Error(`avatars.remove: ${error.message}`);
}
