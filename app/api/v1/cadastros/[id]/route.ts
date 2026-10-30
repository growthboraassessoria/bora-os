import { gateway, options } from "@/lib/api/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return gateway(req, `/cadastros/${decodeURIComponent(id)}`);
}
