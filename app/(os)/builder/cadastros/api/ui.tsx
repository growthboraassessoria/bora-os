"use client";
import { useState, useTransition } from "react";
import { Copy, Download, KeyRound } from "lucide-react";
import { Button, Field, Panel, Chip, inputCls } from "@/components/ui";
import { useStepUp } from "@/components/useStepUp";
import { createConnection } from "../../../mcp/actions";

export function CopyBlock({ label, value, className, mono = true }: { label?: string; value: string; className?: string; mono?: boolean }) {
  const [ok, setOk] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setOk(true);
    setTimeout(() => setOk(false), 1500);
  };
  return (
    <div className={className}>
      {label && <p className="eyebrow mb-1">{label}</p>}
      <div className="flex items-start gap-2">
        <code className={`block min-w-0 flex-1 break-all rounded-sm bg-bg px-2 py-1.5 text-[12px] ${mono ? "mono" : ""}`}>{value}</code>
        <Button type="button" onClick={copy} className="shrink-0"><Copy size={13} />{ok ? "Copiado" : "Copiar"}</Button>
      </div>
    </div>
  );
}

export function DownloadDocs({ markdown }: { markdown: string }) {
  const download = () => {
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "bora-os-api-cadastros.md";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return <Button type="button" onClick={download}><Download size={14} />Baixar o MD para o time</Button>;
}

export function IntegrationKey({ perms }: { perms: { key: string; label: string; sensitive: boolean }[] }) {
  const [name, setName] = useState("Integração marketing");
  const [days, setDays] = useState(90);
  const [ips, setIps] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const stepUp = useStepUp();
  const ready = perms.some((p) => p.key === "builder.leads.export") && perms.some((p) => p.key === "builder.leads.pii");

  if (token) {
    return (
      <Panel eyebrow="Chave criada" title="Copie agora: ela não aparece de novo">
        <CopyBlock value={token} />
        <p className="mt-3 text-fg-3">Guarde no cofre do time. Depois disso, só revogando e criando outra.</p>
      </Panel>
    );
  }

  return (
    <Panel eyebrow="Nova chave" title="Chave para o outro sistema">
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await createConnection({
            name: name.trim(),
            permissions: perms.map((p) => p.key),
            tools: ["exportar_cadastros", "ver_cadastro_completo"],
            days,
            ips,
          });
          if (stepUp(r)) return;
          if (!r.ok) return setErr(r.error);
          setErr(null);
          setToken(r.data!.token);
        });
      }}>
        {err && <p className="rounded-sm border border-danger/40 bg-danger-soft px-3 py-2 text-danger">{err}</p>}
        {!ready && <p className="text-warning">Você precisa ter “Exportar cadastros” e “Ver dados pessoais” para emitir uma chave útil ao CRM.</p>}
        <Field label="Nome" hint="Quem vai usar. Ex.: n8n produção, CRM da BORA.">
          <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={60} className={inputCls} />
        </Field>
        <div>
          <p className="eyebrow mb-1.5">Permissões nesta chave</p>
          <div className="flex flex-wrap gap-1">
            {perms.map((p) => <Chip key={p.key} tone={p.sensitive ? "warning" : "outline"}>{p.label}</Chip>)}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Validade (dias)" hint="Até 90.">
            <input type="number" min={1} max={90} value={days} onChange={(e) => setDays(Number(e.target.value))} className={`${inputCls} mono`} />
          </Field>
          <Field label="IPs permitidos" hint="Opcional.">
            <input value={ips} onChange={(e) => setIps(e.target.value)} placeholder="200.1.2.3/32" className={`${inputCls} mono text-[12px]`} />
          </Field>
        </div>
        <Button variant="primary" disabled={busy || !ready || name.trim().length < 2}>
          <KeyRound size={13} />{busy ? "Criando…" : "Criar chave"}
        </Button>
        <p className="text-[11.5px] text-fg-3">Pede o autenticador se o último código tiver mais de 10 minutos. Ferramentas: só listar e ver cadastro.</p>
      </form>
    </Panel>
  );
}
