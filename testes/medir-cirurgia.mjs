// node testes/medir-cirurgia.mjs [semente] [casos]  ·  em quantos casos a cirurgia faz a 2ª e a 5ª opção virarem a favorita
// Os trechos são escritos pelo próprio modelo. O controle desliga a mesma quantidade, sorteada entre os 300 neurônios mais ativos.
import { readFileSync } from 'node:fs';
import { Modelo, Tokenizador, abrirPesos, chances, sortear } from '../js/modelo.js';
import { operar } from '../js/cirurgia.js';

const ler = (f) => readFileSync(new URL(f, import.meta.url)), info = JSON.parse(ler('../modelo/modelo.json')), bin = ler('../modelo/modelo.bin');
const tok = new Tokenizador(info.vocab, info.fusoes), m = new Modelo(info.config, abrirPesos(info.mapa, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)));
let s = +(process.argv[2] || 1839); const casos = +(process.argv[3] || 30), acaso = () => (s = (s * 16807) % 2147483647) / 2147483647;
const maior = (n) => n.indexOf(Math.max(...n)), comecos = ['Capitu olhou para mim e', 'A vida é', 'Na Rua do Ouvidor,', 'Minha mãe', '-- Meu caro amigo,', 'Marcela', 'O conselheiro', 'Era uma noite de'];
const res = { 2: [], 5: [] }; let controle = 0, feitos = 0;
for (let c = 0; c < casos; c++) {
  m.desligados = null; m.reiniciar(); const ids = tok.codificar(comecos[c % comecos.length]), n = 12 + Math.floor(acaso() * 36);
  let r; for (const id of ids) r = m.passo(id);
  while (ids.length < n) { const f = sortear(chances(r.notas, .8), .92, acaso); ids.push(f); r = m.passo(f); }
  const ordem = Array.from(r.notas.keys()).sort((a, b) => r.notas[b] - r.notas[a]);
  const ativos = r.neuronios.flatMap((v, k) => Array.from(v, (x, i) => [k * v.length + i, x])).sort((a, b) => b[1] - a[1]).slice(0, 300);
  for (const pos of [2, 5]) {
    m.desligados = null; const op = await operar(m, ids, ordem[pos - 1], maior); res[pos].push(op.fim === 'ok' ? op.quais.length : 0);
    if (pos === 2 && op.fim === 'ok') {
      m.desligados = new Uint8Array(3072); for (let k = 0; k < op.quais.length;) { const x = ativos[Math.floor(acaso() * 300)][0]; if (!m.desligados[x]) { m.desligados[x] = 1; k++; } }
      m.reiniciar(); let q; for (const id of ids) q = m.passo(id); feitos++; if (maior(q.notas) === ordem[1]) controle++;
    }
  }
}
for (const [pos, l] of Object.entries(res)) { const ok = l.filter(Boolean).sort((a, b) => a - b); console.log(`${pos}a opção: ${ok.length} de ${l.length} | desligados: ${ok.join(' ')}`); }
console.log(`controle: ${controle} de ${feitos}`);
