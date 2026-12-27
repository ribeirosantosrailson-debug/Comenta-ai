# Comenta Aí 1.3.2 — Leitura e preparação na mesma tela

Railson pediu que o conteúdo original ficasse dentro do app e que fosse possível preparar o comentário por lá, sem trocar de tela.

## Implementação
- A entrada **Ler programação oficial** e a escolha de uma parte da reunião abrem a estação de estudo. Em Android, a publicação oficial ocupa a região superior, com navegação e zoom normais; em telas grandes, a interface se divide lateralmente. O painel de preparação permanece disponível na mesma Activity.
- A escolha de uma parte vincula a referência e a semana ao comentário. A estação permite escolher outra parte, cadastrar número de parágrafo, título/assunto, pergunta, anotações e trecho curto selecionado por escolha explícita do usuário. O WebView oficial permite seleção/cópia nativa; o usuário cola no campo, ou compartilha pela folha de compartilhamento Android.
- Rascunhos pessoais são guardados por semana, parte e URL oficial; reabrir uma fonte diferente não troca silenciosamente o endereço. A navegação em outra página só assume a fonte de um rascunho vazio; em conteúdo existente, o usuário pode escolher **Usar página atual como fonte**. A preparação e a edição do comentário preservam a referência, sem atribuir verificação independente. O comentário salvo atualiza o mesmo registro (sem duplicar) e, se vinculado a parte da reunião, conta para o progresso.
- Geração em três níveis: resposta direta, pesquisa aprofundada e aplicação pessoal, usando a integração de IA existente, somente mediante ação explícita, com o material selecionado. A base e a sugestão falada são separadas. O trecho selecionado permanece temporário; não é guardado como campo do rascunho nem exportado. Notas pessoais, referências e resultados são persistidos com validação e incluídos no backup sem credenciais.
- Android: plugin InlineReader gera uma WebView nativa independente sobre uma região medida do layout React, com guardas de sessão e cálculo/clipping de área. A página oficial é renderizada diretamente, sem injetar scripts do app, ponte JavaScript, DOM scraping, conversão de publicação em dados internos ou download de artigos. O visor em tela cheia da versão anterior segue disponível como alternativa. O link para o JW Library continua separado.
- Navegação web: aba oficial externa como fallback honesto, não se apresenta uma simulação de publicação. Os testes de navegador verificam o painel e a integração simulada; não substituem teste físico do leitor nativo. Fonte ao vivo precisa de internet; notas e biblioteca funcionam offline.

## Arquivos
- `app/src/features/ReadingPreparation.tsx`, `readingPreparation.css`, `app/src/lib/inlineReader.ts`, `app/android/app/src/main/java/br/com/comentaai/app/InlineReaderPlugin.java` novos.
- App, links comuns, armazenamento/backup e registro de plugin Android integrados sem alterar provedores de IA, credenciais ou programa semanal confirmado. Versão 1.3.2, versionCode 8; assinatura e pacote de teste da 1.3.1 preservados. Não houve publicação de OTA.

## Verificações
- Compilação TypeScript/Vite aprovada.
- 9/9 testes Node, incluindo regressões de fontes, semana, leitura e rejeição de campo de trecho cru injetado em backup.
- 3/3 testes JUnit de política nativa, com cálculo/clipping de limites de WebView.
- Nenhuma chave real ou material oficial foi enviado a IA nos testes. Nenhum teste físico Android realizado.

APK final: `Comenta-Ai-1.3.2-teste.apk`; 3.714.806 bytes, SHA-256 `a9481e4c11475b9c728828ca7f519c34cf9fe486dea8f1704d488d7092ca4247`. Gradle release concluído, assinatura v2 e alinhamento verificados, seis arquivos web do build coincidem com os do APK. Pacote `br.com.comentaai.app.teste`, minSdk 26, targetSdk 36, mesmo certificado das versões de teste 1.3.0/1.3.1. OTA oficial desabilitado exclusivamente na variante de teste.

Testes adicionais de navegador no build de produção: painel integrado em 320×640, 412×915, tablet e tema escuro, viewport de teclado, ocultar/ampliar leitura, geração simulada em três níveis, edição, gravação de anotação, gravação de comentário preparado sem duplicidade, associação correta à semana e parte, restauração de rascunho e backup sem trecho cru. Os dois testes semanais agora abrem a estação antes de qualquer navegação oficial. Teste de contrato Capacitor simulado verificou abertura na URL e sessão corretas, atualização de limites ao redimensionar, descarte de evento de sessão antiga, tratamento de erro, recarregar, ocultar, reabrir e fechar. Essa simulação não renderiza a WebView Android real.

Suite completa de produção: **36/36 cenários aprovados**, incluindo 31 regressões anteriores, quatro casos de tela/preparação e um caso de contrato simulado do leitor Android. Backup malformado com trecho cru recusado; reprodução integral sintética do trecho pelo provedor mascarada antes de salvar. Testes sem acesso automatizado de publicação nem chamadas de IA real.
