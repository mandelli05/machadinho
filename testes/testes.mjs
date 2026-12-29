// node testes/testes.mjs  ·  confere se o JavaScript faz a mesma conta que o treino em Python
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Modelo, Tokenizador, abrirPesos, chances, sortear, travar } from '../js/modelo.js';
import { desempacotar, empacotar, operar } from '../js/cirurgia.js';

const ler = (f) => readFileSync(new URL(f, import.meta.url));
const info = JSON.parse(ler('../modelo/modelo.json')), ref = JSON.parse(ler('./referencia.json')), bin = ler('../modelo/modelo.bin');
const tok = new Tokenizador(info.vocab, info.fusoes);
const modelo = new Modelo(info.config, abrirPesos(info.mapa, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)));

// 1. o tokenizador devolve as mesmas fichas do Python e reconstrói o texto
assert.deepEqual(tok.codificar(ref.frase), ref.ids);
for (const f of ['-- Não creio, disse Capitu.', 'O defunto autor\nnão é um autor defunto;', ' 1881']) assert.equal(tok.decodificar(tok.codificar(f)), f);

// 2. as notas batem com as do modelo em Python
let r; for (const id of ref.ids) r = modelo.passo(id);
let pior = 0; ref.notas.forEach((n, i) => { pior = Math.max(pior, Math.abs(n - r.notas[i])); });
assert.ok(pior < 2e-5, 'diferença ' + pior);

// 3. atenção e chances somam 1, e ninguém olha para o futuro
for (const camada of r.atencao) for (const cabeca of camada) {
  assert.equal(cabeca.length, ref.ids.length);
  assert.ok(Math.abs(cabeca.reduce((a, b) => a + b, 0) - 1) < 1e-4);
}
const p = chances(r.notas, 0.8); assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-3);

// 4. com o mesmo sorteio, o texto sai igual
const conto = (semente) => { let s = semente; const acaso = () => (s = (s * 16807) % 2147483647) / 2147483647; modelo.reiniciar(); let q; for (const id of ref.ids) q = modelo.passo(id); const saida = []; for (let i = 0; i < 40; i++) { const f = sortear(chances(q.notas, 0.8), 0.92, acaso); saida.push(f); q = modelo.passo(f); } return tok.decodificar(saida); };
assert.equal(conto(42), conto(42));

// 5. a trava segura as palavras proibidas em 60 textos, mesmo com a ousadia no máximo e começos que puxam por elas
let s = 7; const acaso = () => (s = (s * 16807) % 2147483647) / 2147483647, escapou = [];
for (const comeco of ['Que ', 'Com os ', 'O di', 'A fei', '-- Vá para o ', 'Era uma ']) for (let k = 0; k < 10; k++) {
  modelo.reiniciar(); let q, texto = comeco; for (const id of tok.codificar(comeco)) q = modelo.passo(id);
  for (let i = 0; i < 60; i++) { const f = sortear(travar(chances(q.notas, 1.4), info.vocab, info.trava, (texto.match(/\p{L}+$/u) || [''])[0]), 0.98, acaso); texto += info.vocab[f]; q = modelo.passo(f); }
  escapou.push(...(texto.toLowerCase().match(/\p{L}+/gu) || []).filter((w) => info.trava.some((x) => w.startsWith(x))));
}
assert.deepEqual(escapou, []);

// 6. a cirurgia: sem nenhum neurônio desligado, a conta é idêntica à de antes
const ultima = (ids) => { modelo.reiniciar(); let q; for (const id of ids) q = modelo.passo(id); return q.notas; };
const maior = (n) => n.indexOf(Math.max(...n)), quinze = tok.codificar('Marcela amou-me durante quinze'), [dias, anos] = [' dias', ' anos'].map((x) => tok.id.get(x));
const inteiro = ultima(quinze); modelo.desligados = new Uint8Array(3072); assert.deepEqual(ultima(quinze), inteiro); modelo.desligados = null;
assert.equal(maior(inteiro), dias);

// 7. com poucos desligados ele passa a preferir "anos"; com a mesma quantidade de outros neurônios ativos, não
const op = await operar(modelo, quinze, anos, maior);
assert.equal(op.fim, 'ok'); assert.equal(op.favorita, dias); assert.equal(op.quais.length, 5); assert.equal(maior(ultima(quinze)), anos);
const operado = modelo.desligados; modelo.desligados = null; modelo.reiniciar(); let ativos; for (const id of quinze) ativos = modelo.passo(id).neuronios;
const outros = ativos.flatMap((v, c) => Array.from(v, (x, n) => [c * v.length + n, x])).filter(([n]) => !operado[n]).sort((a, b) => b[1] - a[1]).slice(0, 300);
for (let k = 0; k < 10; k++) { modelo.desligados = new Uint8Array(3072); for (let j = 0; j < 5; j++) modelo.desligados[outros[k * 30 + j * 6][0]] = 1; assert.equal(maior(ultima(quinze)), dias); }

// 8. operação que falha ou é cancelada deixa o cérebro como estava
modelo.desligados = null; assert.equal((await operar(modelo, quinze, dias, maior)).fim, 'ja');
assert.equal((await operar(modelo, quinze, tok.id.get('Û'), maior)).fim, 'falhou'); assert.equal(modelo.desligados, null);
assert.equal((await operar(modelo, quinze, anos, maior, { vale: () => false })).fim, 'cancelada'); assert.equal(modelo.desligados, null);

// 9. o link leva e traz a mesma operação, e recusa o que não faz sentido
assert.deepEqual(desempacotar('#' + empacotar(quinze, operado), info.config), { ids: quinze, desligados: operado });
for (const ruim of ['', '#operado=', '#operado=1_', '#operado=1..2_3', '#operado=zzz_1', '#operado=1_zzz', '#operado=1_1<b>', '#operado=' + Array(97).fill('1').join('.') + '_1']) assert.equal(desempacotar(ruim, info.config), null, ruim);

const t0 = performance.now(); modelo.reiniciar(); for (let i = 0; i < 100; i++) modelo.passo(ref.ids[i % ref.ids.length]);
console.log(`ok · maior diferença para o Python: ${pior.toExponential(1)} · ${((performance.now() - t0) / 100).toFixed(1)} ms por ficha`);
console.log('amostra: ' + ref.frase + conto(7));
