# Projetos Bora

Módulo do BORA OS (`/projetos`) para gerir todos os projetos da BORA Brasil num lugar só: pastas por área, ficha de cada projeto, pendências, decisões, marcos, configurações dos sites, números e publicações.

## O que tem

| Aba | O que mostra | Permissão |
| --- | --- | --- |
| Lista (`/projetos`) | Pastas (ADM, Comercial, Marketing, Tecnologia…), projetos com status, próximo passo, pendências abertas e última atualização | `proj.read` |
| Visão geral | Onde parei, próximo passo, pendências (marcar como feita), decisões com o porquê, marcos, links e a ficha editável | `proj.read` (ver) · `proj.edit` (editar) |
| Configurações do site | Para o BORA Triathlon 70.3: planos e preços, benefícios, Black Friday, cupom do Gabriel, links de pagamento, WhatsApp da equipe, aviso de privacidade, termos e fatos do treinador. Cada seção tem versão e histórico | `proj.read` (ver) · `proj.config.edit` (salvar; em produção pede o código do autenticador) |
| Números | Triathlon: visitas, leads, diagnósticos, alunos, receita e funil. Loja: receita, pedidos, ticket, retiradas | precisa também de `tri.dashboard.read` ou `loja.dashboard.read` |
| Deploys e ambiente | Últimas publicações na Vercel, variáveis que existem (só nomes) e prontidão do site | `proj.deploys.read` |

Proprietário e Admin recebem as quatro permissões `proj.*` pela migration. Para outra pessoa, conceda em Admin → Papéis e permissões.

## De onde vêm os dados

- **Fichas, pendências, decisões e marcos**: importados do Vault (`02-Projetos/<área>/<projeto>/README.md`, `STATUS.md`, `DECISOES.md`, só os de `empresa: BORA Brasil`). Depois, a equipe edita no OS. Rodar a importação de novo atualiza as fichas e não duplica itens.
- **Configurações**: salvas no OS, lidas pelo site. Sem valor salvo ou com valor inválido, o site usa o padrão do próprio código. Nada some do ar por falha aqui.
- **Números**: os mesmos dados dos módulos Triathlon e Loja.
- **Deploys**: com `VERCEL_TOKEN` e `VERCEL_TEAM_ID`, ao vivo pela API da Vercel. Sem token, o último retrato gravado por `scripts/projetos-sync-vercel.mjs`. Valores de variáveis nunca passam pelo OS.

## Rodar localmente

```bash
node scripts/projetos-import.mjs "/Users/alexrodrigues/Projetos/Alex Rodrigues" --local .data/projetos.json
node scripts/projetos-sync-vercel.mjs .data/projetos.json        # precisa da CLI da Vercel logada
PROJETOS_LOCAL_FILE=.data/projetos.json TRI_LOCAL_DIR=../projetos/bora-triathlon LOJA_LOCAL_DIR=../projetos/loja-bora npx next dev -p 3100
```

O site do Triathlon local (`localhost:3520`) lê o mesmo arquivo: `PROJETOS_LOCAL_FILE` no `.env.local` do site.

## Ligar em produção (ordem)

1. **Banco** (`zivjyyapvbbaxkegzqys`): aplicar `supabase/migrations-proposta/NNNN_projetos.sql` com o próximo número livre, em transação (`supabase db query --linked -f`), e registrar com `supabase migration repair <número> --status applied`. **Não usar `db push`**: o histórico remoto só registra até 0014 (0015–0023 foram aplicadas à mão).
2. **Expor o schema** `projetos` em Project Settings → API → Exposed schemas, pelo painel. **Não usar `supabase config push`** neste projeto: ele substitui a lista inteira pela do `config.toml` local.
3. **Importar os projetos**: `node scripts/projetos-import.mjs "<vault>" --sql > projetos-seed.sql` e rodar o arquivo no banco.
4. **Site do Triathlon** (`borade70ponto3`): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `TRI_REVALIDATE_SECRET`. Para ler as configurações sem abrir o diagnóstico ao público, `BORA_OS_ADAPTER=none` até a decisão de captar leads (aviso de privacidade ainda pendente).
5. **BORA OS** (`bora-os`, `id.boraassessoria.com`): `TRI_PUBLIC_URL`, `TRI_REVALIDATE_SECRET` e, se quiser deploys ao vivo, `VERCEL_TOKEN` (só leitura) e `VERCEL_TEAM_ID`. Publicar o OS só depois de combinar com quem tem trabalho não publicado na pasta (módulo Loja; correções de segurança de 05/11, cuja migration `20261030122606_security_critical_high.sql` ainda não está no banco).

## Arquivos

- `lib/projetos/types.ts`, `store.ts` (local ou banco), `vercel.ts` (API da Vercel), `configs/bora-triathlon.ts` (formulário, padrões e variáveis exigidas)
- `app/(os)/projetos/` · `page.tsx` (pastas e lista), `[slug]/page.tsx` (abas), `actions.ts` (permissão + auditoria `projetos.*`), `forms.tsx`, `configs.tsx`, `parts.tsx`
- `scripts/projetos-import.mjs`, `scripts/projetos-sync-vercel.mjs`
- No site: `projetos/bora-triathlon/src/lib/campaign/remote-config.ts` e `src/app/api/revalidate/route.ts`
