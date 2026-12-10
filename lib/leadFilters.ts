// Filtros da lista de cadastros: da URL para o formato das funções do banco.
import { expandUtmSource, UTM_SOURCE_GROUPS } from "./utmAliases";

export function filtersFrom(sp: Record<string, string | undefined>) {
  return {
    q: sp.q || null, uf: sp.uf || null, source: sp.origem || null,
    referred: sp.indicado ? sp.indicado === "true" : null, answered: sp.respondeu ? sp.respondeu === "true" : null,
    founder: sp.fundador ? sp.fundador === "true" : null, marketing: sp.marketing ? sp.marketing === "true" : null,
    tag: sp.tag || null, sort: sp.sort || "created_at", dir: sp.dir || "desc",
  };
}

/** Valor canônico do select (instagram) a partir de utm_source da URL (ig). */
export function fonteSelectValue(origem?: string | null) {
  if (!origem) return "";
  const key = origem.toLowerCase();
  const group = UTM_SOURCE_GROUPS.find((g) => g.id === key || g.aliases.includes(key));
  return group?.id ?? origem;
}

export { expandUtmSource, UTM_SOURCE_GROUPS };
