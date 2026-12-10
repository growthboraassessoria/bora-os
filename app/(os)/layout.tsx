import { cookies } from "next/headers";
import { requireSession } from "@/lib/auth";
import { Shell } from "@/components/shell/Shell";
import { signOut } from "../login/actions";
import { bostonNavMarks } from "@/lib/boston/nav";

export default async function OsLayout({ children }: { children: React.ReactNode }) {
  const a = await requireSession();
  const jar = await cookies();
  const theme = jar.get("bos_theme")?.value === "light" ? "light" : "dark";
  const navCollapsed = jar.get("bos_nav")?.value === "collapsed";
  // Road to Boston: os papéis do módulo (rtb.user_roles) viram marcas "rtb:<papel>" para a navegação mostrar só o que a pessoa usa.
  const perms = [...a.perms];
  if (a.perms.has("boston.read")) perms.push(...(await bostonNavMarks(a.member.user_id, a.member.email)));
  return (
    <Shell perms={perms} name={a.member.full_name} roles={a.roles} theme={theme} navCollapsed={navCollapsed} signOut={signOut}>
      {children}
    </Shell>
  );
}
