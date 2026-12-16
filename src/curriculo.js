// Monta um currículo de uma página para cada tipo de vaga, a partir do que você escreveu em "Currículo".
// Regra da casa: só reorganiza e destaca o que você informou. Nunca inventa experiência.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { DADOS, RAIZ, lerJson, gravarJson, db } from './banco.js';
import { AREAS, CATEGORIAS } from './filtro.js';
import { slug, hash, norm, umaLinha, limpar } from './util.js';

const PASTA = path.join(DADOS, 'curriculos');
export const CATEGORIAS_CV = AREAS;
const OBJETIVOS = { atendimento: 'Atendimento ao público', vendas: 'Vendas e atendimento ao cliente', restaurante: 'Atendimento em salão e restaurante', administrativo: 'Área administrativa', logistica: 'Estoque, reposição e logística', suporte: 'Suporte técnico e atendimento a usuários', eventos: 'Eventos e produção audiovisual', geral: '' };

// Quem já usava o programa tinha os textos de cada tipo de vaga dentro do código. Agora ficam nos dados.
{
  const cv = lerJson('curriculo.json'), arq = path.join(RAIZ, 'modelo', 'curriculo.json');
  if (cv.experiencias && !cv.modelos && fs.existsSync(arq)) {
    const base = JSON.parse(fs.readFileSync(arq, 'utf8'));
    const mesmas = Object.keys(base.experiencias || {}).every((id) => cv.experiencias[id]?.empresa === base.experiencias[id].empresa);
    gravarJson('curriculo.json', { ...cv, modelos: mesmas ? base.modelos : {} });
  }
}

const tem = (o, k) => !!o && Object.hasOwn(o, k);
const textoExp = (e) => norm(`${e.cargo} ${e.empresa} ${(e.itens || []).join(' ')}`);
const combina = (cat, e) => { const re = CATEGORIAS.find(([id]) => id === cat)?.[1]; return re ? (textoExp(e).match(new RegExp(re, 'g')) || []).length : 0; };
/** Modelo de uma categoria: o seu texto, ou um montado pela relação de cada experiência com a vaga. */
export function modeloDe(cat, cv = lerJson('curriculo.json')) {
  const m = cv.modelos?.[cat] || {}, exps = cv.experiencias || {}, geral = cv.modelos?.geral || {};
  let ordem = m.exp?.length ? m.exp.filter(([id]) => tem(exps, id))
    : Object.entries(exps).map(([id, e], i) => ({ id, n: combina(cat, e), i })).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, 5).map((x, i) => [x.id, i < 2 ? 3 : 2]);
  // Cada tipo escolhe quais mostrar. Em que ordem, quem manda é você, se preferir a da sua lista.
  if (cv.ordem === 'lista') { const lista = Object.keys(exps); ordem = [...ordem].sort((a, b) => lista.indexOf(a[0]) - lista.indexOf(b[0])); }
  const hab = m.hab?.length ? m.hab.filter((h) => tem(cv.habilidades, h)) : Object.keys(cv.habilidades || {}).slice(0, 7);
  return { objetivo: m.objetivo ?? OBJETIVOS[cat] ?? '', resumo: m.resumo || geral.resumo || '', exp: ordem, hab };
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ESTILOS = {
  classico: { fonte: '"Segoe UI",Calibri,Arial,sans-serif', cor: '#1d2126', risco: '#b9c0c7', extra: '' },
  verde: { fonte: '"Segoe UI",Calibri,Arial,sans-serif', cor: '#1f2b28', risco: '#8fc3b9', extra: 'h1{color:#245048}h2{color:#2d6b60}' },
  serifa: { fonte: 'Georgia,"Times New Roman",serif', cor: '#23211e', risco: '#c4bcae', extra: 'body{font-size:9.7pt}' },
};
export const ESTILOS_CV = Object.keys(ESTILOS);

export function montarHtml(categoria, perfil = lerJson('perfil.json'), cv = lerJson('curriculo.json'), mostrarSuperior = db.config.mostrarSuperior) {
  const m = modeloDe(AREAS.includes(categoria) ? categoria : 'geral', cv), e0 = ESTILOS[cv.estilo] || ESTILOS.classico;
  const exps = m.exp.map(([id, n]) => [cv.experiencias[id], n]);
  const formacao = (cv.formacao || []).filter((f) => mostrarSuperior || !f.superior);
  const contato = [perfil.telefone, perfil.email, [perfil.bairro, perfil.cidade && `${perfil.cidade}/${perfil.uf}`].filter(Boolean).join(', '), perfil.cnh && `CNH ${perfil.cnh}`, perfil.linkedin].filter(Boolean);
  const bloco = (t, c) => c ? `<h2>${t}</h2>${c}` : '';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Currículo – ${esc(perfil.nome)}</title><style>
@page{size:A4;margin:12mm 16mm}
*{box-sizing:border-box;margin:0;padding:0}
body{font:10pt/1.36 ${e0.fonte};color:${e0.cor}}
h1{font-size:20pt;font-weight:600;letter-spacing:-.2pt;line-height:1.15}
.contato{margin-top:3pt;color:#4a525b;font-size:10pt}
.contato span+span::before{content:"·";margin:0 5pt;color:#9aa1a9}
h2{font-size:11.5pt;font-weight:600;margin:10pt 0 4pt;padding-bottom:2pt;border-bottom:.7pt solid ${e0.risco}}
.exp{margin-bottom:5.5pt;break-inside:avoid}
.linha{display:flex;justify-content:space-between;gap:12pt}
.cargo{font-weight:600}.periodo{color:#4a525b;white-space:nowrap}
.empresa{color:#4a525b}
ul{margin:1.5pt 0 0 13pt}li{margin-bottom:1pt}
${e0.extra}
/* só na prévia: mesma margem do papel, e um aviso quando passa de uma página (a animação só existe se houver o que rolar) */
@media screen{html{scrollbar-width:none}body{padding:12mm 16mm}body::after{content:"Passou de uma página. Role para ver o resto.";position:fixed;left:0;right:0;bottom:0;padding:14px;text-align:center;font:600 21px "Segoe UI",sans-serif;background:#fbe7b2;color:#5e4300;visibility:hidden;animation:passou 1ms linear both;animation-timeline:scroll(root)}}
@keyframes passou{from,to{visibility:visible}}
</style></head><body>
<h1>${esc(perfil.nome)}</h1>
<p class="contato">${contato.map((c) => `<span>${esc(c)}</span>`).join('')}</p>
${bloco('Objetivo', m.objetivo && `<p>${esc(m.objetivo)}</p>`)}
${bloco('Resumo', m.resumo && `<p>${esc(m.resumo)}</p>`)}
${bloco('Experiência', exps.map(([e, n]) => `<div class="exp"><div class="linha"><span class="cargo">${esc(e.cargo)}</span><span class="periodo">${esc(e.periodo)}</span></div><div class="empresa">${esc(e.empresa)}</div>${e.itens?.length ? `<ul>${e.itens.slice(0, n).map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}</div>`).join(''))}
${bloco('Formação', formacao.map((f) => `<div class="linha"><span><b style="font-weight:600">${esc(f.titulo)}</b>${f.local ? `, ${esc(f.local)}` : ''}</span><span class="periodo">${esc(f.periodo)}</span></div>`).join(''))}
${bloco('Habilidades', m.hab.length && `<ul>${m.hab.map((h) => `<li>${esc(cv.habilidades[h])}</li>`).join('')}</ul>`)}
</body></html>`;
}

// ---------- o que você edita no programa ----------
const nomeId = (t, usados) => { const b = slug(t).slice(0, 24) || 'item'; let id = `n-${b}`, i = 2; while (usados.has(id)) id = `n-${b}-${i++}`; usados.add(id); return id; };
/** Recebe listas da tela e grava no formato interno, mantendo os modelos coerentes com o que existe. */
export function arrumarCurriculo(novo, antes = lerJson('curriculo.json')) {
  const usados = new Set([...Object.keys(antes.experiencias || {}), ...Object.keys(antes.habilidades || {})]);
  const lista = (x) => (Array.isArray(x) ? x.filter((i) => i !== null && i !== undefined) : []);
  const experiencias = {}, habilidades = {};
  for (const e of lista(novo.experiencias).slice(0, 20)) {
    const cargo = umaLinha(e.cargo).slice(0, 120), empresa = umaLinha(e.empresa).slice(0, 120);
    if (!cargo && !empresa) continue;
    const id = tem(antes.experiencias, e.id) && !tem(experiencias, e.id) ? e.id : nomeId(cargo || empresa, usados);
    experiencias[id] = { empresa, cargo, periodo: umaLinha(e.periodo).slice(0, 60), itens: lista(e.itens).map((i) => umaLinha(i).replace(/^[•\-–*]\s*/, '').slice(0, 400)).filter(Boolean).slice(0, 10) };
  }
  for (const h of lista(novo.habilidades).slice(0, 30)) { const t = umaLinha(h.texto).slice(0, 300); if (t) habilidades[tem(antes.habilidades, h.id) && !tem(habilidades, h.id) ? h.id : nomeId(t, usados)] = t; }
  const formacao = lista(novo.formacao).slice(0, 12).map((f) => ({ titulo: umaLinha(f.titulo).slice(0, 160), local: umaLinha(f.local).slice(0, 120), periodo: umaLinha(f.periodo).slice(0, 60), superior: !!f.superior })).filter((f) => f.titulo);
  const modelos = {};
  for (const cat of AREAS) {
    const a = antes.modelos?.[cat] || {}, n = novo.modelos?.[cat] || {};
    const m = { objetivo: umaLinha(n.objetivo ?? a.objetivo ?? '').slice(0, 160), resumo: limpar(n.resumo ?? a.resumo ?? '').slice(0, 1200) };
    // Experiência nova entra nos modelos que já tinham escolha própria: na frente se for da área, no fim se não for.
    // Se não sobrou nenhuma das antigas (currículo trocado inteiro), o programa volta a escolher sozinho.
    const ficam = (a.exp || []).filter(([id]) => tem(experiencias, id));
    if (ficam.length) {
      const novas = Object.keys(experiencias).filter((id) => !tem(antes.experiencias, id));
      const rel = novas.filter((id) => combina(cat, experiencias[id])), outras = novas.filter((id) => !rel.includes(id));
      m.exp = [...rel.map((id) => [id, 3]), ...ficam, ...outras.map((id) => [id, 2])].slice(0, Math.max(6, a.exp.length));
      // Você tirou alguma e o modelo ficou quase vazio: completa com as que sobraram na lista.
      if (ficam.length < a.exp.length) for (const id of Object.keys(experiencias)) if (m.exp.length < 3 && !m.exp.some(([x]) => x === id)) m.exp.push([id, 2]);
    }
    const habFicam = (a.hab || []).filter((h) => tem(habilidades, h));
    if (habFicam.length) m.hab = [...habFicam, ...Object.keys(habilidades).filter((h) => !tem(antes.habilidades, h))];
    modelos[cat] = m;
  }
  const ordem = novo.ordemDaLista === undefined ? antes.ordem || 'auto' : novo.ordemDaLista ? 'lista' : 'auto';
  return { experiencias, formacao, habilidades, modelos, ordem, estilo: ESTILOS_CV.includes(novo.estilo) ? novo.estilo : antes.estilo || 'classico' };
}
/** Formato da tela: tudo em listas, cada item com seu id. */
export function curriculoParaTela(cv = lerJson('curriculo.json')) {
  return {
    experiencias: Object.entries(cv.experiencias || {}).map(([id, e]) => ({ id, ...e })), formacao: cv.formacao || [], estilo: cv.estilo || 'classico', ordemDaLista: cv.ordem === 'lista',
    habilidades: Object.entries(cv.habilidades || {}).map(([id, texto]) => ({ id, texto })),
    modelos: Object.fromEntries(AREAS.map((c) => { const m = modeloDe(c, cv); return [c, { objetivo: m.objetivo, resumo: cv.modelos?.[c]?.resumo || '' }]; })),
  };
}

// ---------- o seu próprio arquivo ----------
const FICHA = 'meu-curriculo.json';
export const meuArquivo = () => { const f = lerJson(FICHA); return f.nome && fs.existsSync(path.join(DADOS, f.arquivo)) ? { ...f, caminho: path.join(DADOS, f.arquivo) } : null; };
export function guardarMeuArquivo(nome, dados) {
  const arquivo = `meu-curriculo${/\.docx$/i.test(nome) ? '.docx' : '.pdf'}`, novo = path.join(DADOS, 'meu-curriculo.novo');
  fs.writeFileSync(novo, dados); // primeiro grava o novo: se faltar espaço, o antigo continua valendo
  tirarMeuArquivo();
  fs.renameSync(novo, path.join(DADOS, arquivo));
  gravarJson(FICHA, { nome: path.basename(nome), arquivo, tamanho: dados.length, em: new Date().toISOString() });
  return meuArquivo();
}
export function tirarMeuArquivo() {
  const m = meuArquivo();
  if (m) fs.rmSync(m.caminho, { force: true });
  // A cópia usada nos envios vai embora junto. Se um site estiver lendo o arquivo agora, ela sai na próxima vez.
  try { fs.rmSync(path.join(PASTA, 'meu'), { recursive: true, force: true }); } catch { /* em uso */ }
  gravarJson(FICHA, {});
}

const emAndamento = new Map();
/** Arquivo que vai para a vaga: o adaptado, ou o seu, conforme a escolha em "Currículo". */
export async function arquivoPara(categoria) {
  const meu = db.config.curriculoEnvio === 'meu' && meuArquivo();
  if (!meu) return gerarPdf(categoria);
  const pasta = path.join(PASTA, 'meu'), para = path.join(pasta, meu.nome.replace(/[<>:"/\\|?*]/g, '-'));
  fs.mkdirSync(pasta, { recursive: true }); fs.copyFileSync(meu.caminho, para);
  return para;
}
// O arquivo muda de pasta quando perfil ou currículo mudam, então nunca sai versão velha.
export async function gerarPdf(categoria) {
  const cat = AREAS.includes(categoria) ? categoria : 'geral';
  const html = montarHtml(cat);
  const nome = slug(lerJson('perfil.json').nome || 'candidato').split('-').slice(0, 2).join('-');
  const pasta = path.join(PASTA, hash(html));
  const arq = path.join(pasta, `curriculo-${nome}-${cat}.pdf`);
  if (fs.existsSync(arq)) return arq;
  if (!emAndamento.has(arq)) emAndamento.set(arq, (async () => {
    fs.mkdirSync(pasta, { recursive: true });
    const nav = await chromium.launch({ channel: 'chrome', headless: true }).catch((e) => { emAndamento.delete(arq); throw /is not found|doesn't exist/i.test(e.message) ? new Error('Não achei o Google Chrome instalado neste computador.') : e; });
    try {
      const pg = await nav.newPage();
      await pg.setContent(html);
      await pg.pdf({ path: arq, format: 'A4', preferCSSPageSize: true, printBackground: true });
    } finally { await nav.close(); emAndamento.delete(arq); }
    return arq;
  })());
  return emAndamento.get(arq);
}

export function textoEmail(vaga, perfil = lerJson('perfil.json')) {
  const m = modeloDe(AREAS.includes(vaga.categoria) ? vaga.categoria : 'geral');
  return {
    assunto: `Currículo – ${vaga.titulo} – ${perfil.nome}`,
    corpo: `Olá,\n\nTenho interesse na vaga de ${vaga.titulo}${vaga.empresa && vaga.empresa !== 'Confidencial' ? ` na ${vaga.empresa}` : ''} e envio meu currículo em anexo.\n\n${m.resumo ? m.resumo + '\n\n' : ''}Moro em ${perfil.cidade} e fico à disposição para entrevista.\n\nAtenciosamente,\n${perfil.nome}\n${perfil.telefone}\n${perfil.email}`,
  };
}
