// Onde procurar: cidades escolhidas, estados inteiros ou o Brasil todo.
import fs from 'node:fs';
import { norm, slug } from './util.js';

// Sigla: [nome, capital]
export const ESTADOS = {
  AC: ['Acre', 'Rio Branco'], AL: ['Alagoas', 'Maceió'], AP: ['Amapá', 'Macapá'], AM: ['Amazonas', 'Manaus'], BA: ['Bahia', 'Salvador'], CE: ['Ceará', 'Fortaleza'],
  DF: ['Distrito Federal', 'Brasília'], ES: ['Espírito Santo', 'Vitória'], GO: ['Goiás', 'Goiânia'], MA: ['Maranhão', 'São Luís'], MT: ['Mato Grosso', 'Cuiabá'],
  MS: ['Mato Grosso do Sul', 'Campo Grande'], MG: ['Minas Gerais', 'Belo Horizonte'], PA: ['Pará', 'Belém'], PB: ['Paraíba', 'João Pessoa'], PR: ['Paraná', 'Curitiba'],
  PE: ['Pernambuco', 'Recife'], PI: ['Piauí', 'Teresina'], RJ: ['Rio de Janeiro', 'Rio de Janeiro'], RN: ['Rio Grande do Norte', 'Natal'], RS: ['Rio Grande do Sul', 'Porto Alegre'],
  RO: ['Rondônia', 'Porto Velho'], RR: ['Roraima', 'Boa Vista'], SC: ['Santa Catarina', 'Florianópolis'], SP: ['São Paulo', 'São Paulo'], SE: ['Sergipe', 'Aracaju'], TO: ['Tocantins', 'Palmas'],
};
// Lista oficial do IBGE, guardada aqui para o programa funcionar sem consultar nada.
export const MUNICIPIOS = JSON.parse(fs.readFileSync(new URL('./municipios.json', import.meta.url), 'utf8'));
const UFS_DE = new Map();
for (const [uf, nomes] of Object.entries(MUNICIPIOS)) for (const n of nomes) { const k = norm(n); UFS_DE.set(k, [...(UFS_DE.get(k) || []), uf]); }
const UF_DO_ESTADO = new Map(Object.entries(ESTADOS).map(([uf, [nome]]) => [norm(nome), uf]));

// "São Luís/MA" -> { cidade, uf, estado }. Devolve null se a cidade não existe nesse estado.
export function lerLocal(texto) {
  const m = String(texto ?? '').match(/^\s*(.+?)\s*[/,-]\s*([A-Za-z]{2})\s*$/), uf = m?.[2].toUpperCase();
  const cidade = m && MUNICIPIOS[uf]?.find((c) => norm(c) === norm(m[1]));
  return cidade ? { cidade, uf, estado: ESTADOS[uf][0] } : null;
}
export const escreverLocal = ({ cidade, uf }) => `${cidade}/${uf}`;

// O que cada site vai procurar: uma busca por cidade, por estado ou no país todo.
export function alvos(cfg) {
  const a = cfg.alcance === 'brasil' ? [{ tipo: 'brasil' }]
    : cfg.alcance === 'estados' ? cfg.estados.map((uf) => ({ tipo: 'estado', uf, estado: ESTADOS[uf][0], capital: ESTADOS[uf][1] }))
      : cfg.locais.map(lerLocal).filter(Boolean).map((l) => ({ tipo: 'cidade', ...l }));
  return cfg.aceitarRemoto && cfg.alcance !== 'brasil' ? [...a, { tipo: 'remoto' }] : a;
}
export const nomeAlvo = (a) => a.tipo === 'cidade' ? a.cidade : a.tipo === 'estado' ? a.estado : a.tipo === 'remoto' ? 'home office' : 'Brasil';
export function nomeRegiao(cfg) {
  if (cfg.alcance === 'brasil') return 'Brasil todo';
  const n = cfg.alcance === 'estados' ? cfg.estados.map((uf) => ESTADOS[uf][0]) : cfg.locais.map((l) => lerLocal(l)).filter(Boolean).map((l) => cfg.locais.length > 1 ? l.cidade : `${l.cidade}, ${l.uf}`);
  return (n.length > 2 ? `${n[0]} e mais ${n.length - 1}` : n.join(' e ')) + (cfg.aceitarRemoto ? ' + home office' : '');
}

// Separa "São Luís - MA", "Sao Luis", "São Luís do Maranhão", "Centro, São Luís/MA", "Sao Paulo - São Paulo", "São Paulo + 26 cidades".
function separar(local) {
  let l = norm(local).replace(/\s*\+\s*\d+ cidades?.*$/, '').replace(/[()]/g, ' ').trim(), uf = null;
  const sigla = l.match(/[-/,\s]\s*([a-z]{2})$/)?.[1]?.toUpperCase();
  if (sigla && ESTADOS[sigla] && /[-/,]\s*[a-z]{2}$/.test(l)) { uf = sigla; l = l.replace(/\s*[-/,]\s*[a-z]{2}$/, ''); }
  let partes = l.split(/\s+-\s+|\s*[/,]\s*/).filter(Boolean);
  if (!uf && partes.length > 1 && UF_DO_ESTADO.has(partes.at(-1))) uf = UF_DO_ESTADO.get(partes.pop());
  // "São Luís do Maranhão" é São Luís; "São Luís Gonzaga do Maranhão" é outra cidade, com esse nome na lista oficial.
  partes = partes.map((p) => {
    if (UFS_DE.has(p)) return p;
    const fim = [...UF_DO_ESTADO].find(([nome]) => new RegExp(`\\s(do|de|da)\\s${nome}$`).test(p));
    if (!fim) return p;
    uf ??= fim[1];
    return p.replace(new RegExp(`\\s(do|de|da)\\s${fim[0]}$`), '');
  });
  return { partes, uf };
}
/** true = está na sua região, false = não está, null = o anúncio não diz. */
export function cidadeOk(local, cfg) {
  const l = norm(local);
  if (!l) return null;
  if (cfg.alcance === 'brasil') return true;
  if (/\b(home ?office|remot[oa]|teletrabalho)\b/.test(l)) return !!cfg.aceitarRemoto;
  const { partes, uf } = separar(local);
  if (cfg.alcance === 'estados') return uf ? cfg.estados.includes(uf) : partes.some((p) => UFS_DE.get(p)?.some((x) => cfg.estados.includes(x)));
  return cfg.locais.map(lerLocal).filter(Boolean).some((a) => (!uf || uf === a.uf) && partes.includes(norm(a.cidade)));
}
const semZ = (s) => s.replace(/z/g, 's'); // "São Luiz" também é São Luís
/** O site diz que é na sua cidade, mas o título diz outra: "Vendedor Imperatriz - MA". Devolve "Imperatriz/MA", ou null.
 *  Só vale cidade seguida da sigla do estado: sozinha, "Central" ou "Natal" pode ser outra coisa. */
export function outraCidade(titulo, cfg) {
  if (cfg.alcance === 'brasil') return null;
  const t = norm(titulo), minhas = cfg.alcance === 'estados' ? [] : cfg.locais.map(lerLocal).filter(Boolean);
  if (minhas.some((a) => semZ(t).includes(semZ(norm(a.cidade))))) return null;
  for (const m of t.matchAll(/[\s/,(–-]+([a-z]{2})(?![a-z0-9])/g)) {
    const uf = m[1].toUpperCase(); if (!ESTADOS[uf] || (cfg.alcance === 'estados' && cfg.estados.includes(uf))) continue;
    const palavras = t.slice(0, m.index).split(/\s+/).slice(-6);
    for (let i = 0; i < palavras.length; i++) { // a mais comprida primeiro
      const k = palavras.slice(i).join(' ').replace(/^[^a-z]+/, ''), cidade = k && MUNICIPIOS[uf].find((c) => norm(c) === k);
      if (cidade) return `${cidade}/${uf}`;
    }
  }
  return null;
}
export { slug };
