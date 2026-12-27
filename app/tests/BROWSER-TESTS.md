# Testes de interface, privacidade e falhas — Comenta Aí

Harness de integração em Chromium/Playwright. Não exige uma conta ou chave de IA.
As páginas de publicação **nunca são baixadas nem reproduzidas**. Os provedores
Gemini e OpenRouter são interceptados com respostas JSON inteiramente fictícias.
As chaves e comentários de teste também são fictícios e ficam no contexto
efêmero do navegador. Não altere o harness para usar o canal OTA real.

## Pré-requisitos

- Node.js compatível com o projeto, dependências instaladas e build Vite.
- Python 3.10+, pacote `playwright` e Chromium. Em uma máquina comum:
  `python -m pip install playwright && python -m playwright install chromium`.
- Se houver Chromium disponível, informe seu caminho com `CHROMIUM_BIN`.
  No ambiente isolado utilizado nos testes, `/usr/bin/chromium` apontava para
  binário ausente; instalamos `@sparticuz/chromium` **fora do repositório**:

  ```bash
  mkdir -p /tmp/comenta-browser
  cd /tmp/comenta-browser
  npm install --no-audit --no-fund --ignore-scripts @sparticuz/chromium
  node --input-type=module -e 'import chromium from "@sparticuz/chromium"; console.log(await chromium.executablePath())'
  ```

  O caminho retornado costuma ser `/tmp/chromium`; confirme antes de rodar.

## Execução

Dentro de `app/`:

```bash
npm run build
CHROMIUM_BIN=/tmp/chromium python3 -u tests/browser_smoke.py --version integrated --suite all
```

- `--suite smoke`: telas pequenas 320 × 640, 412 × 915, tablet 768 × 1024,
  claro/escuro, navegação sem rolagem horizontal, biblioteca e modo reunião
  offline, preservação da sessão e erros JavaScript.
- `--suite meeting/style/gems/library/meeting-mode/assistant/speech/voice/connections/image`: critérios funcionais de cada etapa. Cada teste exercita os controles reais, persistência e as chamadas interceptadas; gravação Web usa um tom sintético via MediaRecorder, sem microfone físico.
- `--suite theme`: paleta computada, tema manual/automático, preferência persistente, movimento reduzido, teclado simulado pelo viewport 320×400 e freeze/resume da página.
- `--suite full-backup`: download e importação completos; migração de chave web para AES-GCM não exportável no IndexedDB, persistência segura após recarregar.
- `--suite malformed`: rejeição de extras aninhados malformados, preservando registros.
- `--suite evidence`: citação literal exata fornecida pelo usuário aceita apenas como apoio local; citação inventada rejeitada mesmo usando ID válido.
- `--suite weekly-reader`: metadados confirmados 2026-52/53 em perfil novo, links exatos da programação e Sentinela, entrada na estação de leitura e preparação e abertura web somente após clique explícito em "Abrir página original", virada de semana em primeiro plano (inclusive ano ISO), semana futura sem conteúdo inventado, prioridade e preservação dos dados manuais existentes.
- `--suite reader-workspace`: estação única de leitura/preparação em 320 × 640, 412 × 915, tablet e escuro, tamanho da leitura, ocultar/mostrar, teclado menor; IA interceptada, três níveis, edição, nota e comentário preparado sem duplicação, associação à semana/parte/fonte, retomada, isolamento e backup sem trecho bruto. O provedor fictício retorna de propósito o trecho completo para exercitar a máscara de conteúdo.
- `--suite inline-bridge`: simulação das interfaces de promise/callback do Capacitor, medição e atualização dos limites do leitor, identificação de sessão, descarte de evento obsoleto, aviso de erro/recarregar, ocultar e fechar. **Não** testa o WebView do Android.
- `--suite media-backup`: arquivo de imagem inválido e backup JSON corrompido.
- `--suite ai`: geração e salvamento de comentário, recarregamento e
  persistência, credencial rejeitada, limite de requisições, API fora do ar,
  JSON inválido, resposta vazia e erro de conectividade.
- `--screenshots /tmp/comenta-screens`: captura telas com conteúdo fictício.
- `--version baseline`: navegação de 1.2.0, compatibilidade com a referência
  original antes da migração.
- `--dev`: testa servidor de desenvolvimento em vez de `dist/`.
- `--url http://127.0.0.1:4173`: usa Vite já iniciado.
- `--port`: usa porta específica ao iniciar Vite; padrão 4197.

Em modo `integrated` qualquer tentativa de obtenção automática de páginas em
jw.org / wol.jw.org faz o teste falhar. O teste do leitor oficial intercepta e
confirma apenas a navegação explicitamente acionada pelo usuário em nova aba;
a rede continua bloqueada e nenhum texto oficial é baixado. URLs externas não reconhecidas também
são bloqueadas, mesmo em modo baseline. Em modo offline não é permitida nenhuma
chamada de IA durante a consulta à biblioteca.

### Baseline verificado

Na referência do commit 71343c8, build vigente de 1.2.0, as quatro execuções
de viewport, as sete execuções de geração/falha e os dois cenários de arquivo inválido passaram (13 cenários).
Isso é uma referência para detectar regressões e não valida a nova versão.

### Interface 1.3

A execução completa no servidor de desenvolvimento integrado passou 25/25
cenários antes da rodada de refinamento, incluindo as dez etapas. No build de
produção 1.3.0 (`npm run build`, Vite preview), a suíte completa passou 28/28
cenários; o caso adicional de citação exata/inventada também passou no mesmo
build (29/29 ao todo). Nenhuma leitura automática de publicação foi tentada.

No build de produção 1.3.1, os mesmos casos e os dois novos cenários de
programação semanal/leitor oficial passaram: 31/31. Foram testadas cinco
aberturas de links oficiais por clique, interceptadas e sem transferência
de conteúdo; virada de 2026-52 para 2026-53 e 2027-01 em data controlada;
e a precedência da programação local existente sobre os metadados iniciais.

No build de produção 1.3.2, 36/36 cenários passaram. Os 31 anteriores foram
reexecutados, além de quatro tamanhos/temas da estação integrada
(incluindo edição, associação, rascunhos, backup e isolamento), e um teste
da interface JS de leitor nativo com ponte Capacitor simulada. O provedor
fictício devolveu o trecho selecionado completo: o rascunho guardado não
continha o trecho após a máscara. Uma tentativa de restaurar backup com
campo bruto de trecho também foi rejeitada. Não houve teste físico do leitor
Android nem carregamento real da publicação no harness.

### Capturas reais

```bash
CHROMIUM_BIN=/tmp/chromium python3 tests/screenshot_gallery.py
```

Gera seis capturas reais da interface em perfil vazio e uma colagem PNG em
`tests/out/Comenta-Ai-redesign.png`. Para as duas telas reais da estação de
leitura/preparação (interface web, leitor externo indicado, nenhuma publicação
simulada), execute `python3 tests/reader_gallery.py`; saída
`tests/out/Comenta-Ai-leitura-preparacao.png`. O diretório de saída é ignorado pelo Git.

## O que estes testes não provam

Chromium headless não testa Android nativo, o comportamento real de notificações,
permissão/driver do microfone, arquivo de gravação nativo, instalação de APK,
Keystore, atualização OTA nem a disponibilidade/cota dos modelos externos.
Não declara o sucesso de transcrição real nem de uma pesquisa factual: fixtures
sintéticos exercitam a lógica e a interface, não os serviços externos.

Antes do lançamento oficial, compare também assinatura e package ID do APK,
instalação sobre a versão anterior, preservação de dados pessoais, alternância
de tema do Android, volta do segundo plano e permissões reais num aparelho.
