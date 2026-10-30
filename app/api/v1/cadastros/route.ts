import { gateway, options, queryOf } from "@/lib/api/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export function GET(req: Request) {
  return gateway(req, "/cadastros", queryOf(req));
}
