"use client";
import { useState, useTransition } from "react";
import { KeyRound } from "lucide-react";
import { Button, Field, Panel, Chip, inputCls } from "@/components/ui";
import { useStepUp } from "@/components/useStepUp";
import { createConnection } from "../../mcp/actions";
import { CopyBlock } from "../../builder/cadastros/api/ui";

/** Cria a chave do Triathlon: só a ferramenta de candidatos do Triathlon, com as permissões de quem cria. */
export function TriIntegrationKey({ perms, tool }: { perms: { key: string; label: string; sensitive: boolean }[]; tool: string }) {
  const [name, setName] = useState("Audacia · Triathlon");
  const [days, setDays] = useState(90);
  const [ips, setIps] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const stepUp = useStepUp();
  const pii = perms.some((p) => p.key === "tri.leads.pii");

  if (token) {
    return (
      <Panel eyebrow="Chave criada" title="Copie agora: ela não aparece de novo">
        <CopyBlock value={token} />
        <p className="mt-3 text-fg-3">Cole no Audacia como header <span className="mono text-fg">Authorization: Bearer …</span>. Guarde no cofre do time. Depois disso, só revogando em MCP → Conexões e criando outra.</p>
      </Panel>
    );
  }

  return (
    <Panel eyebrow="Nova chave" title="Chave para o Audacia">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await createConnection({ name: name.trim(), permissions: perms.map((p) => p.key), tools: [tool], days, ips });
            if (stepUp(r)) return;
            if (!r.ok) return setErr(r.error);
            setErr(null);
            setToken(r.data!.token);
          });
        }}
      >
        {err && <p className="rounded-sm border border-danger/40 bg-danger-soft px-3 py-2 text-danger">{err}</p>}
        {!pii && <p className="text-warning">Sem a permissão “Ver dados pessoais do Triathlon”, a chave entrega e-mail mascarado e sem WhatsApp.</p>}
        <Field label="Nome" hint="Quem vai usar. Ex.: Audacia produção.">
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
        <Button variant="primary" disabled={busy || name.trim().length < 2}>
          <KeyRound size={13} />{busy ? "Criando…" : "Criar chave"}
        </Button>
        <p className="text-[11.5px] text-fg-3">Pede o autenticador se o último código tiver mais de 10 minutos. A chave só lê os candidatos do Triathlon: não acessa os cadastros da campanha nacional.</p>
      </form>
    </Panel>
  );
}
