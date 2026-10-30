"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ScanLine, Search, Check, X, LocateFixed } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { boraId, date, dateTime } from "@/lib/format";
import { parseCardScan, type DoorHit, type DoorMember } from "@/lib/operador";
import { boraUnitName, doorUnitsFor, formatMeters, GPS_SUGGEST_M, nearestDoorUnit, unitLabel, type DoorUnit } from "@/lib/units";
import { UFS } from "@/components/builder/Filters";
import { searchDoor, getDoorMember, confirmEntry } from "./actions";
import { Scanner } from "./Scanner";

const UNIT_KEY = "bos_operador_unidade";

export function Desk({ ufs }: { ufs: string[] | null }) {
  const units = useMemo(() => doorUnitsFor(ufs), [ufs]);
  const [q, setQ] = useState("");
  const [uf, setUf] = useState("");
  const [unitId, setUnitId] = useState("");
  const [hits, setHits] = useState<DoorHit[]>([]);
  const [total, setTotal] = useState(0);
  const [more, setMore] = useState(false);
  const [member, setMember] = useState<DoorMember | null>(null);
  const [empty, setEmpty] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  const [busy, start] = useTransition();
  const [ok, setOk] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geo, setGeo] = useState<{ lat: number; lng: number } | null>(null);
  const t = useRef<number>(0);
  const unit = units.find((u) => u.id === unitId) ?? null;

  useEffect(() => {
    const saved = typeof window !== "undefined" ? window.localStorage.getItem(UNIT_KEY) : null;
    if (saved && units.some((u) => u.id === saved)) setUnitId(saved);
    else if (units.length === 1) setUnitId(units[0].id);
  }, [units]);

  function pickUnit(id: string) {
    setUnitId(id);
    if (id) window.localStorage.setItem(UNIT_KEY, id);
    else window.localStorage.removeItem(UNIT_KEY);
  }

  function locate() {
    if (!navigator.geolocation) return setHint("Este aparelho não informa localização. Escolha a Unidade BORA na lista.");
    setLocating(true);
    setHint(null);
    setErr(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setGeo({ lat, lng });
        setLocating(false);
        const near = nearestDoorUnit(lat, lng, units);
        if (!near || near.meters > GPS_SUGGEST_M) {
          setHint("Nenhuma Unidade BORA perto daqui. Escolha na lista cadastrada.");
          return;
        }
        pickUnit(near.unit.id);
        const name = boraUnitName(near.unit);
        setHint(near.meters <= near.unit.radius_m
          ? `Você está na ${name} (${formatMeters(near.meters)}).`
          : `A ${formatMeters(near.meters)} da ${name}. Confira se é essa a praça.`);
      },
      () => {
        setLocating(false);
        setHint("Localização bloqueada. Escolha a Unidade BORA na lista cadastrada.");
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30_000 },
    );
  }

  const open = useCallback((id: string) => {
    setErr(null);
    setOk(false);
    start(async () => {
      const r = await getDoorMember(id);
      if (!r.ok) return setErr(r.error);
      setMember(r.data!);
      setHits([]);
      setEmpty(false);
    });
  }, []);

  // Campo vazio lista todos os cadastros (ou os do estado escolhido); digitar filtra.
  const lookup = useCallback((raw: string, state = uf) => {
    const term = parseCardScan(raw);
    setQ(term);
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => {
      start(async () => {
        const r = await searchDoor(term, state || undefined);
        if (!r.ok) return setErr(r.error);
        const list = r.data?.hits ?? [];
        setTotal(r.data?.total ?? 0);
        setMore(!!r.data?.more);
        if (list.length === 1 && term) open(list[0].id);
        else {
          setMember(null);
          setHits(list);
          setEmpty(!list.length);
        }
      });
    }, term ? 180 : 0);
  }, [open, uf]);

  useEffect(() => {
    lookup("");
    // só na abertura da tela
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function loadMore() {
    start(async () => {
      const r = await searchDoor(q, uf || undefined, hits.length);
      if (!r.ok) return setErr(r.error);
      setHits((h) => [...h, ...(r.data?.hits ?? [])]);
      setTotal(r.data?.total ?? 0);
      setMore(!!r.data?.more);
    });
  }

  const onScan = useCallback((text: string) => {
    setScan(false);
    lookup(text);
  }, [lookup]);

  function confirm() {
    if (!member) return;
    if (!unit) return setErr("Escolha a Unidade BORA em que a pessoa está entrando.");
    start(async () => {
      const r = await confirmEntry(member.id, unit.id, geo);
      if (!r.ok) return setErr(r.error);
      setOk(true);
      setErr(null);
      setMember({
        ...member,
        last_checkin: r.data!.at,
        checkins: [r.data!.visit, ...member.checkins],
      });
    });
  }

  return (
    <>
      <div className="space-y-2 px-4 pt-3">
        {unit && (
          <p className="rounded-[14px] bg-signal px-3 py-2 text-center text-[13px] font-semibold text-signal-ink">
            Validando na {boraUnitName(unit)}
          </p>
        )}
        <div>
          <span className="eyebrow">Unidade BORA</span>
          <button type="button" onClick={locate} disabled={locating} className="press mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-[14px] bg-surface-2 text-[14px] font-medium ring-1 ring-line disabled:opacity-40">
            <LocateFixed size={16} /> {locating ? "Procurando unidade…" : "Usar minha localização"}
          </button>
          <select
            value={unitId}
            onChange={(e) => pickUnit(e.target.value)}
            className="mt-2 h-12 w-full rounded-[14px] bg-surface-2 px-3 text-[16px] outline-none ring-1 ring-line focus:ring-active"
            aria-label="Unidade BORA cadastrada"
          >
            <option value="">Escolher unidade cadastrada</option>
            {groupUnits(units).map((g) => (
              <optgroup key={g.uf} label={g.uf}>
                {g.units.map((u) => (
                  <option key={u.id} value={u.id}>{boraUnitName(u)}</option>
                ))}
              </optgroup>
            ))}
          </select>
          {hint && <p className="mt-1.5 text-[13px] text-fg-2">{hint}</p>}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); lookup(q); }}>
          <label className="flex h-12 items-center gap-2 rounded-[14px] bg-surface-2 px-3 ring-1 ring-line focus-within:ring-active">
            <Search size={18} className="shrink-0 text-fg-3" />
            <input
              value={q}
              onChange={(e) => lookup(e.target.value)}
              className="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-fg-3"
              placeholder="Nome, CPF, BORA ID ou código"
              enterKeyHint="search"
              autoCapitalize="words"
              autoCorrect="off"
            />
            {q && (
              <button type="button" className="grid h-8 w-8 place-items-center text-fg-3" aria-label="Limpar" onClick={() => { setMember(null); setEmpty(false); setOk(false); lookup(""); }}>
                <X size={16} />
              </button>
            )}
          </label>
        </form>
        <label className="block">
          <span className="sr-only">Filtrar pelo estado do membro</span>
          <select
            value={uf}
            onChange={(e) => { const next = e.target.value; setUf(next); lookup(q, next); }}
            className="h-12 w-full rounded-[14px] bg-surface-2 px-3 text-[16px] outline-none ring-1 ring-line focus:ring-active"
            aria-label="Estado do cadastro"
          >
            <option value="">Todos os estados</option>
            {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {err && <p className="mb-3 rounded-[12px] bg-danger-soft px-3 py-2 text-[14px] text-danger">{err}</p>}

        {member && (
          <article className="rounded-[20px] border border-line bg-surface p-5">
            <div className="flex items-center gap-4">
              <Avatar url={member.anonymized ? null : member.photo_url} name={`${member.first_name} ${member.last_name}`} size={72} />
              <div className="min-w-0">
                <p className="mono text-[12px] text-fg-3">{boraId(member.bora_number)}</p>
                <h2 className="truncate text-[22px] font-semibold leading-tight">{member.anonymized ? "Anonimizado" : `${member.first_name} ${member.last_name}`}</h2>
                <p className="text-[14px] text-fg-2">{member.city} · {member.state}</p>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px]">
              <div><dt className="eyebrow">Código</dt><dd className="mono mt-0.5">{member.referral_code}</dd></div>
              <div><dt className="eyebrow">Desde</dt><dd className="mt-0.5">{date(member.created_at)}</dd></div>
              {member.phone_tail && <div><dt className="eyebrow">WhatsApp</dt><dd className="mono mt-0.5">•••• {member.phone_tail}</dd></div>}
              <div><dt className="eyebrow">Fundador</dt><dd className="mt-0.5">{member.founder ? "sim" : "não"}</dd></div>
            </dl>
            {member.checkins.length > 0 && (
              <ol className="mt-4 space-y-2 border-t border-line pt-3">
                <p className="eyebrow">Entradas nas unidades</p>
                {member.checkins.slice(0, 8).map((c, i) => (
                  <li key={`${c.at}-${i}`} className="flex justify-between gap-3 text-[13px]">
                    <span className="min-w-0 truncate text-fg-2">{unitLabel({ city: c.city, uf: c.uf, spot: c.spot ?? undefined })}</span>
                    <span className="mono shrink-0 text-fg-3">{dateTime(c.at)}</span>
                  </li>
                ))}
              </ol>
            )}
            {member.anonymized ? (
              <p className="mt-4 rounded-[12px] bg-danger-soft px-3 py-2 text-[14px] text-danger">Cadastro anonimizado. Não confirma entrada.</p>
            ) : ok && unit ? (
              <p className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-signal px-3 py-2 text-center text-[15px] font-semibold text-signal-ink"><Check size={18} /> Entrada validada na {boraUnitName(unit)}</p>
            ) : (
              <button type="button" disabled={busy || !unit} onClick={confirm} className="press mt-4 flex min-h-12 w-full items-center justify-center rounded-full bg-signal px-4 py-3 text-[15px] font-semibold text-signal-ink disabled:opacity-40">
                {unit ? `Validar entrada na ${boraUnitName(unit)}` : "Escolha a Unidade BORA"}
              </button>
            )}
          </article>
        )}

        {!member && hits.length > 0 && (
          <p className="mb-2 px-1 text-[13px] text-fg-3">
            {q ? `${total} encontrado${total === 1 ? "" : "s"}` : `${total} cadastro${total === 1 ? "" : "s"}${uf ? ` em ${uf}` : ""}`}
          </p>
        )}
        {!member && hits.length > 0 && (
          <ul className="overflow-hidden rounded-[16px] bg-surface-2">
            {hits.map((h) => (
              <li key={h.id} className="border-b border-line last:border-0">
                <button type="button" onClick={() => open(h.id)} className="press flex w-full items-center gap-3 px-3 py-3 text-left">
                  <Avatar url={h.anonymized ? null : h.photo_url} name={`${h.first_name} ${h.last_name}`} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[16px] font-medium">{h.anonymized ? "Anonimizado" : `${h.first_name} ${h.last_name}`}</span>
                    <span className="text-[13px] text-fg-3">{boraId(h.bora_number)} · {h.city} {h.state}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {!member && more && (
          <button type="button" onClick={loadMore} disabled={busy} className="press mt-3 flex h-11 w-full items-center justify-center rounded-[14px] bg-surface-2 text-[14px] font-medium ring-1 ring-line disabled:opacity-40">
            {busy ? "Carregando…" : `Carregar mais (${total - hits.length})`}
          </button>
        )}

        {empty && !member && <p className="px-2 py-10 text-center text-[15px] text-fg-3">{q ? "Ninguém com esse dado. Confere o nome, o CPF, o BORA ID ou o QR." : uf ? `Nenhum cadastro em ${uf}.` : "Ainda não há cadastros."}</p>}
        {!member && !hits.length && !empty && (
          <div className="px-2 py-16 text-center">
            <p className="text-[15px] text-fg-2">Diga em qual Unidade BORA você está — pela localização ou pela lista — e busque a pessoa ou leia o QR.</p>
            <p className="mt-2 text-[13px] text-fg-3">A entrada fica registrada nessa unidade.</p>
          </div>
        )}
      </div>

      <div className="pb-safe px-4 pt-2">
        <button type="button" onClick={() => { setErr(null); setScan(true); }} className="press mb-3 flex h-[56px] w-full items-center justify-center gap-2 rounded-full bg-signal text-[16px] font-semibold text-signal-ink">
          <ScanLine size={22} /> Ler QR
        </button>
      </div>

      {scan && <Scanner onResult={onScan} onClose={() => setScan(false)} />}
    </>
  );
}

function groupUnits(units: DoorUnit[]) {
  const map = new Map<string, DoorUnit[]>();
  for (const u of units) {
    const list = map.get(u.uf) ?? [];
    list.push(u);
    map.set(u.uf, list);
  }
  return [...map.entries()].map(([uf, list]) => ({ uf: uf.replace(/^US-/, "US · "), units: list }));
}
