import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut, ArrowLeft } from "lucide-react";
import { requireSession, canOperate, homePath } from "@/lib/auth";
import { Logo } from "@/components/Logo";
import { signOut } from "../login/actions";

export const metadata = { title: "Operador" };

export default async function OperadorLayout({ children }: { children: React.ReactNode }) {
  const a = await requireSession();
  if (!canOperate(a.perms)) redirect("/sem-acesso");
  const back = homePath(a.perms) !== "/operador";
  return (
    <div className="min-h-dvh bg-bg md:grid md:place-items-center md:p-6">
      <div className="flex h-dvh w-full flex-col bg-bg md:h-[min(844px,100dvh)] md:w-[390px] md:overflow-hidden md:rounded-[40px] md:border md:border-line md:shadow-[var(--shadow)]">
        <header className="pt-safe shrink-0 border-b border-line px-4 pb-3">
          <div className="flex h-11 items-center justify-between gap-2">
            {back ? (
              <Link href="/builder" className="press flex items-center gap-1 text-[13px] text-fg-3 hover:text-fg"><ArrowLeft size={16} /> OS</Link>
            ) : <span className="w-10" />}
            <Logo height={14} />
            <form action={signOut}>
              <button className="press grid h-10 w-10 place-items-center text-fg-3 hover:text-fg" aria-label="Sair"><LogOut size={18} /></button>
            </form>
          </div>
          <div>
            <p className="eyebrow">Campanha · recepção</p>
            <h1 className="text-[22px] font-semibold tracking-tight">Validar entrada</h1>
            <p className="text-[13px] text-fg-3">{a.member.full_name}</p>
          </div>
        </header>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>
    </div>
  );
}
