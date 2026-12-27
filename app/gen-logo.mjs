import sharp from 'sharp';
import fs from 'node:fs';
const logo = fs.readFileSync(process.env.HOME + '/workspace/comenta-ai/app/assets/logo.svg');
const inner = logo.toString().replace(/<\/?svg[^>]*>/g, '');
const fg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g transform="translate(72,62) scale(0.72)">${inner}</g></svg>`;
const bg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5B21B6"/><stop offset="1" stop-color="#3B1473"/></linearGradient></defs><rect width="512" height="512" fill="url(#g)"/></svg>`;
const circle = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><circle cx="256" cy="256" r="256" fill="#fff"/></svg>`;
const A = process.env.HOME + '/workspace/comenta-ai/app/assets/';
fs.writeFileSync(A + 'icon-foreground.svg', fg);
fs.writeFileSync(A + 'icon-background.svg', bg);
await sharp(logo).resize(512, 512).png().toFile(process.env.HOME + '/workspace/your_files/comenta-ai-logo.png');
await sharp(logo).resize(512, 512).png().toFile(A + 'icon.png');
await sharp(Buffer.from(fg)).resize(432, 432).png().toFile(A + 'icon-foreground.png');
await sharp(Buffer.from(bg)).resize(432, 432).png().toFile(A + 'icon-background.png');
fs.copyFileSync(A + 'logo.svg', process.env.HOME + '/workspace/comenta-ai/app/public/favicon.svg');
const sizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [d, s] of Object.entries(sizes)) {
  const dir = `${A}mipmap-${d}`;
  fs.mkdirSync(dir, { recursive: true });
  await sharp(logo).resize(s, s).png().toFile(`${dir}/ic_launcher.png`);
  const mask = await sharp(Buffer.from(circle)).resize(s, s).png().toBuffer();
  await sharp(logo).resize(s, s).composite([{ input: mask, blend: 'dest-in' }]).png().toFile(`${dir}/ic_launcher_round.png`);
}
console.log('logo ok');
