#!/usr/bin/env bash
# Publica a Edge Function "comenta-ai" no projeto Supabase existente.
# Requer o conector custom.supabase-management com token válido
# (em 16/12/2026 o token guardado retornou 401 "Invalid access token";
#  é preciso reconectar pelo cartão seguro e rodar este script de novo).
set -euo pipefail
cd "$(dirname "$0")/functions"
python3 ~/workspace/custom-connectors/custom.supabase-management/bin/supabase_management.py POST \
  "/v1/projects/koxaensqziukcgisreoy/functions/deploy?slug=comenta-ai" \
  --multipart \
  --file-field "file=comenta-ai/index.ts::index.ts" \
  --field 'metadata={"entrypoint_path":"index.ts","verify_jwt":false,"name":"comenta-ai"}'
echo
echo "Deploy enviado. Teste: POST https://koxaensqziukcgisreoy.supabase.co/functions/v1/comenta-ai"
