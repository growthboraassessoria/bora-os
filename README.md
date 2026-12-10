# BORA OS

Sistema interno da BORA. Primeiro módulo: **BORA Builder**, que se conecta às LPs. Áreas de **Admin** e **MCP**. Destino: `https://os.boraassessoria.com`.

Arquitetura: [`caixa-bora/ideias/2026-10-07-bora-os-arquitetura.md`](../caixa-bora/ideias/2026-10-07-bora-os-arquitetura.md).

## Stack

Next.js 16 (App Router, `proxy.ts`), React 19, TypeScript, Tailwind v4, Radix, Recharts, Supabase (Auth com TOTP, Postgres com RLS), servidor MCP com `mcp-handler` 2 e `postgres` no gateway.

## Rodar

```bash
npm install
cp .env.example .env.local   # preencher com o projeto de homologação
npx next dev -p 3100
```

`.env.local` aponta para o banco da LP (`zivjyyapvbbaxkegzqys`, org "Bora Assessoria"), onde estão os cadastros reais. Homologação em `.env.staging.local`.

## Banco

O BORA OS é o dono das migrations do banco (inclusive as da LP, `0001` a `0003`, copiadas com o mesmo número).

| Migration | O que faz |
| --- | --- |
| `0003_area_do_membro` | Da LP (07/10): perfil, foto, Instagram, segundo telefone, perfil público. |
| `0004_os_fundacao` | Membros, papéis, permissões, escopo, auditoria imutável, sessões. Toda permissão exige `aal2`, sessão viva e membro ativo. |
| `0005_builder` | Sites, páginas, versões, configurações, notas, etiquetas; colunas novas nas tabelas da LP; funções de cadastro, painel, indicações, origem, cidades, qualificação e eventos. |
| `0006_mcp` | Conexões, ferramentas, chamadas e o gateway (`mcp.describe`, `mcp.call`) com o papel `mcp_gateway`. |
| `0007`–`0016` | Ajustes: permissões da chave de serviço, busca volátil, `search_path` da função da LP, autoria com `on delete set null`, slug da LP, lista sempre mascarada, funções de admin, área do membro no OS, contexto numa chamada, grupos de WhatsApp e meta por cidade. |
| `0017_origem_analise` | Origem: canais, série, jornada primeiro→último, qualidade por fonte e comparação com o período anterior. A tela já funciona sem essa migration; com ela, visitantes e páginas de entrada saem da função. |
| `0020_api_cadastros` | API REST `/api/v1/cadastros`: pacote completo do cadastro, `mcp.rest` e as ferramentas `exportar_cadastros` e `ver_cadastro_completo`. |

```bash
supabase link --project-ref <ref>
supabase db push          # aplica as migrations
supabase config push      # Auth: sem cadastro público, senha forte, TOTP ligado, JWT de 15 min
```

A senha do papel `mcp_gateway` fica fora do git: `alter role mcp_gateway with login password '…';` e vai em `MCP_DATABASE_URL` (pooler, modo transação, usuário `mcp_gateway.<ref>`).

Dados fictícios na homologação: `supabase db query --linked -f supabase/seed-demo.sql` (recusa rodar se achar dado real).

## Membros

```bash
node --env-file=.env.local scripts/create-member.mjs email@dominio "Nome Completo" owner
```

Papéis: `owner`, `admin`, `growth`, `comercial`, `leitura` (e os personalizados, criados na tela). A senha provisória aparece uma vez; no primeiro acesso a pessoa ativa o Google Authenticator e cria a senha definitiva. Depois disso, membros novos são criados pela tela **Admin › Membros**.

## Testes

| Script | O que prova |
| --- | --- |
| `scripts/e2e-db.mjs` | 37 checagens de segurança no banco: segundo fator, acesso direto, papéis, escopo de UF, dado pessoal, auditoria imutável, sessão encerrada, MCP. |
| `scripts/qa-first-access.mjs` | Primeiro acesso pelo navegador: senha provisória → autenticador → senha definitiva → painel; papel sem Admin. |
| `scripts/qa-flow.mjs` | Fluxos que gravam: revelar, nota, edição, histórico, publicar SEO, chave MCP, criar membro, exportar, auditoria. |
| `scripts/qa-ui.mjs` | Capturas das telas nos dois temas e checagem de estouro horizontal. |

```bash
node --env-file=.env.local scripts/e2e-db.mjs
```

## API de cadastros

REST para o time de marketing e de tecnologia ligar CRM, mídia ou n8n na base. Documentação para enviar ao time: [`docs/api-cadastros.md`](docs/api-cadastros.md). No sistema: **Builder › Cadastros › API** (`/builder/cadastros/api`).

```
GET https://os.boraassessoria.com/api/v1/cadastros
Authorization: Bearer bos_…
```

A chave é a mesma do MCP, com as permissões **Exportar cadastros** e **Ver dados pessoais**. OpenAPI em `/api/v1/openapi`. Pede a migration `0020_api_cadastros.sql`. O gateway executa `mcp.rest`; cada chamada entra em `mcp.calls`.

## MCP

`POST /api/mcp` com `Authorization: Bearer bos_…`. A chave nasce na tela **MCP › Conexões** (mostrada uma vez, guardada como hash). O gateway não usa chave de serviço: entra no Postgres como `mcp_gateway`, que só executa `mcp.describe`, `mcp.call` e `mcp.rest`. Cada chamada confere chave, validade, IP, permissões (as da chave ∩ as do criador hoje), escopo e limite de 60/min, e fica em `mcp.calls`.

```bash
claude mcp add --transport http bora-os https://os.boraassessoria.com/api/mcp --header "Authorization: Bearer bos_…"
```

## Loja (BORA Store)

Módulo `/loja`: painel de e-commerce da BORA Store (`projetos/loja-bora`), no mesmo banco, schema `loja` (migration `0024_loja.sql`).

| Tela | Para quê | Permissão |
| --- | --- | --- |
| `/loja` Painel | Receita, pedidos pagos, ticket, peças, conversão, vendas por dia, Pix × cartão, retirada e grade por tamanho, alertas de estoque | `loja.dashboard.read` |
| `/loja/pedidos` | Lista e busca (ID `BR-XXXXXX`, nº, nome, CPF com 11 dígitos, telefone, e-mail), filtros, ficha com histórico, ações e exportação | `loja.orders.read` |
| `/loja/retirada` | Balcão do evento: lê o QR do passe ou busca, mostra as peças e confirma a entrega | `loja.pickup` |
| `/loja/pagamentos` | Recebido por forma, aguardando, vencidos, estornos pendentes | `loja.orders.read` |
| `/loja/estoque` | Grade por tamanho, ajuste de estoque, preço e visibilidade | ver: `loja.dashboard.read`; editar: `loja.catalog.manage` |
| `/loja/cupons` | Uso por cupom, criar e desativar | ver: `loja.dashboard.read`; editar: `loja.catalog.manage` |

- **ID do pedido:** `BR-` + 6 caracteres sem 0/O/1/I, gerado no banco (`loja.new_order_code()`). Aparece no passe do cliente e no QR.
- **Dados pessoais:** CPF, e-mail e telefone mascarados; `loja.orders.pii` revela na ficha (fica na auditoria). A busca por CPF exige os 11 dígitos.
- **Ações sensíveis** (baixa manual de pagamento, cancelamento, reembolso, preço, exportação) pedem o código do autenticador. Tudo vai para a auditoria (`loja.*`).
- **Papéis:** Proprietário e Admin têm tudo; o papel novo **Equipe da loja** não vê o Builder; o **Operador** só confirma retirada.
- **Ligar ao banco:** aplicar `0024_loja.sql`, rodar `projetos/loja-bora/supabase/seed.sql` uma vez e incluir `loja` em Project Settings → API → Exposed schemas. `LOJA_PUBLIC_URL` (https da loja) mostra as fotos das peças.
- **Desenvolvimento sem banco:** `LOJA_LOCAL_DIR=../projetos/loja-bora` faz o módulo ler e gravar os pedidos de teste da loja local (`.data/loja.json`). Não funciona em produção.

## Road to Boston 2028 (módulo /boston)

A gestão do Road to Boston mora aqui desde 23/11/2026. O site dos atletas (landing, Passport e a validação dos parceiros) continua em `projetos/road-to-boston`, publicado em boston2028.vercel.app.

- **Banco:** schema `rtb`, no mesmo Supabase (zivjyy). O módulo usa uma conexão Postgres própria, `RTB_DATABASE_URL` (usuário `rtb_app` no pooler). Cada operação roda como o membro logado (`set local role authenticated` + claims), e o RLS do `rtb` vale sempre.
- **Quem entra:** a permissão `boston.read` do OS (migration `0034_boston.sql`, liberada para owner e admin; **ainda não aplicada no banco**).
- **O que cada um faz lá dentro:** os papéis do próprio projeto (`rtb.user_roles`: super_admin, technical_director, coach, commercial, membership_verifier, growth), em Road to Boston › Configurações › Papéis.
  - O layout transforma esses papéis em marcas `rtb:<papel>`, que filtram o menu e as abas do celular (`any` em `components/shell/nav.ts`).
  - Quem não tem o papel de uma tela vai para `/boston/sem-papel`.
- **Código:**
  - `app/(os)/boston` (17 telas, mais `v/[token]`, o QR do passaporte);
  - `components/boston` e `lib/boston` (ações, domínio, e-mail, storage, `db.ts` e `auth/session.ts`).
  - Foi copiado do site do Boston com os imports reescritos e as cores trocadas pelos tokens do OS. A regra de negócio é a do banco (funções `rtb.*`); o TypeScript só apresenta.
- **Variáveis:** `RTB_DATABASE_URL`, `RTB_DATABASE_SSL`, `RTB_SITE_URL` (links dos e-mails aos atletas), `RTB_RESEND_API_KEY` e `RTB_RESEND_FROM_EMAIL`. Ver `.env.example`.
- **Para publicar:**
  1. Aplicar a `0034_boston.sql`.
  2. Cadastrar as `RTB_*` na Vercel `bora-os`.
  3. Dar o papel `super_admin` do `rtb` ao primeiro membro.
  4. Publicar o OS e, depois, o site do Boston, que encaminha `/os/*` e `/v/*` para cá.

## Integração com as LPs

Em `integracao-lp/`: o lado LP do contrato do Builder (ler conteúdo publicado, cache por etiqueta, revalidação assinada). Ver o README de lá.

## Deploy (pendente)

1. Repositório `growthboraassessoria/bora-os` e projeto na Vercel (time `bora-assessoria`).
2. Variáveis de produção: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `MCP_DATABASE_URL`, `BUILDER_REVALIDATE_SECRET`, `NEXT_PUBLIC_SITE_URL=https://os.boraassessoria.com`.
3. Banco: o da LP, `zivjyyapvbbaxkegzqys` (org "Bora Assessoria"), já tem as migrations 0001–0013 e a configuração (schemas expostos, TOTP, sem cadastro público). Pooler: `aws-0-us-east-1`.
4. CNAME `os` → Vercel no DNS de `boraassessoria.com`.
