import Link from "next/link";
import { ExternalLink, Folder, FolderOpen } from "lucide-react";
import { requirePerm } from "@/lib/auth";
import { ago, num } from "@/lib/format";
import { PageHead, Panel, Stat, Empty, cx, th, td } from "@/components/ui";
import { snapshot } from "@/lib/projetos/store";
import { ModeChip, ProjetosError, StatusChip } from "./parts";
import { NewFolder, RenameFolder } from "./forms";

export const metadata = { title: "Projetos Bora" };

export default async function ProjetosPage({ searchParams }: { searchParams: Promise<{ pasta?: string; status?: string }> }) {
  const a = await requirePerm("proj.read");
  const canEdit = a.perms.has("proj.edit");
  const sp = await searchParams;
  let snap;
  try {
    snap = await snapshot();
  } catch (e) {
    return <ProjetosError error={e} />;
  }
  const folder = snap.folders.find((f) => f.id === sp.pasta) ?? null;
  const open = (pid: string) => snap.items.filter((i) => i.projectId === pid && i.kind === "pendencia" && !i.done).length;
  const list = snap.projects
    .filter((p) => !folder || p.folderId === folder.id)
    .filter((p) => (sp.status === "ativos" ? !["encerrado", "pausado"].includes(p.status) : true))
    .sort((x, y) => (y.updatedAt > x.updatedAt ? 1 : -1));
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
  const folderName = (id: string) => snap.folders.find((f) => f.id === id)?.name ?? "—";
  const href = (q: Record<string, string | undefined>) => {
    const s = new URLSearchParams(Object.entries({ pasta: sp.pasta, status: sp.status, ...q }).filter(([, v]) => v) as [string, string][]);
    return `/projetos${s.size ? `?${s}` : ""}`;
  };

  return (
    <div className="p-4 md:p-6">
      <PageHead
        eyebrow="Projetos Bora · BORA Brasil"
        title={folder ? folder.name : "Pastas e projetos"}
        desc="Todos os projetos da BORA, em pastas por área. A ficha nasce do Vault (README, STATUS e DECISOES) e é atualizada a cada publicação. Aqui a equipe acompanha, edita e configura."
        right={<><ModeChip mode={snap.mode} />{canEdit && <NewFolder />}</>}
      />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Stat label="Projetos" value={num(snap.projects.length)} hint="Projetos da BORA Brasil no Vault." />
        <Stat label="Em execução" value={num(snap.projects.filter((p) => p.status === "em_execucao").length)} signal />
        <Stat label="Sites no ar" value={num(snap.projects.filter((p) => p.siteUrl).length)} hint="Projetos com endereço publicado." />
        <Stat label="Pendências abertas" value={num(snap.items.filter((i) => i.kind === "pendencia" && !i.done).length)} />
        <Stat label="Mexidos na semana" value={num(snap.projects.filter((p) => p.updatedAt >= weekAgo).length)} hint="Ficha atualizada nos últimos 7 dias." />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[240px_1fr]">
        <Panel eyebrow="Pastas" title="Áreas" pad={false} className="min-w-0 self-start">
          <nav className="flex gap-1 overflow-x-auto p-2 lg:flex-col lg:overflow-visible" aria-label="Pastas">
            <FolderLink href={href({ pasta: undefined })} on={!folder} label="Todas" count={snap.projects.length} />
            {snap.folders.map((f) => (
              <div key={f.id} className="group flex shrink-0 items-center gap-1 lg:shrink">
                <FolderLink href={href({ pasta: f.id })} on={folder?.id === f.id} label={f.name} count={snap.projects.filter((p) => p.folderId === f.id).length} />
                {canEdit && <RenameFolder id={f.id} name={f.name} />}
              </div>
            ))}
          </nav>
        </Panel>

        <Panel
          className="min-w-0"
          eyebrow={folder ? "Pasta" : "Todos os projetos"}
          title={`${list.length} ${list.length === 1 ? "projeto" : "projetos"}`}
          pad={false}
          right={
            <div className="flex gap-1">
              <Link href={href({ status: undefined })} className={cx("rounded-xs px-2 py-1 text-[11.5px]", !sp.status ? "bg-surface-3 text-fg" : "text-fg-3 hover:text-fg")}>Todos</Link>
              <Link href={href({ status: "ativos" })} className={cx("rounded-xs px-2 py-1 text-[11.5px]", sp.status === "ativos" ? "bg-surface-3 text-fg" : "text-fg-3 hover:text-fg")}>Ativos</Link>
            </div>
          }
        >
          {list.length === 0 ? (
            <Empty title="Nenhum projeto nesta pasta.">Mova um projeto para cá pela ficha dele, em Visão geral.</Empty>
          ) : (
            <>
              <div className="overflow-x-auto max-xl:hidden">
                <table className="w-full table-fixed text-[12.5px]">
                  <thead>
                    <tr>
                      <th className={cx(th, "w-[26%]")}>Projeto</th>
                      {!folder && <th className={cx(th, "w-[110px]")}>Pasta</th>}
                      <th className={cx(th, "w-[150px]")}>Status</th>
                      <th className={th}>Próximo passo</th>
                      <th className={cx(th, "w-[96px] text-right")}>Pendências</th>
                      <th className={cx(th, "w-[120px]")}>Atualizado</th>
                      <th className={cx(th, "w-[44px]")}><span className="sr-only">Site</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((p) => (
                      <tr key={p.id} className="hover:bg-surface-2">
                        <td className={cx(td, "overflow-hidden")}>
                          <Link href={`/projetos/${p.slug}`} className="block truncate font-medium text-fg hover:underline">{p.name}</Link>
                        </td>
                        {!folder && <td className={cx(td, "text-fg-2")}>{folderName(p.folderId)}</td>}
                        <td className={td}><StatusChip status={p.status} /></td>
                        <td className={cx(td, "truncate text-fg-2")} title={p.nextStep}>{firstLine(p.nextStep) || "—"}</td>
                        <td className={cx(td, "mono text-right")}>{open(p.id) || <span className="text-fg-3">0</span>}</td>
                        <td className={cx(td, "text-fg-3")} title={`por ${p.updatedBy}`}>{ago(p.updatedAt)}</td>
                        <td className={cx(td, "text-right")}>
                          {p.siteUrl && (
                            <a href={p.siteUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-fg-3 hover:text-fg" aria-label={`Abrir o site de ${p.name}`}>
                              <ExternalLink size={13} />
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-line xl:hidden">
                {list.map((p) => (
                  <li key={p.id}>
                    <Link href={`/projetos/${p.slug}`} className="press block px-4 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 font-medium text-fg">{p.name}</p>
                        <StatusChip status={p.status} />
                      </div>
                      <p className="mt-1 line-clamp-2 text-[12.5px] text-fg-2">{firstLine(p.nextStep) || p.summary}</p>
                      <p className="mono mt-2 text-[11px] text-fg-3">
                        {folderName(p.folderId)} · {open(p.id)} pendências · {ago(p.updatedAt)}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}

function firstLine(t: string) {
  return t.split("\n").map((l) => l.replace(/^[-*]\s*/, "").trim()).find(Boolean) ?? "";
}

function FolderLink({ href, on, label, count }: { href: string; on: boolean; label: string; count: number }) {
  const Icon = on ? FolderOpen : Folder;
  return (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={cx("press flex min-h-10 flex-1 shrink-0 items-center gap-2 whitespace-nowrap rounded-sm px-2.5 text-[12.5px] md:min-h-8", on ? "bg-surface-3 text-fg" : "text-fg-2 hover:bg-surface-2 hover:text-fg")}
    >
      <Icon size={14} className={on ? "text-signal-text" : "text-fg-3"} />
      <span className="truncate">{label}</span>
      <span className="mono ml-auto pl-2 text-[11px] text-fg-3">{count}</span>
    </Link>
  );
}
