// Cupons virou Descontos (padrão Shopify). Links antigos continuam funcionando.
import { redirect } from "next/navigation";

export default function Cupons() {
  redirect("/loja/descontos");
}
