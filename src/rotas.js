// Tudo que a janela do programa pode pedir. Não abre porta nenhuma: quem chama é o aplicativo (app/principal.js),
// que entrega cada pedido da janela direto para atender().
import fs from 'node:fs';
import path from 'node:path';
import { db, salvar, gravarAgora, avisos, RAIZ, CONFIG_PADRAO, lerJson, gravarJson, mudarStatus } from './banco.js';
import { FONTES, fonteDaUrl, detalhar, completar } from './fontes.js';
import { busca, buscarTudo, pararBusca, reavaliarTudo, aplicarAvaliacao } from './busca.js';
import { gerarPdf, montarHtml, textoEmail, arrumarCurriculo, curriculoParaTela, meuArquivo, guardarMeuArquivo, tirarMeuArquivo, CATEGORIAS_CV, ESTILOS_CV } from './curriculo.js';
import { lerArquivo, interpretar } from './leitor.js';
import { analisar } from './analise.js';
import { robo, ligar, desligar, responderPedido, abrirNoRobo, preencherPaginaAberta, enviando, navegadorAberto, fecharNavegador, fecharJanelaComum, conectar, enviadasHoje, mostrarChrome, esconderChrome, espiar } from './robo.js';
import { conferirEtapas, conferencia, podeConferir, sitesParaConferir } from './etapas.js';
import { areaOk, contaOk, conectadas } from './lista.js';
import { AREAS } from './filtro.js';
import { ESTADOS, MUNICIPIOS, lerLocal, escreverLocal, nomeRegiao } from './regiao.js';
import { hash, norm, umaLinha, limpar } from './util.js';

// O que depende do Windows (abrir arquivo, atalho, sair) é preenchido pelo aplicativo.
export const sistema = { abrirFora: () => {}, abrirArquivo: async () => {}, salvarComo: async () => null, executar: async () => ({}), situacao: () => ({}) };

class Recusa extends Error { constructor(msg, codigo = 400) { super(msg); this.codigo = codigo; } }
const achar = (id) => { if (!Object.hasOwn(db.vagas, id)) throw new Recusa('Vaga não encontrada', 404); return db.vagas[id]; };

const resumo = (v) => ({
  id: v.id, fonte: v.fonte, titulo: v.titulo, empresa: v.empresa, local: v.local, salario: v.salario, contrato: v.contrato, nota: v.nota, categoria: v.categoria,
  alertas: v.alertas, motivos: v.motivos, status: v.status, descartadaPor: v.descartadaPor, motivoParada: v.motivoParada, publicada: v.publicada, marcada: v.marcada,
  achadaEm: v.achadaEm, atualizadaEm: v.atualizadaEm, enviadaEm: v.enviadaEm, etapaSite: v.etapaSite, temUrl: !!v.url, email: v.emailContato,
});
// O programa lê o código só ao abrir. Se os arquivos mudaram depois disso, o painel oferece reiniciar.
const marcaDoCodigo = () => ['src', 'app', 'public'].flatMap((d) => { const p = path.join(RAIZ, d); return fs.existsSync(p) ? fs.readdirSync(p).map((f) => fs.statSync(path.join(p, f)).mtimeMs) : []; }).join();
const AO_ABRIR = marcaDoCodigo();
const estado = () => ({
  desatualizado: marcaDoCodigo() !== AO_ABRIR,
  robo: { ...robo, chromeAberto: navegadorAberto(), enviadasHoje: enviadasHoje() },
  busca: { rodando: busca.rodando, parando: busca.parar && busca.rodando, sites: busca.sites, ultima: db.ultimaBusca },
  conferencia: { rodando: conferencia.rodando, ultima: db.ultimaConferencia, pode: sitesParaConferir().length > 0 },
  contas: Object.entries(FONTES).map(([id, f]) => ({ id, nome: f.nome, conectada: !!db.contas[id]?.conectada, caiu: !!db.contas[id]?.caiu, em: db.contas[id]?.em || null })),
  config: db.config, areas: AREAS, regiao: nomeRegiao(db.config), curriculos: CATEGORIAS_CV, meuCurriculo: (({ nome, em }) => nome ? { nome, em } : null)(meuArquivo() || {}),
  nome: lerJson('perfil.json').nome || '', sistema: sistema.situacao(),
  descartadas: Object.values(db.vagas).filter((v) => v.status === 'descartada').length,
  vagas: Object.values(db.vagas).filter((v) => v.status !== 'descartada').map(resumo),
});
const mesmaEmpresa = (a, b) => norm(a.empresa) === norm(b.empresa) && !!norm(a.empresa) && !/confidencial/i.test(a.empresa);
const nucleo = (t) => norm(String(t).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').split(/\s[-–|]\s/)[0]); // "Auxiliar (VAGA 50+) - Centro" é "auxiliar"
const JA_FOI = ['enviada', 'vista', 'avancou', 'entrevista', 'contratada', 'recusada'];

const ACOES = {
  aprovar: (v) => {
    if (!v.url) throw new Recusa('Esta vaga não tem link. Envie pelo e-mail dela.');
    if (v.status === 'aplicando' || JA_FOI.includes(v.status)) throw new Recusa('Esta vaga já está em andamento ou enviada.');
    v.motivoParada = null; v.descartadaPor = null;
    mudarStatus(v, 'fila', 'Você aprovou');
  },
  descartar: (v) => { if (v.status === 'aplicando') throw new Recusa('O robô está nesta vaga agora.'); v.descartadaPor = 'voce'; mudarStatus(v, 'descartada', 'Você descartou'); },
  // Desmarcada de propósito: o que você tirou da fila não entra de novo sozinho no próximo envio.
  voltar: (v) => { if (v.status === 'aplicando') throw new Recusa('O robô está nesta vaga agora.'); v.marcada = false; v.descartadaPor = null; v.motivoParada = null; v.enviadaEm = null; mudarStatus(v, 'nova', 'Você tirou da fila'); },
  querer: (v) => { if (v.status !== 'descartada') throw new Recusa('Esta vaga já está na lista.'); v.marcada = true; v.descartadaPor = null; v.escolhida = true; mudarStatus(v, 'nova', 'Você quis esta vaga'); },
  enviada: (v) => { v.motivoParada = null; mudarStatus(v, 'enviada', 'Você marcou como enviada'); },
  vista: (v) => mudarStatus(v, 'vista', 'A empresa viu o currículo'),
  avancou: (v) => mudarStatus(v, 'avancou', 'Passou para a próxima etapa'),
  entrevista: (v) => mudarStatus(v, 'entrevista', 'Chamaram para entrevista'),
  contratada: (v) => mudarStatus(v, 'contratada', 'Contratação confirmada'),
  recusada: (v) => mudarStatus(v, 'recusada', 'A empresa não seguiu com a candidatura'),
  marcar: (v) => { v.marcada = true; salvar(); },
  desmarcar: (v) => { v.marcada = false; salvar(); },
};

async function adicionar({ url, titulo, empresa, descricao, email }) {
  url = umaLinha(url);
  if (url && !/^https?:\/\//i.test(url)) throw new Recusa('O link precisa começar com http:// ou https://');
  if (!url && !umaLinha(email)) throw new Recusa('Informe o link da vaga ou o e-mail para envio.');
  const fonte = (url && fonteDaUrl(url)) || 'manual';
  const v = { id: `${fonte}-m${hash(url || umaLinha(titulo) + umaLinha(email))}`, fonte, url: url || null, titulo: umaLinha(titulo), empresa: umaLinha(empresa), local: '', descricao: limpar(descricao), historico: [], achadaEm: new Date().toISOString() };
  if (db.vagas[v.id]) throw new Recusa('Esta vaga já está na lista.');
  let aviso = null;
  if (url) { try { await detalhar(v); } catch { aviso = 'O site não deixou ler os detalhes, mas o link foi salvo e o robô pode abrir.'; } }
  v.titulo ||= url ? 'Vaga adicionada por link' : 'Vaga por e-mail'; v.empresa ||= 'Confidencial';
  completar(v);
  if (umaLinha(email)) v.emailContato = umaLinha(email);
  // Você escolheu esta vaga, então ela não é barrada: o filtro só avisa.
  const a = aplicarAvaliacao(v);
  if (!a.serve) { v.alertas = a.motivos; v.motivos = []; }
  v.status = 'nova'; v.escolhida = true; v.marcada = !!v.url;
  (v.historico).push({ em: v.achadaEm, texto: 'Você adicionou' });
  db.vagas[v.id] = v; salvar();
  return { id: v.id, aviso };
}

const OPCOES = { alcance: ['cidades', 'estados', 'brasil'], modo: ['aprovar', 'automatico'], curriculoEnvio: ['adaptado', 'meu'] };
// Aceita só chaves conhecidas, com o mesmo tipo do padrão.
function mudarConfig(novo) {
  const antes = structuredClone(db.config);
  try { return aplicarConfig(novo, antes); } catch (e) { Object.assign(db.config, antes); throw e; } // recusou um campo: nada muda pela metade
}
function aplicarConfig(novo, antes) {
  const onde = (c) => JSON.stringify([c.alcance, c.alcance === 'estados' ? c.estados : c.locais, c.aceitarRemoto, c.termos]);
  for (const [k, padrao] of Object.entries(CONFIG_PADRAO)) {
    if (!(k in novo)) continue;
    let x = novo[k];
    if (k === 'areas') x = [].concat(x).filter((a) => AREAS.includes(a));
    if (k === 'estados') x = [].concat(x).map((u) => String(u).toUpperCase()).filter((u) => ESTADOS[u]);
    if (k === 'locais') x = [].concat(x).map(lerLocal).filter(Boolean).map(escreverLocal).slice(0, 8);
    if (OPCOES[k] && !OPCOES[k].includes(x)) continue;
    if (Array.isArray(padrao)) { if (!Array.isArray(x)) continue; x = [...new Set(x.map(umaLinha).filter(Boolean))].slice(0, 60); if (k !== 'ignorarPalavras' && !x.length) throw new Recusa({ areas: 'Deixe pelo menos uma área ligada.', locais: 'Escolha pelo menos uma cidade.', estados: 'Escolha pelo menos um estado.' }[k] || 'Deixe pelo menos um item em cada lista.'); }
    else if (typeof padrao === 'number') { x = Number(x); if (!Number.isFinite(x) || x < 0) throw new Recusa('Use só números positivos.'); }
    else if (typeof padrao === 'boolean') x = !!x;
    else x = umaLinha(x);
    db.config[k] = x;
  }
  db.config.intervaloSegundos = Math.max(5, db.config.intervaloSegundos);
  db.config.paginas = Math.min(5, Math.max(1, db.config.paginas));
  db.config.esperaHumanoMinutos = Math.max(1, db.config.esperaHumanoMinutos);
  reavaliarTudo();
  // Desligou uma área: o que era dela sai da fila e não volta marcado.
  for (const v of Object.values(db.vagas)) if (v.status === 'fila' && !areaOk(v)) { v.marcada = false; mudarStatus(v, 'nova', 'Saiu da fila: você desligou esta área'); }
  if (antes.mostrarChrome !== db.config.mostrarChrome) (db.config.mostrarChrome ? mostrarChrome() : esconderChrome()).catch(() => {});
  // Mudou onde ou o que procurar: busca de novo na hora.
  const mudou = onde(antes) !== onde(db.config) && conectadas().length > 0;
  if (mudou) buscar();
  return { buscando: mudou };
}
const buscar = (fontes) => buscarTudo(fontes && { fontes }).catch((e) => console.error('Busca falhou:', e));

// Qual arquivo a tela quer ver: o seu, ou o montado para um tipo de vaga.
async function arquivoPedido(b) {
  if (!b.meu) return gerarPdf(b.modelo);
  const m = meuArquivo(); if (!m) throw new Recusa('Você ainda não enviou um currículo.');
  return m.caminho;
}
const vagasParaComparar = () => Object.values(db.vagas).filter((v) => v.status !== 'descartada' && areaOk(v));
const semConexao = () => { if (robo.conexao) throw new Recusa('Termine primeiro de conectar as contas: entre nos sites e feche aquela janela do Chrome.'); };

// Primeira vez: sem seus dados, o robô mandaria um currículo vazio.
const semCurriculo = () => {
  const p = lerJson('perfil.json'), cv = lerJson('curriculo.json');
  if (!p.nome || !p.email || !p.telefone) throw new Recusa('Antes de enviar, preencha nome, e-mail e telefone em Meus dados.');
  if (!(meuArquivo() && db.config.curriculoEnvio === 'meu') && !Object.keys(cv.experiencias || {}).length && !(cv.formacao || []).length) throw new Recusa('Antes de enviar, preencha seu currículo ou envie o seu arquivo.');
};

const rotas = {
  'GET /api/estado': () => estado(),
  'GET /api/vaga': (_, q) => { const v = achar(q.get('id')); return { ...v, email: v.emailContato ? { para: v.emailContato, ...textoEmail(v) } : null, nomeFonte: FONTES[v.fonte]?.nome ?? 'Adicionada por você' }; },
  'GET /api/dados': () => ({ perfil: lerJson('perfil.json'), respostas: db.respostas, config: db.config }),
  'POST /api/vagas': (b) => adicionar(b),
  'POST /api/acao': (b) => {
    const f = Object.hasOwn(ACOES, b.acao) && ACOES[b.acao];
    if (!f) throw new Recusa('Ação desconhecida');
    const ids = [].concat(b.ids || []);
    let feitas = 0, erro = null;
    for (const id of ids) { try { f(achar(id)); feitas++; } catch (e) { erro = e; } }
    if (!feitas && erro) throw erro;
    return { feitas };
  },
  // Botão "Iniciar envio": aprova exatamente as vagas marcadas na tela e liga o robô.
  'POST /api/iniciar': (b) => {
    semConexao(); semCurriculo();
    const vale = (v) => contaOk(v) && areaOk(v);
    if (!conectadas().length && !Object.values(db.vagas).some((v) => vale(v) && ['nova', 'fila'].includes(v.status))) throw new Recusa('Conecte pelo menos uma conta em Contas para enviar.');
    const escolhidas = [].concat(b.ids || []).map(achar); // confere todas antes de mexer na fila
    if (b.semFila) for (const v of Object.values(db.vagas)) if (v.status === 'fila' && vale(v)) ACOES.voltar(v);
    for (const v of escolhidas) { if (v.status === 'nova' && v.url && vale(v)) ACOES.aprovar(v); }
    if (!Object.values(db.vagas).some((v) => v.status === 'fila' && vale(v))) throw new Recusa('Marque pelo menos uma vaga para enviar.');
    ligar().catch((e) => console.error('Robô falhou:', e)); return {};
  },
  'GET /api/descartadas': () => Object.values(db.vagas).filter((v) => v.status === 'descartada').map(resumo).sort((a, b) => String(b.publicada).localeCompare(String(a.publicada))),
  'POST /api/modelo': (b) => { if (!CATEGORIAS_CV.includes(b.categoria)) throw new Recusa('Modelo desconhecido'); achar(b.id).categoria = b.categoria; salvar(); return {}; },
  'POST /api/buscar': (b) => {
    if (b.parar) { pararBusca(); return {}; }
    if (busca.rodando) throw new Recusa('A busca já está rodando.');
    if (!conectadas().length) throw new Recusa('Conecte pelo menos uma conta em Contas para buscar vagas.');
    buscar(); return {};
  },
  'POST /api/etapas': () => {
    semConexao();
    if (robo.ligado) throw new Recusa('Estou enviando currículos. Confiro as etapas assim que terminar.');
    if (!podeConferir()) throw new Recusa(conferencia.rodando ? 'Já estou conferindo.' : 'Nada para conferir agora. Vale para vagas enviadas pelo Gupy e pelo InfoJobs, com a conta conectada.');
    conferirEtapas().catch((e) => console.error('Conferência falhou:', e)); return {};
  },
  'GET /api/cidades': (_, q) => {
    const t = norm(q.get('q')), r = [];
    if (t.length >= 2) for (const [uf, nomes] of Object.entries(MUNICIPIOS)) for (const n of nomes) { const k = norm(n); if (k.includes(t)) r.push({ valor: `${n}/${uf}`, peso: k === t ? 0 : k.startsWith(t) ? 1 : 2, capital: ESTADOS[uf][1] === n }); }
    return r.sort((a, b) => a.peso - b.peso || b.capital - a.capital || a.valor.localeCompare(b.valor)).slice(0, 8).map((x) => x.valor);
  },
  'GET /api/estados': () => Object.entries(ESTADOS).map(([uf, [nome]]) => ({ uf, nome })),
  // Ver e mexer no Chrome escondido do robô.
  'POST /api/chrome': async (b) => { if (!navegadorAberto() || robo.semJanela) throw new Recusa('O robô está trabalhando sem janela. Use "Espiar o robô" para ver o que ele faz.'); await (b.mostrar ? mostrarChrome() : esconderChrome()); return {}; },
  // ---------- currículo ----------
  'GET /api/curriculo': () => ({ ...curriculoParaTela(), estilos: ESTILOS_CV, perfil: lerJson('perfil.json'), meu: meuArquivo() && { nome: meuArquivo().nome, em: meuArquivo().em, tamanho: meuArquivo().tamanho } }),
  'POST /api/curriculo': (b) => { const cv = arrumarCurriculo(b); if (!Object.keys(cv.experiencias).length && !cv.formacao.length) throw new Recusa('Preencha pelo menos uma experiência ou a formação.'); gravarJson('curriculo.json', { ...lerJson('curriculo.json'), ...cv }); return {}; },
  'POST /api/curriculo/previa': (b) => ({ html: montarHtml(b.modelo, { ...lerJson('perfil.json'), ...(b.perfil || {}) }, b.dados ? arrumarCurriculo(b.dados) : undefined) }),
  'POST /api/curriculo/abrir': async (b) => { await sistema.abrirArquivo(await arquivoPedido(b)); return {}; },
  'POST /api/curriculo/salvar': async (b) => ({ em: await sistema.salvarComo(await arquivoPedido(b)) }),
  'POST /api/curriculo/analisar': async (b) => {
    const arq = await arquivoPedido(b);
    return { ...analisar(await lerArquivo(arq, fs.readFileSync(arq)), vagasParaComparar()), de: b.meu ? meuArquivo().nome : 'Currículo do programa' };
  },
  'POST /api/curriculo/apagar': () => { tirarMeuArquivo(); if (db.config.curriculoEnvio === 'meu') db.config.curriculoEnvio = 'adaptado'; salvar(); return {}; },
  'POST /api/curriculo/ler': async () => { const m = meuArquivo(); if (!m) throw new Recusa('Você ainda não enviou um currículo.'); return interpretar((await lerArquivo(m.nome, fs.readFileSync(m.caminho))).texto); },
  'POST /api/sistema': (b) => sistema.executar(umaLinha(b.acao), b),
  'POST /api/robo': (b) => { if (b.ligar) { semConexao(); semCurriculo(); } if (b.ligar) ligar().catch((e) => console.error('Robô falhou:', e)); else desligar(); return {}; },
  'POST /api/pedido': (b) => {
    if (!robo.pedido || robo.pedido.id !== b.id) throw new Recusa('Este pedido já foi resolvido.');
    if (!['continuar', 'pular', 'enviada'].includes(b.acao)) throw new Recusa('Ação desconhecida');
    // Pulou: some com os anúncios repetidos desta vaga. "Todas da empresa" tira tudo dela que ainda não foi enviado.
    const v = b.acao === 'pular' && db.vagas[robo.pedido.vagaId];
    if (v) for (const o of Object.values(db.vagas)) if (o !== v && ['nova', 'fila'].includes(o.status) && mesmaEmpresa(o, v) && (b.empresa || nucleo(o.titulo) === nucleo(v.titulo))) { o.descartadaPor = 'voce'; mudarStatus(o, 'descartada', b.empresa ? 'Você pulou todas desta empresa' : 'Repetida de uma vaga que você pulou'); }
    responderPedido({ acao: b.acao, respostas: b.respostas }); return {};
  },
  'POST /api/abrir': async (b) => {
    const url = b.conta ? (Object.hasOwn(FONTES, b.conta) ? FONTES[b.conta].entrar : null) : b.id ? (b.candidatura && achar(b.id).etapaSite?.link) || achar(b.id).url : null;
    if (!url) throw new Recusa('Sem link para abrir');
    semConexao();
    if (enviando()) { sistema.abrirFora(url); return {}; } // o Chrome do robô está ocupado: abre no seu navegador
    await abrirNoRobo(url); return {};
  },
  'POST /api/reiniciar': () => {
    if (robo.ligado) throw new Recusa('Pause o envio antes de reiniciar.');
    semConexao();
    return sistema.executar('reiniciar', {});
  },
  'POST /api/conectar': async (b) => {
    if (b.terminei) { if (robo.conexao?.fase === 'entrando') fecharJanelaComum(); return {}; }
    const ids = [].concat(b.contas || []).filter((id) => Object.hasOwn(FONTES, id));
    if (!ids.length) throw new Recusa('Escolha pelo menos um site.');
    await conectar(ids); return {};
  },
  'POST /api/conta': (b) => { if (!Object.hasOwn(FONTES, b.conta)) throw new Recusa('Site desconhecido'); db.contas[b.conta] = { conectada: !!b.conectada, em: new Date().toISOString() }; salvar(); return {}; },
  'POST /api/preencher': async () => { if (robo.ligado) throw new Recusa('Pause o robô antes de preencher uma página por conta própria.'); return preencherPaginaAberta(); },
  'POST /api/perfil': (b) => {
    const atual = lerJson('perfil.json');
    for (const k of Object.keys(atual)) if (typeof b[k] === 'string') atual[k] = umaLinha(b[k]);
    if (!atual.nome || !atual.email || !atual.telefone) throw new Recusa('Nome, e-mail e telefone são obrigatórios.');
    gravarJson('perfil.json', atual); return {};
  },
  'POST /api/resposta': (b) => {
    const k = norm(b.chave);
    if (!Object.hasOwn(db.respostas, k)) throw new Recusa('Resposta não encontrada', 404);
    if (b.apagar) delete db.respostas[k]; else db.respostas[k].valor = umaLinha(b.valor);
    salvar(); return {};
  },
  'POST /api/config': (b) => mudarConfig(b),
};

const LIMITE = 12e6;
/** Recebe { metodo, url, corpo: Buffer, nome } e devolve { codigo, tipo, corpo }. Nunca lança. */
export async function atender({ metodo = 'GET', url, corpo = null, nome = '' }) {
  const json = (codigo, o) => ({ codigo, tipo: 'application/json; charset=utf-8', corpo: JSON.stringify(o) });
  try {
    const u = new URL(url, 'http://painel');
    if (metodo === 'GET' && u.pathname === '/api/espiar') { const foto = await espiar(); return foto ? { codigo: 200, tipo: 'image/jpeg', corpo: foto } : { codigo: 204, tipo: 'image/jpeg', corpo: null }; }
    if (corpo?.length > LIMITE) throw new Recusa('Arquivo grande demais. O limite é 10 MB.', 413);
    // Seu currículo chega como arquivo, não como texto.
    if (metodo === 'POST' && u.pathname === '/api/curriculo/arquivo') {
      if (!/\.(pdf|docx)$/i.test(nome)) throw new Recusa('Use um arquivo PDF ou Word (.docx).');
      let lido; try { lido = await lerArquivo(nome, corpo); } catch { throw new Recusa('Não consegui abrir este arquivo. Use um PDF ou Word (.docx) sem senha.'); }
      guardarMeuArquivo(umaLinha(nome).slice(-120), corpo);
      return json(200, { analise: { ...analisar(lido, vagasParaComparar()), de: nome }, proposta: interpretar(lido.texto) });
    }
    const rota = Object.hasOwn(rotas, `${metodo} ${u.pathname}`) && rotas[`${metodo} ${u.pathname}`];
    if (!rota) throw new Recusa('Não encontrado', 404);
    let pedido = {};
    if (metodo !== 'GET') { try { pedido = JSON.parse(corpo?.length ? corpo.toString('utf8') : '{}'); } catch { throw new Recusa('Pedido inválido'); } if (!pedido || typeof pedido !== 'object') throw new Recusa('Pedido inválido'); }
    return json(200, await rota(pedido, u.searchParams) ?? {});
  } catch (e) {
    if (!(e instanceof Recusa)) console.error(e);
    return json(e instanceof Recusa ? e.codigo : 500, { erro: e.message.split('\n')[0] });
  }
}

// Se o programa fechou no meio de um envio, não dá para saber se foi: você confere antes de repetir.
for (const v of Object.values(db.vagas)) if (v.status === 'aplicando') { v.motivoParada = 'O programa fechou no meio desta candidatura. Confira no site antes de tentar de novo.'; mudarStatus(v, 'precisa', v.motivoParada); }
reavaliarTudo();

avisos.on('conectou', (ids) => buscar(ids)); // conta nova: já traz as vagas dela
if (process.env.ROBO_SEM_AGENDA !== '1') {
  const conferir = () => {
    const h = db.config.buscaAutomaticaHoras;
    const faz = db.ultimaBusca ? (Date.now() - new Date(db.ultimaBusca.fim)) / 36e5 : Infinity;
    if (h > 0 && faz >= h && !busca.rodando && conectadas().length) buscar();
  };
  setTimeout(conferir, 4000); setInterval(conferir, 60000);
  // Etapas das candidaturas: de hora em hora, e nunca junto com um envio. Se um site não respondeu, tenta de novo em 15 minutos.
  const etapas = () => {
    const u = db.ultimaConferencia, faz = u ? (Date.now() - new Date(u.em)) / 60000 : Infinity;
    if (db.config.conferirEtapas && faz >= (u?.falhou?.length ? 15 : 60) && podeConferir()) conferirEtapas().catch((e) => console.error('Conferência falhou:', e));
  };
  setTimeout(etapas, 20000); setInterval(etapas, 60000);
}

export async function encerrar() { desligar(); pararBusca(); gravarAgora(); await fecharJanelaComum(); await fecharNavegador(); gravarAgora(); }
export { avisos, robo, busca, db, estado, ligar, desligar, buscar };
