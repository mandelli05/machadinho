/* A cirurgia: acha os neurônios que fazem o modelo preferir uma palavra a outra e desliga o mínimo que encontrar.
   1. cada neurônio empurra as notas por um caminho direto (desce · ficha); a conta mede quem empurra a favorita e não a outra
   2. desliga os primeiros da lista, relê o trecho todo e confere se a favorita mudou de verdade. Se não mudou, desliga mais */

export const DEGRAUS = [1, 2, 3, 5, 8, 13, 21, 34, 55];

/* índices (camada × 768 + neurônio) de quem mais sustenta `favorita` contra `alvo`, do maior para o menor */
export function culpados(modelo, neuronios, favorita, alvo) {
  const { largura: d } = modelo.cfg, p = modelo.p, dir = new Float32Array(d);
  let media = 0;
  for (let i = 0; i < d; i++) media += dir[i] = p.nfg[i] * (p.ficha[favorita * d + i] - p.ficha[alvo * d + i]);
  media /= d; for (let i = 0; i < d; i++) dir[i] -= media;   /* a norma do fim tira a média, então ela não conta */
  const lista = [];
  neuronios.forEach((v, c) => {
    const W = p['b' + c + '.desce'];
    for (let n = 0; n < v.length; n++) {
      if (v[n] === 0) continue;
      let s = 0; for (let i = 0, k = n * d; i < d; i++, k++) s += W[k] * dir[i];
      if (s * v[n] > 0) lista.push([c * v.length + n, s * v[n]]);
    }
  });
  return lista.sort((a, b) => b[1] - a[1]).map((x) => x[0]);
}

const respirar = () => new Promise((r) => setTimeout(r));
async function ler(modelo, ids, vale) {
  modelo.reiniciar(); let r;
  for (let i = 0; i < ids.length; i++) { r = modelo.passo(ids[i]); if (i % 4 === 3) { await respirar(); if (!vale()) return null; } }
  return r;
}

/* `escolher` recebe as notas e diz qual é a favorita. No sucesso, o modelo fica operado e com o trecho já lido.
   `antes` roda com o trecho lido e o cérebro ainda como estava. `vale` devolve false para cancelar. */
export async function operar(modelo, ids, alvo, escolher, { antes = () => {}, aviso = () => {}, vale = () => true } = {}) {
  const era = modelo.desligados, r0 = await ler(modelo, ids, vale);
  if (!r0) return { fim: 'cancelada' };
  const favorita = escolher(r0.notas);
  if (favorita === alvo) return { fim: 'ja', favorita };
  antes(r0, favorita);
  const fila = culpados(modelo, r0.neuronios, favorita, alvo);
  for (const k of DEGRAUS) {
    if (k > fila.length) break;
    aviso(k);
    const quais = fila.slice(0, k), m = era ? era.slice() : new Uint8Array(r0.neuronios.length * r0.neuronios[0].length);
    for (const n of quais) m[n] = 1;
    modelo.desligados = m;
    const r = await ler(modelo, ids, vale);
    if (r && escolher(r.notas) === alvo) return { fim: 'ok', favorita, quais, r };
    if (!r) { modelo.desligados = era; return { fim: 'cancelada' }; }
  }
  modelo.desligados = era;
  return { fim: 'falhou', favorita };
}

/* a operação cabe num link: os pedaços do trecho e os neurônios desligados, em base 36 */
export const empacotar = (ids, desligados) => 'operado=' + [ids, [...desligados.keys()].filter((i) => desligados[i])].map((l) => l.map((n) => n.toString(36)).join('.')).join('_');
export function desempacotar(hash, cfg) {
  const m = /^#?operado=([0-9a-z.]+)_([0-9a-z.]+)$/.exec(hash); if (!m) return null;
  const total = cfg.camadas * 4 * cfg.largura, [ids, quais] = [m[1], m[2]].map((s) => s.split('.').map((n) => parseInt(n, 36)));
  const bom = (l, max, teto) => l.length <= max && l.every((n) => n >= 0 && n < teto);
  if (!bom(ids, 96, cfg.vocab) || !bom(quais, total, total)) return null;
  const desligados = new Uint8Array(total); for (const n of quais) desligados[n] = 1;
  return { ids, desligados };
}
