import { json, options } from "@/lib/api/http";
import { openapi } from "@/lib/api/openapi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export function GET() {
  return json(200, openapi);
}
