"use server";
import { actionAuth } from "@/lib/auth";
import { rpc } from "@/lib/builder";
import type { Ev } from "./LiveFeed";

export async function pollEvents(after: string | null): Promise<Ev[]> {
  try {
    const a = await actionAuth("builder.analytics.read");
    return await rpc<Ev[]>(a.db, "recent_events", { f: { after, limit: 100 } });
  } catch {
    return [];
  }
}
