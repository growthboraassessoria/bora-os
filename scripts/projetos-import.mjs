// Importa os projetos da BORA do Vault (02-Projetos/<área>/<projeto>/README, STATUS, DECISOES) para o módulo Projetos Bora.
// Uso:
//   node scripts/projetos-import.mjs "<vault>" --local .data/projetos.json     (grava o JSON do modo local)
//   node scripts/projetos-import.mjs "<vault>" --sql > projetos-seed.sql        (gera o SQL para o banco)
// Só entram projetos com `empresa: BORA Brasil`. Se o projeto já existe (mesmo slug), atualiza a ficha e
// não duplica itens (chave: tipo + texto).
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const [, , vault, mode = "--local", outArg] = process.argv;
if (!vault) {
  console.error('Uso: node scripts/projetos-import.mjs "<vault>" --local <arquivo.json> | --sql');
  process.exit(1);
}

// Ligações de código conhecidas (o Vault não guarda isso de forma estruturada).
const CODE = {
  "BORA Triathlon 70.3 Brasília": { codePath: "projetos/bora-triathlon", vercelProject: "borade70ponto3", siteUrl: "https://borade70ponto3.vercel.app", configSchema: "bora-triathlon", metrics: "triathlon" },
  "E-commerce BORA": { codePath: "projetos/loja-bora", vercelProject: "borausar", siteUrl: "https://borausar.vercel.app", metrics: "loja" },
  "BORA × Netshoes": { codePath: "projetos/bora-netshoes", vercelProject: "campanha-netshoes", siteUrl: "https://campanha-netshoes.vercel.app" },
  "Expansão BORA Nacional": { codePath: "projetos/lp-vamos-em-frente", vercelProject: "lp-bora-campanha-nacional", siteUrl: "https://cpn.boraassessoria.com" },
  "Integração SOMMA-BORA": { codePath: "projetos/bora-experience" },
};
const STATUS = { "em execução": "em_execucao", "em estruturação": "em_estruturacao", proposta: "proposta", "em validação": "em_validacao", pausado: "pausado", encerrado: "encerrado", "no ar": "no_ar" };

const slugify = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/×/g, "x").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const clean = (t) => t.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").replace(/\[\[([^\]]+)\]\]/g, "$1").replace(/\*\*/g, "").replace(/`/g, "").trim();

function section(md, title) {
  const re = new RegExp(`^## ${title}\\s*$([\\s\\S]*?)(?=^## |\\Z)`, "m");
  const m = re.exec(md + "\n## FIM");
  return m ? m[1].trim() : "";
}
/** Primeira frase do objetivo, até 240 caracteres, sem cortar palavra no meio. */
function summarize(t) {
  const line = t.split("\n").find((l) => l.trim()) ?? "";
  const first = /^(.{20,240}?[.!?])(\s|$)/.exec(line)?.[1];
  if (first) return first;
  if (line.length <= 240) return line;
  return line.slice(0, 240).replace(/\s+\S*$/, "") + "…";
}
const bullets = (txt) => txt.split("\n").filter((l) => /^\s*[-*] /.test(l)).map((l) => clean(l.replace(/^\s*[-*] /, "")));
const front = (md, k) => (new RegExp(`^${k}:\\s*(.+)$`, "m").exec(md)?.[1] ?? "").trim();

async function read(p) {
  try {
    return await fs.readFile(p, "utf8");
  } catch {
    return "";
  }
}

const base = path.join(vault, "02-Projetos");
const folders = new Map();
const projects = [];
const items = [];
for (const area of (await fs.readdir(base)).sort()) {
  const areaDir = path.join(base, area);
  if (!(await fs.stat(areaDir)).isDirectory()) continue;
  for (const name of (await fs.readdir(areaDir)).sort()) {
    const dir = path.join(areaDir, name);
    if (!(await fs.stat(dir)).isDirectory()) continue;
    const readme = await read(path.join(dir, "README.md"));
    if (!/^empresa:\s*BORA Brasil/m.test(readme)) continue;
    const status = await read(path.join(dir, "STATUS.md"));
    const decisoes = await read(path.join(dir, "DECISOES.md"));
    if (!folders.has(area)) folders.set(area, { id: randomUUID(), name: area, sort: folders.size * 10 + 10 });
    const id = randomUUID();
    const code = CODE[name] ?? {};
    const st = STATUS[front(readme, "status").toLowerCase()] ?? "em_estruturacao";
    const objective = clean(section(readme, "Objetivo"));
    const links = [];
    if (code.siteUrl) links.push({ label: "Site publicado", url: code.siteUrl });
    for (const l of bullets(section(readme, "Links"))) {
      const url = /(https?:\/\/\S+)/.exec(l)?.[1];
      if (url) links.push({ label: l.split(":")[0].slice(0, 40), url: url.replace(/[).,]+$/, "") });
    }
    projects.push({
      id,
      slug: slugify(name),
      name,
      folderId: folders.get(area).id,
      company: "BORA Brasil",
      status: st,
      summary: summarize(objective),
      objective,
      whereStopped: clean(section(status, "Onde parei")),
      nextStep: clean(section(status, "Próximo passo")),
      people: bullets(section(readme, "Pessoas")).join(" · "),
      links,
      codePath: code.codePath ?? null,
      vercelProject: code.vercelProject ?? null,
      siteUrl: code.siteUrl ?? null,
      configSchema: code.configSchema ?? null,
      metrics: code.metrics ?? null,
      updatedAt: new Date().toISOString(),
      updatedBy: "Importação do Vault",
    });
    const today = new Date().toISOString().slice(0, 10);
    for (const t of bullets(section(status, "Pendências"))) items.push({ kind: "pendencia", text: t, why: null, who: null, date: today, done: false });
    for (const t of bullets(section(status, "Checkpoints"))) {
      const m = /^(\d{4}-\d{2}-\d{2})\s*·\s*(.+)$/.exec(t);
      items.push({ kind: "marco", text: m ? m[2] : t, why: null, who: null, date: m ? m[1] : today, done: true });
    }
    for (const row of decisoes.split("\n").filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}/.test(l))) {
      const [date, what, why, who] = row.split("|").slice(1, -1).map((c) => clean(c));
      items.push({ kind: "decisao", text: what, why: why || null, who: who || null, date, done: true });
    }
    for (const it of items.filter((x) => !x.projectId)) Object.assign(it, { id: randomUUID(), projectId: id, createdAt: new Date().toISOString() });
  }
}

if (mode === "--sql") {
  const q = (v) => (v == null ? "null" : `'${String(v).replace(/'/g, "''")}'`);
  const j = (v) => `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`;
  const out = ["-- Gerado por scripts/projetos-import.mjs a partir do Vault. Rodar depois da migration do módulo."];
  for (const f of folders.values()) out.push(`insert into projetos.folders (id, name, sort) values (${q(f.id)}, ${q(f.name)}, ${f.sort}) on conflict (name) do nothing;`);
  for (const p of projects)
    out.push(`insert into projetos.projects (id, slug, name, folder_id, company, status, summary, objective, where_stopped, next_step, people, links, code_path, vercel_project, site_url, config_schema, metrics, updated_by) values (${[p.id, p.slug, p.name].map(q).join(", ")}, (select id from projetos.folders where name = ${q([...folders.values()].find((f) => f.id === p.folderId).name)}), ${[p.company, p.status, p.summary, p.objective, p.whereStopped, p.nextStep, p.people].map(q).join(", ")}, ${j(p.links)}, ${[p.codePath, p.vercelProject, p.siteUrl, p.configSchema, p.metrics, p.updatedBy].map(q).join(", ")}) on conflict (slug) do nothing;`);
  for (const i of items) out.push(`insert into projetos.items (id, project_id, kind, text, why, who, date, done) select ${q(i.id)}, id, ${[i.kind, i.text, i.why, i.who, i.date].map(q).join(", ")}, ${i.done} from projetos.projects where slug = ${q(projects.find((p) => p.id === i.projectId).slug)} on conflict do nothing;`);
  console.log(out.join("\n"));
} else {
  const file = path.resolve(outArg ?? ".data/projetos.json");
  let d = { folders: [], projects: [], items: [], configs: [], history: [], deploys: [] };
  try {
    d = { ...d, ...JSON.parse(await fs.readFile(file, "utf8")) };
  } catch {}
  for (const f of folders.values()) if (!d.folders.some((x) => x.name === f.name)) d.folders.push(f);
  for (const p of projects) {
    p.folderId = d.folders.find((f) => f.name === [...folders.values()].find((x) => x.id === p.folderId).name).id;
    const cur = d.projects.find((x) => x.slug === p.slug);
    const pid = cur ? cur.id : p.id;
    if (cur) Object.assign(cur, { ...p, id: cur.id, folderId: cur.folderId });
    else d.projects.push(p);
    for (const it of items.filter((x) => x.projectId === p.id)) {
      it.projectId = pid;
      if (!d.items.some((x) => x.projectId === pid && x.kind === it.kind && x.text === it.text)) d.items.push(it);
    }
  }
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(d, null, 2));
  console.log(`Importados ${projects.length} projetos em ${folders.size} pastas e ${items.length} itens → ${file}`);
}
