"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, cx, inputCls } from "@/components/ui";
import { PasswordInput } from "@/components/PasswordInput";
import { useStepUp } from "@/components/useStepUp";
import { setStoreMessage, setStorePassword, setStoreStatus } from "./actions";

type Msg = { ok: boolean; text: string } | null;
const Note = ({ m }: { m: Msg }) => (m ? <p className={cx("text-[12px]", m.ok ? "text-fg-2" : "text-danger")}>{m.text}</p> : null);

export function StatusSwitch({ closed, hasPassword }: { closed: boolean; hasPassword: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const stepUp = useStepUp();
  const run = () => start(async () => {
    setMsg(null);
    const r = await setStoreStatus(closed ? "open" : "password");
    if (stepUp(r)) return;
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setConfirm(false);
    setMsg({ ok: true, text: closed ? "Loja aberta. Em até 15 s todo mundo entra." : "Loja fechada. Em até 15 s a página de senha aparece." });
    router.refresh();
  });
  if (!closed && !hasPassword) return <p className="max-w-[260px] text-[12px] text-fg-3">Para fechar a loja, crie uma senha primeiro (abaixo).</p>;
  return (
    <div className="flex flex-col items-end gap-2">
      {!confirm ? (
        <Button variant={closed ? "primary" : "danger"} onClick={() => setConfirm(true)}>{closed ? "Abrir a loja" : "Fechar com senha"}</Button>
      ) : (
        <div className="rounded-sm border border-line-strong bg-bg p-3">
          <p className="max-w-[300px] text-fg">{closed ? "Abrir a loja para qualquer pessoa?" : "Fechar a loja? Só entra quem tiver a senha."}</p>
          <p className="mt-1 text-[11.5px] text-fg-3">Pede o código do autenticador.</p>
          <div className="mt-2 flex justify-end gap-1.5">
            <Button variant="ghost" onClick={() => setConfirm(false)}>Voltar</Button>
            <Button variant={closed ? "primary" : "danger"} onClick={run} disabled={busy}>{busy ? "Salvando…" : closed ? "Abrir agora" : "Fechar agora"}</Button>
          </div>
        </div>
      )}
      <Note m={msg} />
    </div>
  );
}

export function PasswordForm({ hasPassword, closed }: { hasPassword: boolean; closed: boolean }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [closeNow, setCloseNow] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const stepUp = useStepUp();
  const short = pw.length > 0 && pw.length < 6;
  const differ = pw2.length > 0 && pw !== pw2;
  const submit = () => start(async () => {
    setMsg(null);
    if (pw.length < 6) return setMsg({ ok: false, text: "A senha precisa ter pelo menos 6 caracteres." });
    if (pw !== pw2) return setMsg({ ok: false, text: "As duas senhas não são iguais." });
    const r = await setStorePassword(pw, closeNow && !closed);
    if (stepUp(r)) return;
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setPw("");
    setPw2("");
    setMsg({ ok: true, text: hasPassword ? "Senha trocada. Quem entrou com a senha antiga vai precisar da nova." : closeNow && !closed ? "Senha criada e loja fechada." : "Senha criada. A loja continua aberta até você fechar." });
    router.refresh();
  });
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Field label={hasPassword ? "Nova senha" : "Senha"} error={short ? "Pelo menos 6 caracteres." : undefined} hint="Mínimo de 6 caracteres. Depois de salva, ela não aparece mais aqui.">
        <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
      </Field>
      <Field label="Repita a senha" error={differ ? "As senhas não são iguais." : undefined}>
        <PasswordInput value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
      </Field>
      {!closed && (
        <label className="flex cursor-pointer items-center gap-2 md:col-span-2">
          <input type="checkbox" checked={closeNow} onChange={(e) => setCloseNow(e.target.checked)} />
          <span className="text-fg-2">Fechar a loja com essa senha logo depois de salvar</span>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3 md:col-span-2">
        <Button variant="primary" onClick={submit} disabled={busy || !pw || !pw2}>{busy ? "Salvando…" : hasPassword ? "Trocar senha" : "Criar senha"}</Button>
        <span className="text-[11.5px] text-fg-3">Pede o código do autenticador.{hasPassword ? " Trocar a senha derruba os acessos liberados com a antiga." : ""}</span>
      </div>
      <div className="md:col-span-2"><Note m={msg} /></div>
    </div>
  );
}

export function MessageForm({ initial }: { initial: string }) {
  const [m, setM] = useState(initial);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const stepUp = useStepUp();
  const submit = () => start(async () => {
    setMsg(null);
    const r = await setStoreMessage(m);
    if (stepUp(r)) return;
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: "Mensagem salva." });
    router.refresh();
  });
  return (
    <div className="space-y-2">
      <Field label="Texto da página de senha" hint={`${m.trim().length}/200 · aparece acima do campo de senha.`}>
        <textarea value={m} onChange={(e) => setM(e.target.value.slice(0, 200))} rows={3} className={cx(inputCls, "h-auto py-2")} />
      </Field>
      <div className="flex items-center gap-3">
        <Button onClick={submit} disabled={busy || m.trim() === initial.trim() || m.trim().length < 3}>{busy ? "Salvando…" : "Salvar mensagem"}</Button>
        <Note m={msg} />
      </div>
    </div>
  );
}
