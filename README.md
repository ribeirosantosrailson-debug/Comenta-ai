# Comenta Aí 1.3.2 — Preparação e estudo pessoal

Aplicativo independente para Android (React, TypeScript, Capacitor) que ajuda a preparar comentários, estudos e reuniões das Testemunhas de Jeová. Não é publicação ou aplicativo oficial da organização.

## O que há nesta versão

- Início, Preparar, Pesquisar, Biblioteca e Perfil; tema claro, escuro ou automático.
- Programação oficial ao vivo pela semana ISO; metadados de 21–27/12/2026 e 28/12/2026–03/01/2027 conferidos, complementos pessoais cadastrados pelo usuário; progresso separado por semana, incluindo rascunhos e histórico.
- Estilo de comentários e avaliações locais; pesquisa em três níveis com base separada do comentário.
- Explorador de joias, biblioteca pessoal, modo reunião offline, assistente de estudo, laboratório de discursos, treino de voz, conexões bíblicas e análise de imagens.
- Integração Android por compartilhamento de texto e links oficiais do JW Library; leitor nativo isolado da Biblioteca On-line integrado à mesma tela do painel de preparação, navegação HTTPS apenas nos sites oficiais, e abertura direta do JW Library quando solicitada.
- Geração com provedores existentes Gemini/OpenRouter. Rascunhos de leitura e preparação por referência, anotações pessoais e comentários em três níveis, mantendo a publicação visível. Sem chave inclusa. Android usa cofre baseado no Keystore; web usa AES-GCM com chave WebCrypto não exportável em IndexedDB.

## Fontes, privacidade e limites

O leitor abre a página oficial ao vivo no motor WebView, como um navegador normal, **sem extrair HTML, textos ou ilustrações, sem injetar scripts e sem copiar publicações para o armazenamento pessoal**. Consulte a publicação no JW Library, jw.org ou wol.jw.org e informe a programação, referência e notas pessoais/trecho curto que tem direito de usar. O aplicativo verifica domínio oficial e a existência literal do trecho dado como evidência, mas isso não constitui verificação independente da publicação ou da conclusão da IA. O selo de fonte verificada não aparece só por existir um endereço. Sugestões de IA não são conteúdo oficial.

A IA externa recebe apenas os insumos necessários à solicitação explícita; consulte as políticas do seu provedor e não envie material sensível ou sem autorização. Gravação e edição local não exigem internet. Transcrição de gravação pelo Gemini requer aceite específico; o ditado local depende do dispositivo. Fotos/áudios não integram backup. Dados de biblioteca, histórico e notas pessoais ficam no aparelho; backup manual não inclui credenciais nem cópias de artigos. A função Edge antiga está desativada no **código**, não houve deploy.

## Compilar

```sh
node scripts/restaurar-artes.mjs
cd app
npm ci
npm test
npm run build && npx cap sync android
cd android
COMENTA_KEYSTORE_PROPERTIES=/caminho/privado/keystore.properties ./gradlew assembleRelease
```

O APK oficial mantém `br.com.comentaai.app` e precisa do certificado de assinatura original. A versão de teste distribuída separadamente usa `br.com.comentaai.app.teste` e não solicita OTA oficial, para não interferir na instalação existente. A migração entre apps pode ser feita via backup manual; não desinstale o original para testar.

Veja [relatório técnico](docs/RELATORIO-1.3.0.md), [testes](app/tests/BROWSER-TESTS.md) e [procedimento OTA](docs/ATUALIZACAO-OTA.md). A publicação do OTA é uma ação separada e não foi feita nesta entrega.
