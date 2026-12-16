// Lê o texto de um currículo em PDF ou Word e tenta separar em partes. Tudo acontece neste computador.
import zlib from 'node:zlib';
import { norm, umaLinha } from './util.js';

// Lê aos poucos e para quando já tem texto de sobra: um PDF estranho não prende o programa.
async function itensDaPagina(pg) {
  const fluxo = pg.streamTextContent().getReader(), itens = [];
  while (itens.length < 4000) {
    const { done, value } = await fluxo.read();
    if (done) return itens;
    for (const i of value.items) if (i.str !== undefined) itens.push(i);
  }
  fluxo.cancel(new Error('já basta')).catch(() => {});
  return itens;
}
async function lerPdf(dados) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(dados), isEvalSupported: false, useSystemFonts: true, verbosity: 0 }).promise;
  const linhas = [];
  for (let n = 1; n <= Math.min(doc.numPages, 12); n++) {
    const itens = await itensDaPagina(await doc.getPage(n));
    // Junta pedaços da mesma altura numa linha só, na ordem da esquerda para a direita.
    const alturas = [];
    for (const i of itens) {
      if (!i.str.trim()) continue;
      const y = i.transform[5], x = i.transform[4], l = alturas.find((a) => Math.abs(a.y - y) < 3);
      if (l) l.p.push({ x, w: i.width, s: i.str }); else alturas.push({ y, p: [{ x, w: i.width, s: i.str }] });
    }
    for (const l of alturas.sort((a, b) => b.y - a.y)) {
      let t = '', fim = null;
      for (const p of l.p.sort((a, b) => a.x - b.x)) { if (fim !== null && p.x - fim > 14) t += '   '; else if (fim !== null && p.x - fim > 1 && !/\s$/.test(t)) t += ' '; t += p.s; fim = p.x + p.w; }
      linhas.push(t.trimEnd());
    }
    linhas.push('');
  }
  const paginas = doc.numPages;
  await doc.destroy();
  return { texto: linhas.join('\n').trim(), paginas };
}

// Só o texto escrito (w:t). Fica de fora código de campo, trecho apagado em revisão e a cópia que o Word guarda para versões antigas.
const LETRAS = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const semCodigo = (t) => t.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(lt|gt|quot|apos|amp));/gi, (_, d, x, n) => { if (n) return LETRAS[n.toLowerCase()]; const c = d ? Number(d) : parseInt(x, 16); return c > 31 && c <= 0x10ffff ? String.fromCodePoint(c) : ' '; });
function textoDoXml(xml) {
  let r = '', i = 0, copia = false;
  while ((i = xml.indexOf('<', i)) >= 0) {
    const f = xml.indexOf('>', i); if (f < 0) break;
    const tag = xml.slice(i + 1, Math.min(f, i + 40)), fecha = tag[0] === '/', t = tag.match(/^\/?([\w:]*)/)[1];
    i = f + 1;
    if (t === 'mc:Fallback') copia = !fecha;
    if (copia) continue;
    if (fecha) { if (t === 'w:p') r += '\n'; continue; }
    if (t === 'w:t') { const p = xml.indexOf('<', i); r += semCodigo(xml.slice(i, p < 0 ? undefined : p)); if (r.length > LIMITE_TEXTO * 2) break; }
    else if (t === 'w:br' || t === 'w:cr') r += '\n';
    else if (t === 'w:numPr') r += '• '; // item de lista
    else if (/^w:tab ?\/?$/.test(tag)) r += '   '; // com atributos é só a medida da tabulação
    else if (t === 'w:noBreakHyphen') r += '-';
  }
  return r;
}
// .docx é um zip: o texto fica em word/document.xml, e o contato muitas vezes no cabeçalho ou rodapé da folha.
function lerDocx(b) {
  let fim = b.length - 22;
  while (fim >= 0 && b.readUInt32LE(fim) !== 0x06054b50) fim--;
  if (fim < 0) throw new Error('arquivo inválido');
  let p = b.readUInt32LE(fim + 16), sobra = 2e7, corpo = null; // sobra: quanto ainda aceita descompactar, não importa o que o arquivo diga
  const bordas = [];
  for (let n = b.readUInt16LE(fim + 10); n > 0 && b.readUInt32LE(p) === 0x02014b50; n--) {
    const metodo = b.readUInt16LE(p + 10), tam = b.readUInt32LE(p + 20), ln = b.readUInt16LE(p + 28), le = b.readUInt16LE(p + 30), lc = b.readUInt16LE(p + 32), off = b.readUInt32LE(p + 42);
    const parte = b.toString('utf8', p + 46, p + 46 + ln).match(/^word\/(document|(?:header|footer)\d*)\.xml$/)?.[1];
    if (parte && (parte === 'document' ? corpo === null : bordas.length < 8)) {
      const ini = off + 30 + b.readUInt16LE(off + 26) + b.readUInt16LE(off + 28), bruto = b.subarray(ini, ini + tam);
      const xml = metodo === 8 ? zlib.inflateRawSync(bruto, { maxOutputLength: sobra }) : bruto;
      sobra = Math.max(1, sobra - xml.length);
      const texto = textoDoXml(xml.toString('utf8'));
      if (parte === 'document') corpo = texto; else if (!bordas.includes(texto)) bordas.push(texto);
    }
    p += 46 + ln + le + lc;
  }
  if (corpo === null) throw new Error('arquivo inválido');
  return { texto: [...bordas, corpo].join('\n').replace(/\n{3,}/g, '\n\n').trim(), paginas: null };
}

// Currículo de verdade não chega perto disto. O limite evita travar com um arquivo estranho.
const LIMITE_TEXTO = 60000;
export async function lerArquivo(nome, dados) {
  const pdf = /\.pdf$/i.test(nome) && dados?.subarray(0, 1024).includes('%PDF'), word = /\.docx$/i.test(nome) && dados?.length > 22 && dados.readUInt32LE(0) === 0x04034b50;
  if (!pdf && !word) throw new Error('Use um arquivo PDF ou Word (.docx).');
  const r = pdf ? await lerPdf(dados) : lerDocx(dados);
  return { ...r, texto: r.texto.slice(0, LIMITE_TEXTO) };
}

// ---------- separar em partes ----------
const TITULOS = [
  ['objetivo', /^(objetivos?( profissiona(l|is))?|cargo pretendido|area de interesse)$/],
  ['resumo', /^(resumo( profissional)?|perfil( profissional)?|sobre( mim)?|apresentacao|qualificacoes)$/],
  ['experiencia', /^(experiencias?( profissiona(l|is))?|historico profissional|atuacao profissional)$/],
  ['formacao', /^(formacao( academica| escolar)?|escolaridade|educacao|ensino)$/],
  ['cursos', /^(cursos?( e certificac\w+)?( complementares| extracurriculares)?|certificac\w+|qualificacao profissional)$/],
  ['habilidades', /^((principais )?(habilidades|competencias)( e competencias| tecnicas| e conhecimentos)?|conhecimentos( tecnicos)?|informatica)$/],
  ['idiomas', /^(idiomas?|linguas)$/],
  ['outros', /^(informacoes( adicionais| complementares)?|dados pessoais|contatos?|referencias|atividades complementares|disponibilidade)$/],
];
// Muita gente escreve o título com espaço entre as letras: "E X P E R I Ê N C I A".
const JUNTOS = TITULOS.map(([id, re]) => [id, new RegExp(re.source.replace(/ /g, ''))]);
const tituloDe = (l) => {
  const k = norm(l).replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!k || k.length > 60) return null;
  const letras = k.split(' '), espacado = letras.length > 4 && letras.filter((x) => x.length <= 2).length >= letras.length * 0.6;
  if (espacado) return JUNTOS.find(([, re]) => re.test(k.replace(/ /g, '')))?.[0] ?? null;
  const acha = (x) => TITULOS.find(([, re]) => re.test(x))?.[0] ?? null, duas = k.split(' e '); // "Formação acadêmica e cursos" vale pela primeira
  return acha(k) ?? (duas.length === 2 && acha(duas[1]) ? acha(duas[0]) : null);
};
const CARGO = /\b(desenvolvedor\w*|desenvolvimento|tecnic[oa]|coordenador\w*|estagi\w+|atendente|vendedor\w*|auxiliar|assistente|operador\w*|gerente|analista|recepcionista|garcom|garconete|caixa|motorista|repositor\w*|estoquista|supervisor\w*|promotor\w*|consultor\w*|professor\w*|secretari[oa]|ajudante|cozinheir[oa]|balconista|digitador\w*|porteiro|aprendiz|encarregad[oa]|lider|agente|monitor\w*|designer|suporte)\b/;
const ESCOLA = /^(universidade|faculdade|centro|col[ée]gio|escola|instituto|senai|senac|ifma|uni\w+|fundac[ãa]o)\b/i;
const MES = '(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\\.?(?:\\s*(?:de|/)\\s*|\\s+)?', DATA = `(?:${MES}|\\d{1,2}/)?(?:19|20)\\d{2}`;
const PERIODO = new RegExp(`(?:de\\s+)?${DATA}\\s*(?:-|–|—|a|à|até|ate)\\s*(?:${DATA}|atual(?:mente)?|presente|hoje|o momento)`, 'i');
const ANO = new RegExp(DATA, 'i'), SO_ANO = new RegExp(`\\s{2,}${DATA}\\s*$`, 'i');
const marcador = /^\s*[•●▪◦‣·\-–*➢✓]\s*/;

export function separarPartes(texto) {
  const linhas = texto.split('\n').map((l) => l.slice(0, 3000).trimEnd()), partes = { topo: [] };
  let aqui = 'topo';
  for (const l of linhas) {
    const t = tituloDe(l);
    if (t) { aqui = t; partes[t] ??= []; continue; }
    const m = l.match(/^([^:]{3,30}):\s*(.+)$/), tt = m && ['objetivo', 'idiomas'].includes(tituloDe(m[1])) && tituloDe(m[1]);
    if (tt) { (partes[tt] ??= []).push(m[2]); continue; }
    if (l.trim()) partes[aqui].push(l);
  }
  return partes;
}
const emItens = (linhas) => {
  const r = [], comMarca = linhas.some((l) => marcador.test(l));
  for (const l of linhas) {
    const t = umaLinha(l.replace(marcador, ''));
    // Continua a anterior: linha que começa minúscula, ou depois de "de", "e" e vírgula, ou sem marcador numa lista que usa marcadores.
    if (r.length && !marcador.test(l) && (/^[a-zà-ú(,]/.test(t) || /(,|\s(d[aeo]s?|e|em|n[ao]s?|com|para|por|[ao]s?|ao|à))$/i.test(r.at(-1)) || comMarca && !/[.;:!]$/.test(r.at(-1)) && r.at(-1).length > 60)) r[r.length - 1] += ' ' + t; else if (t) r.push(t);
  }
  return r;
};
function experienciasDe(linhas) {
  const r = [];
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i], p = l.match(PERIODO) || (!marcador.test(l) && l.length < 110 && l.match(SO_ANO));
    if (!p) { if (r.length) r.at(-1).corpo.push(l); else (r.solto ??= []).push(l); continue; }
    const e = { cargo: '', empresa: '', periodo: umaLinha(p[0]).replace(/^de\s+/i, ''), corpo: [] };
    const resto = umaLinha(l.replace(p[0], ' ').replace(/\(\s*\)/g, '')).replace(/^[\s|,•–-]+|[\s|,•–-]+$/g, '').replace(/^(per[íi]odo|datas?|dura[çc][ãa]o)\s*:?$/i, '');
    const cabeca = resto ? [resto] : [];
    // Cargo e empresa costumam vir nas linhas logo acima do período.
    const de = r.length ? r.at(-1).corpo : r.solto || [];
    while (cabeca.length < 2 && de.length) { const a = de.at(-1); if (marcador.test(a) || umaLinha(a).length > 80 || /[.;]$/.test(a.trim())) break; cabeca.unshift(umaLinha(de.pop())); }
    // Ou a segunda metade vem logo abaixo.
    if (cabeca.length < 2 && linhas[i + 1] && !marcador.test(linhas[i + 1]) && linhas[i + 1].trim().length < 80 && !PERIODO.test(linhas[i + 1])) cabeca.push(umaLinha(linhas[++i]));
    const junto = cabeca.length === 1 ? cabeca[0].split(/\s+[|–—-]\s+|\s{3,}/) : cabeca;
    const tira = (t) => umaLinha(String(t ?? '').replace(/^(cargo|fun[çc][ãa]o|empresa)\s*:\s*/i, ''));
    const parece = (t) => CARGO.test(norm(t));
    const trocado = junto[1] && parece(junto[1]) && !parece(junto[0]) || /^empresa\s*:/i.test(junto[0] ?? '') || /\b(ltda|s\/?a|eireli|clube|supermercados?|advogados|lojas?|restaurante|hotel|prefeitura|grupo)\b/i.test(junto[0] ?? '') && !parece(junto[0]) && junto[1];
    [e.cargo, e.empresa] = trocado ? [tira(junto[1]), tira(junto[0])] : [tira(junto[0]), tira(junto[1])];
    r.push(e);
  }
  return r.map(({ corpo, ...e }) => ({ ...e, itens: emItens(corpo) })).filter((e) => e.cargo || e.empresa);
}
function formacaoDe(linhas) {
  const juntas = [];
  for (const l of linhas) if (juntas.length && ESCOLA.test(l.trim()) && !ESCOLA.test(juntas.at(-1).trim()) && !/\s{3,}\S.*\s[-–]\s/.test(juntas.at(-1))) juntas[juntas.length - 1] += ` | ${l.trim()}`; else juntas.push(l);
  return juntas.map((l) => l.replace(marcador, '').replace(/(\S)\s{3,}(?=\S)/g, '$1 | ')).map(umaLinha).filter((l) => l.length > 5).map((l) => {
    const p = l.match(PERIODO) || l.match(ANO), sem = umaLinha(p ? l.replace(p[0], ' ') : l).replace(/\(\s*\)/g, '').replace(/^[\s|,–-]+|[\s|,–-]+$/g, '');
    const [titulo, ...local] = sem.split(/\s+[|–—-]\s+|,\s+|\s{3,}/);
    return { titulo: umaLinha(titulo), local: umaLinha(local.join(', ')), periodo: p ? umaLinha(p[0]) : '', superior: /\b(superior|bacharel\w*|graduacao|licenciatura|tecnolog\w+|faculdade|universidade|direito|administracao)\b/.test(norm(sem)) && !/ensino medio/.test(norm(sem)) };
  });
}
/** Proposta para o editor. Você confere antes de salvar: nenhuma leitura automática é perfeita. */
export function interpretar(texto) {
  const p = separarPartes(texto), tudo = texto.replace(/\s+/g, ' ');
  const nome = p.topo.map(umaLinha).find((l) => /^[A-ZÀ-Ú][\p{L}'.]+(\s+(d[aeo]s?|e|[A-ZÀ-Ú][\p{L}'.]*)){1,9}$/u.test(l) && !/curr[íi]culo|vitae/i.test(l)) || '';
  const bonito = (t) => t === t.toUpperCase() ? t.toLowerCase().replace(/(^|\s)(?!(?:d[aeo]s?|e)\s)\p{L}/gu, (x) => x.toUpperCase()) : t;
  const tel = tudo.match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\s?\d{4}[\s.-]?\d{4}\b/)?.[0] || '';
  const habs = emItens((p.habilidades || []).map((l) => l.replace(/^([^:]{3,35}?)\s{3,}(?=\S)/, '$1: ')).filter((l) => !/^\s*(t[ée]cnicas|comportamentais|outras)\s*:?\s*$/i.test(l))).flatMap((h) => h.length > 90 ? [h] : h.split(/\s*[;|]\s*/)).filter((h) => h.length > 2);
  return {
    contato: { nome: bonito(nome), email: tudo.match(/[\w.+-]{1,64}@[\w-]{1,80}\.[\w.]{1,40}\w/)?.[0] || '', telefone: umaLinha(tel), linkedin: tudo.match(/(?:www\.)?linkedin\.com\/in\/[\w-]+/i)?.[0] || '' },
    objetivo: umaLinha((p.objetivo || []).join(' ')).slice(0, 160), resumo: umaLinha((p.resumo || []).join(' ')),
    experiencias: experienciasDe(p.experiencia || []),
    formacao: [...formacaoDe(p.formacao || []), ...formacaoDe(p.cursos || []).map((f) => ({ ...f, superior: false }))].slice(0, 12),
    habilidades: [...habs, ...(p.idiomas?.length ? [`Idiomas: ${emItens(p.idiomas).join(', ')}`] : [])].slice(0, 30).map((t) => ({ texto: t })),
  };
}
