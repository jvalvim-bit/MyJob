// Um bloco por site de vagas. Todos usam só páginas públicas, com pausa entre acessos,
// e o programa se identifica como o que é. Se um site recusar, ele é pulado.
import * as cheerio from 'cheerio';
import { limpar, umaLinha, slug } from './util.js';
import { extrairSalario, extrairContrato } from './filtro.js';

const CABECALHOS = { 'User-Agent': 'BuscadorDeVagasPessoal/1.0', 'Accept-Language': 'pt-BR,pt;q=0.9' };
// Trabalha Brasil e BNE são do mesmo grupo e limitam mais o ritmo.
const PAUSAS = { trabalhabrasil: 5000, bne: 2500 };
const pausa = (id) => PAUSAS[id] ?? 1500;

export async function baixar(url) {
  const r = await fetch(url, { headers: CABECALHOS, signal: AbortSignal.timeout(30000), redirect: 'follow' });
  if (!r.ok) throw Object.assign(new Error(`o site respondeu ${r.status}`), { codigo: r.status });
  return { html: await r.text(), url: r.url };
}

function jobPosting($) {
  for (const e of $('script[type="application/ld+json"]').get()) {
    const bruto = $(e).text();
    if (!bruto.includes('JobPosting')) continue;
    try {
      const j = JSON.parse(bruto.replace(/[\u0000-\u001f]+/g, ' '));
      const item = [j, ...(Array.isArray(j) ? j : []), ...(j['@graph'] || [])].find((x) => x?.['@type'] === 'JobPosting');
      if (item) return item;
    } catch { /* JSON quebrado no site: segue sem ele */ }
  }
  return null;
}
function htmlParaTexto(h) {
  const $ = cheerio.load(`<div id="x">${String(h ?? '').replace(/<(br|\/p|\/li|\/h\d|\/div)[^>]*>/gi, '\n').replace(/<li[^>]*>/gi, '• ')}</div>`);
  return limpar($('#x').text());
}
const textoDe = ($, sel) => { const c = $(sel).first().clone(); c.find('script,style,svg').remove(); return htmlParaTexto(c.html() || ''); };
const dataIso = (s) => { const d = s ? new Date(s) : null; return d && !isNaN(d) ? d.toISOString() : null; };

// Leitura de detalhe comum a todos: JSON-LD quando existe, com ajustes de cada site.
function detalheBase($) {
  const j = jobPosting($);
  const end = [].concat(j?.jobLocation || [])[0]?.address;
  return {
    titulo: j?.title ? umaLinha(j.title) : null,
    empresa: j?.hiringOrganization?.name ? umaLinha(j.hiringOrganization.name) : null,
    descricao: j?.description ? htmlParaTexto(j.description) : '',
    publicada: dataIso(j?.datePosted),
    local: end?.addressLocality ? `${umaLinha(end.addressLocality)}${end.addressRegion ? ' - ' + umaLinha(end.addressRegion) : ''}` : null,
    tipoBruto: [].concat(j?.employmentType || []).join(' '),
  };
}

// urlBusca(termo, alvo, página): o alvo vem de regiao.js. Devolve null quando o site não sabe buscar daquele jeito.
// conferir: página que só abre direto para quem está logado. login: endereço que significa "entre na sua conta", quando o padrão geral do robô não serve.
const cidadeUf = (a) => `${slug(a.cidade ?? a.capital)}-${a.uf.toLowerCase()}`; // sem busca por estado, vai na capital
// semJanela: conferido que o site funciona com o Chrome sem janela nenhuma. O BNE não aceita.
export const FONTES = {
  infojobs: {
    nome: 'InfoJobs', semJanela: true,
    casa: 'https://www.infojobs.com.br/', entrar: 'https://www.infojobs.com.br/', dominio: /(^|\.)infojobs\.com\.br$/,
    conferir: 'https://www.infojobs.com.br/',
    urlBusca: (termo, a, p) => a.tipo === 'remoto' ? null : `https://www.infojobs.com.br/vagas-de-emprego-${slug(termo)}${a.tipo === 'cidade' ? `-em-${slug(a.cidade)},-${a.uf.toLowerCase()}` : a.tipo === 'estado' ? `-em-${slug(a.estado)}` : ''}.aspx${p > 1 ? `?page=${p}` : ''}`,
    lerBusca: ($) => $('.js_rowCard').map((_, e) => {
      const c = $(e), href = c.find('.js_cardLink').attr('data-href') || c.find('a[href*="/vaga-de-"]').attr('href');
      const local = c.find('.mb-8').filter((_, x) => /[A-Z]{2}\s*(,|$)|Todo Brasil|home office/i.test($(x).clone().children().remove().end().text())).first().clone().children().remove().end().text();
      return {
        idExterno: c.find('[data-id]').attr('data-id'), url: href && new URL(href, 'https://www.infojobs.com.br').href,
        titulo: umaLinha(c.find('.js_vacancyTitle').text()), empresa: umaLinha(c.find('.text-body a.text-body').first().text()) || 'Confidencial',
        local: umaLinha(local).replace(/,$/, ''), salarioTexto: (c.text().match(/R\$\s*[\d.]+,\d{2}(\s*(a|-)\s*R\$\s*[\d.]+,\d{2})?/) || [''])[0],
        resumo: umaLinha(c.find('.text-medium').last().text()), publicada: dataIso(c.find('.js_date').attr('data-value')),
      };
    }).get(),
    lerDetalhe: ($) => {
      const b = detalheBase($);
      const cab = umaLinha($('.js_vacancyHeaderTitle').first().parent().parent().text());
      return { ...b, contratoTexto: (b.descricao.match(/Regime de contrata[çc][ãa]o[^\n]*/i) || [''])[0],
        salarioTexto: (cab.match(/R\$\s*[\d.]+(,\d{2})?(\s*(a|-)\s*R\$\s*[\d.]+(,\d{2})?)?/) || [''])[0] };
    },
    botao: '.js_btApplyVacancy',
  },

  trabalhabrasil: {
    nome: 'Trabalha Brasil', semJanela: true,
    casa: 'https://www.trabalhabrasil.com.br/', entrar: 'https://www.trabalhabrasil.com.br/Login?tipoPerfil=Candidato', dominio: /(^|\.)trabalhabrasil\.com\.br$/,
    conferir: 'https://www.trabalhabrasil.com.br/',
    urlBusca: (termo, a, p) => a.tipo === 'remoto' ? null : `https://www.trabalhabrasil.com.br/vagas-de-emprego${a.tipo === 'brasil' ? '' : `-em-${cidadeUf(a)}`}/${slug(termo)}${p > 1 ? `?pagina=${p}` : ''}`,
    lerBusca: ($) => $('article.job-card').map((_, e) => {
      const c = $(e); c.find('svg').remove();
      return { idExterno: c.attr('data-job-id'), url: new URL(c.find('a.job-link').attr('href'), 'https://www.trabalhabrasil.com.br').href,
        titulo: umaLinha(c.find('.job-title').text()).replace(/^Vaga de /i, ''), empresa: umaLinha(c.find('.job-company').text()) || 'Confidencial',
        local: umaLinha(c.find('.job-location').text()), salarioTexto: (c.text().match(/R\$\s*[\d.,]+(\s*(a|-)\s*R\$\s*[\d.,]+)?/) || [''])[0],
        contratoTexto: umaLinha(c.find('.employment-type').text()), resumo: '' };
    }).get(),
    lerDetalhe: ($) => {
      const info = (n) => umaLinha($('.info-item').filter((_, x) => umaLinha($(x).find('strong').text()) === n).first().find('span').text());
      // O salário do JSON-LD deste site é estimativa deles, não do anúncio; vale só o que aparece na tela.
      const b = detalheBase($);
      return { ...b, descricao: textoDe($, '#description-content') || b.descricao, salarioTexto: info('Salário'), contratoTexto: info('Contrato') };
    },
    botao: '.candidate-btn--header, .candidate-btn',
  },

  bne: {
    nome: 'BNE',
    casa: 'https://www.bne.com.br/', entrar: 'https://www.bne.com.br/pf/login', dominio: /(^|\.)bne\.com\.br$/,
    conferir: 'https://www.bne.com.br/sala-vip', login: /id-pf-sts|\/pf\/login|RegisterSimplified/i,
    urlBusca: (termo, a, p) => a.tipo === 'remoto' ? null : `https://www.bne.com.br/vagas-de-emprego-para-${slug(termo)}${a.tipo === 'brasil' ? '' : `-em-${cidadeUf(a)}`}${p > 1 ? `?Page=${p}` : ''}`,
    lerBusca: ($) => $('[data-job-id-candidate]').map((_, e) => {
      const h = $(e), c = h.parent(), itens = c.find('.info__vaga-item').map((_, x) => { const y = $(x).clone(); y.find('svg').remove(); return umaLinha(y.text()); }).get();
      return { idExterno: h.attr('data-job-id-candidate'), url: h.find('a.card__link').attr('href'), titulo: umaLinha(h.find('a.card__link').text()).replace(/^Vaga De /i, ''),
        empresa: itens[1] || 'Confidencial', local: itens.find((i) => /\/\s*[A-Z]{2}$/.test(i)) || '', salarioTexto: itens.find((i) => /R\$/.test(i)) || '',
        resumo: umaLinha(c.find('.job__description-text').text()) };
    }).get(),
    lerDetalhe: ($) => {
      const campo = (n) => { const s = $('strong').filter((_, x) => umaLinha($(x).text()) === n).first(); return umaLinha(s.parent().text()).replace(n, '').trim().slice(0, 60); };
      return { ...detalheBase($), salarioTexto: campo('Salário:'), contratoTexto: campo('Contrato:') };
    },
    botao: 'button.job__btn__default.applyVacancy',
  },

  vagas: {
    nome: 'Vagas.com', semJanela: true,
    casa: 'https://www.vagas.com.br/', entrar: 'https://www.vagas.com.br/login-candidatos', dominio: /(^|\.)vagas\.com\.br$/,
    conferir: 'https://www.vagas.com.br/meu-curriculo',
    urlBusca: (termo, a, p) => p > 1 || a.tipo === 'remoto' ? null : `https://www.vagas.com.br/vagas-de-${slug(termo)}${a.tipo === 'cidade' ? `-em-${cidadeUf(a)}` : a.tipo === 'estado' ? `-em-${slug(a.estado)}` : ''}`,
    lerBusca: ($) => $('li.vaga').map((_, e) => {
      const c = $(e), a = c.find('.cargo a'), l = c.find('.vaga-local').clone(); l.find('.tooltip-place').remove();
      const [dd, mm, aa] = umaLinha(c.find('.data-publicacao').text()).split('/');
      return { idExterno: a.attr('data-id-vaga'), url: new URL(a.attr('href'), 'https://www.vagas.com.br').href, titulo: umaLinha(a.attr('title') || a.text()),
        empresa: umaLinha(c.find('.emprVaga').text()) || 'Confidencial', local: umaLinha(l.text()), resumo: umaLinha(c.find('.detalhes').text()), publicada: aa ? dataIso(`${aa}-${mm}-${dd}`) : null };
    }).get(),
    lerDetalhe: ($) => ({ ...detalheBase($), salarioTexto: umaLinha($('.infoVaga li').first().text()), contratoTexto: umaLinha($('.info-modelo-contratual').first().text()) }),
    botao: 'a[data-testeid="bt-tenho-interesse"], a.btn-apply-wrapper',
  },

  gupy: {
    nome: 'Gupy', semJanela: true,
    casa: 'https://portal.gupy.io/', entrar: 'https://portal.gupy.io/my/applications', tituloDentro: /^Minhas candidaturas\b/i, dominio: /(^|\.)gupy\.io$/,
    conferir: 'https://portal.gupy.io/my/applications', login: /\/candidates\/(signin|signup|passwordless-signin|forgot-password)\b/i,
    urlBusca: (termo, a, p) => `https://portal.gupy.io/job-search/term=${encodeURIComponent(termo)}${a.estado ? `&state=${encodeURIComponent(a.estado)}` : ''}${a.tipo === 'cidade' ? `&city=${encodeURIComponent(a.cidade)}` : a.tipo === 'remoto' ? '&workplaceTypes[]=remote' : ''}&page=${p}`,
    lerBusca: ($) => {
      const n = $('#__NEXT_DATA__').text();
      const lista = n ? JSON.parse(n)?.props?.pageProps?.initialJobList?.data ?? [] : [];
      return lista.map((j) => ({ idExterno: String(j.id), url: j.jobUrl, titulo: umaLinha(j.name), empresa: umaLinha(j.careerPageName), local: j.city ? `${j.city} - ${j.state}` : (j.workplaceType === 'remote' ? 'Remoto' : ''),
        contratoTexto: j.type, resumo: umaLinha(j.description).slice(0, 400), descricao: limpar(j.description), publicada: dataIso(j.publishedDate) }));
    },
    lerDetalhe: ($) => { const b = detalheBase($); return { ...b, contratoTexto: '', salarioTexto: '' }; },
    botao: 'a#fixed-applyButton, a[data-testid="job-cta-link"], a[data-testid="apply-link"], a[href*="/candidates/jobs/"][href*="/apply"]',
    // Depois do "Candidatar-se" o Gupy leva a telas próprias, várias só com um botão e nenhum campo:
    // "Olá, vamos continuar sua candidatura?" > dados adicionais > perguntas da empresa > finalizar.
    etapas: /\/candidates\/(jobs|applications)\//,
    botaoEtapa: /^(finalizar( candidatura)?|enviar( respostas( do formul[áa]rio de perguntas)?)?|enviar assim mesmo|responder agora|salvar e continuar|continuar( candidatura)?)$/i,
    painel: /acompanhe abaixo o andamento de cada etapa/i, // só aparece para quem já está na vaga
    ajuda: [[/voc[êe] precisa preencher seu curr[íi]culo/i, 'Complete seu currículo no Gupy', 'O Gupy só aceita candidatura com o currículo de lá preenchido. É uma vez só, e vale para todas as empresas. Clique em "Preencher currículo" na janela do Chrome, vá até o fim e depois continue aqui.']],
  },
};

export function fonteDaUrl(url) {
  try { const h = new URL(url).hostname; return Object.keys(FONTES).find((k) => FONTES[k].dominio.test(h)) || null; } catch { return null; }
}

export async function buscarPagina(id, termo, alvo, pagina) {
  const url = FONTES[id].urlBusca(termo, alvo, pagina);
  if (!url) return [];
  const { html } = await baixar(url);
  return FONTES[id].lerBusca(cheerio.load(html)).filter((v) => v.url && v.titulo).map((v) => ({ ...v, fonte: id }));
}

export function completar(v) {
  v.salario = extrairSalario(v.salarioTexto, v.descricao);
  v.contrato = extrairContrato(v.contratoTexto) || extrairContrato(v.tipoBruto) || extrairContrato((String(v.descricao).match(/[^\n.]*\b(CLT|contrata[çc][ãa]o|v[íi]nculo|PJ|tempor[áa]ri[oa]|intermitente)\b[^\n.]*/gi) || []).join(' '));
  v.emailContato = (String(v.descricao).match(/[\w.+-]+@[\w-]+\.[\w.-]*\w/) || [null])[0];
  return v;
}

export async function detalhar(v) {
  const { html } = await baixar(v.url);
  const $ = cheerio.load(html);
  const d = v.fonte && FONTES[v.fonte] ? FONTES[v.fonte].lerDetalhe($) : detalheBase($);
  for (const [k, x] of Object.entries(d)) {
    if (!x) continue;
    if (['titulo', 'empresa', 'local', 'publicada'].includes(k) && v[k] && v[k] !== 'Confidencial') continue; // o card já é confiável
    if (k === 'descricao' && String(v.descricao || '').length >= x.length) continue;
    v[k] = x;
  }
  v.detalhada = true;
  return completar(v);
}
export { pausa };
