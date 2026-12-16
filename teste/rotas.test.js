// O que a janela pede ao programa. Dados inventados numa pasta temporária, sem internet e sem ligar o robô de verdade.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { docx, pdf, EXEMPLO, EXEMPLO_PDF } from './fabrica.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rotas-teste-')), DADOS = path.join(tmp, 'dados'), CHROME = path.join(tmp, 'chrome');
Object.assign(process.env, { ROBO_DADOS: DADOS, ROBO_CHROME: CHROME, ROBO_SEM_AGENDA: '1', ROBO_INVISIVEL: '1' });
fs.mkdirSync(DADOS, { recursive: true });
const gravar = (n, o) => fs.writeFileSync(path.join(DADOS, n), JSON.stringify(o)), ler = (n) => JSON.parse(fs.readFileSync(path.join(DADOS, n), 'utf8'));
gravar('perfil.json', { nome: 'Ana Teste Pereira', email: 'ana.teste@exemplo.test', telefone: '(98) 98888-7777', cidade: 'São Luís', uf: 'MA', estado: 'Maranhão', bairro: 'Cohab', linkedin: '', cnh: 'B' });
const CV = { experiencias: { loja: { empresa: 'Loja Maré Alta', cargo: 'Atendente de loja', periodo: '2021 – atual', itens: ['Atendimento no balcão.'] } }, formacao: [{ titulo: 'Ensino médio completo', local: '', periodo: '2017', superior: false }], habilidades: { fala: 'Boa comunicação' }, modelos: {} };
gravar('curriculo.json', CV);

// Qualquer tentativa de usar a internet aparece aqui e faz o teste falhar.
const internet = [];
globalThis.fetch = async (u) => { internet.push(String(u)); throw new Error('os testes não usam a internet'); };

const { atender, sistema, db, robo, busca, encerrar } = await import('../src/rotas.js');
const pedir = async (metodo, url, corpo, nome) => { const r = await atender({ metodo, url: '/api/' + url, corpo: corpo === undefined ? null : Buffer.isBuffer(corpo) ? corpo : Buffer.from(typeof corpo === 'string' ? corpo : JSON.stringify(corpo)), nome }); return { codigo: r.codigo, ...JSON.parse(r.corpo), lista: JSON.parse(r.corpo) }; };
const ver = (u) => pedir('GET', u), mandar = (u, c = {}, n) => pedir('POST', u, c, n);
const ok = (r) => { assert.equal(r.codigo, 200, r.erro); return r; };
const recusa = (r, re, codigo = 400) => { assert.equal(r.codigo, codigo, JSON.stringify(r.lista)); assert.match(r.erro, re); };

const vaga = (id, titulo, x = {}) => ({ id, fonte: 'infojobs', url: 'https://exemplo.test/' + id, titulo, empresa: 'Empresa Exemplo', local: 'São Luís - MA', contrato: 'CLT', salario: { min: 1800, max: 1800 }, descricao: 'Ensino médio completo.', publicada: new Date().toISOString(), detalhada: true, status: 'nova', historico: [], ...x });
const PADRAO = structuredClone(db.config);
beforeEach(() => {
  for (const k of Object.keys(db.vagas)) delete db.vagas[k];
  Object.assign(db.vagas, {
    atende: vaga('atende', 'Atendente', { categoria: 'atendimento', nota: 80 }), vende: vaga('vende', 'Vendedor', { categoria: 'vendas', nota: 70 }), auxiliar: vaga('auxiliar', 'Auxiliar Administrativo', { categoria: 'administrativo', nota: 75 }),
    longe: vaga('longe', 'Atendente', { local: 'Imperatriz - MA', status: 'descartada', descartadaPor: 'filtro', motivos: ['Fora da sua região (Imperatriz - MA)'], categoria: 'atendimento' }),
  });
  // Limite zero: se o robô ligar, ele para antes de abrir qualquer coisa.
  Object.assign(db.config, structuredClone(PADRAO), { limiteDiario: 0 }); db.contas = {}; busca.rodando = false; robo.conexao = null;
});
after(async () => {
  assert.deepEqual(internet, []); assert.equal(fs.existsSync(CHROME), false, 'nenhum teste abre o Chrome do robô');
  await encerrar(); fs.rmSync(tmp, { recursive: true, force: true });
});
const conectar = () => { db.contas = { infojobs: { conectada: true } }; };
const parado = async () => { for (let i = 0; i < 50 && robo.ligado; i++) await new Promise((r) => setTimeout(r, 20)); assert.equal(robo.ligado, false); };

// ---------- pedidos tortos ----------
test('rota desconhecida dá 404, mesmo com nome interno do JavaScript', async () => {
  for (const u of ['nada', 'constructor', '__proto__', 'toString', '']) { recusa(await ver(u), /Não encontrado/, 404); recusa(await mandar(u), /Não encontrado/, 404); }
  const r = await atender({ metodo: 'GET', url: '/constructor' }); assert.equal(r.codigo, 404);
  recusa(await pedir('DELETE', 'estado'), /Não encontrado/, 404); recusa(await ver('config'), /Não encontrado/, 404); recusa(await ver('vaga?id=constructor'), /Vaga não encontrada/, 404);
  recusa(await mandar('acao', { acao: 'constructor', ids: ['atende'] }), /Ação desconhecida/); recusa(await mandar('conta', { conta: 'toString' }), /Site desconhecido/);
});
test('JSON inválido dá 400 e não derruba', async () => { for (const c of ['{', 'oi', 'null', '3', '"x"']) recusa(await mandar('config', c), /Pedido inválido/); });

// ---------- onde e o que procurar ----------
test('procura cidades sem ligar para acento', async () => {
  const c = async (q) => ok(await ver('cidades?q=' + encodeURIComponent(q))).lista;
  assert.equal((await c('sao luis'))[0], 'São Luís/MA'); assert.equal((await c('SÃO PAULO'))[0], 'São Paulo/SP'); assert.ok((await c('imperat')).includes('Imperatriz/MA'));
  assert.ok((await c('santa')).length <= 8); assert.deepEqual(await c('s'), []); assert.deepEqual(await c('cidade que não existe'), []); assert.deepEqual(ok(await ver('cidades')).lista, []);
});
test('ajuste inválido é recusado e nada muda pela metade', async () => {
  for (const [corpo, re] of [[{ termos: ['novo'], areas: [] }, /uma área/], [{ termos: ['novo'], areas: ['área inventada'] }, /uma área/], [{ termos: ['novo'], locais: ['Atlântida/MA'] }, /uma cidade/], [{ termos: ['novo'], locais: ['São Luís/ZZ', 'São Luís'] }, /uma cidade/], [{ areas: ['vendas'], alcance: 'estados', estados: ['ZZ'] }, /um estado/], [{ areas: ['vendas'], salarioMin: 'muito' }, /números positivos/], [{ areas: ['vendas'], salarioMax: -1 }, /números positivos/]]) {
    const antes = structuredClone(db.config); recusa(await mandar('config', corpo), re); assert.deepEqual(db.config, antes);
  }
});
test('ajuste bom grava, limpa e ignora chave desconhecida', async () => {
  const r = ok(await mandar('config', { locais: ['sao luis/ma', 'São Luís/MA', 'Teresina/PI', 'Nada/XX'], modo: 'outro', alcance: 'lua', paginas: 99, intruso: 1, termos: [' atendente ', 'atendente', ''] }));
  assert.equal(r.buscando, false); // nenhuma conta conectada: não sai buscando
  assert.deepEqual(db.config.locais, ['São Luís/MA', 'Teresina/PI']); assert.deepEqual(db.config.termos, ['atendente']); assert.equal(db.config.modo, 'aprovar'); assert.equal(db.config.alcance, 'cidades'); assert.equal(db.config.paginas, 5); assert.equal('intruso' in db.config, false);
});
test('mudar a região com conta conectada pede uma busca nova', async () => {
  conectar(); busca.rodando = true; // finge uma busca em andamento, para a nova só entrar na espera
  assert.equal(ok(await mandar('config', { alcance: 'brasil' })).buscando, true); assert.equal(ok(await mandar('config', { salarioMin: 1700 })).buscando, false);
  recusa(await mandar('buscar'), /já está rodando/);
});
test('desligar uma área tira da fila o que era dela, e não volta marcado', async () => {
  conectar(); ok(await mandar('acao', { acao: 'aprovar', ids: ['vende', 'atende'] })); assert.equal(db.vagas.vende.status, 'fila');
  ok(await mandar('config', { areas: ['atendimento'] }));
  assert.equal(db.vagas.vende.status, 'nova'); assert.equal(db.vagas.vende.marcada, false); assert.equal(db.vagas.atende.status, 'fila');
  ok(await mandar('config', { areas: ['atendimento', 'vendas'] })); assert.equal(db.vagas.vende.status, 'nova'); assert.equal(db.vagas.vende.marcada, false);
});

// ---------- fila ----------
test('tirar da fila desmarca, e iniciar não traz de volta', async () => {
  conectar(); ok(await mandar('acao', { acao: 'aprovar', ids: ['atende', 'vende'] }));
  ok(await mandar('acao', { acao: 'voltar', ids: ['atende'] })); assert.deepEqual([db.vagas.atende.status, db.vagas.atende.marcada], ['nova', false]);
  ok(await mandar('iniciar', { ids: [] })); await parado(); assert.match(robo.aviso, /Limite de 0/);
  assert.equal(db.vagas.atende.status, 'nova'); assert.equal(db.vagas.vende.status, 'fila');
  ok(await mandar('acao', { acao: 'voltar', ids: ['vende'] })); recusa(await mandar('iniciar', { ids: [], semFila: true }), /Marque pelo menos uma/); assert.equal(db.vagas.vende.status, 'nova');
  const t = ok(await ver('estado')).vagas.find((v) => v.id === 'atende'); assert.equal(t.marcada, false);
});
test('iniciar envia só o que está marcado na tela', async () => {
  conectar(); ok(await mandar('acao', { acao: 'aprovar', ids: ['vende'] }));
  ok(await mandar('iniciar', { ids: ['auxiliar'], semFila: true })); await parado();
  assert.deepEqual(['atende', 'vende', 'auxiliar'].map((k) => db.vagas[k].status), ['nova', 'nova', 'fila']); assert.equal(db.vagas.vende.marcada, false);
  db.config.areas = ['vendas']; recusa(await mandar('iniciar', { ids: ['atende'], semFila: true }), /Marque pelo menos uma/); assert.equal(db.vagas.atende.status, 'nova'); // área desligada não entra
  recusa(await mandar('iniciar', { ids: ['não existe'] }), /Vaga não encontrada/, 404); assert.equal(robo.ligado, false);
});
test('iniciar sem conta conectada recusa', async () => {
  recusa(await mandar('iniciar', { ids: ['atende'] }), /Conecte pelo menos uma conta/); assert.equal(db.vagas.atende.status, 'nova'); assert.equal(robo.ligado, false);
  recusa(await mandar('buscar'), /Conecte pelo menos uma conta/);
  conectar(); robo.conexao = { fase: 'entrando', sites: ['infojobs'] }; recusa(await mandar('iniciar', { ids: ['atende'] }), /Termine primeiro de conectar/);
});
test('querer traz a descartada de volta, e os ajustes não a descartam de novo', async () => {
  assert.deepEqual(ok(await ver('descartadas')).lista.map((v) => v.id), ['longe']); assert.equal((await ver('estado')).descartadas, 1);
  ok(await mandar('acao', { acao: 'querer', ids: ['longe'] }));
  const v = db.vagas.longe; assert.deepEqual([v.status, v.marcada, v.escolhida, v.descartadaPor], ['nova', true, true, null]);
  ok(await mandar('config', { salarioMin: 1650 })); assert.equal(v.status, 'nova'); assert.ok(v.alertas.some((a) => /Fora da sua região/.test(a)));
  recusa(await mandar('acao', { acao: 'querer', ids: ['longe'] }), /já está na lista/);
});
test('vaga enviada ou em andamento não entra na fila de novo', async () => {
  for (const s of ['aplicando', 'enviada', 'entrevista']) { db.vagas.atende.status = s; recusa(await mandar('acao', { acao: 'aprovar', ids: ['atende'] }), /já está em andamento ou enviada/); }
  db.vagas.atende.status = 'aplicando'; for (const acao of ['voltar', 'descartar']) recusa(await mandar('acao', { acao, ids: ['atende'] }), /O robô está nesta vaga/);
  assert.equal(ok(await mandar('acao', { acao: 'descartar', ids: ['atende', 'vende', 'fantasma'] })).feitas, 1); assert.equal(db.vagas.vende.descartadaPor, 'voce');
});
test('pular uma vaga tira as repetidas dela; pular a empresa tira todas, menos a que já foi', async () => {
  const por = (empresa, titulo, status = 'nova') => vaga(empresa + titulo, titulo, { empresa, status }), pular = async (v, extra) => { robo.pedido = { id: '1', vagaId: v.id, tipo: 'perguntas' }; ok(await mandar('pedido', { id: '1', acao: 'pular', ...extra })); robo.pedido = null; };
  const lista = [por('Loja Um', 'Atendente', 'aplicando'), por('LOJA UM', 'Atendente (Centro)', 'fila'), por('Loja Um', 'Atendente - Cohab'), por('Loja Um', 'Vendedor'), por('Loja Um', 'Atendente | já enviada', 'enviada'), por('Loja Dois', 'Atendente'), por('Confidencial', 'Caixa', 'aplicando'), por('Confidencial', 'Caixa (Centro)')];
  for (const v of lista) db.vagas[v.id] = v;
  const situacao = () => lista.map((v) => v.status).join();
  recusa(await mandar('pedido', { id: '9', acao: 'pular' }), /já foi resolvido/);
  await pular(lista[0]); assert.equal(situacao(), 'aplicando,descartada,descartada,nova,enviada,nova,aplicando,nova'); assert.equal(lista[1].descartadaPor, 'voce');
  await pular(lista[0], { empresa: true }); assert.equal(situacao(), 'aplicando,descartada,descartada,descartada,enviada,nova,aplicando,nova');
  await pular(lista[6], { empresa: true }); assert.equal(lista[7].status, 'nova'); // "Confidencial" não é uma empresa só
  ok(await mandar('config', { salarioMin: 1650 })); assert.equal(lista[1].status, 'descartada'); // os ajustes não trazem de volta
});
test('vaga adicionada por você: por e-mail entra, link torto não', async () => {
  const { id } = ok(await mandar('vagas', { titulo: 'Atendente de padaria', email: 'rh@exemplo.test' })), v = db.vagas[id];
  assert.equal(v.status, 'nova'); assert.equal(v.escolhida, true); assert.equal((await ver('vaga?id=' + id)).email.para, 'rh@exemplo.test');
  recusa(await mandar('vagas', { titulo: 'Atendente de padaria', email: 'rh@exemplo.test' }), /já está na lista/); recusa(await mandar('vagas', { url: 'javascript:alert(1)' }), /http/); recusa(await mandar('vagas', { titulo: 'x' }), /link da vaga ou o e-mail/);
  recusa(await mandar('acao', { acao: 'aprovar', ids: [id] }), /não tem link/);
});

// ---------- dados e currículo ----------
test('meus dados: obrigatórios e nada de campo inventado', async () => {
  recusa(await mandar('perfil', { nome: ' ' }), /obrigatórios/); assert.equal(ler('perfil.json').nome, 'Ana Teste Pereira');
  ok(await mandar('perfil', { bairro: ' Anjo  da Guarda ', intruso: 'x' })); assert.equal(ler('perfil.json').bairro, 'Anjo da Guarda'); assert.equal('intruso' in ler('perfil.json'), false);
});
test('currículo: prévia não grava, salvar grava e vazio é recusado', async () => {
  const { estilos, perfil, meu, codigo, lista, ...cv } = ok(await ver('curriculo')); assert.equal(meu, null); assert.ok(estilos.includes(cv.estilo));
  cv.experiencias[0].cargo = 'Caixa <i>';
  assert.match(ok(await mandar('curriculo/previa', { modelo: 'vendas', dados: cv })).html, /Caixa &lt;i&gt;/); assert.equal(ler('curriculo.json').experiencias.loja.cargo, 'Atendente de loja');
  recusa(await mandar('curriculo', { experiencias: [], formacao: [] }), /Preencha pelo menos/); assert.equal(ler('curriculo.json').experiencias.loja.cargo, 'Atendente de loja');
  ok(await mandar('curriculo', cv)); assert.equal(ler('curriculo.json').experiencias.loja.cargo, 'Caixa <i>'); gravar('curriculo.json', CV);
});
test('meu arquivo: recusa o que não presta, recebe, analisa, abre e apaga', async () => {
  for (const [d, n, re, c] of [[Buffer.from('x'), 'a.png', /PDF ou Word/], [Buffer.from('x'), 'a.pdf', /Não consegui abrir/], [undefined, 'a.docx', /Não consegui abrir/], [Buffer.alloc(13e6), 'a.pdf', /grande demais/, 413]]) recusa(await pedir('POST', 'curriculo/arquivo', d, n), re, c);
  recusa(await mandar('curriculo/ler'), /ainda não enviou/); recusa(await mandar('curriculo/analisar', { meu: true }), /ainda não enviou/); assert.equal((await ver('estado')).meuCurriculo, null);
  const r = ok(await mandar('curriculo/arquivo', docx(EXEMPLO), 'Currículo da Ana.docx')); assert.ok(r.analise.nota > 50); assert.equal(r.proposta.experiencias[0].empresa, 'Loja Maré Alta'); assert.equal((await ver('estado')).meuCurriculo.nome, 'Currículo da Ana.docx');
  // Enviar um inválido depois não apaga o bom.
  recusa(await mandar('curriculo/arquivo', Buffer.from('x'), 'b.pdf'), /Não consegui/); assert.equal((await ver('estado')).meuCurriculo.nome, 'Currículo da Ana.docx');
  ok(await mandar('curriculo/arquivo', pdf(EXEMPLO_PDF), 'novo.pdf')); ok(await mandar('config', { curriculoEnvio: 'meu' }));
  const a = ok(await mandar('curriculo/analisar', { meu: true })); assert.equal(a.de, 'novo.pdf'); assert.equal(a.paginas, 1); assert.equal(ok(await mandar('curriculo/ler')).contato.nome, 'Ana Teste Pereira');
  let aberto; const { abrirArquivo } = sistema; sistema.abrirArquivo = async (f) => { aberto = f; }; ok(await mandar('curriculo/abrir', { meu: true })); sistema.abrirArquivo = abrirArquivo; assert.equal(aberto, path.join(DADOS, 'meu-curriculo.pdf'));
  ok(await mandar('curriculo/apagar')); assert.equal(db.config.curriculoEnvio, 'adaptado'); assert.equal((await ver('estado')).meuCurriculo, null); assert.equal(fs.existsSync(aberto), false);
});
test('respostas guardadas: muda e apaga só as que existem', async () => {
  db.respostas['tem moto'] = { valor: 'Não' }; ok(await mandar('resposta', { chave: 'Tem moto', valor: 'Sim' })); assert.equal(db.respostas['tem moto'].valor, 'Sim');
  recusa(await mandar('resposta', { chave: 'constructor', valor: 'x' }), /não encontrada/, 404); ok(await mandar('resposta', { chave: 'tem moto', apagar: true })); assert.deepEqual(db.respostas, {});
});
