// Chave de serviço para o Storage do Road to Boston (buckets rtb-public e rtb-private), no mesmo projeto do OS.
import "server-only";
import { adminClient } from "@/lib/supabase/admin";

export function createSupabaseAdmin() {
  return adminClient();
}
