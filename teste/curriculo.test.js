// Currículo: guardar sem perder nada, ler PDF e Word, analisar. Tudo com gente inventada e numa pasta temporária.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { docx, pdf, zip, documento, paragrafo, EXEMPLO, EXEMPLO_PDF } from './fabrica.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'curriculo-teste-'));
process.env.ROBO_DADOS = path.join(tmp, 'dados');
fs.mkdirSync(process.env.ROBO_DADOS, { recursive: true });
const gravar = (n, o) => fs.writeFileSync(path.join(process.env.ROBO_DADOS, n), JSON.stringify(o));
const PERFIL = { nome: 'Ana Teste Pereira', email: 'ana.teste@exemplo.test', telefone: '(98) 98888-7777', cidade: 'São Luís', uf: 'MA', estado: 'Maranhão', bairro: 'Cohab', linkedin: '', cnh: 'B' };
const exp = (cargo, empresa, periodo, ...itens) => ({ empresa, cargo, periodo, itens });
const CV = {
  experiencias: { loja: exp('Atendente de loja', 'Loja Maré Alta', '2021 – atual', 'Atendimento ao cliente no balcão.', 'Fechamento de caixa.', 'Organização da vitrine.', 'Quarta frase guardada.'), padaria: exp('Auxiliar de padaria', 'Padaria Pão Bom', '2018 – 2020', 'Reposição de mercadorias.'), escola: exp('Auxiliar de secretaria', 'Escola Exemplo', '2017 – 2018', 'Organização de documentos.') },
  formacao: [{ titulo: 'Ensino médio completo', local: 'Escola do Teste', periodo: '2017', superior: false }, { titulo: 'Administração', local: 'Faculdade Exemplo', periodo: '2022 – atual', superior: true }],
  habilidades: { office: 'Pacote Office', fala: 'Boa comunicação', ingles: 'Inglês básico' },
  modelos: { vendas: { objetivo: 'Vendas', resumo: 'Resumo de vendas.', exp: [['padaria', 1], ['loja', 3]], hab: ['fala', 'office'] }, geral: { objetivo: '', resumo: 'Resumo geral.\nCom duas linhas.' } },
  estilo: 'verde',
};
gravar('perfil.json', PERFIL); gravar('curriculo.json', CV);
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { arrumarCurriculo, curriculoParaTela, modeloDe, montarHtml, gerarPdf, guardarMeuArquivo, meuArquivo, tirarMeuArquivo, arquivoPara } = await import('../src/curriculo.js');
const { lerArquivo, interpretar } = await import('../src/leitor.js');
const { analisar, palavrasDasVagas } = await import('../src/analise.js');
const { db } = await import('../src/banco.js');
const ida = (cv) => JSON.parse(JSON.stringify(curriculoParaTela(cv))); // como a tela recebe e devolve
const ler = async (linhas, o) => (await lerArquivo('cv.docx', docx(linhas, o))).texto;

// ---------- guardar ----------
test('ida e volta pela tela não perde nada', () => {
  const volta = arrumarCurriculo(ida(CV), CV);
  assert.deepEqual(volta.experiencias, CV.experiencias); assert.deepEqual(Object.keys(volta.experiencias), ['loja', 'padaria', 'escola']);
  assert.deepEqual(volta.formacao, CV.formacao); assert.deepEqual(volta.habilidades, CV.habilidades); assert.equal(volta.estilo, 'verde');
  assert.deepEqual(volta.modelos.vendas, CV.modelos.vendas); assert.deepEqual(volta.modelos.geral, CV.modelos.geral);
  for (const c of ['vendas', 'geral', 'atendimento', 'logistica']) assert.deepEqual(modeloDe(c, volta), modeloDe(c, CV), c);
  assert.deepEqual(arrumarCurriculo(ida(volta), volta), volta); // a segunda volta já não muda nada
});
test('item novo, repetido ou com nome estranho entra sem atropelar os outros', () => {
  const t = ida(CV);
  t.experiencias.push({ cargo: 'Vendedor', empresa: 'Feira', periodo: '2016', itens: ['• Vendas na feira.', '', '  - Troco certo.'] }, { id: 'constructor', cargo: 'Garçom', itens: [] }, { id: '__proto__', cargo: 'Garçom' }, { id: 'loja', cargo: 'Cópia' }, { cargo: ' ', empresa: '' }, null);
  t.habilidades.push({ texto: 'Libras' }, { id: 'toString', texto: 'Libras' }, { texto: '  ' });
  const r = arrumarCurriculo(t, CV), e = Object.values(r.experiencias);
  assert.deepEqual(e.map((x) => x.cargo), ['Atendente de loja', 'Auxiliar de padaria', 'Auxiliar de secretaria', 'Vendedor', 'Garçom', 'Garçom', 'Cópia']);
  assert.deepEqual(e[3].itens, ['Vendas na feira.', 'Troco certo.']);
  assert.equal(r.experiencias.loja.cargo, 'Atendente de loja'); assert.deepEqual(Object.values(r.habilidades).slice(3), ['Libras', 'Libras']);
  const ids = r.modelos.vendas.exp.map(([id]) => id);
  assert.equal(r.experiencias[ids[0]].cargo, 'Vendedor'); // é da área: vem na frente
  assert.equal(new Set(ids).size, ids.length); assert.ok(ids.length <= 6);
});
test('tirar experiência tira dos modelos, e o modelo não fica vazio', () => {
  const t = ida(CV); t.experiencias = t.experiencias.filter((e) => e.id !== 'loja');
  assert.deepEqual(arrumarCurriculo(t, CV).modelos.vendas.exp.map(([id]) => id), ['padaria', 'escola']);
});
test('trocar o currículo inteiro: o programa volta a escolher as que combinam', () => {
  const t = ida(CV); t.experiencias = Array.from({ length: 9 }, (_, i) => ({ cargo: i === 8 ? 'Vendedor de loja' : `Trabalho ${i}`, empresa: 'X', periodo: '', itens: [] }));
  const r = arrumarCurriculo(t, CV), m = modeloDe('vendas', r);
  assert.equal(r.modelos.vendas.exp, undefined); assert.equal(m.exp.length, 5); assert.equal(r.experiencias[m.exp[0][0]].cargo, 'Vendedor de loja');
});
test('seguir a ordem da lista vale para todos os tipos e dá para desligar', () => {
  const t = ida(CV); t.ordemDaLista = true; t.experiencias.reverse();
  const r = arrumarCurriculo(t, CV);
  assert.deepEqual(modeloDe('geral', r).exp.map(([id]) => id), ['escola', 'padaria', 'loja']); assert.deepEqual(modeloDe('vendas', r).exp, [['padaria', 1], ['loja', 3]]);
  const outra = ida(r); assert.equal(outra.ordemDaLista, true); outra.experiencias.reverse();
  assert.deepEqual(modeloDe('vendas', arrumarCurriculo(outra, r)).exp, [['loja', 3], ['padaria', 1]]);
  outra.ordemDaLista = false; assert.deepEqual(modeloDe('vendas', arrumarCurriculo(outra, r)).exp, [['padaria', 1], ['loja', 3]]);
});
test('a folha escapa o que a pessoa escreveu e respeita a escolha de esconder o curso superior', () => {
  const t = ida(CV); t.experiencias[0].cargo = '<img src=x onerror=alert(1)>'; t.modelos.geral.resumo = '</style><script>1</script>';
  const r = arrumarCurriculo(t, CV), html = montarHtml('tipo que não existe', { ...PERFIL, nome: '<b>Ana</b>' }, r, true);
  assert.doesNotMatch(html, /<img|<script|<b>Ana/); assert.match(html, /&lt;img src=x/); assert.match(html, /Administração/);
  assert.doesNotMatch(montarHtml('geral', PERFIL, CV, false), /Faculdade Exemplo/);
});

// ---------- ler ----------
const confere = (p) => {
  assert.deepEqual(p.contato, { nome: 'Ana Teste Pereira', email: 'ana.teste@exemplo.test', telefone: '(98) 98888-7777', linkedin: '' });
  assert.equal(p.objetivo, 'Atendente de loja'); assert.match(p.resumo, /^Experiência com atendimento ao público/);
  assert.deepEqual(p.experiencias, [
    { cargo: 'Atendente de loja', empresa: 'Loja Maré Alta', periodo: 'jan/2021 - atual', itens: ['Atendimento ao cliente no balcão e pelo WhatsApp.', 'Abertura e fechamento de caixa todos os dias.', 'Cerca de 60 atendimentos por dia.'] },
    { cargo: 'Auxiliar de padaria', empresa: 'Padaria Pão Bom', periodo: '2018 - 2020', itens: ['Reposição de mercadorias e limpeza do salão.', 'Trabalho em equipe com 5 pessoas.'] }]);
  assert.deepEqual(p.formacao.map((f) => [f.titulo, f.local, f.periodo, f.superior]), [['Ensino médio completo', 'Escola Estadual do Teste', '2017', false], ['Informática básica', 'Centro de Cursos', '2019', false]]);
  assert.deepEqual(p.habilidades.map((h) => h.texto), ['Pacote Office e planilhas', 'Comunicação com clientes', 'Idiomas: Inglês básico']);
};
test('lê um Word e separa em partes', async () => { const r = await lerArquivo('Meu Currículo.DOCX', docx(EXEMPLO)); assert.equal(r.paginas, null); confere(interpretar(r.texto)); });
test('lê um PDF e separa em partes', async () => { const r = await lerArquivo('cv.pdf', pdf(EXEMPLO_PDF)); assert.equal(r.paginas, 1); confere(interpretar(r.texto)); });
test('conta as páginas do PDF', async () => { assert.equal((await lerArquivo('cv.pdf', pdf([...EXEMPLO_PDF, ...Array(50).fill('Mais uma linha de texto.')]))).paginas, 2); });
test('Word: contato no cabeçalho entra, código e texto apagado não', async () => {
  const corpo = `<w:p><w:r><w:t>Vendas &amp; caixa &lt;ok&gt; &#233;</w:t></w:r></w:p><w:p><w:r><w:instrText> HYPERLINK "mailto:errado@exemplo.test" </w:instrText></w:r><w:del><w:r><w:delText>texto apagado</w:delText></w:r></w:del></w:p>`
    + '<mc:AlternateContent><mc:Choice><w:p><w:r><w:t>Caixa de texto</w:t></w:r></w:p></mc:Choice><mc:Fallback><w:p><w:r><w:t>Caixa de texto</w:t></w:r></w:p></mc:Fallback></mc:AlternateContent><w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:r><w:t>Fim</w:t></w:r></w:p>';
  const t = await ler(['Objetivo', 'Caixa'], { cabecalho: ['Bia Teste Lima', 'bia@exemplo.test', '98 97777-1111'], corpo });
  assert.match(t, /Vendas & caixa <ok> é\n/); assert.doesNotMatch(t, /errado|apagado/); assert.equal(t.split('Caixa de texto').length, 2); assert.match(t, /\nFim$/);
  const p = interpretar(t); assert.equal(p.contato.nome, 'Bia Teste Lima'); assert.equal(p.contato.email, 'bia@exemplo.test'); assert.match(p.contato.telefone, /97777-1111/);
});
test('entende outros jeitos comuns de escrever o currículo', async () => {
  const a = interpretar(await ler(['CURRICULUM VITAE', 'JOSÉ TESTE DOS SANTOS', 'OBJETIVO: Auxiliar de estoque', 'FORMAÇÃO ACADÊMICA E CURSOS', '* Ensino Médio Completo - C.E. do Teste - 2016', 'E X P E R I Ê N C I A', '* 2019-2021 - Supermercado Exemplo', 'Cargo: Repositor', 'Reposição de mercadorias']));
  assert.equal(a.contato.nome, 'José Teste dos Santos'); assert.equal(a.objetivo, 'Auxiliar de estoque'); assert.equal(a.formacao[0].local, 'C.E. do Teste');
  assert.deepEqual(a.experiencias, [{ cargo: 'Repositor', empresa: 'Supermercado Exemplo', periodo: '2019-2021', itens: ['Reposição de mercadorias'] }]);
  const b = interpretar(await ler(['Maria Exemplo', 'Experiência', 'Empresa: Hotel Exemplo', 'Função: Recepcionista', 'Período: março de 2020 a dezembro de 2022', 'Atendimento a hóspedes, reservas por telefone e controle de entrada e saída no sistema', 'Fechamento de caixa', 'Empresa: Restaurante Teste', 'Função: Garçonete', 'Período: 01/2018 a 02/2020', 'Atendimento de mesas']));
  assert.deepEqual(b.experiencias.map((e) => [e.cargo, e.empresa, e.itens.length]), [['Recepcionista', 'Hotel Exemplo', 2], ['Garçonete', 'Restaurante Teste', 1]]);
});
test('texto qualquer não vira currículo inventado', () => {
  const p = interpretar('lista de compras\narroz, feijão e 2 pacotes de café');
  assert.deepEqual([p.contato.email, p.contato.telefone, p.objetivo, p.experiencias.length, p.formacao.length, p.habilidades.length], ['', '', '', 0, 0, 0]); interpretar('');
});

// ---------- arquivos que não prestam ----------
const depressa = async (f, ms = 8000) => { const t = Date.now(); try { return await f(); } finally { assert.ok(Date.now() - t < ms, `demorou ${Date.now() - t} ms`); } };
test('arquivo inválido dá erro em vez de derrubar', async () => {
  const bom = docx(EXEMPLO), p = pdf(EXEMPLO_PDF), texto = Buffer.from('isto é só um texto');
  for (const [n, d] of [['a.pdf', texto], ['a.docx', texto], ['a.docx', Buffer.alloc(0)], ['a.pdf', Buffer.alloc(0)], ['a.pdf', null], ['a.docx', undefined], ['a.docx', Buffer.from('PK')], ['a.docx', bom.subarray(0, bom.length >> 1)], ['a.docx', zip([['outra/coisa.txt', 'oi']])], ['a.pdf', bom], ['a.docx', p], ['a.exe', p], ['a.pdf', Buffer.from('%PDF-1.4\nlixo')]]) await assert.rejects(depressa(() => lerArquivo(n, d)), Error, n);
  // Índice apontando para fora do arquivo.
  const torto = Buffer.from(bom); torto.writeUInt32LE(0xfffffff0, torto.length - 6); await assert.rejects(depressa(() => lerArquivo('a.docx', torto)));
});
test('Word com tamanho mentiroso ou que incha ao abrir não trava nem enche a memória', async () => {
  const gigante = Buffer.alloc(60e6, 32), mente = zip([['word/document.xml', gigante]], { mentir: 100 });
  assert.ok(mente.length < 200000); await assert.rejects(depressa(() => lerArquivo('a.docx', mente)));
  const partes = zip([...Array.from({ length: 200 }, (_, i) => [`word/header${i}.xml`, Buffer.alloc(3e6, 32)]), ['word/document.xml', documento(paragrafo('oi'))]]);
  await depressa(() => lerArquivo('a.docx', partes).catch(() => {}));
  // Tamanho falso para menos e para mais, mas com conteúdo normal: ainda lê.
  for (const mentir of [1, 0x7fffffff]) assert.equal((await lerArquivo('a.docx', zip([['word/document.xml', documento(paragrafo('Texto normal'))]], { mentir }))).texto, 'Texto normal');
});
test('texto estranho e enorme não trava a leitura nem a análise', async () => {
  for (const xml of ['<'.repeat(5e6), '<w:br'.repeat(1e6), documento(paragrafo('a'.repeat(3e6))), documento(paragrafo('jan'.repeat(1e6))), documento(paragrafo(`Experiência${' '.repeat(2e6)}x`)), documento(Array(30000).fill(paragrafo('2010 a 2011 - loja')).join(''))]) {
    await depressa(async () => { const r = await lerArquivo('a.docx', zip([['word/document.xml', xml]])); assert.ok(r.texto.length <= 60000); interpretar(r.texto); analisar(r, []); });
  }
});
test('PDF que incha ao abrir é lido só até onde precisa', async () => {
  const bomba = pdf([], { conteudo: 'BT /F1 9 Tf 1 0 0 1 40 700 Tm (a) Tj ET\n'.repeat(1.2e6) });
  assert.ok(bomba.length < 300000); const r = await depressa(() => lerArquivo('a.pdf', bomba)); assert.ok(r.texto.length <= 60000);
});

// ---------- analisar ----------
const vaga = (titulo, descricao) => ({ titulo, descricao: descricao.repeat(4) });
const VAGAS = Array.from({ length: 10 }, (_, i) => vaga('Vendedor', `Vendas, atendimento ao cliente e metas da loja. ${i < 5 ? 'Excel e CRM. ' : ''}`));
test('analisa: palavras que tem e que faltam', async () => {
  const a = analisar(await lerArquivo('a.docx', docx(EXEMPLO)), [...VAGAS, vaga('Curta', 'x')]), termo = (t) => a.termos.find((x) => x.termo === t);
  assert.equal(a.total, 10); // a que não tem descrição não conta
  assert.deepEqual(termo('Vendas'), { termo: 'Vendas', vagas: 10, tem: true }); assert.deepEqual(termo('Metas'), { termo: 'Metas', vagas: 10, tem: false }); assert.deepEqual(termo('CRM'), { termo: 'CRM', vagas: 5, tem: false }); assert.equal(termo('Libras'), undefined);
  assert.ok(a.nota >= 80 && a.nota <= 100); assert.ok(a.itens.every((i) => ['falta', 'atencao', 'bom'].includes(i.tipo) && i.titulo && i.texto));
  const tipos = a.itens.map((i) => ['falta', 'atencao', 'bom'].indexOf(i.tipo)); assert.deepEqual(tipos, [...tipos].sort());
});
test('analisa sem nenhuma vaga na lista', async () => {
  const a = analisar(await lerArquivo('a.pdf', pdf(EXEMPLO_PDF)), []);
  assert.equal(a.total, 0); assert.deepEqual(a.termos, []); assert.ok(a.nota >= 80); assert.ok(a.itens.every((i) => !/palavras mais pedidas/.test(i.titulo)));
  assert.deepEqual(palavrasDasVagas([{ titulo: 'Sem descrição' }], 'x'), { total: 0, termos: [] });
});
test('aponta o que falta e o que expõe a pessoa', () => {
  const ruim = ['Zé', 'CPF 000.000.000-00, RG 1, solteiro', 'Experiência', 'trabalhei numa loja fazendo um pouco de cada coisa com bastante vontade e cuidado todos os dias da semana inclusive sábado e feriado quando pediam', 'gosto de aprender e de ajudar as pessoas em tudo o que for preciso no trabalho e fora dele também'].join('\n');
  const a = analisar({ texto: ruim, paginas: 3 }, VAGAS), tem = (re) => a.itens.some((i) => i.tipo !== 'bom' && re.test(i.titulo));
  for (const re of [/Falta o e-mail/, /Falta o telefone/, /cidade e bairro/, /CPF, RG, estado civil/, /3 páginas/, /sem data/, /Falta a escolaridade/, /habilidades/]) assert.ok(tem(re), String(re));
  assert.ok(a.nota >= 5 && a.nota < 50);
});
test('foto escaneada não ganha análise inventada', () => { const a = analisar({ texto: ' 12 ', paginas: 1 }, VAGAS); assert.equal(a.ilegivel, true); assert.equal(a.nota, 5); assert.deepEqual(a.termos, []); });
test('reconhece a cidade escrita de vários jeitos', async () => {
  for (const l of ['São Luís, MA', 'São Luís (MA)', 'São Luís - MA', 'Cohab, São Luís/MA', 'São Luís do Maranhão']) assert.ok(!analisar({ texto: EXEMPLO.join('\n').replace('Rua das Flores, Cohab, São Luís/MA', l), paginas: 1 }).itens.some((i) => /cidade e bairro/.test(i.titulo)), l);
});

// ---------- o arquivo da pessoa e o PDF do programa ----------
test('guarda, usa no envio e apaga o arquivo da pessoa', async () => {
  const d = docx(EXEMPLO), p = pdf(EXEMPLO_PDF);
  assert.equal(guardarMeuArquivo('..\\..\\fora/Currículo da Ana.docx', d).nome, 'Currículo da Ana.docx'); guardarMeuArquivo('Ana: 2026.pdf', p);
  assert.deepEqual(fs.readdirSync(process.env.ROBO_DADOS).filter((f) => f.startsWith('meu-curriculo')).sort(), ['meu-curriculo.json', 'meu-curriculo.pdf']); assert.equal(meuArquivo().tamanho, p.length);
  db.config.curriculoEnvio = 'meu'; const copia = await arquivoPara('vendas'); assert.match(path.basename(copia), /2026\.pdf$/); assert.ok(fs.readFileSync(copia).equals(p));
  tirarMeuArquivo(); assert.equal(meuArquivo(), null); assert.equal(fs.existsSync(copia), false); tirarMeuArquivo(); db.config.curriculoEnvio = 'adaptado';
});
test('o PDF que o programa monta pode ser lido de volta', async () => {
  const arq = await gerarPdf('vendas'), r = await lerArquivo(arq, fs.readFileSync(arq)), p = interpretar(r.texto);
  assert.match(path.basename(arq), /^curriculo-ana-teste-vendas\.pdf$/); assert.equal(r.paginas, 1); assert.doesNotMatch(r.texto, /Passou de uma página/);
  assert.equal(p.contato.email, PERFIL.email); assert.deepEqual(p.experiencias.map((e) => [e.cargo, e.empresa]), [['Auxiliar de padaria', 'Padaria Pão Bom'], ['Atendente de loja', 'Loja Maré Alta']]);
  assert.equal(await gerarPdf('vendas'), arq);
});
