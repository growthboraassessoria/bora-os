const BASE = "https://os.boraassessoria.com";

export const API_VERSION = "1.0";
export const API_UPDATED = "27/10/2026";

export function apiDocsMarkdown(base = BASE) {
  return `# BORA OS · API de Cadastros

Versão ${API_VERSION} · atualizado em ${API_UPDATED}

Esta API entrega os cadastros da campanha **BORA, Vamos em Frente** para um sistema externo (CRM, ferramenta de mídia, n8n, Make, planilha). O time de marketing e o de tecnologia usam a mesma porta.

Documentação ao vivo (login no BORA OS): ${base}/builder/cadastros/api  
OpenAPI 3.1 (Postman, Insomnia, Bruno): ${base}/api/v1/openapi

## 1. O que a API devolve

Cada cadastro sai com o que a campanha e o BORA OS guardam sobre a pessoa:

- Identidade: BORA ID, nome, código de indicação
- Contato: e-mail, WhatsApp, segundo telefone, CPF, nascimento, sexo
- Endereço: CEP, cidade, UF, coordenadas
- Consentimentos: privacidade e marketing
- Origem: UTM, primeiro e último toque, experimento, site (Brasil ou EUA)
- Perfil: Instagram, bio, foto, perfil público
- Qualificação: respostas das perguntas da LP
- Fundador: número, status, valor
- Indicação: quem indicou, quantos indicou, cliques no link
- Check-ins nas Unidades BORA
- Na ficha: rede de indicação, eventos (até 100) e notas internas

Cadastros anonimizados (pedido de exclusão) **não entram** na lista, salvo se você pedir.

A API **não cria, não edita e não apaga**. Só lê. O BORA OS continua sendo a fonte.

## 2. Endereço e autenticação

Base:

\`\`\`
${base}/api/v1
\`\`\`

Toda rota autenticada pede:

\`\`\`
Authorization: Bearer bos_…sua_chave…
\`\`\`

A chave nasce no BORA OS, em **MCP → Conexões** (ou na tela Cadastros → API). Ela aparece **uma vez**. Guarde no cofre de senhas do time. Perdeu? Revogue e crie outra.

Permissões obrigatórias na chave:

| Permissão | Para quê |
| --- | --- |
| Ver cadastros | Enxergar a base |
| Ver dados pessoais | E-mail, telefone, CPF e nascimento sem máscara |
| Exportar cadastros | Usar esta API |

Sem “dados pessoais”, a API responde, mas o contato vem mascarado (\`a••@email.com\`, \`•••-••42\`). Sem “exportar”, a API responde 403.

A chave vence em no máximo 90 dias. Dá para restringir por IP. O escopo de UF de quem criou a chave vale para a API: uma chave de quem só vê GO só devolve GO.

Limite: **60 chamadas por minuto** por chave.

## 3. Rotas

| Método | Caminho | O que faz |
| --- | --- | --- |
| GET | \`/api/v1\` | Descoberta (sem chave): nome, versão, links |
| GET | \`/api/v1/openapi\` | Especificação OpenAPI 3.1 (sem chave) |
| GET | \`/api/v1/cadastros\` | Lista paginada, com filtros |
| GET | \`/api/v1/cadastros/{id}\` | Ficha completa. \`{id}\` = UUID, BORA ID (\`1\`, \`0001\`) ou código (\`ALEX671\`) |

Só GET. CORS liberado para GET e OPTIONS.

## 4. Listar cadastros

\`\`\`
GET ${base}/api/v1/cadastros?limite=100
\`\`\`

### Filtros (query)

Pode usar o nome em português ou o equivalente em inglês.

| Parâmetro | Inglês | Exemplo | Efeito |
| --- | --- | --- | --- |
| limite | limit | 100 | Página de 1 a 100. Padrão 50. |
| pular | offset | 100 | Pula N registros. |
| uf | uf | GO | Estado. |
| cidade | city_slug | go-goiania | Slug da cidade. |
| site | site_id | vamos-em-frente | Brasil. EUA: \`vamos-em-frente-us\`. |
| fonte | source | instagram | UTM source. \`(direto)\` = sem UTM. |
| origem | origin | lp | De onde nasceu: lp, os, mcp, import. |
| indicado | referred | true | Veio por indicação. |
| fundador | founder | true | Fundador ativo. |
| respondeu | answered | true | Respondeu as perguntas. |
| marketing | marketing | true | Aceita mensagem de marketing. |
| criado_desde | created_since | 2026-10-01T00:00:00-03:00 | Criado a partir de. |
| criado_ate | created_until | 2026-11-01T00:00:00-03:00 | Criado antes de. |
| atualizado_desde | updated_since | 2026-10-27T00:00:00-03:00 | Criado ou editado a partir de (sync). |
| incluir_anonimizados | include_anonymized | true | Inclui quem pediu exclusão. Padrão: não. |
| q | q | Ana | Nome, BORA ID, código ou cidade. |

Com \`atualizado_desde\`, a ordem vira data de atualização crescente, para o outro sistema ir engolindo o que mudou.

### Resposta 200

\`\`\`json
{
  "ok": true,
  "data": [ { "bora_id": "#0001", "full_name": "Ana Silva", "email": "ana@email.com" } ],
  "meta": {
    "total": 1840,
    "limit": 100,
    "offset": 0,
    "has_more": true,
    "next_offset": 100,
    "pii": true,
    "generated_at": "2026-10-27T12:00:00.000-03:00"
  }
}
\`\`\`

Confira \`meta.pii\`. Se for \`false\`, a chave não tem dados pessoais: não importe essa carga para o CRM.

Para baixar a base inteira, repita enquanto \`has_more\` for verdadeiro, passando \`pular=meta.next_offset\`.

## 5. Ver um cadastro

\`\`\`
GET ${base}/api/v1/cadastros/1
GET ${base}/api/v1/cadastros/ALEX671
GET ${base}/api/v1/cadastros/3f1c0a2e-…
\`\`\`

A ficha traz o mesmo da lista **mais** quem indicou, quem foi indicado, a rede, até 100 eventos da LP e as notas internas do OS.

## 6. Campos (dicionário)

### Pessoa

| Campo | Tipo | Observação |
| --- | --- | --- |
| id | uuid | Chave estável. Use como id no outro sistema. |
| bora_id | string | \`#0001\`. Número nacional da campanha. |
| bora_number | int | O mesmo, sem o #. |
| full_name, first_name, last_name | string | |
| email | string | Minúsculo. |
| phone | string | Só dígitos, DDD + número, 10 ou 11. |
| phone2 | string\\|null | Segundo telefone. |
| whatsapp | string\\|null | \`55\` + phone, pronto para WhatsApp. |
| cpf | string\\|null | 11 dígitos. |
| birth_date | date\\|null | AAAA-MM-DD. |
| sex | F\\|M\\|N\\|null | N = prefere não dizer. |
| pii_masked | bool | true = contato mascarado. |
| instagram, bio, photo_url | string\\|null | Área do membro. |
| public_profile, public_whatsapp | bool | |
| last_login_at | datetime\\|null | Último acesso em /eu. |

### Lugar

| Campo | Tipo | Observação |
| --- | --- | --- |
| cep | string | 8 dígitos. |
| city, city_slug, state | string | state é a UF (\`GO\`, \`US-FL\`). |
| geo.lat, geo.lng, geo.ibge, geo.approx | | Coordenada da cidade. \`approx\` = CEP genérico. |

### Consentimento e origem

| Campo | Tipo | Observação |
| --- | --- | --- |
| privacy_consent | bool | Aceitou o aviso. |
| marketing_consent | bool | Aceita mensagem. **Não dispare campanha se for false.** |
| utm.source / medium / campaign / content / term | string\\|null | Último UTM gravado no cadastro. |
| first_touch, last_touch | object\\|null | Jornada. |
| experiment | object\\|null | Variante A/B, se houver. |
| site_id | string | \`vamos-em-frente\` (BR) ou \`vamos-em-frente-us\`. |
| source | string | \`lp\` (site), \`os\`, \`mcp\`, \`import\`. |
| external_ids | object | IDs em outros sistemas, quando existirem. |
| created_at, updated_at, anonymized_at | datetime | |

### Qualificação (\`answers\`)

Chave → resposta em texto, como a pessoa marcou.

| Chave | Pergunta |
| --- | --- |
| runs | Você já corre? |
| with | Corre com quem? |
| distance | Até que distância corre hoje? |
| goal | Qual seu objetivo? |
| open | Participaria de um treino na cidade? |
| intent | Treinaria com a BORA se existisse aqui? |
| price | Quanto pagaria por mês? |
| club | Running club que frequenta |
| company | Onde trabalha |

Quem ainda não respondeu vem com \`answers: {}\`.

### Outros blocos

- \`tags\`: etiquetas internas do OS.
- \`founder\`: \`null\` ou \`{ number, status, city_slug, amount, purchased_at, provider }\`. Ativo = \`status = "active"\`.
- \`referrals\`: código, quem indicou, quantos cadastros diretos, cliques no link.
- \`checkins\`: entradas na Unidade BORA (\`via\`: \`gps\` ou \`unit\`).
- \`referrer\`, \`referred\`, \`network\`, \`events\`, \`notes\`: só na ficha.

## 7. Erros

Corpo padrão:

\`\`\`json
{ "ok": false, "error": { "code": "chave_invalida", "message": "Chave inválida, vencida ou revogada." } }
\`\`\`

| HTTP | code | Quando |
| --- | --- | --- |
| 401 | chave_ausente | Sem header Authorization. |
| 401 | chave_invalida | Chave errada, vencida ou revogada. |
| 403 | ferramenta_nao_liberada | Chave sem permissão de exportar. |
| 403 | sem_permissao | Falta permissão ou o cadastro está fora do escopo. |
| 404 | nao_encontrado | Id inexistente ou fora do escopo. |
| 405 | metodo_nao_permitido | Não é GET. |
| 429 | limite_por_minuto | Mais de 60 chamadas em 1 minuto. |
| 503 | nao_aplicada / indisponivel | Banco ainda sem a migration, ou ambiente sem gateway. |

## 8. Exemplos

### curl — primeira página

\`\`\`bash
curl -sS "${base}/api/v1/cadastros?limite=100&marketing=true" \\
  -H "Authorization: Bearer bos_COLE_A_CHAVE"
\`\`\`

### curl — um cadastro

\`\`\`bash
curl -sS "${base}/api/v1/cadastros/1" \\
  -H "Authorization: Bearer bos_COLE_A_CHAVE"
\`\`\`

### Sincronizar o que mudou desde ontem

\`\`\`bash
curl -sS "${base}/api/v1/cadastros?atualizado_desde=2026-10-26T00:00:00-03:00&limite=100" \\
  -H "Authorization: Bearer bos_COLE_A_CHAVE"
\`\`\`

### JavaScript

\`\`\`js
const BASE = "${base}/api/v1";
const KEY = process.env.BORA_OS_KEY; // bos_…

async function cadastros(params = {}) {
  const q = new URLSearchParams(params);
  const r = await fetch(\`\${BASE}/cadastros?\${q}\`, {
    headers: { Authorization: \`Bearer \${KEY}\` },
  });
  const body = await r.json();
  if (!body.ok) throw new Error(body.error.message);
  return body;
}

const page = await cadastros({ limite: "100", marketing: "true" });
\`\`\`

Paginação completa:

\`\`\`js
async function todos(params = {}) {
  const rows = [];
  let pular = 0;
  for (;;) {
    const page = await cadastros({ ...params, limite: "100", pular: String(pular) });
    rows.push(...page.data);
    if (!page.meta.has_more) break;
    pular = page.meta.next_offset;
  }
  return rows;
}
\`\`\`

### Python

\`\`\`python
import os, requests

BASE = "${base}/api/v1"
KEY = os.environ["BORA_OS_KEY"]

def cadastros(**params):
    r = requests.get(f"{BASE}/cadastros", params=params,
                     headers={"Authorization": f"Bearer {KEY}"}, timeout=30)
    r.raise_for_status()
    body = r.json()
    if not body.get("ok"):
        raise RuntimeError(body["error"]["message"])
    return body

page = cadastros(limite=100, marketing=True)
\`\`\`

### n8n

1. Nó **HTTP Request**.
2. Method GET, URL \`${base}/api/v1/cadastros\`.
3. Authentication: Generic Credential Type → Header Auth.
   - Name: \`Authorization\`
   - Value: \`Bearer bos_…\`
4. Query: \`limite=100\`. Para a base toda, use um Loop com \`pular\`.
5. A lista está em \`data\`. Importe no CRM só quem tem \`marketing_consent: true\`.

### Make (Integromat)

HTTP → Make a request, mesma URL e o header Authorization. Mapeie \`data[]\` para o módulo do CRM. No WhatsApp, use o campo \`whatsapp\` (já com 55).

## 9. Regras para o time (LGPD)

1. A chave é segredo. Não vai para repositório, ticket, print nem grupo de WhatsApp.
2. Só dispare e-mail, SMS ou WhatsApp se \`marketing_consent\` for verdadeiro.
3. Cadastro com \`anonymized_at\` preenchido não deve ser tratado como contato: apague ou anonimize no outro sistema.
4. CPF, nascimento e telefone são dados pessoais. O tratamento precisa caber no aviso de privacidade da campanha.
5. Cada leitura fica no registro de chamadas do BORA OS (MCP → Chamadas) e, na lista, na auditoria.
6. Quando a chave vencer (90 dias), crie outra e revogue a antiga.
7. Em produção, restrinja a chave ao IP do sistema que consome (n8n, CRM, servidor).

## 10. MCP (opcional)

A mesma chave também fala MCP em \`${base}/api/mcp\`. Ferramentas desta API:

- \`exportar_cadastros\`
- \`ver_cadastro_completo\`

Quem só precisa de um conector HTTP (CRM, n8n, Make) usa o REST. MCP é para Claude e agentes.

## 11. Checklist de go-live

1. No BORA OS, um admin aplica a migration \`0020_api_cadastros.sql\` no SQL Editor do Supabase (produção: projeto da LP).
2. Admin cria a chave em Cadastros → API (ou MCP → Conexões), com as três permissões, validade e IPs.
3. Copia a chave para o cofre do time de tecnologia.
4. Tecnologia testa \`GET /api/v1/cadastros?limite=1\` e confere \`meta.pii: true\`.
5. Marketing define no CRM: id = \`id\` (uuid), telefone = \`whatsapp\`, não contactar se \`marketing_consent\` for false.
6. Agendar sync: carga inicial paginada; depois \`atualizado_desde\` de hora em hora, ou o intervalo que o CRM aguentar, sem passar de 60 chamadas/minuto.

Dúvida de produto: Alex Rodrigues (Growth). Dúvida de chave e permissão: Admin do BORA OS.
`;
}
