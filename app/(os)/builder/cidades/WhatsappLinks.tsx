"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Button, Chip, Field, inputCls, cx } from "@/components/ui";
import { num } from "@/lib/format";
import { UFS } from "@/components/builder/Filters";
import { stateName, US_UFS } from "@/lib/geo/states";
import { saveWhatsapp, saveCityGroup } from "./actions";

export type GroupState = { uf: string; name: string; whatsapp_url: string | null; leads: number };
export type GroupCity = { slug: string; name: string; uf: string };

export function WhatsappLinks({ states, cities, cityGroups, canEdit }: { states: GroupState[]; cities: GroupCity[]; cityGroups: Record<string, string>; canEdit: boolean }) {
  const [pais, setPais] = useState<"br" | "us">("br");
  const [open, setOpen] = useState(false);
  const shown = states.filter((s) => (pais === "us") === s.uf.startsWith("US-")).sort((a, b) => a.name.localeCompare(b.name, pais === "us" ? "en" : "pt-BR"));
  const withGroup = shown.filter((s) => s.whatsapp_url).length;
  const cityRows = cities.filter((c) => cityGroups[c.slug] && (pais === "us") === c.uf.startsWith("US-"));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex h-8 overflow-hidden rounded-sm border border-line-strong" role="group" aria-label="País">
          {([["br", "Brasil"], ["us", "EUA"]] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setPais(id)}
              className={cx("mono px-2.5 text-[11px] uppercase tracking-[0.06em] text-fg-3 hover:text-fg", pais === id && "bg-surface-3 text-fg")}>
              {label}
            </button>
          ))}
        </div>
        {canEdit && (
          <Button onClick={() => setOpen((v) => !v)}>{open ? <><X size={13} />Fechar</> : <><Plus size={13} />Novo grupo</>}</Button>
        )}
      </div>
      <p className="mb-3 text-fg-3">
        {pais === "br"
          ? "A LP mostra o grupo do estado — ou o da cidade, se existir — no pop-up depois do cadastro, na página de obrigado e na página da cidade."
          : "Nos EUA o grupo entra na página da cidade e no obrigado. Sem perguntas. Cidade com link próprio tem prioridade sobre o estado."}
      </p>
      {open && canEdit && <NewGroup states={states} cities={cities} cityGroups={cityGroups} defaultPais={pais} onDone={() => setOpen(false)} />}
      <p className="eyebrow mb-2">{withGroup} de {shown.length} estados com grupo</p>
      <ul className="divide-y divide-line">{shown.map((s) => <StateRow key={s.uf} s={s} canEdit={canEdit} />)}</ul>
      {cityRows.length > 0 && (
        <>
          <p className="eyebrow mb-2 mt-5">Grupos de cidade</p>
          <ul className="divide-y divide-line">
            {cityRows.map((c) => (
              <CityRow key={c.slug} c={c} url={cityGroups[c.slug]} canEdit={canEdit} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function NewGroup({ states, cities, cityGroups, defaultPais, onDone }: { states: GroupState[]; cities: GroupCity[]; cityGroups: Record<string, string>; defaultPais: "br" | "us"; onDone: () => void }) {
  const [pais, setPais] = useState<"br" | "us">(defaultPais);
  const [kind, setKind] = useState<"state" | "city">("state");
  const catalog = pais === "us" ? US_UFS : UFS;
  const [uf, setUf] = useState(catalog[0] ?? "");
  const citiesOfUf = useMemo(() => cities.filter((c) => c.uf === uf).sort((a, b) => a.name.localeCompare(b.name)), [cities, uf]);
  const [slug, setSlug] = useState("");
  const [url, setUrl] = useState("");
  const [copyStateLink, setCopyStateLink] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const stateRow = states.find((s) => s.uf === uf);
  const stateUrl = stateRow?.whatsapp_url ?? "";

  const switchPais = (next: "br" | "us") => {
    const list = next === "us" ? US_UFS : UFS;
    setPais(next);
    setUf(list[0] ?? "");
    setSlug("");
    setCopyStateLink(false);
  };

  return (
    <form className="mb-4 space-y-3 rounded-sm border border-line bg-surface-2 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setErr(null);
          const r = kind === "city"
            ? await saveCityGroup(slug, url)
            : await saveWhatsapp(uf, url);
          if (!r.ok) return setErr(r.error);
          router.refresh();
          onDone();
        });
      }}>
      <p className="text-[13.5px] font-semibold">Cadastrar grupo</p>
      <div className="flex flex-wrap gap-3">
        <div className="flex h-8 overflow-hidden rounded-sm border border-line-strong">
          {([["br", "Brasil"], ["us", "EUA"]] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => switchPais(id)}
              className={cx("mono px-2.5 text-[11px] uppercase tracking-[0.06em]", pais === id ? "bg-surface-3 text-fg" : "text-fg-3")}>{label}</button>
          ))}
        </div>
        <div className="flex h-8 overflow-hidden rounded-sm border border-line-strong">
          {([["state", "Estado"], ["city", "Cidade"]] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => { setKind(id); setCopyStateLink(false); }}
              className={cx("mono px-2.5 text-[11px] uppercase tracking-[0.06em]", kind === id ? "bg-surface-3 text-fg" : "text-fg-3")}>{label}</button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Estado">
          <select value={uf} onChange={(e) => { setUf(e.target.value); setSlug(""); setCopyStateLink(false); }} className={inputCls}>
            {catalog.map((code) => <option key={code} value={code}>{stateName(code)} · {code.replace(/^US-/, "")}</option>)}
          </select>
        </Field>
        {kind === "city" && (
          <Field label="Cidade" hint={!citiesOfUf.length ? "Nenhuma cidade desse estado no mapa ainda." : undefined}>
            <select value={slug} onChange={(e) => setSlug(e.target.value)} className={inputCls} disabled={!citiesOfUf.length}>
              <option value="">Escolha a cidade</option>
              {citiesOfUf.map((c) => <option key={c.slug} value={c.slug}>{c.name}{cityGroups[c.slug] ? " · já tem grupo" : ""}</option>)}
            </select>
          </Field>
        )}
      </div>
      {kind === "city" && stateUrl && (
        <label className="flex items-center gap-2 text-[13px] text-fg-2">
          <input type="checkbox" checked={copyStateLink} onChange={(e) => { setCopyStateLink(e.target.checked); if (e.target.checked) setUrl(stateUrl); }} />
          Usar o link do estado ({stateName(uf)})
        </label>
      )}
      <Field label="Link do WhatsApp">
        <input value={url} onChange={(e) => { setUrl(e.target.value); setCopyStateLink(false); }} placeholder="https://chat.whatsapp.com/…" className={`${inputCls} mono text-[12px]`} />
      </Field>
      {err && <p className="text-[12px] text-danger">{err}</p>}
      <Button variant="primary" disabled={busy || (kind === "city" && !slug) || !url.trim()}>{busy ? "Salvando…" : "Salvar grupo"}</Button>
    </form>
  );
}

function StateRow({ s, canEdit }: { s: GroupState; canEdit: boolean }) {
  const [v, setV] = useState(s.whatsapp_url ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, start] = useTransition();
  const router = useRouter();
  const changed = v !== (s.whatsapp_url ?? "");
  return (
    <li className="py-2">
      <div className="mb-1 flex justify-between">
        <span>{s.name} <span className="mono text-fg-3">{s.uf.replace(/^US-/, "")}</span></span>
        <span className="num text-fg-3">{s.whatsapp_url ? "" : "sem grupo · "}{num(s.leads)} pessoas</span>
      </div>
      {canEdit ? (
        <div className="flex gap-2">
          <input value={v} onChange={(e) => { setV(e.target.value); setOk(false); }} placeholder="https://chat.whatsapp.com/…" className={`${inputCls} mono text-[12px]`} />
          <Button disabled={busy || !changed} onClick={() => start(async () => { const r = await saveWhatsapp(s.uf, v); if (!r.ok) { setErr(r.error); setOk(false); } else { setErr(null); setOk(true); router.refresh(); } })}>{busy ? "Salvando…" : "Salvar"}</Button>
          {s.whatsapp_url && !changed && <a href={s.whatsapp_url} target="_blank" rel="noopener" className="shrink-0 self-center text-[12px] text-fg-3 underline">Abrir</a>}
        </div>
      ) : <p className="mono truncate text-[12px] text-fg-2">{s.whatsapp_url ?? "sem grupo"}</p>}
      {err && <p className="mt-1 text-[12px] text-danger">{err}</p>}
      {ok && !changed && <p className="mt-1 text-[12px] text-fg-3">Salvo. A LP já mostra o grupo novo.</p>}
    </li>
  );
}

function CityRow({ c, url, canEdit }: { c: GroupCity; url: string; canEdit: boolean }) {
  const [v, setV] = useState(url);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, start] = useTransition();
  const router = useRouter();
  const changed = v !== url;
  return (
    <li className="py-2">
      <div className="mb-1 flex justify-between">
        <span>{c.name} <span className="mono text-fg-3">{c.uf.replace(/^US-/, "")}</span> <Chip tone="outline" className="ml-1">cidade</Chip></span>
      </div>
      {canEdit ? (
        <div className="flex gap-2">
          <input value={v} onChange={(e) => { setV(e.target.value); setOk(false); }} className={`${inputCls} mono text-[12px]`} />
          <Button disabled={busy || !changed} onClick={() => start(async () => { const r = await saveCityGroup(c.slug, v); if (!r.ok) { setErr(r.error); setOk(false); } else { setErr(null); setOk(true); router.refresh(); } })}>{busy ? "Salvando…" : "Salvar"}</Button>
          {url && !changed && <a href={url} target="_blank" rel="noopener" className="shrink-0 self-center text-[12px] text-fg-3 underline">Abrir</a>}
        </div>
      ) : <p className="mono truncate text-[12px] text-fg-2">{url}</p>}
      {err && <p className="mt-1 text-[12px] text-danger">{err}</p>}
      {ok && !changed && <p className="mt-1 text-[12px] text-fg-3">Salvo. Esse grupo vale só para {c.name}.</p>}
    </li>
  );
}
