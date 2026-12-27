# Atualização OTA do Comenta Aí (fora da Play Store)

Mesmo desenho comprovado do Achou Oferta: o aplicativo se atualiza
sozinho, sem desinstalar e sem perder comentários salvos nem a chave
guardada nos Ajustes. Ao abrir, ele lê o `version.json` publicado;
havendo versão nova, mostra o aviso, baixa o APK com progresso,
confere o SHA-256 e abre o instalador do Android (a confirmação final
é sempre do usuário — regra do Android fora da Play Store).

Peças do sistema:

- `app/src/lib/updateService.ts` — lê o `version.json`, compara versões.
- `app/src/components/UpdatePrompt.tsx` — tela de aviso (ao abrir +
  Ajustes > Verificar atualizações).
- `app/android/app/src/main/java/br/com/comentaai/app/AppUpdaterPlugin.java`
  — download com progresso, SHA-256, permissão e instalador.
  **CRÍTICO:** o plugin é registrado na `MainActivity` ANTES do
  `super.onCreate()`. Registrar depois faz o botão cair no vazio em
  qualquer aparelho (lição do Achou Oferta, 14/12/2026).
- Hospedagem gratuita: pasta `comenta-ai/` do bucket público
  `app-releases` (mesmo bucket do Achou Oferta, pasta separada — nunca
  sobrescrever o `version.json` da raiz, que é do Achou Oferta).
  O app só LÊ esses arquivos públicos; o banco continua 100% local e
  nenhuma chave nem dado do Railson vai para lá.
- Chave oficial de assinatura — fora do projeto, em
  `~/workspace/signing/comenta-ai/` (keystore + `keystore.properties`,
  chmod 600). Nunca commitar a chave nem as senhas. Backup com o
  Railson. Se a chave se perder, nunca mais será possível atualizar
  o aplicativo por cima.

## Formato do version.json

```json
{
  "versionCode": 3,
  "versionName": "1.0.2",
  "apkUrl": "https://koxaensqziukcgisreoy.supabase.co/storage/v1/object/public/app-releases/comenta-ai/comenta-ai-1.0.2.apk",
  "sha256": "<sha256 do APK, hex minúsculo>",
  "notes": "O que mudou nesta versão, em linguagem simples.",
  "publishedAt": "2026-12-17T10:07:00-03:00"
}
```

- `versionCode` precisa ser **maior** que o da versão instalada.
- `minVersionCode` (opcional): quem estiver abaixo dele é obrigado a
  atualizar (sem botão "Depois"). Usar só em correção crítica.
- `notes`: texto mostrado na tela de aviso. Quebras de linha são
  preservadas.

## Publicar uma versão nova (inclui a virada de semana de domingo)

1. Subir `versionCode` (+1) e `versionName` em
   `app/android/app/build.gradle`, `version` em `app/package.json` e
   `FALLBACK_VERSION_NAME` em `app/src/lib/updateService.ts`.
2. Compilar o APK de lançamento assinado:

   ```bash
   cd ~/workspace/comenta-ai/app
   npm run build && npx cap sync android
   cd android
   COMENTA_KEYSTORE_PROPERTIES=~/workspace/signing/comenta-ai/keystore.properties \
   JAVA_HOME=~/jdk21 ANDROID_HOME=~/Android/Sdk \
   GRADLE_USER_HOME=~/.gradle GRADLE_OPTS="-Djava.net.preferIPv4Stack=true" \
   ~/gradle-9.8.2/bin/gradle assembleRelease --offline --console=plain
   ```

   APK em `android/app/build/outputs/apk/release/app-release.apk`.
   Conferir com `apksigner verify --print-certs` (certificado oficial,
   SHA-256 começando `67f28f97…`), `aapt2 dump badging` (versão),
   hash do JS dentro do APK igual ao `dist` e grep provando que
   nenhuma chave de API está embutida.
3. Calcular o SHA-256 do APK (`sha256sum`) e copiar para
   `~/workspace/your_files/Comenta-Ai.apk`.
4. Subir para a pasta `comenta-ai/` do bucket `app-releases` com o
   helper do conector `custom.supabase`, **APK primeiro e
   `version.json` por último** (ele é o interruptor da atualização):

   ```bash
   python3 ~/workspace/custom-connectors/custom.supabase/bin/supabase_api.py \
     POST /storage/v1/object/app-releases/comenta-ai/comenta-ai-<versionName>.apk \
     --file ~/workspace/your_files/Comenta-Ai.apk \
     --content-type application/vnd.android.package-archive \
     --header "x-upsert: true"
   # depois o version.json atualizado, do mesmo jeito, em
   # /storage/v1/object/app-releases/comenta-ai/version.json
   ```

5. Verificar sem login: leitura pública do
   `comenta-ai/version.json` e HEAD do APK (200, tamanho certo), e
   que o `version.json` da raiz (Achou Oferta) continua intacto.

A partir daí, quem abrir o app recebe o aviso da nova versão. Quem
tocar em "Depois" só é avisado de novo na versão seguinte; o botão
Ajustes > Verificar atualizações força a conferência a qualquer
momento. Na primeira atualização, o Android pede a liberação única
"instalar apps desconhecidos" — a tela do app guia esse passo
(inclusive no Xiaomi/HyperOS, abrindo a página do app nas
Configurações).

## Histórico

- **1.0.2 (17/12/2026)** — primeira versão com atualizador OTA e com
  várias joias de uma vez. Como a 1.0.1 instalada ainda não tinha
  atualizador, a 1.0.2 foi instalada uma vez pelo link direto. O OTA
  de ponta a ponta só estará provado quando uma versão seguinte
  (ex.: a virada de semana) instalar pelo próprio app no aparelho do
  Railson.
- **1.1.0 (17/12/2026)** — os 10 itens pedidos pelo Railson (semana
  automática das fontes oficiais, preparar a reunião inteira, 3
  comentários por parágrafo, voz, selo de fidelidade, estilo aprendido
  localmente, lembretes, backup, modo reunião profissional e cache).
  Publicada via OTA (APK primeiro, `version.json` por último, raiz do
  Achou Oferta intacta em 1.1.31). É a primeira versão que deve chegar
  pelo próprio app em quem já tem a 1.0.2 — OTA de ponta a ponta só
  estará provado quando o Railson confirmar a instalação pelo app no
  POCO. Com a semana automática, a virada de domingo deixa de depender
  de nova versão para trocar a semana.
- **1.2.0 (17/12/2026)** — estudo de A Sentinela parágrafo por parágrafo
  dentro do app (conteúdo buscado no aparelho da Biblioteca On-line,
  cache só local, nada embutido no APK nem no backup), com geração de
  comentários por parágrafo e preparar todos de uma vez. Publicada via
  OTA (APK primeiro, `version.json` por último, raiz do Achou Oferta
  intacta em 1.1.31). Instalação pelo próprio app continua dependendo
  da confirmação do Railson no POCO.

## 1.3.0 — Segurança do atualizador

A partir desta versão, o manifesto exige SHA-256 em hexadecimal, versão inteira e URL HTTPS restrita à pasta oficial do Comenta Aí. O plugin Android valida redirecionamentos, hash, identificação do pacote, versão e certificado do APK em comparação à instalação atual, antes de entregar ao instalador. A atualização não é silenciosa; o Android mantém sua confirmação. O APK de teste tem outro pacote e certificado, e não registra o atualizador oficial. O manifesto publicado da 1.2.0 permanece intacto. Não utilize o APK independente no canal oficial.
