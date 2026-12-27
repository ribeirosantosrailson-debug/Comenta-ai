#!/usr/bin/env python3
"""Testa modelos gratuitos do OpenRouter para o Comenta Aí.

Lê a chave já guardada no servidor (nunca imprime a chave), lista os modelos
gratuitos atuais e gera um comentário de exemplo em 3 modelos candidatos.
"""
import json
import time
import urllib.request
import urllib.error
from pathlib import Path

ENV = Path.home() / "workspace/achou-oferta/intelligence/.env"
API = "https://openrouter.ai/api/v1"


def ler_chave() -> str:
    for linha in ENV.read_text().splitlines():
        linha = linha.strip()
        if linha.startswith("OPENROUTER_API_KEY="):
            return linha.split("=", 1)[1].strip().strip('"').strip("'")
    raise SystemExit("OPENROUTER_API_KEY não encontrada no .env do servidor")


CHAVE = ler_chave()


def chamar(caminho: str, corpo: dict | None = None) -> dict:
    dados = json.dumps(corpo).encode() if corpo is not None else None
    req = urllib.request.Request(
        API + caminho,
        data=dados,
        headers={
            "Authorization": f"Bearer {CHAVE}",
            "Content-Type": "application/json",
            "X-Title": "Comenta Ai - teste de modelos",
            "HTTP-Referer": "https://achouoferta.app",
            "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
            "Accept-Encoding": "identity",
        },
        method="POST" if corpo is not None else "GET",
    )
    ultimo_erro = None
    for _ in range(3 if corpo is None else 1):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                return json.loads(resp.read().decode())
        except Exception as e:  # leitura incompleta acontece; tenta de novo
            ultimo_erro = e
            time.sleep(2)
    raise ultimo_erro


# 1) Modelos gratuitos atuais (preço zero)
catalogo = chamar("/models")["data"]
gratuitos = []
for m in catalogo:
    preco = m.get("pricing") or {}
    try:
        zero = float(preco.get("prompt", 1)) == 0 and float(preco.get("completion", 1)) == 0
    except (TypeError, ValueError):
        zero = False
    if zero or m["id"].endswith(":free"):
        gratuitos.append(m["id"])
print(f"MODELOS GRATUITOS ATUAIS ({len(gratuitos)}):")
for mid in sorted(gratuitos):
    print(" -", mid)

# 2) Candidatos para texto em português, nesta ordem de preferência
preferidos = [
    "google/gemma-4-31b-it:free",
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "google/gemma-4-26b-a4b-it:free",
    "meta/muse-ember-1.1:free",
    "openrouter/free",
]
candidatos = [m for m in preferidos if m in gratuitos or m == "openrouter/free"][:3]
print("\nCANDIDATOS A TESTAR:", candidatos)

SISTEMA = """Você ajuda uma Testemunha de Jeová a preparar comentários para as reuniões.
REGRAS OBRIGATÓRIAS, SEM EXCEÇÃO:
- Baseie-se somente nas crenças e ensinos das Testemunhas de Jeová, como apresentados em jw.org e na Biblioteca On-line da Torre de Vigia (wol.jw.org). Nunca misture ensinos de outras religiões e nunca altere uma crença.
- Use o nome Jeová para Deus. Jesus é o Filho de Deus, não Deus Todo-Poderoso; não há Trindade, alma imortal nem inferno de fogo.
- Não invente citações: só cite textos bíblicos que você conhece com certeza, indicando livro, capítulo e versículo. Não coloque entre aspas palavras que não sejam citação fiel.
- Se não tiver certeza de um ensino, diga que é preciso conferir no jw.org em vez de inventar.
- Escreva em português brasileiro simples e natural, como uma pessoa falando na reunião, em primeira pessoa.
- Nada de linguagem de outras igrejas (por exemplo: "amém, irmão", "glória a Deus", "culto", "pastor"). Use termos das Testemunhas de Jeová: reunião, congregação, irmãos, Jeová, estudo."""

PEDIDO = """Pergunta da reunião: "Por que podemos confiar em Jeová mesmo quando enfrentamos problemas?"
Gere 3 versões de comentário, cada uma com título:
1. CURTA (cerca de 20 segundos falando)
2. NATURAL (cerca de 40 segundos)
3. PESSOAL (cerca de 40 segundos, com aplicação pessoal genérica, sem inventar uma história específica)
No fim, liste os textos bíblicos citados."""

for modelo in candidatos:
    print("\n" + "=" * 70)
    print("MODELO:", modelo)
    inicio = time.time()
    try:
        resp = chamar("/chat/completions", {
            "model": modelo,
            "messages": [
                {"role": "system", "content": SISTEMA},
                {"role": "user", "content": PEDIDO},
            ],
            "temperature": 0.4,
            "max_tokens": 900,
        })
        texto = resp["choices"][0]["message"]["content"]
        uso = resp.get("usage") or {}
        print(f"tempo: {time.time()-inicio:.1f}s | modelo que respondeu: {resp.get('model')} | tokens: {uso.get('total_tokens')}")
        print(texto.strip())
    except urllib.error.HTTPError as e:
        print(f"ERRO HTTP {e.code}: {e.read().decode(errors='replace')[:400]}")
    except Exception as e:  # noqa: BLE001
        print("ERRO:", type(e).__name__, str(e)[:300])
