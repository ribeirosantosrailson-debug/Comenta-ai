#!/usr/bin/env python3
"""Screenshots of real screens, with an empty/new browser profile and no external traffic."""
import argparse
import os
from pathlib import Path
import shutil

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright, expect
from browser_smoke import APP, MockTraffic, nav, btn, start_server

def gallery():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--url')
    p.add_argument('--dev',action='store_true')
    p.add_argument('--port',type=int,default=4199)
    p.add_argument('--chromium',default=os.environ.get('CHROMIUM_BIN') or shutil.which('chromium'))
    p.add_argument('--out',type=Path,default=APP/'tests/out')
    a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    url,proc=start_server(a)
    screens=[]
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True,executable_path=a.chromium,args=['--no-sandbox','--disable-dev-shm-usage'])
            context=browser.new_context(viewport={"width":412,"height":915},device_scale_factor=1,
                color_scheme='light',locale='pt-BR',timezone_id='America/Sao_Paulo')
            traffic=MockTraffic(url);context.route('**/*',traffic)
            page=context.new_page();page.goto(url,wait_until='networkidle')
            def shot(file,caption,sub):
                page.evaluate("window.scrollTo(0,0)");page.wait_for_timeout(250)
                path=a.out/f'{file}.png';page.screenshot(path=str(path))
                screens.append((path,caption,sub))
            shot('01-inicio','Início','Próxima reunião e atalhos')
            nav(page,'^Preparar$');shot('02-preparar','Preparar','Programação e leitura oficial')
            nav(page,'^Pesquisar$');shot('03-pesquisar','Pesquisar','Ferramentas de estudo')
            nav(page,'^Biblioteca$');shot('04-biblioteca','Biblioteca','Organização pessoal offline')
            nav(page,'^Perfil$');shot('05-perfil','Perfil','Preferências e privacidade')
            btn(page,'^Escuro$').click();expect(page.locator('html')).to_have_attribute('data-theme','dark')
            nav(page,'^Início$');shot('06-escuro','Tema escuro','Mesma navegação, nova aparência')
            assert not traffic.official_attempts and not traffic.provider_calls
            context.close();browser.close()
        # Assemble real screenshots with external labels; no mockup content drawn
        # over the app itself and no simulated user records.
        w,h=1512,2194
        canvas=Image.new('RGB',(w,h),'#eeedf5')
        draw=ImageDraw.Draw(canvas)
        fontpath='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
        boldpath='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
        big=ImageFont.truetype(boldpath,40);normal=ImageFont.truetype(fontpath,19)
        medium=ImageFont.truetype(boldpath,23);small=ImageFont.truetype(fontpath,16)
        draw.text((48,26),'Comenta Aí  •  Nova experiência',font=big,fill='#24243a')
        draw.text((48,83),'Capturas reais da interface web  |  perfil vazio, sem dados pessoais',font=normal,fill='#514f63')
        for i,(path,caption,sub) in enumerate(screens):
            col,row=i%3,i//3; x=48+col*490;y=139+row*1024
            draw.rounded_rectangle((x,y,x+432,y+935),radius=24,fill='#292a36')
            shot=Image.open(path).convert('RGB')
            canvas.paste(shot,(x+10,y+10))
            draw.text((x,y+950),caption,font=medium,fill='#262638')
            draw.text((x,y+983),sub,font=small,fill='#59596e')
        canvas.save(a.out/'Comenta-Ai-redesign.png',optimize=True)
        print(a.out/'Comenta-Ai-redesign.png')
    finally:
        if proc:proc.terminate();proc.wait(timeout=5)

if __name__=='__main__':gallery()
