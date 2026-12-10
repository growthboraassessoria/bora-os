#!/usr/bin/env bash
# Aplica no banco de produção (zivjyyapvbbaxkegzqys) o que falta para publicar o BORA OS com os módulos novos.
# Uma migration por vez, cada uma em transação (se der erro, nada daquela migration fica gravado), e registra no histórico.
# NUNCA usa db push nem config push. Alternativa manual: supabase/manual/2026-11-20-sql-editor.sql no SQL Editor. Rodar a partir de qualquer pasta:
#   bash "/Users/alexrodrigues/Projetos/BORA-ASSESSORIA/BORA OS/scripts/aplicar-migrations-2026-11-20.sh"
set -euo pipefail

OS="/Users/alexrodrigues/Projetos/BORA-ASSESSORIA/BORA OS"
LP="/Users/alexrodrigues/Projetos/BORA-ASSESSORIA/projetos/lp-vamos-em-frente"   # pasta vinculada ao zivjyy na CLI
VAULT="/Users/alexrodrigues/Projetos/Alex Rodrigues"
TMP="$(mktemp -d)"

cd "$LP"
REF="$(cat supabase/.temp/project-ref)"
if [ "$REF" != "zivjyyapvbbaxkegzqys" ]; then echo "A pasta da LP não está vinculada ao zivjyy ($REF). Parei."; exit 1; fi

aplicar() { # $1 = nome do arquivo sem .sql, $2 = versão no histórico
  { echo "begin;"; cat "$OS/supabase/migrations/$1.sql"; echo; echo "commit;"; } > "$TMP/$1.sql"
  echo "→ aplicando $1"
  supabase db query --linked -f "$TMP/$1.sql" > "$TMP/$1.out" 2>&1 || { cat "$TMP/$1.out"; echo "Erro em $1. Parei (nada desta migration ficou gravado)."; exit 1; }
  # migration repair procura o arquivo na pasta da LP e falha; o histórico é gravado direto na tabela.
  supabase db query --linked "insert into supabase_migrations.schema_migrations (version, name, statements) values ('$2', '${1#*_}', array[]::text[]) on conflict (version) do nothing" > /dev/null
}

# 1) Correções de segurança de 05/11 (o código novo do OS depende delas): fotos dos cadastros privadas
#    (a LP e o OS já assinam as fotos), exclusão de cadastro e troca de senha no Admin.
# Já aplicada em 20/11/2026 (o script parou só no registro do histórico). Aqui só registra:
supabase db query --linked "insert into supabase_migrations.schema_migrations (version, name, statements) values ('20261030122606', 'security_critical_high', array[]::text[]) on conflict (version) do nothing" > /dev/null
# 2) BORA Triathlon (schema tri, área do atleta, módulo no OS) e 3) Projetos Bora.
aplicar 0025_tri_brasilia 0025
aplicar 0026_tri_area 0026
aplicar 0027_os_triathlon 0027
aplicar 0028_projetos 0028

# 4) Projetos da BORA vindos do Vault (não duplica se rodar de novo).
node "$OS/scripts/projetos-import.mjs" "$VAULT" --sql > "$TMP/projetos-seed.sql"
{ echo "begin;"; cat "$TMP/projetos-seed.sql"; echo "commit;"; } > "$TMP/projetos-seed-tx.sql"
echo "→ importando os projetos do Vault"
supabase db query --linked -f "$TMP/projetos-seed-tx.sql" > /dev/null

echo
echo "Pronto. Falta no painel do Supabase (Project Settings → API → Exposed schemas): incluir loja, tri e projetos."
echo "Depois, avise o ARES para publicar o BORA OS e ligar o site do Triathlon."
