import { requireSession } from "@/lib/auth";
import { Desk } from "./Desk";

export default async function OperadorPage() {
  const a = await requireSession();
  return <Desk ufs={a.ufs} />;
}
