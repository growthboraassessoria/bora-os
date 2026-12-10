// Peças comuns das ações do módulo Loja: quem fez, auditoria e mensagens de erro da loja.
import "server-only";
import type { actionAuth } from "@/lib/auth";
import { fail, type ActionResult } from "@/lib/errors";
import type { Actor } from "./store";

export type Auth = Awaited<ReturnType<typeof actionAuth>>;
export const actorOf = (a: Auth): Actor => ({ id: a.member.user_id, name: a.member.full_name || a.member.email });

/** Auditoria do OS (os.log_event), como nas outras ações da loja. */
export async function audit(a: Auth, action: string, entity: string, id: string | null, meta: Record<string, unknown> = {}) {
  await a.db.schema("os").rpc("log_event", { p_action: action, p_entity: entity, p_entity_id: id, p_meta: meta });
}

const MAP: [RegExp, string][] = [
  [/desconto_usado_codigo/, "Esse desconto já foi usado: o código não pode mudar. Duplique para criar outro código."],
  [/desconto_limite_abaixo/, "O limite de usos não pode ficar abaixo dos usos que já aconteceram."],
  [/desconto_produto/, "Algum produto escolhido não existe mais. Recarregue a página."],
  [/desconto_categoria/, "Alguma categoria escolhida não existe mais. Recarregue a página."],
  [/duplicate key|23505/, "Já existe um desconto com esse código."],
  [/senha_curta/, "A senha precisa ter pelo menos 6 caracteres."],
  [/senha_obrigatoria/, "Crie uma senha antes de fechar a loja."],
  [/mensagem_invalida/, "Mensagem de 3 a 200 caracteres."],
  [/conflito_senha/, "Outra pessoa trocou a senha agora. Recarregue a página e tente de novo."],
  [/sem_telefone/, "Esse carrinho não tem celular válido."],
  [/sem_url_loja/, "Falta configurar LOJA_PUBLIC_URL no OS."],
  [/pagamento_nenhum/, "Deixe pelo menos uma forma de pagamento ligada (Pix ou cartão)."],
  [/pagamento_bandeira/, "Escolha pelo menos uma bandeira de cartão."],
  [/payment.*(does not exist|PGRST204)|pagamento_coluna/, "O banco ainda não tem a migration 0030 da loja (regras de pagamento)."],
  [/v2_ausente|loja\.(settings|checkouts|events)|column .* does not exist|PGRST204|PGRST205|42P01|42703/, "O banco ainda não tem a migration 0029 da loja."],
];

/** Erros da loja primeiro; o resto segue o mapa geral do OS. */
export function lojaFail(e: unknown): ActionResult<never> {
  const raw = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  for (const [re, msg] of MAP) if (re.test(raw)) return { ok: false, error: msg };
  return fail(e);
}
