#!/usr/bin/env python3
"""Actual 1.3.2 web reading/workspace screens, no fake publication content."""
import argparse
from pathlib import Path
import os
import shutil

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright, expect
from browser_smoke import APP, MockTraffic, btn, start_server

def run():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--url')
    ap.add_argument('--dev',action='store_true')
    ap.add_argument('--port',type=int,default=4199)
    ap.add_argument('--chromium',default=os.environ.get('CHROMIUM_BIN') or shutil.which('chromium'))
    ap.add_argument('--out',type=Path,default=APP/'tests/out')
    args=ap.parse_args();args.out.mkdir(parents=True,exist_ok=True)
    url,proc=start_server(args)
    files=[]
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True,executable_path=args.chromium,args=['--no-sandbox','--disable-dev-shm-usage'])
            ctx=browser.new_context(viewport={"width":412,"height":915},device_scale_factor=1,
                                     color_scheme="light",locale="pt-BR",timezone_id="America/Sao_Paulo")
            traffic=MockTraffic(url);ctx.route("**/*",traffic)
            page=ctx.new_page();page.goto(url,wait_until="networkidle")
            shot=args.out/'reader-01-home.png';page.screenshot(path=str(shot));files.append(shot)
            btn(page,r"^Ler programação oficial$").click()
            expect(page.get_by_role("region",name="Leitura e preparação integradas")).to_be_visible()
            page.wait_for_timeout(300)
            shot=args.out/'reader-02-workspace.png';page.screenshot(path=str(shot));files.append(shot)
            assert not traffic.official_attempts and not traffic.provider_calls
            ctx.close();browser.close()
        canvas=Image.new('RGB',(1030,1220),'#eeedf5')
        d=ImageDraw.Draw(canvas)
        bold='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
        regular='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
        h=ImageFont.truetype(bold,31);normal=ImageFont.truetype(regular,17);caption=ImageFont.truetype(bold,23)
        d.text((40,26),'Comenta Aí • Leitura e preparação',font=h,fill='#262638')
        d.text((40,70),'Capturas reais da interface web; perfil novo, sem dados pessoais.',font=normal,fill='#514f63')
        d.text((40,96),'O visor da página original é integrado no Android. A web abre a fonte em outra aba.',font=normal,fill='#514f63')
        for i,(file,title,sub) in enumerate(zip(files,['01  Início','02  Preparar na leitura'],['Toque em Ler programação oficial','Leitura e campos de preparo no mesmo fluxo'])):
            x=40+i*510;y=140
            d.rounded_rectangle((x,y,x+432,y+935),radius=20,fill='#242430')
            canvas.paste(Image.open(file).convert('RGB'),(x+10,y+10))
            d.text((x,y+950),title,font=caption,fill='#262638');d.text((x,y+984),sub,font=normal,fill='#56566a')
        path=args.out/'Comenta-Ai-leitura-preparacao.png';canvas.save(path,optimize=True)
        print(path)
    finally:
        if proc:proc.terminate();proc.wait(timeout=5)
if __name__=='__main__':run()
