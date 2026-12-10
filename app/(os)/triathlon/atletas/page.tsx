import { requirePerm } from "@/lib/auth";
import { snapshot } from "@/lib/triathlon/store";
import { TriError } from "../parts";
import { CandidatosView, type SP } from "./view";

export const metadata = { title: "Triathlon · Candidatos" };

export default async function Candidatos({ searchParams }: { searchParams: Promise<SP> }) {
  const a = await requirePerm("tri.leads.read");
  const sp = await searchParams;
  let snap;
  try {
    snap = await snapshot();
  } catch (e) {
    return <TriError error={e} />;
  }
  return (
    <CandidatosView
      all={snap.athletes}
      mode={snap.mode}
      sp={sp}
      me={a.member.user_id}
      myName={a.member.full_name || a.member.email}
      pii={a.perms.has("tri.leads.pii")}
      canEdit={a.perms.has("tri.leads.manage")}
    />
  );
}

