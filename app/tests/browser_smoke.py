#!/usr/bin/env python3
"""No-network Playwright smoke/acceptance harness for Comenta Aí.

Never contacts official publication websites, AI providers or live OTA. All external
URLs are blocked or fulfilled from fictional fixtures. This script does not modify
application source or production data. See BROWSER-TESTS.md for commands.
"""
from __future__ import annotations

import argparse
import struct
import zlib
import datetime as dt
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from dataclasses import dataclass, field

from playwright.sync_api import Page, sync_playwright, expect

APP = pathlib.Path(__file__).resolve().parents[1]
QUESTION = "Pergunta fictícia para teste: como organizar uma anotação pessoal?"
NOTE = "Minha anotação fictícia de teste. Organizar antes de falar."
TEST_KEY = "fixture-only-not-a-real-key"
ID = "fixture-salvo-0001"
COMMENT = (
    "Este é um comentário fictício usado somente em testes do aplicativo. "
    "Ele permite conferir o funcionamento dos controles sem transmitir dados pessoais. "
    "A anotação é uma sugestão de organização e não representa uma publicação oficial."
)
LONG = (COMMENT + " ") * 3
# Unique natural samples so duplicate detection does not reject fixture choices.
NATURAL = (
    "Eu posso desenvolver uma ideia com simplicidade. Primeiro organizo a pergunta "
    "com minhas palavras. Depois registro o que desejo lembrar e separo pontos que "
    "ainda precisam de confirmação. Em uma situação fictícia de treinamento, procuro "
    "usar frases diretas e claras sem atribuir estas observações a uma publicação. "
    "Esta amostra só existe para o teste de funcionamento."
)
SHORT = (
    "Organizo minha anotação com clareza. Faço perguntas, revejo as ideias e mantenho "
    "apenas o necessário. Esta frase fictícia permite testar o recurso sem consultar "
    "qualquer publicação ou apresentar material como oficial."
)
# The current test fixture is not an actual meeting or publication. It is placed
# only in isolated ephemeral localStorage and is never delivered in application code.
def week_key(day: dt.date) -> str:
    y, w, _ = day.isocalendar()
    return f"{y}-{w:02}"

TODAY = dt.datetime.now(dt.timezone(dt.timedelta(hours=-3))).date()
THIS = week_key(TODAY)
NEXT = week_key(TODAY + dt.timedelta(days=7))
OLD = week_key(TODAY - dt.timedelta(days=7))
NOW = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")

def week_fixture(key: str, label: str) -> dict:
    return {
        "chave": key, "periodo": label, "leitura": "Gênesis 1",
        "meioSemana": [
            {"id": "tesouros-discurso", "numero": 1,
             "secao": "Tesouros da Palavra de Deus",
             "titulo": QUESTION, "comentavel": True,
             "modo": "comentario", "contexto": "Agenda fictícia apenas para testes."}
        ],
        "fimSemana": [{"id": "estudo-sentinela", "titulo": "Estudo fictício",
                      "secao": "Reunião do fim de semana", "comentavel": True,
                      "modo": "comentario", "contexto": "Material fictício",
                      "fonteUrl": "https://wol.jw.org/pt/wol/h/r5/lp-t"}],
        "joiasPerguntas": ["Pergunta fictícia"], "fonteUrl": "https://wol.jw.org/pt/wol/h/r5/lp-t",
        "buscadaEm": NOW, "origem": "manual", "confirmada": True,
    }

def seed_data() -> dict[str, str]:
    fixture = {
        "id": ID, "titulo": "Comentário fictício de teste", "modo": "comentario",
        "criadoEm": NOW, "jaComentei": False, "parteId": "tesouros-discurso",
        "semanaChave": OLD, "resultado": {
            "versoes": {"profunda": COMMENT, "curta": SHORT, "natural": NATURAL},
            "base": {"fontes": [], "textos": [], "pontos": []}, "detalhes": [],
            "avisoFontes": "Material fictício, não consultado.", "modelo": "fixture-only",
            "conferencia": {"estado": "so-material", "rotulo": "Apenas material fornecido",
                            "alertas": []}
        }
    }
    values = {
        "comenta-ai-salvos-v1": [fixture],
        "comenta-ai-ajustes-v1": {"gemini": TEST_KEY, "openrouter": "", "preferido": "gemini"},
        "comenta-ai-semanas-v1": {
            THIS: week_fixture(THIS, "Semana fictícia atual"),
            NEXT: week_fixture(NEXT, "Semana fictícia seguinte"),
        },
        "comenta-ai-semanas-manuais-v2": {
            THIS: week_fixture(THIS, "Semana fictícia atual"),
            NEXT: week_fixture(NEXT, "Semana fictícia seguinte"),
        },
        "comenta-ai-prefs-v1": {"fonteReuniao": 20, "fonteEstudo": 16},
    }
    return {k: json.dumps(v, ensure_ascii=False) for k, v in values.items()}

def fixture_response(request_text: str) -> dict:
    """Synthetic superset of legacy and structured responses; never production API data."""
    try:
        payload = json.loads(request_text)
        if "contents" in payload:
            prompt = "\n".join(p.get("text","") for c in payload["contents"] for p in c.get("parts", []))
        else:
            prompt = "\n".join(str(m.get("content","")) for m in payload.get("messages",[]))
    except (ValueError, TypeError):
        prompt = request_text
    sections = []
    if match := re.search(r"SEÇÕES EXATAS: (\[[^\n]*\])", prompt):
        try:
            titles = json.loads(match.group(1))
            image_mode = "O que vemos na imagem?" in titles
            sections = []
            for i,title in enumerate(titles):
                unsupported = i == (3 if image_mode else 0)
                kind = "documentado" if unsupported else ("observacao" if image_mode and i < 2 else "reflexao")
                sections.append({"title":title,"text":"Afirmação fictícia sem apoio que não deve aparecer." if unsupported else COMMENT,
                                 "evidenceIds":["id-nao-fornecido"],"kind":kind})
            if "Evidência seletiva fictícia" in prompt:
                evid_match=re.search(r"REFERÊNCIAS INFORMADAS[^\n]*?: (\[[^\n]*\])",prompt)
                evidence=json.loads(evid_match.group(1)) if evid_match else []
                if evidence and len(sections)>1:
                    eid=evidence[0]["id"]; excerpt=evidence[0]["excerpt"]
                    sections[0].update(kind="documentado",text="Afirmação fictícia sem apoio que não deve aparecer.",
                                       evidenceIds=[eid],evidenceQuotes=[{"id":eid,"quote":"Trecho que não está no material"}])
                    sections[1].update(kind="documentado",text="Resumo fictício sustentado pela anotação informada.",
                                       evidenceIds=[eid],evidenceQuotes=[{"id":eid,"quote":excerpt}])
        except (ValueError,TypeError):
            pass
    comment_result=COMMENT
    if "Pergunta exclusiva do rascunho de leitura" in prompt:
        # Deliberately echo the entire fictional excerpt as a provider might.
        # The reader must mask it in the returned draft before persistence.
        clip="TRECHO SINTÉTICO TEMPORÁRIO: abc-quatro-cinco-seis."
        comment_result=COMMENT+" "+clip
        if sections:
            sections[-1]["text"]+= " "+clip
    if "imagem" in request_text.lower():
        details = ["Descrição fictícia sem identificar pessoas reais."]
    else:
        details = ["Observação fictícia de teste."]
    relation = {
        "reference": "Referência fornecida pelo usuário", "sourceUrl": "",
        "verified": False, "reason": "Material fictício; sem confirmação documental.",
        "description": "Exemplo fictício de relação temática.",
        "type": "temática", "category": "Relação temática sugerida pela IA",
    }
    return {
        "sections": sections,
        "title": "Resultado fictício de teste", "titulo": "Resultado fictício de teste",
        "answer": COMMENT, "resposta": COMMENT, "response": COMMENT,
        "respostaDireta": SHORT, "aprofundamento": NATURAL, "aplicacao": COMMENT,
        "explanation": NATURAL, "comment": comment_result, "comentario": COMMENT,
        "contexto": COMMENT, "significado": COMMENT, "licoes": [COMMENT],
        "aplicacaoPessoal": COMMENT, "relacoes": [relation],
        "referencias": [], "references": [], "fontes": [], "sources": [],
        "suggestions": ["Sugestão fictícia, não oficial."],
        "sugestoes": ["Sugestão fictícia, não oficial."],
        "limitations": ["Sem consulta ou confirmação de fonte oficial."],
        "limitacoes": ["Sem consulta ou confirmação de fonte oficial."],
        "versoes": {"profunda": LONG, "curta": SHORT, "natural": NATURAL},
        "base": {"fontes": [], "textos": [], "pontos": []},
        "detalhes": details,
        "comentarios": [
            {"rotulo": "Curto", "titulo": "Curto fictício", "texto": SHORT},
            {"rotulo": "Natural", "titulo": "Natural fictício", "texto": NATURAL},
            {"rotulo": "Profundo", "titulo": "Profundo fictício", "texto": LONG},
        ],
        "joias": [{"versiculo": "Gênesis 1:1", "titulo": "Estudo fictício",
                   "comentario": NATURAL, "fonteUrl": ""}],
        "niveis": [
            {"titulo": "Resposta direta", "comentario": SHORT, "base": []},
            {"titulo": "Pesquisa aprofundada", "comentario": NATURAL, "base": []},
            {"titulo": "Aplicação pessoal", "comentario": COMMENT, "base": []},
        ],
        "pontosPositivos": ["Clareza"], "melhorias": ["Organizar as frases."],
        "versaoRevisada": NATURAL,
        "estrutura": [{"titulo": "Introdução", "texto": COMMENT, "duracao": 30}],
        "conexoes": [relation], "connections": [relation],
        "analysis": COMMENT, "visual": "Ilustração de teste",
    }

@dataclass
class MockTraffic:
    origin: str
    mode: str = "ok"
    provider_calls: int = 0
    official_attempts: list[str] = field(default_factory=list)
    other_attempts: list[str] = field(default_factory=list)
    request_methods: list[str] = field(default_factory=list)
    request_bodies: list[str] = field(default_factory=list)

    def __call__(self, route):
        request = route.request
        url = urllib.parse.urlsplit(request.url)
        origin = f"{url.scheme}://{url.netloc}"
        if origin == self.origin or url.scheme in ("data", "blob", "about"):
            route.continue_()
            return
        if url.hostname in ("generativelanguage.googleapis.com", "openrouter.ai"):
            cors = {"access-control-allow-origin": "*",
                    "access-control-allow-methods": "POST, OPTIONS",
                    "access-control-allow-headers": "*",
                    "access-control-max-age": "3600"}
            if request.method == "OPTIONS":
                route.fulfill(status=204, headers=cors)
                return
            self.provider_calls += 1
            self.request_methods.append(request.method)
            self.request_bodies.append(request.post_data or "")
            if self.mode == "network":
                route.abort("internetdisconnected")
                return
            codes = {"bad-key": 401, "rate-limit": 429, "unavailable": 503}
            if self.mode in codes:
                route.fulfill(status=codes[self.mode], headers=cors, json={"error": {"message": "Fictional simulated error"}})
                return
            text = json.dumps(fixture_response(request.post_data or ""), ensure_ascii=False)
            if self.mode == "bad-json":
                text = "resposta que não é JSON"
            elif self.mode == "empty":
                text = ""
            if url.hostname.startswith("generativelanguage"):
                response = {"candidates": [{"content": {"parts": [{"text": text}]}}]}
            else:
                response = {"choices": [{"message": {"content": text}}]}
            route.fulfill(status=200, headers=cors, json=response)
            return
        if url.hostname in ("jw.org", "www.jw.org", "wol.jw.org"):
            # Never fetch or serve copied official text. Tests assert that 1.3+ does
            # not even attempt these HTTP requests (links are manually navigated).
            self.official_attempts.append(f"{request.method} {url.hostname}{url.path}")
        else:
            self.other_attempts.append(f"{request.method} {url.hostname or '<unknown>'}")
        route.abort("blockedbyclient")

def initialize(page: Page, seed=True, data_override=None):
    if seed:
        data = seed_data()
        if data_override:
            data.update(data_override)
        page.add_init_script(script=f"""(() => {{
          const data = {json.dumps(data, ensure_ascii=False)};
          if (!localStorage.getItem('browser-test-seeded')) {{
            for (const [key, value] of Object.entries(data)) localStorage.setItem(key, value);
            localStorage.setItem('browser-test-seeded', 'yes');
          }}
        }})()""")

def start_server(args):
    if args.url:
        return args.url.rstrip("/"), None
    if not (APP / "node_modules" / ".bin" / "vite").exists():
        raise RuntimeError("Instale as dependências do projeto antes de executar.")
    cmd = [str(APP / "node_modules" / ".bin" / "vite"), "preview", "--host", "127.0.0.1",
           "--port", str(args.port), "--strictPort"]
    if args.dev:
        cmd[1] = "--host"
        cmd = [str(APP / "node_modules" / ".bin" / "vite"), "--host", "127.0.0.1",
               "--port", str(args.port), "--strictPort"]
    proc = subprocess.Popen(cmd, cwd=APP, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    url = f"http://127.0.0.1:{args.port}"
    for _ in range(80):
        if proc.poll() is not None:
            raise RuntimeError("Vite não iniciou; verifique a porta e o build.")
        try:
            urllib.request.urlopen(url, timeout=.2).close()
            return url, proc
        except Exception:
            time.sleep(.2)
    proc.terminate()
    raise RuntimeError("Vite não respondeu.")

def btn(page: Page, pattern: str):
    return page.get_by_role("button", name=re.compile(pattern, re.I)).first

def nav(page: Page, pattern: str):
    target = page.locator("nav").get_by_role("button", name=re.compile(pattern, re.I)).first
    if target.count() == 0:
        target = btn(page, pattern)
    target.click(timeout=5_000)
    page.wait_for_timeout(150)

def visible(page: Page, regex: str):
    expect(page.get_by_text(re.compile(regex, re.I)).filter(visible=True).first).to_be_visible(timeout=8_000)

def no_overflow(page: Page, label: str):
    data = page.evaluate("""() => ({w: innerWidth, root: document.documentElement.scrollWidth,
      body: document.body.scrollWidth})""")
    assert max(data["root"], data["body"]) <= data["w"] + 2, (label, data)
    # Verify that navigation remains within screen and above the visible bottom.
    navs = page.locator("nav")
    if navs.count():
        n = navs.last
        rect = n.bounding_box()
        if rect:
            assert rect["x"] >= -2 and rect["x"] + rect["width"] <= data["w"] + 2, (label, rect)
            assert rect["y"] < page.viewport_size["height"], (label, rect)

def click_optional(page: Page, regex: str):
    target = btn(page, regex)
    if target.count() and target.is_visible():
        target.click(timeout=3_000)
        return True
    return False

def open_library(page: Page, version: str):
    nav(page, r"^Salvos$" if version == "baseline" else r"^Biblioteca$")
    visible(page, r"(Comentários salvos|Minha Biblioteca|Biblioteca)")
    # redesigned hub may provide a route to legacy saved comments.
    if not page.get_by_text("Comentário fictício de teste", exact=True).count():
        click_optional(page, r"Comentários salvos|Ver comentários")
    expect(page.get_by_text("Comentário fictício de teste", exact=True).first).to_be_visible(timeout=8_000)

def go_to_generator(page: Page, version: str):
    if version == "baseline":
        nav(page, r"^Gerar$")
    else:
        nav(page, r"^Início$")
        if not click_optional(page, r"Criar comentário|Gerar comentário"):
            nav(page, r"^Pesquisar$")
            assert click_optional(page, r"Criar comentário|Gerar comentário"), "Gerador ausente"
    expect(page.locator("textarea").first).to_be_visible(timeout=8_000)

def fill_comment(page: Page):
    page.locator("textarea").first.fill(QUESTION + "\n" + NOTE)
    submit = btn(page, r"^Gerar comentário(?: profundo)?$")
    expect(submit).to_be_enabled(timeout=5_000)
    submit.click()
    return submit

def result_visible(page: Page):
    visible(page, r"comentário fictício usado somente em testes|Resultado fictício de teste|Organizo minha anotação")

def simulate_offline(context):
    # Route interception can still fulfill external requests despite emulateOffline;
    # provider mode aborts every such request. The already-loaded app remains open.
    context.set_offline(True)

def smoke_viewport(browser, url: str, viewport: dict, scheme: str, version: str, artifacts:pathlib.Path|None):
    ctx = browser.new_context(viewport=viewport, is_mobile=viewport["width"] < 600,
                              has_touch=True, color_scheme=scheme, locale="pt-BR",
                              timezone_id="America/Sao_Paulo")
    mock = MockTraffic(url)
    ctx.route("**/*", mock)
    page = ctx.new_page()
    initialize(page)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    try:
        page.goto(url, wait_until="networkidle")
        expect(page.locator("main")).to_be_visible()
        visible(page, r"Comenta Aí")
        no_overflow(page, "home")
        if artifacts:
            page.screenshot(path=str(artifacts / f"home-{viewport['width']}x{viewport['height']}-{scheme}.png"), full_page=True)
        if version == "integrated":
            for name in ("Início", "Preparar", "Pesquisar", "Biblioteca", "Perfil"):
                nav(page, f"^{name}$")
                no_overflow(page, name)
                if artifacts:
                    page.screenshot(path=str(artifacts / f"{name.lower()}-{viewport['width']}-{scheme}.png"), full_page=True)
            page.emulate_media(color_scheme="dark" if scheme == "light" else "light")
            nav(page, "^Início$")
            no_overflow(page, "system theme changed")
        else:
            for name in ("Semana", "Gerar", "Joias", "Foto", "Salvos"):
                nav(page, f"^{name}$")
                no_overflow(page, name)
        # Offline personal library does not need the model or publication site.
        calls_before = mock.provider_calls
        simulate_offline(ctx)
        open_library(page, version)
        no_overflow(page, "offline library")
        if click_optional(page, r"Modo reunião"):
            no_overflow(page, "meeting mode")
            visible(page, r"Modo reunião")
            if click_optional(page, r"Marcar já comentei|^Utilizado$|Marcar como utilizado"):
                visible(page, r"Já comentei|Utilizado")
        assert mock.provider_calls == calls_before, "Biblioteca offline requisitou IA"
        assert not errors, errors
        if version == "integrated":
            assert not mock.official_attempts, f"Extração automática de página oficial: {mock.official_attempts}"
        return len(mock.official_attempts)
    finally:
        ctx.close()

def generation_case(browser, url: str, version: str, mode: str):
    ctx = browser.new_context(viewport={"width": 412, "height": 915}, is_mobile=True,
                              has_touch=True, locale="pt-BR", timezone_id="America/Sao_Paulo")
    mock = MockTraffic(url, mode)
    ctx.route("**/*", mock)
    page = ctx.new_page()
    initialize(page)
    errors=[]
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    try:
        page.goto(url, wait_until="networkidle")
        go_to_generator(page, version)
        fill_comment(page)
        if mode == "ok":
            result_visible(page)
            assert mock.provider_calls > 0, "Geração não chamou o provedor simulado"
            if click_optional(page, r"^Salvar$|Salvar comentário"):
                visible(page, r"Salvo|salvo neste aparelho|guardado")
                page.reload(wait_until="networkidle")
                raw = page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-salvos-v1') || '[]')")
                assert len(raw) >= 2, "Resultado não persistido após reload"
            else:
                raise AssertionError("Botão de salvar não localizado")
        else:
            # All error cases should terminate the progress state and present an
            # intelligible message. Provider retries are allowed but must be bounded.
            visible(page, r"Não consegui|chave|limite|conexão|indisponível|respondeu|resposta|formato|erro|tente")
            expect(btn(page, r"^Gerar comentário(?: profundo)?$")).to_be_enabled(timeout=45_000)
            assert mock.provider_calls > 0, "O teste não exercitou o provedor"
            assert mock.provider_calls <= 10, "Retentativas sem limite"
        assert not errors, errors
        if version == "integrated":
            assert not mock.official_attempts, f"Extração automática de página oficial: {mock.official_attempts}"
        return mock.provider_calls
    finally:
        ctx.close()

def field(page: Page, label: str):
    return page.get_by_label(re.compile(label, re.I)).first

def meeting_registration_case(browser, url: str, failure=False):
    """Stage 1: manually register agenda, reload offline and switch the week."""
    ctx = browser.new_context(viewport={"width":320,"height":640}, locale="pt-BR",
                              timezone_id="America/Sao_Paulo")
    mock=MockTraffic(url)
    ctx.route("**/*",mock)
    page=ctx.new_page()
    initialize(page, seed=False)
    # Exercise manual registration on an unseeded future week, independent of
    # any bundled official metadata.
    fixed = dt.datetime(2027, 2, 10, 15, tzinfo=dt.timezone.utc)
    page.clock.set_fixed_time(fixed)
    test_week = week_key(fixed.date())
    next_week = week_key(fixed.date() + dt.timedelta(days=7))
    errs=[]
    page.on("pageerror",lambda exc:errs.append(str(exc)))
    try:
        page.goto(url,wait_until="networkidle")
        nav(page,r"^Preparar$|^Semana$")
        if not page.get_by_label("Link oficial da semana").count():
            assert click_optional(page,r"Cadastrar.*programação|Editar programação|Selecionar reunião|Confirmar programação"),"Editor da programação não acessível"
        expect(field(page,r"Data\(s\) da reunião")).to_be_visible()
        field(page,r"Data\(s\) da reunião").fill("Agenda fictícia: terça 19h")
        field(page,r"Leitura bíblica da semana").fill("Gênesis 1")
        field(page,r"Anotações pessoais da semana").fill(NOTE)
        field(page,r"Título da parte ou cântico").fill(QUESTION)
        field(page,r"Pergunta ou suas anotações").fill(NOTE)
        btn(page,r"^Adicionar parte$").click()
        field(page,r"Conferi a programação na fonte oficial").check()
        if failure:
            page.evaluate("""() => {
              const real = Storage.prototype.setItem;
              Storage.prototype.setItem = function(key, value) {
                if (key === 'comenta-ai-semanas-manuais-v2')
                  throw new DOMException('quota simulada', 'QuotaExceededError');
                return real.call(this, key, value);
              };
            }""")
            btn(page,r"^Salvar programação$").click()
            visible(page,r"quota simulada|armazenamento|não foi possível salvar")
            data=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-semanas-manuais-v2') || '{}')")
            assert test_week not in data
            assert not errs, errs
            return "falha de escrita informada, sem confirmação falsa"
        btn(page,r"^Salvar programação$").click()
        data=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-semanas-manuais-v2') || '{}')")
        assert data[test_week]["confirmada"] is True
        assert any(x["titulo"]==QUESTION for x in data[test_week]["meioSemana"])
        page.reload(wait_until="networkidle")
        nav(page,r"^Preparar$|^Semana$")
        visible(page,re.escape(QUESTION))
        simulate_offline(ctx)
        if click_optional(page,r"^Próxima semana$"):
            page.wait_for_timeout(200)
            data2=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-semanas-manuais-v2') || '{}')")
            assert data2[test_week]["confirmada"] is True
            assert not data2.get(next_week,{}).get("confirmada"),"Programação da semana anterior marcada como atual"
        assert not mock.official_attempts and not mock.provider_calls
        assert not errs, errs
        return "programação persistida sem rede"
    finally:
        ctx.close()

def backup_corrupt_case(browser,url:str,version:str):
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);initialize(page);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    try:
        page.goto(url,wait_until="networkidle")
        if version=="integrated":
            nav(page,r"^Perfil$")
            # Perfil may surface the same legacy settings directly or through a card.
            if not btn(page,r"Importar backup").count():
                click_optional(page,r"Ajustes|Backup e exportar|Backup")
        else:
            btn(page,r"^Ajustes$").click()
        if not page.locator("input[accept='.json,application/json']").count():
            if version=="integrated":
                nav(page,r"^Biblioteca$")
                click_optional(page,r"Backup|Importar")
        target=page.locator("input[accept='.json,application/json']").last
        expect(target).to_be_attached()
        before=page.evaluate("localStorage.getItem('comenta-ai-salvos-v1')")
        target.set_input_files({"name":"backup-corrompido.json","mimeType":"application/json","buffer":b"{arquivo ficticio invalido"})
        visible(page,r"backup.*inválido|arquivo.*inválido|não é um backup válido|não foi possível importar")
        after=page.evaluate("localStorage.getItem('comenta-ai-salvos-v1')")
        assert json.loads(before)==json.loads(after),"Backup inválido alterou comentários"
        assert not errors,errors
        return "backup inválido rejeitado, dados mantidos"
    finally:ctx.close()

def go_to_image(page: Page, version: str):
    if version=="baseline" or not page.locator("nav").get_by_role("button",name=re.compile("^Pesquisar$",re.I)).count():
        nav(page,r"^Foto$")
    else:
        nav(page,r"^Pesquisar$")
        assert click_optional(page,r"Analisar imagem|Análise de imagens|Foto da página"),"Análise de imagem não acessível"
    expect(page.locator("input[type=file][accept^='image']").first).to_be_attached(timeout=8_000)

def image_validation_case(browser,url:str,version:str):
    ctx=browser.new_context(viewport={"width":320,"height":640},locale="pt-BR")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);initialize(page);errors=[]
    page.on("pageerror",lambda exc:errors.append(str(exc)))
    try:
        page.goto(url,wait_until="networkidle")
        go_to_image(page,version)
        page.locator("input[type=file][accept^='image']").first.set_input_files({"name":"invalida.png","mimeType":"image/png","buffer":b"isso nao e uma imagem"})
        visible(page,r"não consegui abrir|imagem inválida|arquivo não é uma imagem|não foi possível.*imagem|imagem.*inválida")
        assert mock.provider_calls==0
        assert not errors,errors
        return "arquivo inválido não transmitido"
    finally:ctx.close()

def open_style(page: Page):
    if page.locator("nav").get_by_role("button",name=re.compile(r"^Perfil$",re.I)).count():
        nav(page,r"^Perfil$")
    else:
        btn(page,r"^Ajustes$").click()
    assert click_optional(page,r"^Meu Estilo de Comentário$|Estilo de comentário"),"Meu Estilo não acessível"
    visible(page,r"Meu Estilo de Comentário")

def style_case(browser,url:str):
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);initialize(page);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    try:
        page.goto(url,wait_until="networkidle")
        open_style(page)
        field(page,r"Tipo de comentário").select_option(label="Curto e objetivo")
        field(page,r"Duração").select_option(label="20")
        field(page,r"Linguagem simples").check()
        prefs=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-style-v2'))")
        assert prefs["style"]=="Curto e objetivo" and prefs["seconds"]==20 and "Linguagem simples" in prefs["preferences"],prefs
        field(page,r"Pergunta / parágrafo").fill(QUESTION)
        field(page,r"Anotações ou trecho selecionado").fill(NOTE)
        btn(page,r"^Gerar comentário$").click()
        visible(page,r"Comentário / resultado falado")
        visible(page,r"Base da pesquisa")
        visible(page,r"Nível 1 — Resposta direta")
        visible(page,r"Nível 2 — Pesquisa aprofundada")
        visible(page,r"Nível 3 — Aplicação pessoal")
        visible(page,r"Não foi possível confirmar essa informação")
        assert not page.get_by_text("Afirmação fictícia sem apoio que não deve aparecer.",exact=True).count()
        btn(page,r"^Gostei$").click()
        prefs=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-style-v2'))")
        assert prefs["feedback"][-1]["action"]=="Gostei"
        field(page,r"O que deseja ajustar\?").fill("Prefiro frases curtas.")
        btn(page,r"^Ajustar$").click()
        expect(btn(page,r"^Ajustar$")).to_be_enabled(timeout=20_000)
        prefs=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-style-v2'))")
        assert prefs["feedback"][-1]["action"]=="Ajustar"
        assert prefs["feedback"][-1]["note"]=="Prefiro frases curtas."
        assert mock.provider_calls==2,mock.provider_calls
        page.reload(wait_until="networkidle")
        open_style(page)
        expect(field(page,r"Tipo de comentário")).to_have_value("Curto e objetivo")
        expect(field(page,r"Duração")).to_have_value("20")
        expect(field(page,r"Linguagem simples")).to_be_checked()
        visible(page,r"2 avaliações guardadas")
        assert not errors,errors
        assert not mock.official_attempts
        return "prefs e feedback persistem, afirmação sem evidência rejeitada"
    finally:ctx.close()

def open_gems(page: Page):
    if page.locator("nav").get_by_role("button",name=re.compile(r"^Pesquisar$",re.I)).count():
        nav(page,r"^Pesquisar$")
    else:
        nav(page,r"^Joias$")
    assert click_optional(page,r"Explorador de Joias Espirituais|Explorador bíblico"),"Explorador ausente"
    visible(page,r"Explorador de Joias Espirituais")

def gems_case(browser,url:str):
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);initialize(page);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    try:
        page.goto(url,wait_until="networkidle")
        open_gems(page)
        field(page,r"Livro bíblico").select_option(label="João")
        field(page,r"Capítulo").fill("3")
        field(page,r"Versículo ou intervalo").fill("16")
        expect(field(page,r"Referência manual")).to_have_value("João 3:16")
        link=page.get_by_role("link",name=re.compile("Consultar referência na Biblioteca On-line"))
        expect(link).to_have_attribute("href",re.compile(r"^https://wol\.jw\.org/pt/"))
        field(page,r"Anotações e trechos selecionados").fill(NOTE)
        page.get_by_text(re.compile(r"Referências e base de pesquisa")).first.click()
        field(page,r"Título da fonte").fill("Título fictício")
        field(page,r"Link oficial \(jw.org / wol.jw.org\)").fill("https://jw.org.example.invalid/")
        btn(page,r"^Adicionar referência$").click()
        visible(page,r"Título e link oficial HTTPS são necessários")
        field(page,r"Link oficial \(jw.org / wol.jw.org\)").fill("https://wol.jw.org/pt/")
        field(page,r"Referência bíblica ou bibliográfica").fill("João 3:16")
        field(page,r"Trecho curto selecionado ou nota pessoal").fill(NOTE)
        # Intentionally do NOT mark confirmation; link provided, not examined.
        btn(page,r"^Adicionar referência$").click()
        btn(page,r"^Explorar referência$").click()
        visible(page,r"Base da pesquisa")
        for title in ["Contexto bíblico","Significado do texto","Lições espirituais",
                      "Aplicação pessoal","Relações bíblicas","Sugestão de comentário"]:
            visible(page,re.escape(title))
        visible(page,r"não conferida")
        visible(page,r"Não foi possível confirmar essa informação")
        assert not page.get_by_text("Afirmação fictícia sem apoio que não deve aparecer.",exact=True).count()
        btn(page,r"^Salvar na biblioteca$").click()
        page.wait_for_timeout(300)
        raw=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-salvos-v1') || '[]')")
        assert any(x.get("categoria")=="Joias espirituais" for x in raw),raw
        assert mock.provider_calls==1 and not mock.official_attempts
        assert not errors,errors
        return "referência selecionada, fonte rejeitada, seis partes, joia salva"
    finally:ctx.close()

def library_case(browser,url:str):
    ctx=browser.new_context(viewport={"width":320,"height":640},locale="pt-BR",accept_downloads=True)
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);initialize(page);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    title="Anotação única fictícia"
    try:
        page.add_init_script("""Object.defineProperty(navigator,'canShare',{value:()=>false,configurable:true})""")
        page.goto(url,wait_until="networkidle")
        nav(page,r"^Biblioteca$|^Salvos$")
        btn(page,r"^Nova anotação$").click()
        field(page,r"^Título$").fill(title)
        field(page,r"^Texto pessoal$").fill(NOTE)
        field(page,r"Referência bíblica").fill("João 3:16")
        field(page,r"Etiquetas").fill("teste, pessoal")
        btn(page,r"^Salvar registro$").click()
        visible(page,re.escape(title))
        card=page.locator("section").filter(has=page.get_by_role("heading",name=title,exact=True)).first
        card.get_by_role("button",name=re.compile("Favoritar")).click()
        field(page,r"Pesquisar comentários e etiquetas").fill("pessoal")
        field(page,r"^Categoria").select_option(label="Anotações pessoais")
        field(page,r"Livro bíblico").select_option(label="João")
        field(page,r"Somente favoritos").check()
        expect(page.get_by_role("heading",name=title,exact=True)).to_be_visible()
        assert not page.get_by_text("Comentário fictício de teste",exact=True).count()
        card.get_by_role("button",name="Editar",exact=True).click()
        field(page,r"Texto pessoal").fill(NOTE+" Editada.")
        btn(page,r"^Salvar registro$").click()
        visible(page,r"Editada")
        simulate_offline(ctx)
        with page.expect_download() as d:
            btn(page,r"^Exportar biblioteca$").click()
        raw=pathlib.Path(d.value.path()).read_bytes()
        backup=json.loads(raw)
        assert TEST_KEY.encode() not in raw,"Backup vazou chave"
        assert any(x["titulo"]==title for x in backup["salvos"])
        # Cancellation protects data.
        page.once("dialog",lambda d:d.dismiss())
        card.get_by_role("button",name="Excluir",exact=True).click()
        expect(page.get_by_role("heading",name=title,exact=True)).to_be_visible()
        page.once("dialog",lambda d:d.accept())
        card.get_by_role("button",name="Excluir",exact=True).click()
        expect(page.get_by_role("heading",name=title,exact=True)).to_have_count(0)
        page.once("dialog",lambda d:d.accept())
        page.locator("input[type=file][accept='.json,application/json']").last.set_input_files(
            {"name":"biblioteca-teste.json","mimeType":"application/json","buffer":raw})
        visible(page,re.escape(title))
        restored=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-salvos-v1') || '[]')")
        record=next(x for x in restored if x["titulo"]==title)
        assert record["favorito"] and "pessoal" in record["etiquetas"] and "Editada" in record["resultado"]["versoes"]["profunda"]
        assert not mock.provider_calls and not mock.official_attempts
        assert not errors,errors
        return "CRUD, etiqueta, favorito, filtros, backup e restauração offline"
    finally:ctx.close()

def meeting_mode_case(browser,url:str):
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000)
    old=json.loads(seed_data()["comenta-ai-salvos-v1"])[0]
    first={**old,"id":"current-1","titulo":"Preparado desta semana A","semanaChave":THIS}
    second={**old,"id":"current-2","titulo":"Preparado desta semana B","semanaChave":THIS,"criadoEm":"2090-01-01T00:00:00Z"}
    initialize(page,data_override={"comenta-ai-salvos-v1":json.dumps([old,first,second])})
    errors=[];page.on("pageerror",lambda error:errors.append(str(error)))
    try:
        page.goto(url,wait_until="networkidle")
        nav(page,r"^Biblioteca$|^Salvos$")
        simulate_offline(ctx)
        btn(page,r"Modo reunião").click()
        visible(page,r"Modo Reunião")
        expect(page.get_by_role("heading",name=first["titulo"],exact=True)).to_be_visible()
        assert not page.get_by_text(old["titulo"],exact=True).count()
        field(page,r"Estado do comentário").select_option(label="Utilizado")
        visible(page,r"1 de 2 utilizados")
        btn(page,r"^Próximo$").click()
        expect(page.get_by_role("heading",name=second["titulo"],exact=True)).to_be_visible()
        field(page,r"Estado do comentário").select_option(label="Não utilizado")
        btn(page,r"^A\+$").click()
        visible(page,r"22px")
        nav(page,r"^Biblioteca$|^Salvos$")
        btn(page,r"Modo reunião").click()
        expect(page.get_by_role("heading",name=second["titulo"],exact=True)).to_be_visible()
        expect(field(page,r"Estado do comentário")).to_have_value("Não utilizado")
        field(page,r"Incluir arquivo antigo").check()
        visible(page,r"1 de 3 utilizados")
        assert not mock.official_attempts and not mock.provider_calls
        assert not errors,errors
        return "isolamento semanal, estados explícitos, posição e fonte persistem offline"
    finally:ctx.close()

def open_assistant(page: Page):
    if page.locator("nav").get_by_role("button",name=re.compile(r"^Pesquisar$",re.I)).count():
        nav(page,r"^Pesquisar$")
    else:
        nav(page,r"^Joias$")
    assert click_optional(page,r"Assistente de Estudo"),"Assistente não acessível"
    visible(page,r"Assistente de Estudo")

def assistant_case(browser,url:str):
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);initialize(page);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    try:
        page.goto(url,wait_until="networkidle")
        open_assistant(page)
        q1="Pergunta unívoca fictícia alfa"
        q2="Pergunta fictícia beta"
        q3="Pergunta fictícia gama"
        def ask(q):
            field(page,r"Sua pergunta").fill(q)
            field(page,r"Seu material ou anotações").fill(NOTE)
            btn(page,r"^Enviar pergunta$").click()
            expect(field(page,r"Sua pergunta")).to_have_value("",timeout=12_000)
        ask(q1)
        visible(page,r"Base da pesquisa")
        visible(page,r"Não foi possível confirmar essa informação")
        ask(q2)
        assert q1 not in mock.request_bodies[-1],"Histórico foi enviado sem consentimento"
        field(page,r"Enviar as últimas mensagens desta conversa como contexto").check()
        ask(q3)
        assert q1 in mock.request_bodies[-1] and q2 in mock.request_bodies[-1],"Contexto autorizado não foi enviado"
        data=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-conversas-v2'))")
        assert len(data)==1 and len(data[0]["turns"])==3
        btn(page,r"^Nova conversa$").click()
        ask("Conversa independente de teste")
        data=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-conversas-v2'))")
        assert len(data)==2 and len(data[0]["turns"])==1
        page.reload(wait_until="networkidle")
        open_assistant(page)
        simulate_offline(ctx)
        field(page,r"Pesquisar conversas").fill("unívoca")
        btn(page,re.escape(q1)).click()
        visible(page,re.escape(q3))
        page.once("dialog",lambda d:d.dismiss())
        btn(page,r"^Excluir$").click()
        visible(page,re.escape(q3))
        page.once("dialog",lambda d:d.accept())
        btn(page,r"^Excluir$").click()
        data=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-conversas-v2'))")
        assert len(data)==1 and data[0]["title"]=="Conversa independente de teste"
        assert not mock.official_attempts and mock.provider_calls==4
        assert not errors,errors
        return "conversa, contexto opcional, busca/revisão/exclusão offline"
    finally:ctx.close()

def speech_lab_case(browser,url:str):
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);initialize(page);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    try:
        page.goto(url,wait_until="networkidle")
        nav(page,r"^Biblioteca$|^Salvos$")
        btn(page,r"Laboratório de Discursos").click()
        field(page,r"Ferramenta").select_option(label="Organizador de apresentações")
        field(page,r"^Tema$").fill("Roteiro fictício de teste")
        field(page,r"^Objetivo$").fill("Treinar organização")
        field(page,r"Duração disponível").fill("7")
        field(page,r"Observações pessoais").fill(NOTE)
        field(page,r"Material fornecido").fill(NOTE)
        btn(page,r"^Organizar apresentação$").click()
        visible(page,r"Base da pesquisa")
        for title in ["Introdução","Raciocínio e tópicos","Conclusão","Estimativa de duração","Orientações e limitações"]:
            visible(page,re.escape(title))
        expect(field(page,r"Estrutura / roteiro pessoal")).not_to_have_value("")
        draft=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-discurso-draft-v2'))")
        assert draft["duration"]=="7" and draft["outline"]
        btn(page,r"^Iniciar treino$").click()
        page.wait_for_timeout(1150)
        visible(page,r"Tempo de treino 0:01")
        btn(page,r"^Pausar treino$").click()
        btn(page,r"^Zerar$").click()
        visible(page,r"Tempo de treino 0:00")
        btn(page,r"^Salvar roteiro na biblioteca$").click()
        page.wait_for_timeout(150)
        raw=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-salvos-v1'))")
        assert any(x.get("categoria")=="Apresentações" and x["titulo"]==draft["title"] for x in raw)
        page.reload(wait_until="networkidle")
        nav(page,r"^Biblioteca$|^Salvos$")
        btn(page,r"Laboratório de Discursos").click()
        expect(field(page,r"^Tema$")).to_have_value(draft["title"])
        expect(field(page,r"Estrutura / roteiro pessoal")).to_have_value(draft["outline"])
        assert mock.provider_calls==1 and not mock.official_attempts
        assert not errors,errors
        return "roteiro, 5 tópicos, temporizador, autosave e biblioteca"
    finally:ctx.close()

def open_voice(page:Page):
    nav(page,r"^Biblioteca$|^Salvos$")
    btn(page,r"Treinar voz|Treinar Meu Comentário").click()
    visible(page,r"Treinar Meu Comentário")

def voice_case(browser,url:str,denied=False):
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);initialize(page);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    if denied:
        page.add_init_script("""Object.defineProperty(navigator,'mediaDevices',{value:{
            getUserMedia:async()=>{throw new DOMException('permission denied in test','NotAllowedError')}
          },configurable:true})""")
    else:
        # Real browser MediaRecorder, synthetic WebAudio input (not the user's
        # microphone or an external audio file). This verifies recording,
        # pausing, blob bytes, playback/consent wiring and cleanup in Chromium.
        page.add_init_script("""(() => {
            const active=[];
            Object.defineProperty(navigator,'mediaDevices',{value:{
              getUserMedia:async()=>{
                const ctx=new AudioContext();
                await ctx.resume();
                const osc=ctx.createOscillator();
                const gain=ctx.createGain();gain.gain.value=0.01;
                const destination=ctx.createMediaStreamDestination();
                osc.connect(gain);gain.connect(destination);osc.start();
                active.push({ctx,osc,stream:destination.stream});
                window.__fixtureAudio=active;
                return destination.stream;
              }
            },configurable:true});
        })()""")
    try:
        page.goto(url,wait_until="networkidle")
        open_voice(page)
        field(page,r"Escolha um comentário salvo").select_option(value=ID)
        btn(page,r"^Iniciar gravação$").click()
        if denied:
            visible(page,r"Sem permissão de microfone")
            assert mock.provider_calls==0 and not errors
            return "permissão simulada negada, aviso correto"
        visible(page,r"Gravando")
        page.wait_for_timeout(900)
        btn(page,r"^Pausar$").click()
        visible(page,r"Pausado")
        page.wait_for_timeout(300)
        btn(page,r"^Continuar$").click()
        page.wait_for_timeout(900)
        btn(page,r"^Finalizar$").click()
        visible(page,r"Duração: [0-9.]+ s")
        # MediaRecorder produced bytes but explicit consent gates external transfer.
        expect(btn(page,r"Transcrever gravação")).to_be_disabled()
        assert mock.provider_calls==0
        btn(page,r"^Reproduzir$").click()
        expect(btn(page,r"^Reproduzir$")).to_be_enabled(timeout=10_000)
        field(page,r"Autorizo enviar esta gravação").check()
        btn(page,r"Transcrever gravação").click()
        expect(field(page,r"Transcrição \(revise antes de analisar\)")).not_to_have_value("",timeout=12_000)
        assert mock.provider_calls==1
        payload=json.loads(mock.request_bodies[-1])
        audio=[p["inlineData"] for c in payload["contents"] for p in c["parts"] if "inlineData" in p]
        assert audio and audio[0]["mimeType"].startswith("audio/") and len(audio[0]["data"])>20
        field(page,r"Transcrição \(revise antes de analisar\)").fill(NOTE)
        btn(page,r"^Analisar comentário$").click()
        for title in ["Pontos positivos","O que pode melhorar","Sugestão de versão revisada","Tempo estimado de apresentação"]:
            visible(page,re.escape(title))
        assert mock.provider_calls==2
        analysis_payload=json.loads(mock.request_bodies[-1])
        assert not any("inlineData" in p for c in analysis_payload["contents"] for p in c["parts"]),"Análise enviou áudio desnecessariamente"
        btn(page,r"^Apagar gravação$").click()
        visible(page,r"Nenhuma gravação ativa")
        assert not btn(page,r"Transcrever gravação").count()
        assert page.evaluate("window.__fixtureAudio.every(a=>a.stream.getTracks().every(t=>t.readyState==='ended'))")
        assert not mock.official_attempts and not errors,errors
        return "gravação web, pausa, reprodução, áudio só após consentimento, análise textual e descarte"
    finally:ctx.close()

def connections_case(browser,url:str):
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);initialize(page);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    try:
        page.goto(url,wait_until="networkidle")
        if page.locator("nav").get_by_role("button",name=re.compile(r"^Pesquisar$",re.I)).count():
            nav(page,r"^Pesquisar$")
        else:nav(page,r"^Joias$")
        btn(page,r"Conexões Bíblicas").click()
        field(page,r"Referência manual").fill("João 3:16")
        btn(page,r"Definir texto principal").click()
        visible(page,r"Mapa de referências")
        field(page,r"Referência relacionada").fill("João 3:17")
        field(page,r"^Assunto$").fill("Assunto fictício A")
        field(page,r"Justificativa da relação").fill("Nota de teste fornecida pelo usuário.")
        field(page,r"^Link oficial").fill("https://wol.jw.org/pt/")
        field(page,r"Tipo da relação").select_option(label="Referência cruzada oficial (confirmada por você)")
        btn(page,r"Adicionar conexão").click()
        visible(page,r"Confirme a relação na fonte original")
        field(page,r"Confirmei pessoalmente").check()
        btn(page,r"Adicionar conexão").click()
        graph=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-conexoes-v2'))")
        assert graph["root"]=="João 3:16" and len(graph["nodes"])==1
        first=graph["nodes"][0]
        assert first["kind"]=="Referência cruzada oficial (confirmada por você)" and first["parent"]=="root"
        field(page,r"Referência relacionada").fill("João 3:18")
        field(page,r"^Assunto$").fill("Assunto fictício B")
        field(page,r"Justificativa da relação").fill("Nota temática de teste.")
        field(page,r"^Link oficial").fill("https://wol.jw.org/pt/")
        field(page,r"Tipo da relação").select_option(label="Relação temática sugerida pela IA")
        btn(page,r"Adicionar conexão").click()
        graph=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-conexoes-v2'))")
        assert len(graph["nodes"])==2 and graph["nodes"][1]["parent"]==first["id"]
        btn(page,r"^Reduzir$").click();btn(page,r"^Ampliar$").click();btn(page,r"^100%$").click()
        assert page.locator("svg line").count()>=2
        handle=page.get_by_role("button",name=re.compile(r"Arrastar")).first
        handle.scroll_into_view_if_needed()
        rect=handle.bounding_box()
        page.mouse.move(rect["x"]+10,rect["y"]+5)
        page.mouse.down();page.mouse.move(rect["x"]+40,rect["y"]+25,steps=5);page.mouse.up()
        graph=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-conexoes-v2'))")
        assert graph["nodes"][0]["x"]!=first["x"] or graph["nodes"][0]["y"]!=first["y"],"Drag não alterou posição"
        # Evidence-gated AI suggestions don't create or confer unverified official edges.
        page.get_by_text(re.compile(r"Referências e base de pesquisa")).first.click()
        field(page,r"Título da fonte").fill("Fonte fictícia informada")
        field(page,r"Link oficial \(jw.org / wol.jw.org\)").fill("https://wol.jw.org/pt/")
        field(page,r"Trecho curto selecionado ou nota pessoal").fill(NOTE)
        btn(page,r"Adicionar referência").click()
        btn(page,r"Sugerir conexões").click()
        visible(page,r"Relações temáticas sugeridas")
        visible(page,r"Conexões documentadas")
        visible(page,r"Não foi possível confirmar")
        assert mock.provider_calls==1
        assert not mock.official_attempts
        page.reload(wait_until="networkidle")
        if page.locator("nav").get_by_role("button",name=re.compile(r"^Pesquisar$",re.I)).count():nav(page,r"^Pesquisar$")
        else:nav(page,r"^Joias$")
        btn(page,r"Conexões Bíblicas").click()
        visible(page,r"Mapa de referências")
        saved=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-conexoes-v2'))")
        assert saved==graph
        no_overflow(page,"map")
        assert not errors,errors
        return "classificação, confirmação, expansão, conexões SVG, zoom, arraste e persistência"
    finally:ctx.close()

def synthetic_png() -> bytes:
    def chunk(kind, data):
        return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data)&0xffffffff)
    rows=b"".join(b"\x00"+b"".join(bytes([80+10*x,30+10*y,120]) for x in range(8)) for y in range(8))
    return b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",8,8,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(rows))+chunk(b"IEND",b"")

def image_analysis_case(browser,url:str):
    ctx=browser.new_context(viewport={"width":320,"height":640},locale="pt-BR")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);initialize(page);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    try:
        page.goto(url,wait_until="networkidle")
        go_to_image(page,"integrated")
        target=page.locator("input[type=file][accept^='image']").first
        target.set_input_files({"name":"imagem-sintetica.png","mimeType":"image/png","buffer":synthetic_png()})
        expect(page.get_by_role("img",name=re.compile(r"Imagem escolhida"))).to_be_visible()
        assert page.locator("input[type=file][capture='environment']").count()==1
        field(page,r"Referência bíblica").fill("João 3:16")
        field(page,r"Pergunta do parágrafo").fill(QUESTION)
        field(page,r"Contexto e anotação pessoal").fill(NOTE)
        expect(btn(page,r"Solicitar análise")).to_be_disabled()
        assert mock.provider_calls==0
        field(page,r"Tenho autorização para utilizar esta imagem").check()
        btn(page,r"Solicitar análise").click()
        visible(page,r"Comentário / resultado falado")
        for title in ["O que vemos na imagem","Qual detalhe merece atenção","Que reflexão pode ser feita",
                      "Qual relação existe com o texto bíblico","Que comentário poderia ser preparado"]:
            visible(page,re.escape(title))
        visible(page,r"Não foi possível confirmar")
        assert not page.get_by_text("Afirmação fictícia sem apoio que não deve aparecer.",exact=True).count()
        assert mock.provider_calls==1
        payload=json.loads(mock.request_bodies[-1])
        images=[p["inlineData"] for c in payload["contents"] for p in c["parts"] if "inlineData" in p]
        assert images and images[0]["mimeType"]=="image/jpeg" and len(images[0]["data"])>100
        btn(page,r"Salvar na biblioteca").click()
        page.wait_for_timeout(150)
        saved=page.evaluate("localStorage.getItem('comenta-ai-salvos-v1')")
        assert images[0]["data"] not in saved,"Imagem persistida na biblioteca"
        btn(page,r"Remover imagem").click()
        expect(page.get_by_role("img",name=re.compile(r"Imagem escolhida"))).to_have_count(0)
        expect(btn(page,r"Solicitar análise")).to_be_disabled()
        assert not field(page,r"Tenho autorização para utilizar esta imagem").is_checked()
        assert not mock.official_attempts and not errors,errors
        return "PNG sintético real, câmera disponível, consentimento, JPEG enviado ao mock, resultados e descarte"
    finally:ctx.close()

def theme_case(browser,url:str):
    ctx=browser.new_context(viewport={"width":320,"height":640},locale="pt-BR",
                              color_scheme="dark",reduced_motion="reduce")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);initialize(page);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    try:
        page.goto(url,wait_until="networkidle")
        html=page.locator("html")
        expect(html).to_have_attribute("data-theme","dark")
        palette=page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--p-bg').trim().toLowerCase()")
        assert palette=="#111218"
        assert page.evaluate("parseFloat(getComputedStyle(document.querySelector('.p-page')).animationDuration)")<=0.001
        nav(page,r"^Perfil$")
        btn(page,r"^Claro$").click()
        expect(html).to_have_attribute("data-theme","light")
        assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--p-bg').trim().toLowerCase()")=="#f8f9fc"
        page.emulate_media(color_scheme="dark")
        expect(html).to_have_attribute("data-theme","light")
        page.reload(wait_until="networkidle")
        expect(html).to_have_attribute("data-theme","light")
        nav(page,r"^Perfil$")
        btn(page,r"^Escuro$").click()
        expect(html).to_have_attribute("data-theme","dark")
        btn(page,r"^Automático$").click()
        page.emulate_media(color_scheme="light")
        expect(html).to_have_attribute("data-theme","light")
        page.emulate_media(color_scheme="dark")
        expect(html).to_have_attribute("data-theme","dark")
        # Browser keyboard-sized viewport, then freeze and resume a draft.
        go_to_generator(page,"integrated")
        page.locator("textarea").first.fill(NOTE)
        page.set_viewport_size({"width":320,"height":400})
        page.locator("textarea").first.focus()
        no_overflow(page,"keyboard-sized viewport")
        cdp=ctx.new_cdp_session(page)
        cdp.send("Page.setWebLifecycleState",{"state":"frozen"})
        time.sleep(.2)
        cdp.send("Page.setWebLifecycleState",{"state":"active"})
        expect(page.locator("textarea").first).to_have_value(NOTE)
        page.set_viewport_size({"width":320,"height":640})
        no_overflow(page,"resumed")
        assert not errors,errors
        assert not mock.official_attempts and mock.provider_calls==0
        return "paleta real, tema persistente/automático, movimento reduzido, viewport de teclado e retomada web"
    finally:ctx.close()

def settings_backup_case(browser,url:str):
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR",accept_downloads=True)
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000)
    prefs={"fonteReuniao":27,"fonteEstudo":18}
    style={"style":"Natural","seconds":20,"wpm":130,"preferences":["Linguagem simples"],"feedback":[]}
    reminders={"ativo":False,"hora":19,"minuto":30,"dias":[2]}
    initialize(page,data_override={"comenta-ai-prefs-v1":json.dumps(prefs),"comenta-ai-style-v2":json.dumps(style),
        "comenta-ai-lembretes-v1":json.dumps(reminders)})
    page.add_init_script("""Object.defineProperty(navigator,'canShare',{value:()=>false,configurable:true})""")
    errors=[];page.on("pageerror",lambda error:errors.append(str(error)))
    def settings():
        nav(page,r"^Perfil$")
        btn(page,r"Configurações de IA e privacidade").click()
        expect(btn(page,r"Exportar backup")).to_be_visible()
    try:
        page.goto(url,wait_until="networkidle")
        page.wait_for_function("localStorage.getItem('comenta-ai-ajustes-v1') === null")
        cofre=page.evaluate("""async () => {
          const db=await new Promise((resolve,reject)=>{
            const req=indexedDB.open('comenta-ai-cofre-web-v1',1);
            req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
          });
          const read=(id)=>new Promise((resolve,reject)=>{
            const req=db.transaction('cofre','readonly').objectStore('cofre').get(id);
            req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
          });
          const key=await read('key'), sealed=await read('sealed');
          const out={extractable:key.extractable,alg:key.algorithm.name,
            encryptedBytes:sealed.dados.byteLength,ivLen:sealed.iv.byteLength,
            containsPlaintext:new TextDecoder().decode(sealed.dados).includes('fixture-only-not-a-real-key')};
          db.close();return out;
        }""")
        assert cofre["extractable"] is False and cofre["alg"]=="AES-GCM" and cofre["ivLen"]==12
        assert cofre["encryptedBytes"]>32 and not cofre["containsPlaintext"]
        settings()
        with page.expect_download() as d:btn(page,r"^Exportar backup$").click()
        raw=pathlib.Path(d.value.path()).read_bytes()
        backup=json.loads(raw)
        assert TEST_KEY.encode() not in raw and "chaves" not in backup
        assert backup["extras"]["comenta-ai-style-v2"]==style
        assert backup["extras"]["comenta-ai-prefs-v1"]==prefs
        # Modify app storage, reopen settings, then import the genuine previously exported file.
        page.evaluate("""() => {
            localStorage.setItem('comenta-ai-style-v2',JSON.stringify({style:'Profundo',seconds:60,wpm:180,preferences:[],feedback:[]}));
            localStorage.setItem('comenta-ai-prefs-v1',JSON.stringify({fonteReuniao:15,fonteEstudo:14}));
            localStorage.setItem('comenta-ai-lembretes-v1',JSON.stringify({ativo:false,hora:7,minuto:0,dias:[1]}));
        }""")
        page.reload(wait_until="networkidle");settings()
        page.once("dialog",lambda d:d.accept())
        page.locator("input[type=file][accept='.json,application/json']").last.set_input_files(
             {"name":"backup-teste.json","mimeType":"application/json","buffer":raw})
        visible(page,r"Backup importado")
        assert page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-style-v2'))")==style
        assert page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-prefs-v1'))")==prefs
        assert page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-lembretes-v1'))")==reminders
        assert page.evaluate("localStorage.getItem('comenta-ai-ajustes-v1')") is None
        assert not mock.provider_calls and not mock.official_attempts
        # Reload must retain usable credentials in the encrypted browser vault.
        page.reload(wait_until="networkidle")
        go_to_generator(page,"integrated")
        fill_comment(page);result_visible(page)
        assert mock.provider_calls==1, "Credencial protegida não lida após recarregar"
        assert page.evaluate("localStorage.getItem('comenta-ai-ajustes-v1')") is None
        assert not errors,errors
        return "backup completo restaurou prefs/lembretes/estilo; chave AES-GCM não exportável, migrada e reutilizável"
    finally:ctx.close()

def malformed_extras_case(browser,url:str):
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);initialize(page)
    try:
        page.goto(url,wait_until="networkidle")
        nav(page,r"^Perfil$")
        btn(page,r"Configurações de IA e privacidade").click()
        before=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-salvos-v1'))")
        page.on("dialog",lambda d:d.accept())
        for key,value in [
            ("comenta-ai-conversas-v2",[{"id":"bad","title":"backup sintético inválido","updated":NOW,
                "turns":[{"question":"pergunta inválida","result":{"title":"erro","comment":"","sections":[None],"references":[],"limitations":[]}}]}]),
            ("comenta-ai-semanas-manuais-v2",{THIS:{**week_fixture(THIS,"Semana inválida"),"meioSemana":[None]}}),
            ("comenta-ai-style-v2",{"style":"Natural","seconds":30,"wpm":120,"preferences":[None],"feedback":[None]}),
            ("comenta-ai-leitor-preparacao-v1",[{"id":"malformed-reader","week":THIS,"url":"https://wol.jw.org/pt/",
                "title":"Rascunho inválido","reference":"","question":"","notes":"Nota de teste","category":"Comentários",
                "style":"Natural","seconds":30,"updatedAt":NOW,"excerpt":"Campo bruto indevido de teste"}]),
        ]:
            prev=page.evaluate("(k)=>localStorage.getItem(k)",key)
            backup={"app":"comenta-ai","versao":1,"salvos":[],"extras":{key:value}}
            page.locator("input[type=file][accept='.json,application/json']").last.set_input_files(
                {"name":"backup-sintetico-invalido.json","mimeType":"application/json","buffer":json.dumps(backup).encode()})
            page.wait_for_timeout(250)
            visible(page,r"Backup inválido|dados.*incompatíveis|configurações.*incompatíveis|não é um backup válido")
            assert page.evaluate("(k)=>localStorage.getItem(k)",key)==prev, f"Importação inválida alterou {key}"
            assert page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-salvos-v1'))")==before
        return "4 extras estruturados corrompidos (incluindo trecho bruto em rascunho) rejeitados antes de substituir dados"
    finally:ctx.close()

def evidence_case(browser,url:str):
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);initialize(page);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    try:
        page.goto(url,wait_until="networkidle")
        open_gems(page)
        field(page,r"Referência manual").fill("João 3:16")
        field(page,r"Anotações e trechos selecionados").fill("Evidência seletiva fictícia")
        page.get_by_text(re.compile(r"Referências e base de pesquisa")).first.click()
        field(page,r"Título da fonte").fill("Anotação fictícia do usuário")
        field(page,r"Link oficial \(jw.org / wol.jw.org\)").fill("https://wol.jw.org/pt/")
        field(page,r"Referência bíblica ou bibliográfica").fill("João 3:16")
        field(page,r"Trecho curto selecionado ou nota pessoal").fill(NOTE)
        btn(page,r"^Adicionar referência$").click()
        btn(page,r"^Explorar referência$").click()
        visible(page,r"Não foi possível confirmar essa informação")
        page.get_by_text(re.compile(r"^Significado do texto")).first.click()
        visible(page,r"Resumo fictício sustentado pela anotação informada")
        assert not page.get_by_text("Afirmação fictícia sem apoio que não deve aparecer.",exact=True).count()
        assert mock.provider_calls==1 and not mock.official_attempts
        assert not errors,errors
        return "citação literal aceita como apoio local; citação inventada para ID válido rejeitada"
    finally:ctx.close()

def official_week_reader_case(browser,url:str):
    """Fresh install with bundled metadata; exact intentional browser dispatch only."""
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR",
                            timezone_id="America/Sao_Paulo")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    # Capture the actual browser window.open arguments and forward to Chromium.
    # The context intercepts the top-level navigations; no official page fetched.
    page.add_init_script("""(() => {
      window.__officialOpens=[];
      const original=window.open.bind(window);
      window.open=(url,target,features)=>{
        window.__officialOpens.push({url:String(url),target,features});
        return original(url,target,features);
      };
    })()""")
    page.clock.set_fixed_time(dt.datetime(2026,12,27,15,tzinfo=dt.timezone.utc))
    expected_prefix="https://wol.jw.org/pt/wol/meetings/r5/lp-t/"
    def check_open(button_regex,expected):
        before=len(mock.official_attempts)
        # Navigation from intentional tap is intercepted, never opened over network.
        btn(page,button_regex).click()
        expect(page.get_by_role("region",name="Leitura e preparação integradas")).to_be_visible()
        visible(page,r"Prepare seu comentário")
        assert len(mock.official_attempts)==before,"Leitura web tentou buscar automaticamente"
        with ctx.expect_page(timeout=8_000) as opened:
            page.get_by_role("link",name=re.compile(r"Abrir página original")).click()
        child=opened.value
        child.wait_for_timeout(200)
        data=page.evaluate("window.__officialOpens.at(-1)")
        assert data["url"]==expected,data
        assert data["target"]=="_blank" and "noopener" in data["features"] and "noreferrer" in data["features"],data
        child.close()
        assert len(mock.official_attempts)==before+1,(mock.official_attempts,expected)
        assert mock.official_attempts[-1]=="GET wol.jw.org"+urllib.parse.urlsplit(expected).path,mock.official_attempts
        expect(page.get_by_role("region",name="Leitura e preparação integradas")).to_be_visible()
        btn(page,r"^Fechar leitura$").click()
    try:
        page.goto(url,wait_until="networkidle")
        visible(page,r"21/12/2026 a 27/12/2026")
        expect(btn(page,r"^Continuar preparação$")).to_be_visible()
        assert not mock.official_attempts
        check_open(r"^Ler programação oficial$",expected_prefix+"2026/52")
        nav(page,r"^Preparar$")
        visible(page,r"Ezequiel 7[–-]8")
        visible(page,r"Cântico 128")
        visible(page,r"Com bons amigos")
        check_open(r"^Ler e preparar a programação oficial$",expected_prefix+"2026/52")
        btn(page,r"^Próxima semana$").click()
        visible(page,r"28/12/2026 a 03/01/2027")
        visible(page,r"Ezequiel 9[–-]10")
        visible(page,r"Cântico 119")
        visible(page,r"Tire tempo para o texto diário")
        check_open(r"^Ler e preparar a programação oficial$",expected_prefix+"2026/53")
        check_open(r"^Estudo de A Sentinela$","https://wol.jw.org/pt/wol/d/r5/lp-t/2026605")
        nav(page,r"^Preparar$")
        btn(page,r"^Esta semana$").click()
        visible(page,r"21/12/2026 a 27/12/2026")
        # Controlled rollover on returning to the foreground. No automatic network.
        before=len(mock.official_attempts)
        page.clock.set_fixed_time(dt.datetime(2026,12,28,3,1,tzinfo=dt.timezone.utc))
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        visible(page,r"28/12/2026 a 03/01/2027")
        visible(page,r"Ezequiel 9[–-]10")
        assert len(mock.official_attempts)==before
        # Unknown future week gets its correct ISO URL, no invented programme.
        page.clock.set_fixed_time(dt.datetime(2027,1,4,3,1,tzinfo=dt.timezone.utc))
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        visible(page,r"04/01/2027 a 10/01/2027")
        visible(page,r"ainda não foi confirmada|confirme os dados locais")
        assert not page.get_by_text("Tire tempo para o texto diário",exact=True).count()
        check_open(r"^Ler e preparar a programação oficial$",expected_prefix+"2027/1")
        # No publication data was persisted merely from the verified metadata.
        assert page.evaluate("localStorage.getItem('comenta-ai-semanas-manuais-v2')") is None
        assert mock.provider_calls==0 and not errors,errors
        return "52/53, artigo exato, virada ISO e 2027/1; apenas aberturas por toque interceptadas"
    finally:ctx.close()

def weekly_manual_priority_case(browser,url:str):
    """Never replace existing manual agenda with bundled metadata."""
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR",
                            timezone_id="America/Sao_Paulo")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000)
    page.clock.set_fixed_time(dt.datetime(2026,12,27,15,tzinfo=dt.timezone.utc))
    manual=week_fixture("2026-52","Agenda local fictícia preservada")
    manual["notas"]=NOTE
    initialize(page,data_override={"comenta-ai-semanas-manuais-v2":json.dumps({"2026-52":manual},ensure_ascii=False)})
    try:
        page.goto(url,wait_until="networkidle")
        visible(page,r"Agenda local fictícia preservada")
        nav(page,r"^Preparar$")
        visible(page,re.escape(QUESTION))
        assert not page.get_by_text(re.compile(r"Ezequiel 7[–-]8")).count()
        btn(page,r"^Atualizar$").click()
        visible(page,r"Agenda local fictícia preservada")
        stored=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-semanas-manuais-v2'))")
        assert stored["2026-52"]==manual
        assert not mock.official_attempts and not mock.provider_calls
        return "programação local confirmada preservada, sem substituição pelo seed"
    finally:ctx.close()

READER_KEY="comenta-ai-leitor-preparacao-v1"
TEST_EXCERPT="TRECHO SINTÉTICO TEMPORÁRIO: abc-quatro-cinco-seis."
DRAFT_QUESTION="Pergunta exclusiva do rascunho de leitura"
DRAFT_REFERENCE="Referência fictícia de teste"
DRAFT_EDIT="Minha sugestão pessoal revisada e fictícia."

def reader_layout(page: Page, label: str):
    panel=page.get_by_role("region",name="Painel de preparação")
    expect(panel).to_be_visible()
    workspace=page.get_by_role("region",name="Leitura e preparação integradas")
    rect=workspace.bounding_box()
    assert rect and rect["width"]<=page.viewport_size["width"]+1 and rect["height"]<=page.viewport_size["height"]+1,(label,rect)
    assert panel.evaluate("(el)=>el.scrollWidth<=el.clientWidth+2"),label+" painel transborda horizontalmente"
    assert panel.evaluate("(el)=>el.clientHeight>0"),label+" painel sem área útil"
    # All controls remain within the scrollable preparation panel.
    field(page,r"Minhas anotações").scroll_into_view_if_needed()
    expect(field(page,r"Minhas anotações")).to_be_visible()

def open_reader_home(page: Page):
    nav(page,r"^Início$")
    btn(page,r"^Ler programação oficial$").click()
    expect(page.get_by_role("region",name="Leitura e preparação integradas")).to_be_visible()
    visible(page,r"Prepare seu comentário")

def read_drafts(page:Page):
    return page.evaluate("(k)=>JSON.parse(localStorage.getItem(k)||'[]')",READER_KEY)

def reader_workspace_case(browser,url:str,viewport:dict,scheme:str,full=False):
    ctx=browser.new_context(viewport=viewport,locale="pt-BR",color_scheme=scheme,
                            timezone_id="America/Sao_Paulo",accept_downloads=True)
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    # Only fictional fixture credentials, no agenda or personal cache.
    page.add_init_script("""if (!localStorage.getItem('reader-test-seeded')) {
      localStorage.setItem('comenta-ai-ajustes-v1',JSON.stringify({gemini:'fixture-only-not-a-real-key',openrouter:'',preferido:'gemini'}));
      localStorage.setItem('reader-test-seeded','1');
    }
    Object.defineProperty(navigator,'canShare',{value:()=>false,configurable:true})""")
    page.clock.set_fixed_time(dt.datetime(2026,12,27,15,tzinfo=dt.timezone.utc))
    try:
        page.goto(url,wait_until="networkidle")
        open_reader_home(page)
        reader_layout(page,"reader initial")
        visible(page,r"Leitura integrada no Android")
        visible(page,r"Na versão web, abra a fonte oficial em outra aba")
        btn(page,r"^Leitura maior$").click()
        reader_layout(page,"leitura maior")
        btn(page,r"^Painel maior$").click()
        btn(page,r"^Ocultar leitura$").click()
        reader_layout(page,"leitura oculta")
        btn(page,r"^Mostrar leitura$").click()
        assert not mock.official_attempts and mock.provider_calls==0
        if viewport["width"]<600:
            page.set_viewport_size({"width":viewport["width"],"height":400})
            field(page,r"Minhas anotações").focus()
            reader_layout(page,"keyboard")
            page.set_viewport_size(viewport)
        if not full:
            btn(page,r"^Fechar leitura$").click()
            expect(page.get_by_role("region",name="Leitura e preparação integradas")).to_have_count(0)
            assert not errors,errors
            return "workspace, tema, viewport, alternância de tamanho e teclado; zero rede"
        field(page,r"Parte da reunião").select_option(value="tesouros-discurso")
        field(page,r"Parágrafo ou referência").fill(DRAFT_REFERENCE)
        field(page,r"Pergunta / assunto").fill(DRAFT_QUESTION)
        field(page,r"Minhas anotações").fill(NOTE)
        field(page,r"^Trecho selecionado$").fill(TEST_EXCERPT)
        field(page,r"Conferi este trecho").check()
        assert all(TEST_EXCERPT not in json.dumps(d) for d in read_drafts(page))
        assert mock.provider_calls==0
        btn(page,r"^Salvar anotação$").click()
        visible(page,r"Anotação salva na biblioteca")
        btn(page,r"^Preparar em três níveis$").click()
        visible(page,r"Comentário preparado")
        for key in ["Nível 1 — Resposta direta","Nível 2 — Pesquisa aprofundada","Nível 3 — Aplicação pessoal"]:
            visible(page,re.escape(key))
        assert mock.provider_calls==1 and TEST_EXCERPT in mock.request_bodies[-1]
        assert "Consulte o trecho na fonte original" in field(page,r"^Comentário editável$").input_value()
        assert TEST_EXCERPT not in json.dumps(read_drafts(page))
        field(page,r"^Comentário editável$").fill(DRAFT_EDIT)
        btn(page,r"^Salvar como preparado$").click()
        visible(page,r"Comentário salvo como preparado")
        btn(page,r"^Salvar como preparado$").click()
        page.wait_for_timeout(200)
        data=page.evaluate("JSON.parse(localStorage.getItem('comenta-ai-salvos-v1')||'[]')")
        assert len(data)==2,data
        note=next(d for d in data if d["categoria"]=="Anotações pessoais")
        comment=next(d for d in data if d["categoria"]!="Anotações pessoais")
        assert note.get("parteId") is None and note["resultado"]["versoes"]["profunda"]==NOTE
        assert comment["semanaChave"]=="2026-52" and comment["parteId"]=="tesouros-discurso" and comment["estadoReuniao"]=="preparado"
        assert comment["resultado"]["versoes"]["profunda"]==DRAFT_EDIT
        assert comment["resultado"]["base"]["fontes"][0]["url"]=="https://wol.jw.org/pt/wol/meetings/r5/lp-t/2026/52"
        assert TEST_EXCERPT not in json.dumps(data)
        d=next(d for d in read_drafts(page) if d["reference"]==DRAFT_REFERENCE)
        assert d["result"]["comment"]==DRAFT_EDIT and d["week"]=="2026-52"
        assert TEST_EXCERPT not in json.dumps(read_drafts(page))
        btn(page,r"^Fechar leitura$").click()
        nav(page,r"^Preparar$")
        row=page.get_by_role("button").filter(has_text=re.compile("O momento escolhido por Jeová")).first
        expect(row).to_contain_text("Preparado")
        nav(page,r"^Biblioteca$")
        visible(page,re.escape(DRAFT_REFERENCE))
        visible(page,re.escape(DRAFT_EDIT))
        # Reloaded home reader: the original draft may be in the weekly list,
        # because the user assigned a specific part after starting from home.
        page.reload(wait_until="networkidle")
        open_reader_home(page)
        if field(page,r"Parágrafo ou referência").input_value()!=DRAFT_REFERENCE:
            page.get_by_text(re.compile(r"Rascunhos desta semana")).first.click()
            btn(page,rf"^{re.escape(DRAFT_REFERENCE)}$").click()
        expect(field(page,r"Minhas anotações")).to_have_value(NOTE)
        expect(field(page,r"^Trecho selecionado$")).to_have_value("")
        expect(field(page,r"^Comentário editável$")).to_have_value(DRAFT_EDIT)
        btn(page,r"^Fechar leitura$").click()
        nav(page,r"^Preparar$")
        # Source isolation within the same week/part: open the part-specific document.
        row=page.get_by_role("button").filter(has_text=re.compile("O momento escolhido por Jeová")).first
        row.click()
        expect(page.get_by_role("region",name="Leitura e preparação integradas")).to_be_visible()
        expect(page.locator(".reader-source small")).to_have_text("https://wol.jw.org/pt/wol/d/r5/lp-t/202026408")
        expect(field(page,r"Parágrafo ou referência")).to_have_value("")
        field(page,r"Minhas anotações").fill("Outra anotação fictícia da fonte específica")
        btn(page,r"^Fechar leitura$").click()
        btn(page,r"^Próxima semana$").click()
        btn(page,r"^Ler e preparar a programação oficial$").click()
        expect(page.locator(".reader-source small")).to_have_text("https://wol.jw.org/pt/wol/meetings/r5/lp-t/2026/53")
        expect(field(page,r"Parágrafo ou referência")).to_have_value("")
        expect(field(page,r"Minhas anotações")).to_have_value("")
        field(page,r"Parágrafo ou referência").fill("Semana seguinte")
        field(page,r"Minhas anotações").fill("Outra semana fictícia")
        btn(page,r"^Fechar leitura$").click()
        drafts=read_drafts(page)
        assert any(x["week"]=="2026-53" and x["reference"]=="Semana seguinte" for x in drafts)
        assert any(x["week"]=="2026-52" and x["reference"]==DRAFT_REFERENCE and x["notes"]==NOTE for x in drafts)
        # Real backup download and reload/import restore retains drafts but no raw excerpt.
        nav(page,r"^Perfil$")
        btn(page,r"Configurações de IA e privacidade").click()
        with page.expect_download() as download:
            btn(page,r"^Exportar backup$").click()
        raw=pathlib.Path(download.value.path()).read_bytes()
        assert TEST_EXCERPT.encode() not in raw and TEST_KEY.encode() not in raw
        backup=json.loads(raw)
        assert len(backup["extras"][READER_KEY])>=3
        page.evaluate("(k)=>localStorage.removeItem(k)",READER_KEY)
        page.once("dialog",lambda dialog:dialog.accept())
        page.locator("input[type=file][accept='.json,application/json']").last.set_input_files(
            {"name":"reader-backup-teste.json","mimeType":"application/json","buffer":raw})
        visible(page,r"Backup importado")
        assert read_drafts(page)==backup["extras"][READER_KEY]
        assert mock.provider_calls==1 and not mock.official_attempts and not errors,errors
        return "3 níveis, edição, nota e preparado sem duplicar, semana/fonte isoladas, retomada e backup sem trecho"
    finally:ctx.close()

def inline_bridge_case(browser,url:str):
    """Simulate Capacitor native promise/callback bridge; no Android or real WebView."""
    ctx=browser.new_context(viewport={"width":412,"height":915},locale="pt-BR",timezone_id="America/Sao_Paulo")
    mock=MockTraffic(url);ctx.route("**/*",mock)
    page=ctx.new_page();page.set_default_timeout(8_000);errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    page.clock.set_fixed_time(dt.datetime(2026,12,27,15,tzinfo=dt.timezone.utc))
    page.add_init_script("""(() => {
      window.androidBridge={};
      window.__bridgeCalls=[];let idx=0;const callbacks=new Map();
      const headers={
        InlineReader:['abrir','mover','ocultar','voltar','recarregar','addListener','removeListener'],
        App:['addListener','removeListener','getInfo','minimizeApp'],
        Credenciais:['carregar','salvar'],
        ShareInbox:['consumir','addListener','removeListener','abrirFonteInterna','abrirFonte','abrirBiblioteca'],
        AppUpdater:['verificar','atualizar','addListener','removeListener'],
        StatusBar:['setStyle','setBackgroundColor'],
      };
      const emit=(plugin,event,data)=>{
        for(const x of callbacks.values())if(x.plugin===plugin&&x.event===event)x.cb(data);
      };
      window.__inlineEvent=(data)=>emit('InlineReader','estado',data);
      window.Capacitor={
        PluginHeaders:Object.entries(headers).map(([name,methods])=>({name,methods:methods.map(name=>({name,rtype:name==='addListener'?'callback':'promise'}))})),
        nativeCallback:async(plugin,method,options,cb)=>{
          const id=String(++idx);callbacks.set(id,{plugin,event:options.eventName,cb});
          window.__bridgeCalls.push({plugin,method,options});return id;
        },
        nativePromise:async(plugin,method,options)=>{
          window.__bridgeCalls.push({plugin,method,options});
          if(method==='removeListener'){callbacks.delete(options.callbackId);return;}
          if(plugin==='App'&&method==='getInfo')return {id:'br.com.comentaai.app',name:'Comenta Aí',version:'1.3.1',build:'7'};
          if(plugin==='Credenciais'&&method==='carregar')return {existe:false};
          if(plugin==='ShareInbox'&&method==='consumir')return {texto:''};
          if(plugin==='InlineReader'&&method==='abrir'){
            setTimeout(()=>emit(plugin,'estado',{status:'ready',url:options.url,session:options.session}),50);return;
          }
          if(plugin==='InlineReader'&&method==='voltar')return {canGoBack:false};
          return {};
        }
      };
    })()""")
    try:
        page.goto(url,wait_until="networkidle")
        open_reader_home(page)
        page.wait_for_function("window.__bridgeCalls.some(x=>x.plugin==='InlineReader'&&x.method==='abrir')")
        page.wait_for_function("window.__bridgeCalls.some(x=>x.plugin==='InlineReader'&&x.method==='mover')")
        calls=page.evaluate("window.__bridgeCalls.filter(x=>x.plugin==='InlineReader')")
        opened=next(x["options"] for x in calls if x["method"]=="abrir")
        assert opened["url"]=="https://wol.jw.org/pt/wol/meetings/r5/lp-t/2026/52"
        b=opened["bounds"]
        assert b["left"]>=0 and b["top"]>=0 and b["width"]>0 and b["height"]>0 and b["viewportWidth"]==412,b
        slot=page.locator(".reader-slot").bounding_box()
        assert abs(b["height"]-slot["height"])<3,b
        initial_count=len([x for x in calls if x["method"]=="mover"])
        page.set_viewport_size({"width":320,"height":640})
        page.wait_for_function("(n)=>window.__bridgeCalls.filter(x=>x.plugin==='InlineReader'&&x.method==='mover').length>n",arg=initial_count)
        page.wait_for_function("window.__bridgeCalls.filter(x=>x.plugin==='InlineReader'&&x.method==='mover').at(-1).options.bounds.viewportWidth===320")
        resized=page.evaluate("window.__bridgeCalls.filter(x=>x.plugin==='InlineReader'&&x.method==='mover').at(-1).options")
        assert resized["session"]==opened["session"] and 0<resized["bounds"]["height"]<b["height"]
        page.evaluate("window.__inlineEvent({session:'stale-session',status:'error',message:'stale event should be ignored'})")
        assert not page.get_by_text("stale event should be ignored").count()
        page.evaluate("(session)=>window.__inlineEvent({session,status:'error',message:'Falha simulada do leitor'})",opened["session"])
        visible(page,r"Falha simulada do leitor")
        visible(page,r"Não foi possível abrir a leitura integrada")
        btn(page,r"^Atualizar$").click()
        page.wait_for_function("window.__bridgeCalls.some(x=>x.plugin==='InlineReader'&&x.method==='recarregar')")
        # Closing/hiding must target exactly the corresponding native session.
        btn(page,r"^Ocultar leitura$").click()
        page.wait_for_function("(s)=>window.__bridgeCalls.some(x=>x.plugin==='InlineReader'&&x.method==='ocultar'&&x.options.session===s)",arg=opened["session"])
        btn(page,r"^Mostrar leitura$").click()
        page.wait_for_function("window.__bridgeCalls.filter(x=>x.plugin==='InlineReader'&&x.method==='abrir').length>=2")
        second=page.evaluate("window.__bridgeCalls.filter(x=>x.plugin==='InlineReader'&&x.method==='abrir').at(-1).options")
        assert second["session"]!=opened["session"]
        btn(page,r"^Fechar leitura$").click()
        page.wait_for_function("(s)=>window.__bridgeCalls.some(x=>x.plugin==='InlineReader'&&x.method==='ocultar'&&x.options.session===s)",arg=second["session"])
        assert not mock.official_attempts and mock.provider_calls==0
        # Unimplemented non-reader simulated APIs may report a handled warning;
        # no unhandled pageerror is allowed.
        assert not errors,errors
        return "bridge simulado: URL/sessão, limites, resize, evento obsoleto ignorado, erro, recarregar, ocultar/fechar"
    finally:ctx.close()

def run():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--url", help="URL de Vite já iniciado; padrão inicia preview em localhost.")
    ap.add_argument("--port", type=int, default=4197)
    ap.add_argument("--dev", action="store_true", help="Servidor Vite em vez de dist/preview")
    ap.add_argument("--version", choices=["baseline", "integrated"], default="integrated")
    ap.add_argument("--suite", choices=["smoke", "ai", "meeting", "style", "gems", "library", "meeting-mode", "assistant", "speech", "voice", "connections", "image", "theme", "full-backup", "malformed", "evidence", "weekly-reader", "reader-workspace", "inline-bridge", "media-backup", "all"], default="all")
    ap.add_argument("--screenshots", type=pathlib.Path, help="Diretório para capturas de teste (ficção).")
    ap.add_argument("--chromium", default=os.environ.get("CHROMIUM_BIN") or shutil.which("chromium") or shutil.which("google-chrome"))
    args = ap.parse_args()
    url, proc = start_server(args)
    print("Testando somente ambiente local; tráfego externo interceptado:", url)
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    failures = []
    passed = []
    def case(label, func):
        try:
            result = func()
            passed.append(label)
            print(f"PASS {label} ({result})", flush=True)
        except Exception as exc:
            failures.append((label, str(exc)))
            print(f"FAIL {label}: {exc}", flush=True)
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.chromium, headless=True,
                args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking"])
            if args.suite in ("smoke", "all"):
                for w,h,scheme in [(320,640,"light"),(412,915,"light"),(768,1024,"light"),(412,915,"dark")]:
                    case(f"UI {w}x{h} {scheme}, offline",
                         lambda w=w,h=h,scheme=scheme: smoke_viewport(browser,url,{"width":w,"height":h},scheme,args.version,args.screenshots))
            if args.suite in ("ai", "all"):
                for mode in ("ok", "bad-key", "rate-limit", "unavailable", "bad-json", "empty", "network"):
                    case(f"IA {mode}", lambda mode=mode: generation_case(browser,url,args.version,mode))
            if args.version == "integrated" and args.suite in ("meeting", "all"):
                case("Etapa 1: programação manual, persistência e semana seguinte", lambda: meeting_registration_case(browser,url))
            if args.version == "integrated" and args.suite in ("meeting", "all"):
                case("Etapa 1: armazenamento indisponível", lambda: meeting_registration_case(browser,url,True))
            if args.suite in ("media-backup", "all"):
                case("Backup corrompido", lambda:backup_corrupt_case(browser,url,args.version))
                case("Imagem inválida", lambda:image_validation_case(browser,url,args.version))
            if args.version == "integrated" and args.suite in ("style", "all"):
                case("Etapa 2: estilo, três níveis e feedback", lambda:style_case(browser,url))
            if args.version == "integrated" and args.suite in ("gems", "all"):
                case("Etapa 3: Explorador de Joias",lambda:gems_case(browser,url))
            if args.version == "integrated" and args.suite in ("library", "all"):
                case("Etapa 4: biblioteca pessoal",lambda:library_case(browser,url))
            if args.version == "integrated" and args.suite in ("meeting-mode", "all"):
                case("Etapa 5: Modo Reunião offline",lambda:meeting_mode_case(browser,url))
            if args.version == "integrated" and args.suite in ("assistant", "all"):
                case("Etapa 6: Assistente e histórico local",lambda:assistant_case(browser,url))
            if args.version == "integrated" and args.suite in ("speech", "all"):
                case("Etapa 7: Laboratório de Discursos",lambda:speech_lab_case(browser,url))
            if args.version == "integrated" and args.suite in ("voice", "all"):
                case("Etapa 8: Gravação web e análise mock",lambda:voice_case(browser,url))
                case("Etapa 8: Permissão de microfone negada",lambda:voice_case(browser,url,True))
            if args.version == "integrated" and args.suite in ("connections", "all"):
                case("Etapa 9: Mapa bíblico interativo",lambda:connections_case(browser,url))
            if args.version == "integrated" and args.suite in ("image", "all"):
                case("Etapa 10: Análise de imagem",lambda:image_analysis_case(browser,url))
            if args.version == "integrated" and args.suite in ("theme", "all"):
                case("Tema, teclado e retomada web",lambda:theme_case(browser,url))
            if args.version == "integrated" and args.suite in ("full-backup", "all"):
                case("Backup e migração de credencial web",lambda:settings_backup_case(browser,url))
            if args.version == "integrated" and args.suite in ("malformed", "all"):
                case("Backup com extras aninhados inválidos",lambda:malformed_extras_case(browser,url))
            if args.version == "integrated" and args.suite in ("evidence", "all"):
                case("Validação de citação e identificador",lambda:evidence_case(browser,url))
            if args.version == "integrated" and args.suite in ("weekly-reader", "all"):
                case("Programação oficial 52/53, leitor web e virada de semana",lambda:official_week_reader_case(browser,url))
                case("Programação manual anterior preservada",lambda:weekly_manual_priority_case(browser,url))
            if args.version == "integrated" and args.suite in ("reader-workspace", "all"):
                for w,h,scheme in [(320,640,"light"),(412,915,"light"),(768,1024,"light"),(412,915,"dark")]:
                    case(f"Leitura e preparação {w}x{h} {scheme}",
                         lambda w=w,h=h,scheme=scheme: reader_workspace_case(browser,url,{"width":w,"height":h},scheme,full=(w==412 and scheme=="light")))
            if args.version == "integrated" and args.suite in ("inline-bridge", "all"):
                case("Contrato leitor nativo (bridge simulado)",lambda:inline_bridge_case(browser,url))
            browser.close()
    finally:
        if proc:
            proc.terminate()
            proc.wait(timeout=5)
    print(f"Resultado: {len(passed)} passaram; {len(failures)} falharam.")
    if failures:
        sys.exit(1)

if __name__ == "__main__":
    run()
