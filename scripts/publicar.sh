#!/usr/bin/env bash
# Publica o BORA OS: confere o código, salva no GitHub e sobe para a Vercel (id.boraassessoria.com).
#
# Uso (na pasta BORA OS):
#   npm run publicar -- "mensagem do que mudou"
#   npm run publicar -- "mensagem" --so-git      # só salva no GitHub
#   npm run publicar -- "mensagem" --so-vercel   # só publica na Vercel
#
# Não mexe no banco: migrations continuam sendo aplicadas à mão.
set -euo pipefail
cd "$(dirname "$0")/.."

MSG="${1:-}"
MODO="${2:-tudo}"
if [ -z "$MSG" ]; then
  echo "Falta a mensagem. Ex.: npm run publicar -- \"Menu com nomes dos módulos\""
  exit 1
fi

echo "▸ 1/4 Conferindo tipos (tsc)…"
npx tsc --noEmit

echo "▸ 2/4 Testando o build…"
npx next build > /tmp/bora-os-build.log 2>&1 || {
  # O Next às vezes para no aviso de segurança na primeira execução; tenta de novo.
  npx next build > /tmp/bora-os-build.log 2>&1 || { tail -30 /tmp/bora-os-build.log; echo "Build falhou. Nada foi publicado."; exit 1; }
}

if [ "$MODO" != "--so-vercel" ]; then
  echo "▸ 3/4 Salvando no GitHub…"
  git add -A
  # Trava: nunca subir arquivo de segredo.
  if git diff --cached --name-only | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$'; then
    echo "Arquivo .env no commit. Parei sem publicar."; git reset -q; exit 1
  fi
  if git diff --cached --quiet; then
    echo "  Nada novo para salvar."
  else
    git commit -q -m "$MSG"
  fi
  # O repositório é da conta growthboraassessoria; usa o login dela só neste push (a conta ativa do gh não muda).
  GH_TOKEN="$(gh auth token --user growthboraassessoria)" git push origin "$(git branch --show-current)"
fi

if [ "$MODO" != "--so-git" ]; then
  echo "▸ 4/4 Publicando na Vercel (produção)…"
  # Login da Vercel da BORA fica em ~/.vercel-bora (o login padrão da máquina é de outra conta).
  vercel deploy --prod --yes --scope bora-assessoria --global-config "$HOME/.vercel-bora"
fi

echo "✓ Pronto."
