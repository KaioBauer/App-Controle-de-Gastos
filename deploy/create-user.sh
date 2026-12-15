#!/bin/sh
# Cria um usuário do Kaixa em produção (ou redefine a senha de um existente), pelo Git Bash.
#   deploy/create-user.sh
# Pergunta o usuário e a senha aqui (a senha não aparece na tela) e envia pela entrada do SSH:
# nada vai para a linha de comando nem para o histórico.
set -eu

HOST="${KAIXA_HOST:-root@2.24.114.161}"

printf 'Usuário: '
read -r usuario
printf 'Senha (mín. 8 caracteres): '
stty -echo 2>/dev/null || true
read -r senha
stty echo 2>/dev/null || true
printf '\n'

printf '%s\n%s\n' "$usuario" "$senha" | ssh "$HOST" 'cd /opt/kaixa && docker compose -p kaixa exec -T api node dist/cli/create-user.js'
