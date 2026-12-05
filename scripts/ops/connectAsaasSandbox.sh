#!/usr/bin/env bash
# Conecta a conta Asaas SANDBOX de um ambiente de staging, liga "Cobrar sinal" e cria o webhook de pagamentos no Asaas.
# A chave é lida SÓ de uma variável de ambiente; nada de segredo vai em argumento, arquivo ou tela.
#
# Uso:
#   export ASAAS_SANDBOX_TOKEN_VAR=<nome da variável que guarda a chave sandbox>   # a chave em si fica nessa variável
#   export STAGING_API_URL=https://<api do staging>
#   ./scripts/ops/connectAsaasSandbox.sh          # pergunta e-mail e senha do painel (a senha não aparece)
# Requer: bash, curl, jq. Só sandbox: recusa chave de produção.
set -euo pipefail

fail() { echo "✗ $1" >&2; exit 1; }
command -v curl >/dev/null && command -v jq >/dev/null || fail "Precisa de curl e jq instalados."

VAR_NAME="${ASAAS_SANDBOX_TOKEN_VAR:-}"
[ -n "$VAR_NAME" ] || fail "Defina ASAAS_SANDBOX_TOKEN_VAR com o NOME da variável que guarda a chave do Asaas sandbox."
[[ "$VAR_NAME" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || fail "Nome de variável inválido."
ASAAS_KEY="${!VAR_NAME:-}"
[ -n "$ASAAS_KEY" ] || fail "A variável $VAR_NAME está vazia ou não existe neste terminal."
[[ "$ASAAS_KEY" == \$aact_hmlg_* ]] || fail "A chave não é de sandbox (deve começar com \$aact_hmlg_). Nada foi feito."

API="${STAGING_API_URL:-}"
[ -n "$API" ] || fail "Defina STAGING_API_URL (endereço da api do staging, sem barra no fim)."
API="${API%/}"
case "$API" in https://*) ;; *) fail "STAGING_API_URL precisa ser https.";; esac
case "$API" in *staging*) ;; *) fail "Este script só roda contra staging (o endereço precisa conter 'staging').";; esac

read -r -p "E-mail do painel (dono): " EMAIL
read -r -s -p "Senha do painel: " PASSWORD; echo

EMPTY='{}'
call() { # método caminho [corpo no stdin]; token do painel vem de $ACCESS
  local method="$1" path="$2"
  curl -sS -X "$method" "$API$path" -H "content-type: application/json" ${ACCESS:+-H @<(printf 'authorization: Bearer %s\n' "$ACCESS")} --data-binary @- -w '\n%{http_code}' <<<"${3:-$EMPTY}"
}
split() { BODY="${1%$'\n'*}"; CODE="${1##*$'\n'}"; }

R=$(call POST /v1/auth/login "$(jq -n --arg e "$EMAIL" --arg p "$PASSWORD" '{email:$e,password:$p}')") || fail "Não consegui falar com a api."
unset PASSWORD
split "$R"; [ "$CODE" = 200 ] || fail "Login recusado (HTTP $CODE). Confira e-mail e senha."
ACCESS=$(jq -r '.data.accessToken' <<<"$BODY")

# 1. Conecta a chave (só vai no corpo, nunca volta).
R=$(call PUT /v1/payments/connection "$(jq -n --arg k "$ASAAS_KEY" '{apiKey:$k}')"); split "$R"
[ "$CODE" = 200 ] || fail "A api recusou a chave (HTTP $CODE): $(jq -r '.error.message // .message // "sem detalhe"' <<<"$BODY")"
R=$(call POST /v1/payments/connection/test '{}'); split "$R"
[ "$CODE" = 200 ] || fail "Teste da conexão falhou (HTTP $CODE)."
ENVIRONMENT=$(jq -r '.data.environment // "?"' <<<"$BODY")
WEBHOOK_URL=$(jq -r '.data.webhookUrl // empty' <<<"$BODY")
echo "conectado ✓  (ambiente: $ENVIRONMENT)"
[ "$ENVIRONMENT" = sandbox ] || fail "A conexão não ficou em sandbox. Desconecte no painel e revise a chave."
[ -n "$WEBHOOK_URL" ] || fail "A api não devolveu o endereço do webhook."

# 2. Novo token do webhook (fica guardado cifrado no staging; aparece só nesta resposta).
R=$(call POST /v1/payments/connection/webhook-token '{}'); split "$R"
[ "$CODE" = 201 ] || fail "Não consegui gerar o token do webhook (HTTP $CODE)."
WEBHOOK_TOKEN=$(jq -r '.data.webhookToken' <<<"$BODY")

# 3. Cria ou atualiza o webhook no Asaas sandbox.
ASAAS="https://api-sandbox.asaas.com/v3"
asaas() { curl -sS -X "$1" "$ASAAS$2" -H "content-type: application/json" -H @<(printf 'access_token: %s\n' "$ASAAS_KEY") --data-binary @- -w '\n%{http_code}' <<<"${3:-$EMPTY}"; }
PAYLOAD=$(jq -n --arg url "$WEBHOOK_URL" --arg t "$WEBHOOK_TOKEN" '{
  name:"Reservada staging", url:$url, email:null, enabled:true, interrupted:false, apiVersion:3, authToken:$t, sendType:"NON_SEQUENTIALLY",
  events:["PAYMENT_CREATED","PAYMENT_UPDATED","PAYMENT_CONFIRMED","PAYMENT_RECEIVED","PAYMENT_OVERDUE","PAYMENT_DELETED","PAYMENT_REFUNDED","PAYMENT_REFUND_IN_PROGRESS","PAYMENT_CHARGEBACK_REQUESTED","PAYMENT_CHARGEBACK_DISPUTE"]}')
unset WEBHOOK_TOKEN
R=$(curl -sS "$ASAAS/webhooks?limit=100" -H @<(printf 'access_token: %s\n' "$ASAAS_KEY") -w '\n%{http_code}'); split "$R"
[ "$CODE" = 200 ] || fail "Asaas recusou a leitura dos webhooks (HTTP $CODE)."
EXISTING=$(jq -r --arg u "$WEBHOOK_URL" '.data[]? | select(.url==$u) | .id' <<<"$BODY" | head -n1)
if [ -n "$EXISTING" ]; then R=$(asaas PUT "/webhooks/$EXISTING" "$PAYLOAD"); else R=$(asaas POST /webhooks "$PAYLOAD"); fi
split "$R"; unset PAYLOAD
[ "$CODE" = 200 ] || fail "Asaas recusou o webhook (HTTP $CODE): $(jq -r '.errors[0].description // "sem detalhe"' <<<"$BODY")"
echo "webhook no Asaas sandbox ✓  (ativo, eventos de cobrança)"

# 4. Liga "Cobrar sinal para confirmar a reserva" sem mexer no resto das regras.
R=$(call GET /v1/company/booking-rules); split "$R"
[ "$CODE" = 200 ] || fail "Não consegui ler as regras de reserva (HTTP $CODE)."
RULES=$(jq -c '.data | .isPrepaidBookingEnabled = true' <<<"$BODY")
R=$(call PUT /v1/company/booking-rules "$RULES"); split "$R"
[ "$CODE" = 200 ] || fail "Não consegui ligar o sinal (HTTP $CODE): $(jq -r '.error.message // .message // "sem detalhe"' <<<"$BODY")"
echo "cobrar sinal: ligado ✓"
