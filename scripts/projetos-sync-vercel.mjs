// Atualiza a aba "Deploys e ambiente" do módulo Projetos Bora pela CLI da Vercel logada nesta máquina.
// Guarda só as últimas publicações e os NOMES das variáveis (nunca os valores).
// Uso: node scripts/projetos-sync-vercel.mjs .data/projetos.json
// Em produção o OS lê direto da API da Vercel quando VERCEL_TOKEN e VERCEL_TEAM_ID existem.
import { promises as fs } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import os from "node:os";

const file = path.resolve(process.argv[2] ?? ".data/projetos.json");
const scope = process.env.VERCEL_SCOPE ?? "bora-assessoria";
const d = JSON.parse(await fs.readFile(file, "utf8"));

function cli(args, cwd) {
  const out = execFileSync("vercel", [...args, "--scope", scope, "--format", "json"], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60_000 });
  return JSON.parse(out.slice(out.indexOf("{")));
}

const root = path.resolve(process.cwd(), "..");
for (const p of d.projects.filter((x) => x.vercelProject)) {
  try {
    const ls = cli(["ls", p.vercelProject], os.tmpdir());
    const deployments = (ls.deployments ?? []).slice(0, 8).map((x) => ({
      url: `https://${x.url}`,
      state: x.state,
      target: x.target ?? null,
      createdAt: new Date(x.createdAt).toISOString(),
      actor: x.creator?.username ?? null,
    }));
    let env = [];
    const dir = p.codePath ? path.join(root, p.codePath) : null;
    if (dir) {
      try {
        await fs.access(path.join(dir, ".vercel", "project.json"));
        const e = cli(["env", "ls"], dir);
        env = (e.envs ?? []).map((x) => ({ key: x.key, target: x.target ?? [], type: x.type }));
      } catch {
        /* pasta sem vínculo com a Vercel */
      }
    }
    d.deploys = [...(d.deploys ?? []).filter((x) => x.projectId !== p.id), { projectId: p.id, at: new Date().toISOString(), source: "cli", deployments, env }];
    console.log(`${p.name}: ${deployments.length} publicações, ${env.length} variáveis`);
  } catch (err) {
    console.log(`${p.name}: sem acesso (${String(err.message).slice(0, 80)})`);
  }
}
await fs.writeFile(file, JSON.stringify(d, null, 2));
