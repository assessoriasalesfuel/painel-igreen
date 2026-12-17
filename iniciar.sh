#!/bin/sh
# Sem o volume, cada nova implantação apagaria todos os leads. Melhor não abrir.
set -e
if ! grep -q " $DADOS " /proc/mounts; then
  echo "FALTA O VOLUME: no Easypanel, crie uma montagem do tipo Volume no caminho $DADOS e implante de novo."
  exit 1
fi
if [ -z "$PAINEL_URL" ]; then
  echo "FALTA A VARIAVEL PAINEL_URL: preencha na aba Ambiente, por exemplo https://painel.seudominio.com.br"
  exit 1
fi
chown -R node:node "$DADOS"
exec su-exec node node --no-warnings servidor.js
