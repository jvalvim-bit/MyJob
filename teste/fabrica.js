// Fabrica arquivos de currículo para os testes. Ninguém aqui existe de verdade.
import zlib from 'node:zlib';

/** Zip simples. mentir: tamanho falso escrito no índice, como faria um arquivo malicioso. */
export function zip(arquivos, { mentir } = {}) {
  const locais = [], indice = []; let pos = 0;
  for (const [nome, conteudo, metodo = 8] of arquivos) {
    const n = Buffer.from(nome), bruto = Buffer.isBuffer(conteudo) ? conteudo : Buffer.from(conteudo), z = metodo ? zlib.deflateRawSync(bruto) : bruto, crc = zlib.crc32(bruto);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(metodo, 8); l.writeUInt32LE(crc, 14); l.writeUInt32LE(z.length, 18); l.writeUInt32LE(mentir ?? bruto.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(metodo, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(mentir ?? bruto.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(pos, 42);
    locais.push(l, n, z); indice.push(c, n); pos += 30 + n.length + z.length;
  }
  const tam = indice.reduce((s, b) => s + b.length, 0), f = Buffer.alloc(22);
  f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(arquivos.length, 8); f.writeUInt16LE(arquivos.length, 10); f.writeUInt32LE(tam, 12); f.writeUInt32LE(pos, 16);
  return Buffer.concat([...locais, ...indice, f]);
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
/** Parágrafo do Word. Linha que começa com "* " vira item de lista; tabulação vira <w:tab/>. */
export const paragrafo = (l) => { const item = l.startsWith('* '), t = item ? l.slice(2) : l; return `<w:p>${item ? '<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>' : ''}${t.split('\t').map((p) => `<w:r><w:t xml:space="preserve">${esc(p)}</w:t></w:r>`).join('<w:r><w:tab/></w:r>')}</w:p>`; };
export const documento = (corpo) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${corpo}</w:body></w:document>`;
export function docx(linhas, { cabecalho = [], corpo = '' } = {}) {
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ...(cabecalho.length ? [['word/header1.xml', `<?xml version="1.0" encoding="UTF-8"?><w:hdr ${W}>${cabecalho.map(paragrafo).join('')}</w:hdr>`]] : []),
    ['word/document.xml', documento(linhas.map(paragrafo).join('') + corpo)],
  ]);
}

/** PDF com texto de verdade, uma linha embaixo da outra. Tabulação joga o resto da linha para a direita. */
export function pdf(linhas, { porPagina = 46, conteudo = null } = {}) {
  const paginas = conteudo ? [conteudo] : Array.from({ length: Math.ceil(linhas.length / porPagina) }, (_, p) => linhas.slice(p * porPagina, (p + 1) * porPagina).flatMap((l, i) => l.split('\t').map((t, k) => {
    const texto = Buffer.from(t.replace(/•/g, '\x95').replace(/–/g, '\x96'), 'latin1').toString('latin1').replace(/[\\()]/g, '\\$&');
    return `BT /F1 10 Tf 1 0 0 1 ${k ? 430 : 50} ${795 - i * 16} Tm (${texto}) Tj ET`;
  })).join('\n'));
  const partes = [], ofs = []; let n = 0;
  const poe = (b) => { b = Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1'); partes.push(b); n += b.length; };
  const obj = (...c) => { ofs.push(n); poe(`${ofs.length} 0 obj\n`); c.forEach(poe); poe('\nendobj\n'); };
  poe('%PDF-1.4\n');
  obj('<< /Type /Catalog /Pages 2 0 R >>');
  obj(`<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`);
  obj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  paginas.forEach((c, i) => {
    const z = zlib.deflateSync(Buffer.from(c, 'latin1'));
    obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    obj(`<< /Length ${z.length} /Filter /FlateDecode >>\nstream\n`, z, '\nendstream');
  });
  const x = n;
  poe(`xref\n0 ${ofs.length + 1}\n0000000000 65535 f \n${ofs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer << /Size ${ofs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`);
  return Buffer.concat(partes);
}

/** Um currículo inventado, com as partes que quase todo mundo tem. */
export const EXEMPLO = [
  'Ana Teste Pereira', 'Rua das Flores, Cohab, São Luís/MA', '(98) 98888-7777 | ana.teste@exemplo.test', '',
  'Objetivo', 'Atendente de loja', '',
  'Resumo', 'Experiência com atendimento ao público, vendas e organização de estoque em loja de roupas e em padaria.', '',
  'Experiência Profissional',
  'Atendente de loja\tjan/2021 - atual', 'Loja Maré Alta', '* Atendimento ao cliente no balcão e pelo WhatsApp.', '* Abertura e fechamento de caixa todos os dias.', '* Cerca de 60 atendimentos por dia.',
  'Auxiliar de padaria\t2018 - 2020', 'Padaria Pão Bom', '* Reposição de mercadorias e limpeza do salão.', '* Trabalho em equipe com 5 pessoas.', '',
  'Formação', 'Ensino médio completo, Escola Estadual do Teste\t2017', '',
  'Cursos', 'Informática básica, Centro de Cursos\t2019', '',
  'Habilidades', '* Pacote Office e planilhas', '* Comunicação com clientes', '',
  'Idiomas', 'Inglês básico',
];
export const EXEMPLO_PDF = EXEMPLO.map((l) => l.replace(/^\* /, '• '));
