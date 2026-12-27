# Comenta Aí 1.3.1 — Programação oficial ao vivo

Pedido adicional de Railson: deixar a programação confirmada e a atualização acompanhando o endereço oficial, com conteúdo dentro do app.

## Metadados conferidos em 27/12/2026
- Semana ISO 52: [21–27 de dezembro](https://wol.jw.org/pt/wol/meetings/r5/lp-t/2026/52), [Vida e Ministério](https://wol.jw.org/pt/wol/d/r5/lp-t/202026408), [A Sentinela](https://wol.jw.org/pt/wol/d/r5/lp-t/2026604). Leitura Ezequiel 7–8.
- Semana ISO 53: [28 de dezembro–3 de janeiro](https://wol.jw.org/pt/wol/meetings/r5/lp-t/2026/53), [Vida e Ministério](https://wol.jw.org/pt/wol/d/r5/lp-t/202026409), [A Sentinela](https://wol.jw.org/pt/wol/d/r5/lp-t/2026605). Leitura Ezequiel 9–10.
- Somente metadados/identificação, rótulos abreviados de partes, tempos, números de cânticos e URLs; nenhum parágrafo, reprodução integral ou imagem embutida. Horários específicos da congregação e tema do discurso público não são presumidos. Notas pessoais e alterações do usuário prevalecem.

## Atualização
O endereço é montado a partir da data local convertida em semana ISO. A página original é aberta em tempo real, inclusive a mudança de ano (2026/53, depois 2027/1); navegação atualiza ao abrir/retornar ao primeiro plano ou durante o uso após virada da semana. Não há polling de rede em segundo plano. Para semanas além das duas conferidas, a página ao vivo continua acessível; a lista local de preparação só é confirmada após consulta do usuário, sem fingir extração nem inventar programação. O app não sincroniza automaticamente o banco interno do JW Library.

## Leitor nativo
Activity Android privada, WebView normal e isolada do Capacitor, barra de navegação/fechar, progresso, zoom, erros de conexão, bloqueio de navegação externa e SSL inválido, sem acesso a arquivo local ou ponte JS. Renderiza a própria Biblioteca On-line e segue links oficiais diretamente, sem extração de textos, copiar publicações ou registrar o conteúdo no armazenamento do app. Navegador web abre aba oficial como fallback honesto. A integração via compartilhamento do JW Library continua disponível.

## Testes e distribuição
Versão 1.3.1, code 7. Mesmo certificado e pacote independente de teste da 1.3.0, portanto pode atualizar por cima dela. O pacote oficial 1.2.0 e OTA não foram modificados. Validação física e disponibilidade real do site no WebView do aparelho ainda necessárias. A página oficial ao vivo precisa de internet; notas e comentários já salvos funcionam offline.

Validação realizada: 8/8 testes Node (semana ISO, verificação de evidência, backup, política OTA e fallback do leitor); 2/2 testes JUnit nativos; 2 cenários adicionais de navegador comprovam semanas 52/53, passagem para 2027, URLs oficiais e preservação de programação manual em refresh. Vite/TypeScript e Gradle release aprovados. APK: 3.704.410 bytes, SHA-256 `a818c7e6c964b122404b652dbdb6a2345eb2129b71959441f60d5c8180402783`. Assinatura v2/zipalign verificados, mesmo certificado da 1.3.0 de teste, assets web correspondentes ao build. Não houve teste em Android físico.

Suite completa de produção: 31/31 cenários de navegador aprovados (29 regressões e 2 novos cenários de programação/leitor), sem automatizar a consulta de conteúdo de publicações. Os cliques abriram URLs oficiais interceptadas no teste; o visor WebView Android foi compilado e suas políticas testadas, não renderizado no aparelho físico.
