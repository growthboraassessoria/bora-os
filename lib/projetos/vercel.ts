// Deploys e ambiente. Com VERCEL_TOKEN (+ VERCEL_TEAM_ID) o OS consulta a API da Vercel ao vivo;
// sem token, mostra o último retrato gravado pelo scripts/projetos-sync-vercel.mjs. Valores de variáveis nunca saem.
import "server-only";
import type { PDeploySnapshot, PProject } from "./types";

type Live = { deployments: PDeploySnapshot["deployments"]; env: PDeploySnapshot["env"]; at: string; source: "api" };

export async function liveDeploys(p: PProject): Promise<Live | null> {
  const token = process.env.VERCEL_TOKEN;
  const team = process.env.VERCEL_TEAM_ID;
  if (!token || !p.vercelProject) return null;
  const q = team ? `teamId=${encodeURIComponent(team)}` : "";
  const h = { Authorization: `Bearer ${token}` };
  try {
    const [d, e] = await Promise.all([
      fetch(`https://api.vercel.com/v6/deployments?app=${encodeURIComponent(p.vercelProject)}&limit=8&${q}`, { headers: h, next: { revalidate: 60 } }),
      fetch(`https://api.vercel.com/v9/projects/${encodeURIComponent(p.vercelProject)}/env?${q}`, { headers: h, next: { revalidate: 60 } }),
    ]);
    if (!d.ok) return null;
    const dj = (await d.json()) as { deployments: { url: string; state?: string; readyState?: string; target?: string | null; created: number; creator?: { username?: string } }[] };
    const ej = e.ok ? ((await e.json()) as { envs: { key: string; target?: string[]; type: string }[] }) : { envs: [] };
    return {
      source: "api",
      at: new Date().toISOString(),
      deployments: dj.deployments.map((x) => ({ url: `https://${x.url}`, state: x.state ?? x.readyState ?? "", target: x.target ?? null, createdAt: new Date(x.created).toISOString(), actor: x.creator?.username ?? null })),
      env: ej.envs.map((x) => ({ key: x.key, target: x.target ?? [], type: x.type })),
    };
  } catch {
    return null;
  }
}
