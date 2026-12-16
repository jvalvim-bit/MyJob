// Peças que todas as telas usam. Texto vindo dos sites de vaga entra sempre como texto puro, nunca como HTML.
export const $ = (s) => document.querySelector(s);
export function h(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (['value', 'checked', 'disabled', 'selected'].includes(k)) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...filhos.flat(9).filter((f) => f !== null && f !== undefined && f !== false));
  return e;
}
const TRACOS = {
  candidaturas: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17M9 15l2 2 4-4"/>', vagas: '<path d="M4 8.5h16v11H4zM8.5 8.5V5h7v3.5M4 13h16"/>',
  descartadas: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>', contas: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3"/>', dados: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c1-4 4-6 7.5-6s6.500 2 7.500 6"/>',
  curriculos: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>', ajustes: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  calendario: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/>', relogio: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3 2"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  certo: '<path d="M5 12.500l4.500 4.500L19 7"/>', olho: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>', sobe: '<path d="M6 14l6-6 6 6"/>', desce: '<path d="M6 10l6 6 6-6"/>', enviar: '<path d="M12 16V5M7.500 9L12 4.500 16.500 9M5 19.500h14"/>',
};
export const icone = (n) => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${TRACOS[n]}</svg>`; return t.content.firstChild; };

export async function api(rota, corpo) {
  const r = await fetch('/api/' + rota, corpo === undefined ? {} : corpo instanceof Blob ? { method: 'POST', headers: { 'x-nome': encodeURIComponent(corpo.name || '') }, body: corpo } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.erro || 'Algo deu errado');
  return j;
}
let relogioRecado;
export function recado(t) { const r = $('#recado'); r.textContent = t; if (r.matches(':popover-open')) r.hidePopover(); r.showPopover(); clearTimeout(relogioRecado); relogioRecado = setTimeout(() => r.hidePopover(), 5000); } // popover: fica na frente até de janela aberta
export const tentar = (f) => async (ev) => {
  ev?.preventDefault?.();
  const b = ev?.submitter || (ev?.currentTarget?.tagName === 'BUTTON' ? ev.currentTarget : null);
  if (b) b.disabled = true;
  try { await f(ev); } catch (e) { recado(e.message === 'Failed to fetch' ? 'O programa não respondeu. Feche e abra de novo.' : e.message); } finally { if (b) b.disabled = false; }
};
// ---------- textos e datas ----------
export const reais = (n) => 'R$ ' + Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
export const salario = (s) => !s ? null : s.min === null ? `Até ${reais(s.max)}` : s.min === s.max ? reais(s.max) : `${reais(s.min)} a ${reais(s.max)}`;
export const chaveDia = (d) => new Date(d).toLocaleDateString('sv-SE');
export const somaDias = (n, d = new Date()) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() + n); return x; };
export const diasAtras = (d) => Math.round((somaDias(0) - somaDias(0, d)) / 864e5);
export const faltam = (d) => { const n = diasAtras(d); return n <= 0 ? 'Hoje' : n === 1 ? 'Ontem' : `Há ${n} dias`; };
export const hora = (d) => new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
export const quando = (d) => diasAtras(d) <= 1 ? `${faltam(d)}, ${hora(d)}` : new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + `, ${hora(d)}`;
export const porExtenso = (d) => new Date(d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).replace('-feira', '');
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
export const MODELOS = { atendimento: 'Atendimento', vendas: 'Vendas', restaurante: 'Restaurante', administrativo: 'Administrativo', logistica: 'Estoque e logística', suporte: 'Suporte técnico', eventos: 'Eventos', geral: 'Geral' };
export const bicho = (classe = 'mascote') => { const t = document.createElement('template'); t.innerHTML = '<svg class="' + classe + '" viewBox="0 0 150 190" aria-hidden="true"><use href="#caramelo"/></svg>'; return t.content.firstChild; };
export const ossos = (n = 5) => h('section', { class: 'cartao' }, h('div', { class: 'ossos', role: 'status', 'aria-label': 'Carregando' }, Array.from({ length: n }, () => h('div', {}, [1, 2, 3].map(() => h('span', { class: 'osso', style: 'height:22px' }))))));
export const campo = (nome, rot, valor, dica, tipo = 'text') => h('label', { class: 'campo' }, h('span', {}, rot), h('input', { type: tipo, name: nome, id: 'c-' + nome, value: valor ?? '' }), dica && h('small', {}, dica));
export const caixa = (nome, rot, sim, dica) => h('label', { class: 'marca largo' }, h('input', { type: 'checkbox', name: nome, id: 'c-' + nome, checked: !!sim }), h('span', {}, rot, dica && h('small', {}, dica)));
/** Cartões de escolha única. */
export const opcoes = (lista, atual, ao) => h('div', { class: 'trio' }, lista.map(([id, titulo, texto]) => h('button', { type: 'button', class: 'carta-op', id: 'op-' + id, 'aria-pressed': String(id === atual), onclick: () => ao(id) }, h('b', {}, titulo), h('small', {}, texto))));
