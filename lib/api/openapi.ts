export const OPENAPI_PATH = "/api/v1/openapi";

const BASE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://os.boraassessoria.com";

const CADASTRO_LIST = {
  type: "object",
  description: "Cadastro na lista. Sem eventos, notas nem a rede completa; use GET por id para a ficha.",
  properties: {
    id: { type: "string", format: "uuid" },
    bora_id: { type: "string", example: "#0001" },
    bora_number: { type: "integer", example: 1 },
    full_name: { type: "string" },
    first_name: { type: "string" },
    last_name: { type: "string" },
    email: { type: "string", description: "Mascarado se a chave não tiver dados pessoais." },
    phone: { type: "string", description: "DDD + número, só dígitos (10 ou 11)." },
    phone2: { type: "string", nullable: true },
    whatsapp: { type: "string", nullable: true, description: "55 + phone, quando o contato não está mascarado." },
    cpf: { type: "string", nullable: true, description: "11 dígitos, sem pontuação." },
    birth_date: { type: "string", nullable: true, format: "date" },
    sex: { type: "string", nullable: true, enum: ["F", "M", "N"] },
    pii_masked: { type: "boolean" },
    cep: { type: "string" },
    city: { type: "string" },
    city_slug: { type: "string", example: "go-goiania" },
    state: { type: "string", example: "GO" },
    geo: {
      type: "object",
      nullable: true,
      properties: { lat: { type: "number" }, lng: { type: "number" }, ibge: { type: "string", nullable: true }, approx: { type: "boolean" } },
    },
    referral_code: { type: "string" },
    referred_by: { type: "string", nullable: true },
    privacy_consent: { type: "boolean" },
    marketing_consent: { type: "boolean" },
    utm: {
      type: "object",
      properties: {
        source: { type: "string", nullable: true },
        medium: { type: "string", nullable: true },
        campaign: { type: "string", nullable: true },
        content: { type: "string", nullable: true },
        term: { type: "string", nullable: true },
      },
    },
    first_touch: { type: "object", nullable: true },
    last_touch: { type: "object", nullable: true },
    experiment: { type: "object", nullable: true },
    external_ids: { type: "object", additionalProperties: { type: "string" } },
    instagram: { type: "string", nullable: true },
    bio: { type: "string", nullable: true },
    photo_url: { type: "string", nullable: true },
    public_profile: { type: "boolean" },
    public_whatsapp: { type: "boolean" },
    last_login_at: { type: "string", format: "date-time", nullable: true },
    site_id: { type: "string", example: "vamos-em-frente" },
    source: { type: "string", description: "lp, os, mcp ou import" },
    created_at: { type: "string", format: "date-time" },
    updated_at: { type: "string", format: "date-time", nullable: true },
    anonymized_at: { type: "string", format: "date-time", nullable: true },
    tags: { type: "array", items: { type: "string" } },
    answers: { type: "object", additionalProperties: { type: "string" }, description: "Perguntas da LP. Chaves: runs, with, distance, goal, open, intent, price, club, company." },
    founder: {
      type: "object",
      nullable: true,
      properties: {
        number: { type: "integer" },
        status: { type: "string" },
        city_slug: { type: "string" },
        amount: { type: "number", nullable: true },
        purchased_at: { type: "string", format: "date-time", nullable: true },
        provider: { type: "string", nullable: true },
      },
    },
    referrals: {
      type: "object",
      properties: {
        code: { type: "string" },
        referred_by: { type: "string", nullable: true },
        direct: { type: "integer" },
        clicks: { type: "integer" },
      },
    },
    checkins: {
      type: "array",
      items: {
        type: "object",
        properties: {
          at: { type: "string", format: "date-time" },
          unit_id: { type: "string", nullable: true },
          city: { type: "string", nullable: true },
          spot: { type: "string", nullable: true },
          uf: { type: "string", nullable: true },
          via: { type: "string", nullable: true, description: "gps ou unit" },
        },
      },
    },
  },
};

const CADASTRO_DETAIL = {
  allOf: [
    { $ref: "#/components/schemas/CadastroLista" },
    {
      type: "object",
      properties: {
        referrer: { type: "object", nullable: true },
        referred: { type: "array", items: { type: "object" } },
        network: { type: "object", properties: { signups: { type: "integer" }, network: { type: "integer" } } },
        events: { type: "array", items: { type: "object" }, description: "Até 100 eventos mais recentes da LP e do OS." },
        notes: { type: "array", items: { type: "object" }, description: "Notas internas do BORA OS." },
      },
    },
  ],
};

const FILTERS = {
  limite: { name: "limite", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 50 }, description: "Também: limit." },
  pular: { name: "pular", in: "query", schema: { type: "integer", minimum: 0, default: 0 }, description: "Também: offset." },
  uf: { name: "uf", in: "query", schema: { type: "string", minLength: 2, maxLength: 5 }, example: "GO" },
  cidade: { name: "cidade", in: "query", schema: { type: "string" }, description: "Slug, ex.: go-goiania. Também: city_slug." },
  site: { name: "site", in: "query", schema: { type: "string" }, description: "vamos-em-frente ou vamos-em-frente-us. Também: site_id." },
  fonte: { name: "fonte", in: "query", schema: { type: "string" }, description: "utm_source. (direto) = sem UTM. Também: source." },
  origem: { name: "origem", in: "query", schema: { type: "string", enum: ["lp", "os", "mcp", "import"] } },
  indicado: { name: "indicado", in: "query", schema: { type: "boolean" } },
  fundador: { name: "fundador", in: "query", schema: { type: "boolean" } },
  respondeu: { name: "respondeu", in: "query", schema: { type: "boolean" } },
  marketing: { name: "marketing", in: "query", schema: { type: "boolean" }, description: "Aceita mensagem de marketing." },
  criado_desde: { name: "criado_desde", in: "query", schema: { type: "string", format: "date-time" } },
  criado_ate: { name: "criado_ate", in: "query", schema: { type: "string", format: "date-time" } },
  atualizado_desde: { name: "atualizado_desde", in: "query", schema: { type: "string", format: "date-time" }, description: "Sincronização incremental. Também: updated_since." },
  incluir_anonimizados: { name: "incluir_anonimizados", in: "query", schema: { type: "boolean", default: false } },
  busca: { name: "q", in: "query", schema: { type: "string" }, description: "Nome, BORA ID, código ou cidade. E-mail/telefone/CPF só com dados pessoais." },
};

export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "BORA OS API · Cadastros",
    version: "1.0.0",
    summary: "Exporta os cadastros da campanha BORA, Vamos em Frente para um sistema externo.",
    description: "Autenticação por chave `bos_…` criada no BORA OS (MCP → Conexões). A chave precisa das permissões Exportar cadastros e Ver dados pessoais. Cada chamada é registrada. Limite: 60 requisições por minuto.",
    contact: { name: "BORA OS", url: `${BASE}/builder/cadastros/api` },
  },
  servers: [{ url: `${BASE}/api/v1`, description: "Produção" }],
  tags: [{ name: "Cadastros" }],
  security: [{ bearerAuth: [] }],
  paths: {
    "/cadastros": {
      get: {
        tags: ["Cadastros"],
        operationId: "listarCadastros",
        summary: "Listar cadastros",
        description: "Página de até 100 cadastros, com contato, origem, respostas, Fundador, indicações e check-ins. Para a ficha com eventos e rede, use GET /cadastros/{id}.",
        parameters: Object.values(FILTERS),
        responses: {
          "200": {
            description: "Lista paginada",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    ok: { type: "boolean", example: true },
                    data: { type: "array", items: { $ref: "#/components/schemas/CadastroLista" } },
                    meta: { $ref: "#/components/schemas/Meta" },
                  },
                },
              },
            },
          },
          "401": { $ref: "#/components/responses/Erro" },
          "403": { $ref: "#/components/responses/Erro" },
          "429": { $ref: "#/components/responses/Erro" },
        },
      },
    },
    "/cadastros/{id}": {
      get: {
        tags: ["Cadastros"],
        operationId: "verCadastro",
        summary: "Ver um cadastro",
        description: "Ficha completa. `{id}` aceita UUID, BORA ID (`1`, `0001` ou `#0001`) ou código de indicação (`ALEX671`).",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" }, examples: { bora: { value: "1" }, codigo: { value: "ALEX671" }, uuid: { value: "00000000-0000-0000-0000-000000000001" } } }],
        responses: {
          "200": {
            description: "Ficha",
            content: { "application/json": { schema: { type: "object", properties: { ok: { type: "boolean" }, data: { $ref: "#/components/schemas/CadastroFicha" } } } } },
          },
          "401": { $ref: "#/components/responses/Erro" },
          "403": { $ref: "#/components/responses/Erro" },
          "404": { $ref: "#/components/responses/Erro" },
        },
      },
    },
  },
  components: {
    securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "bos", description: "Chave `bos_…` do BORA OS." } },
    schemas: {
      CadastroLista: CADASTRO_LIST,
      CadastroFicha: CADASTRO_DETAIL,
      Meta: {
        type: "object",
        properties: {
          total: { type: "integer" },
          limit: { type: "integer" },
          offset: { type: "integer" },
          has_more: { type: "boolean" },
          next_offset: { type: "integer", nullable: true },
          pii: { type: "boolean" },
          generated_at: { type: "string", format: "date-time" },
        },
      },
      ErroBody: {
        type: "object",
        properties: {
          ok: { type: "boolean", example: false },
          error: {
            type: "object",
            properties: {
              code: { type: "string", example: "chave_invalida" },
              message: { type: "string" },
            },
          },
        },
      },
    },
    responses: {
      Erro: { description: "Erro", content: { "application/json": { schema: { $ref: "#/components/schemas/ErroBody" } } } },
    },
  },
};
