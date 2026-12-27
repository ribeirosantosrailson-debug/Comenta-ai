// Restaura os arquivos binários guardados como .b64 neste repositório
// (artes PNG, ícones, splash e gradle-wrapper.jar).
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
let total = 0;
function andar(dir) {
  for (const nome of readdirSync(dir)) {
    if (nome === 'node_modules' || nome === '.git') continue;
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) andar(caminho);
    else if (nome.endsWith('.b64')) {
      const destino = caminho.slice(0, -4);
      writeFileSync(destino, Buffer.from(readFileSync(caminho, 'utf8'), 'base64'));
      total++;
    }
  }
}
andar(raiz);
console.log(`Restaurados ${total} arquivos binários.`);
