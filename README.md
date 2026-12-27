# Comenta Aí

Aplicativo Android (Capacitor + React + TypeScript) de comentários profundos e
bem pesquisados para as reuniões das Testemunhas de Jeová: preparação semanal,
joias espirituais, estudo de *A Sentinela* parágrafo por parágrafo, modo
reunião, salvos e lembretes. Visual roxo + dourado. Pacote
`br.com.comentaai.app`, versão atual 1.2.0.

## Regras do app

- Comentários sempre baseados nas crenças das Testemunhas de Jeová — nunca mudar.
- Pesquisa **somente** em fontes oficiais: jw.org e wol.jw.org (Biblioteca
  On-line), sempre com título e link da fonte, sem republicar o conteúdo.
- Comentário profundo, com a base bíblica mostrada separada e segunda
  conferência na fonte oficial. Detalhes em `REGRAS-E-MODELOS.md`.
- **Banco 100% local** no aparelho (sem Supabase para dados do usuário).
- Geração a partir do celular com a **chave gratuita do próprio usuário**
  (Gemini principal, OpenRouter free de reserva), colada nos Ajustes e
  guardada só no aparelho. **Nenhuma chave vai embutida no APK nem neste
  repositório** — chave embutida é extraível.

## Estrutura

- `app/` — código do app (React/TS em `app/src`, Android/Capacitor em
  `app/android`, artes em `app/assets`).
- `REGRAS-E-MODELOS.md` — regras de geração e modelos testados.
- `docs/ATUALIZACAO-OTA.md` — como publicar atualização que o app instala sozinho.
- `supabase/` — função antiga de teste (não é o banco do app).
- `testar-modelos.*` — scripts de teste de modelos (leem a chave de um `.env`
  local fora do repositório).
- Arquivos `.b64` são artes binárias (PNG/ícones/splash e o
  `gradle-wrapper.jar`) codificadas em texto; restaure com
  `node scripts/restaurar-artes.mjs` antes de compilar.

## Gerar o APK

```bash
node scripts/restaurar-artes.mjs
cd app
npm install
npm run build && npx cap sync android
cd android
COMENTA_KEYSTORE_PROPERTIES=<caminho do keystore.properties fora do repo> \
  ./gradlew assembleRelease
```

A chave de assinatura e as senhas ficam **fora** deste repositório
(variável de ambiente apontando para o arquivo local). Perder a chave
significa nunca mais atualizar o app por cima.

## Atualização OTA

Publicar APK primeiro e `version.json` por último na pasta `comenta-ai/`
do bucket público `app-releases`. Procedimento completo, formato do
`version.json` e conferências em `docs/ATUALIZACAO-OTA.md`.
