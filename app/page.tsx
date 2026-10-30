import { redirect } from "next/navigation";
import { requireSession, homePath } from "@/lib/auth";

export default async function Home() {
  const a = await requireSession();
  redirect(homePath(a.perms));
}
