// As telas do programa.
import { $, h, icone, api, recado, tentar, reais, salario, chaveDia, somaDias, diasAtras, faltam, hora, quando, porExtenso, plural, MODELOS, bicho, ossos, campo, caixa, opcoes } from '/base.js';
import { telaCurriculos, verCurriculo } from '/curriculos.js';

const faz = (rota, corpo) => tentar(async () => { await api(rota, corpo); await atualizar(); });
const nomeSite = (id) => E.contas.find((c) => c.id === id)?.nome ?? 'Adicionada por você';

const ETAPA = {
  fila: [1, 'Na fila', ''], aplicando: [1, 'Enviando agora', 'agora'], precisa: [1, 'Precisa de você', 'chama'], problema: [1, 'Não foi enviada', 'ruim'],
  enviada: [2, 'Enviada', ''], vista: [3, 'A empresa viu', ''], avancou: [4, 'Avançou de etapa', ''], entrevista: [4, 'Entrevista', ''], contratada: [5, 'Contratação', ''], recusada: [5, 'Recusada', 'ruim'],
};
const DEPOIS = ['enviada', 'vista', 'avancou', 'entrevista', 'contratada', 'recusada'];
const GRUPOS = {
  todas: ['Todas', () => true], fila: ['Na fila', (v) => ['fila', 'aplicando'].includes(v.status)], precisa: ['Com pendência', (v) => ['precisa', 'problema'].includes(v.status)],
  enviadas: ['Enviadas', (v) => DEPOIS.includes(v.status)], resposta: ['Com resposta', (v) => ['vista', 'avancou', 'entrevista', 'contratada', 'recusada'].includes(v.status)],
};
const PAGINAS = { candidaturas: 'Candidaturas', vagas: 'Vagas', descartadas: 'Descartadas', contas: 'Contas', dados: 'Meus dados', curriculos: 'Currículo', ajustes: 'Ajustes' };

// ---------- estado ----------
let E = null;
let pagina = PAGINAS[location.hash.slice(1)] ? location.hash.slice(1) : 'candidaturas';
let f = { grupo: 'todas', site: '', dia: null, texto: '', semana: 0 };
// Só entra na conta o que dá para enviar: site conectado e área que você quer.
const conectado = (v) => v.fonte === 'manual' || !!E.contas.find((c) => c.id === v.fonte)?.conectada;
const querArea = (v) => E.config.areas.includes(v.categoria || 'geral');
const vale = (v) => conectado(v) && querArea(v);
const candidaturas = () => E.vagas.filter((v) => v.status !== 'nova' && (v.status !== 'fila' || vale(v)));
const prontas = () => E.vagas.filter((v) => v.status === 'nova' && vale(v));
const naFila = () => E.vagas.filter((v) => v.status === 'fila' && vale(v));
const temConta = () => E.contas.some((c) => c.conectada);
const marcada = (v) => v.temUrl && (v.marcada ?? v.nota >= E.config.notaMinima);
const passaFiltro = (v) => (!f.site || v.fonte === f.site) && (!f.texto || `${v.titulo} ${v.empresa}`.toLowerCase().includes(f.texto.toLowerCase()));

let entrando = true, relogioEntrada, chamou = null;
function ir(p) {
  pagina = p; f = { grupo: 'todas', site: '', dia: null, texto: '', semana: 0 }; entrando = true;
  history.replaceState(null, '', '#' + p);
  const minha = vez; setTimeout(() => { if (vez === minha + 1 && entrando) $('#miolo').replaceChildren(h('div', { style: 'height:120px' }), ossos()); }, 130); // tela que demora mostra que está vindo
  desenhar(true); $('.palco').scrollTop = 0;
}

// ---------- moldura ----------
function moldura() {
  const nome = (E.nome || '').split(' ');
  $('#placa-nome').textContent = nome[0] ? `Painel de ${nome[0]}` : 'Painel de vagas';
  $('#ola').textContent = nome[0] ? `Boas-vindas, ${nome.slice(0, 2).join(' ')}!` : 'Boas-vindas!';
  $('#lema').textContent = E.robo.pedido ? 'O robô está esperando você.' : E.robo.ligado ? 'Pode deixar: estou entregando seus currículos.' : E.busca.rodando ? 'Farejando vagas para você.' : 'Um currículo de cada vez, a vaga chega.';
  $('#placa-onde').textContent = `Vagas: ${E.regiao}`;
  document.body.classList.toggle('enviando', E.robo.ligado && !E.robo.pedido); document.body.classList.toggle('buscando', E.busca.rodando && !E.robo.ligado);
  const n = { candidaturas: candidaturas().length, vagas: prontas().length, descartadas: E.descartadas };
  const pend = candidaturas().some((v) => ['precisa', 'problema'].includes(v.status));
  $('#menu').replaceChildren(...Object.entries(PAGINAS).map(([id, t]) => h('button', { id: 'm-' + id, 'aria-current': id === pagina ? 'page' : null, onclick: () => ir(id) }, icone(id), t, n[id] ? h('b', { class: id === 'candidaturas' && pend ? 'chama' : null }, n[id]) : null)));
  const alvo = $('#m-' + pagina); if (alvo) $('#guia').style.setProperty('--y', alvo.offsetTop + 'px');
  document.title = (E.robo.pedido ? '(!) ' : '') + 'Painel de Vagas';
}
function canto() {
  if (!E) return;
  const li = (i, t) => h('li', {}, icone(i), t);
  $('#canto').replaceChildren(li('calendario', new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' }).replace('-feira', '').replace('.', '')), li('vagas', plural(prontas().filter(marcada).length + naFila().length, 'vaga para enviar', 'vagas para enviar')), li('relogio', hora(new Date())));
}
const passoBusca = () => { const s = Object.values(E.busca.sites || {}), t = s.reduce((n, x) => n + (x.total || 1), 0); return t ? Math.round(s.reduce((n, x) => n + (x.fim ? x.total || 1 : x.feitos), 0) / t * 100) : 0; };
function textoAoVivo() {
  const { robo, busca } = E;
  const atual = robo.vagaAtual && E.vagas.find((v) => v.id === robo.vagaAtual);
  if (atual) return `${robo.pedido ? 'Esperando você' : 'Enviando agora'}: ${atual.titulo}, ${atual.empresa}`;
  if (robo.conexao) return robo.conexao.fase === 'entrando' ? 'Esperando você entrar na janela do Chrome' : `Conferindo o login: ${nomeSite(robo.conexao.atual)}`;
  if (robo.ligado) return robo.passo || 'Envio ligado, esperando vagas na fila';
  if (busca.rodando) return `Buscando vagas · ${passoBusca()}%`;
  if (E.conferencia.rodando) return 'Vendo se alguma candidatura mudou de etapa';
  if (robo.aviso) return robo.aviso;
  if (!temConta()) return 'Conecte uma conta para começar';
  return busca.ultima ? `Última busca: ${quando(busca.ultima.fim).toLowerCase()} · ${plural(prontas().length, 'vaga pronta', 'vagas prontas')} para enviar` : 'Nenhuma busca feita ainda';
}
// Atualiza só os pedaços que mudam o tempo todo, sem redesenhar a tela.
const TRILHA = ['Abrir', 'Candidatar', 'Formulário', 'Enviar', 'Confirmar'];
const etapaDoPasso = (t = '') => /^abrindo/i.test(t) ? 0 : /candidatar/i.test(t) ? 1 : /formul|pr[óo]xima etapa/i.test(t) ? 2 : /^enviando/i.test(t) ? 3 : /esperando/i.test(t) ? 4 : 0;
function aoVivo() {
  const s = $('#sub-vivo'), t = textoAoVivo(); if (s && s.textContent !== t) s.textContent = t;
  const p = $('#pulso'), vivo = E.robo.ligado || E.busca.rodando || E.robo.conexao;
  p.className = 'pulso' + (E.robo.pedido ? ' chama' : vivo ? ' vivo' : '');
  p.onclick = E.robo.pedido ? () => ir('candidaturas') : null;
  const curto = E.robo.pedido ? 'Precisa de você. Clique aqui.' : E.robo.ligado ? 'Enviando em segundo plano' : E.busca.rodando ? `Buscando vagas, ${passoBusca()}%` : E.robo.conexao ? 'Conectando contas' : 'Tudo parado';
  if (p.dataset.t !== curto) { p.dataset.t = curto; p.replaceChildren(h('i'), h('span', {}, curto)); }
  const trilha = $('#trilha'); if (trilha) { const n = etapaDoPasso(E.robo.passo || ''); [...trilha.children].forEach((li, i) => { li.className = i < n ? 'ok' : i === n ? 'aqui' : ''; }); $('#passo-robo').textContent = E.robo.passo || ''; }
  for (const [id, x] of Object.entries(E.busca.sites || {})) {
    const li = $('#bs-' + id); if (!li) continue;
    li.querySelector('.barra').style.setProperty('--v', `${x.fim ? 100 : Math.round(x.feitos / Math.max(1, x.total) * 100)}%`); li.querySelector('.barra').classList.toggle('corre', !x.fim);
    li.querySelector('em').textContent = plural(x.achadas, 'nova', 'novas'); li.querySelector('small').textContent = x.recusou ? 'O site pediu para parar. Tento de novo na próxima busca.' : x.fim ? 'Pronto' : x.agora || '';
  }
}
// ---------- cartões do que está acontecendo ----------
function cartaoBusca() {
  if (!E.busca.rodando) return null;
  return h('section', { class: 'cartao', id: 'cartao-busca' }, h('header', {}, h('div', {}, h('h2', {}, `Buscando em ${E.regiao}`), h('p', {}, 'Com calma, para os sites não bloquearem. Pode fechar a janela que eu continuo.')), h('button', { class: 'bt', id: 'b-parar', disabled: E.busca.parando, onclick: faz('buscar', { parar: true }) }, E.busca.parando ? 'Parando…' : 'Parar busca')),
    h('ul', { class: 'sites' }, Object.keys(E.busca.sites || {}).map((id) => h('li', { id: 'bs-' + id }, h('b', {}, nomeSite(id)), h('div', { class: 'barra' }, h('i')), h('em'), h('small')))));
}
let espiando = false, relogioVisor;
function ligarVisor() {
  clearInterval(relogioVisor); if (!espiando) return;
  const puxa = async () => {
    const v = $('#visor'); if (!v || document.hidden) return;
    try { const r = await fetch('/api/espiar'); if (r.status !== 200) { if (!v.querySelector('img')) v.textContent = 'Esperando a próxima página'; return; } const u = URL.createObjectURL(await r.blob()), img = v.querySelector('img') || h('img', { alt: 'O que o robô está vendo agora' }), velho = img.src; img.onload = () => velho && URL.revokeObjectURL(velho); img.src = u; if (!img.isConnected) v.replaceChildren(img); } catch { /* tenta na próxima */ }
  };
  puxa(); relogioVisor = setInterval(puxa, 1800);
}
function cartaoRobo() {
  const { robo } = E, v = robo.vagaAtual && E.vagas.find((x) => x.id === robo.vagaAtual);
  if (!robo.ligado || !v || robo.pedido) return null;
  const resta = naFila().length;
  return h('section', { class: 'cartao robo', id: 'cartao-robo' }, bicho(''), h('div', { class: 'corpo-robo' }, h('h2', {}, v.titulo), h('p', { class: 'explica', style: 'margin-top:2px' }, `${v.empresa} · ${nomeSite(v.fonte)}${resta ? ` · faltam ${resta} na fila` : ''}`),
    h('ol', { class: 'trilha', id: 'trilha' }, TRILHA.map((t) => h('li', {}, t))), h('p', { class: 'explica', id: 'passo-robo' }),
    h('div', { class: 'acoes' }, h('button', { class: 'bt', id: 'b-espiar', 'aria-pressed': String(espiando), onclick: () => { espiando = !espiando; desenhar(true); } }, icone('olho'), espiando ? 'Parar de espiar' : 'Espiar o robô'), !robo.semJanela && h('button', { class: 'bt', id: 'b-chrome', onclick: faz('chrome', { mostrar: !robo.chromeVisivel }) }, robo.chromeVisivel ? 'Esconder o Chrome' : 'Mostrar o Chrome'))),
    espiando && h('div', { class: 'visor', id: 'visor' }, 'Abrindo a imagem'));
}
// Vagas que ficam de fora porque o site não está conectado.
function avisoContas() {
  const fora = E.vagas.filter((v) => ['nova', 'fila'].includes(v.status) && !conectado(v) && querArea(v)), caiu = E.contas.filter((c) => c.caiu && !c.conectada);
  if (!temConta()) return h('div', { class: 'aviso chama' }, h('p', {}, 'Nenhum site conectado ainda. O robô só busca e envia pelos sites em que você já entrou.'), h('button', { class: 'bt forte', id: 'b-contas', onclick: () => ir('contas') }, 'Conectar contas'));
  if (caiu.length) return h('div', { class: 'aviso chama' }, h('p', {}, caiu.length === 1 ? `O ${caiu[0].nome} pediu login de novo. Entre outra vez e o envio continua de onde parou.` : `Estes sites pediram login de novo: ${caiu.map((c) => c.nome).join(', ')}. Entre outra vez e o envio continua de onde parou.`), h('button', { class: 'bt forte', id: 'b-contas', onclick: () => ir('contas') }, 'Conectar de novo'));
  if (!fora.length) return null;
  const por = E.contas.map((c) => [c.nome, fora.filter((v) => v.fonte === c.id).length]).filter(([, n]) => n);
  return h('div', { class: 'aviso' }, h('p', {}, `${plural(fora.length, 'vaga está escondida', 'vagas estão escondidas')} porque o site não está conectado: ${por.map(([n, q]) => `${n} ${q}`).join(', ')}.`), h('button', { class: 'bt', id: 'b-contas', onclick: () => ir('contas') }, 'Conectar'));
}

function cabecalho(titulo, { acoes = true, sub, pilulas } = {}) {
  const c = E.config, hj = E.robo.enviadasHoje, pct = Math.min(100, Math.round(hj / Math.max(1, c.limiteDiario) * 100)), n = prontas().filter(marcada).length + naFila().length;
  return [
    h('span', { class: 'etiqueta' }, `${E.regiao} · últimos ${c.maxDiasPublicada} dias`),
    h('div', { class: 'titulo' }, h('div', {}, h('h1', {}, titulo), h('p', { class: 'sub', id: acoes ? 'sub-vivo' : null }, acoes ? textoAoVivo() : sub)),
      acoes && h('div', { class: 'botoes' },
        h('button', { class: 'bt', id: 'b-add', onclick: janelaAdicionar }, 'Adicionar vaga'),
        h('button', { class: 'bt' + (E.busca.rodando ? ' gira' : ''), id: 'b-buscar', disabled: E.busca.rodando, onclick: faz('buscar', {}) }, E.busca.rodando ? 'Buscando…' : 'Buscar vagas'),
        E.robo.ligado ? h('button', { class: 'bt forte', id: 'b-envio', onclick: faz('robo', { ligar: false }) }, 'Pausar envio') : h('button', { class: 'bt forte', id: 'b-envio', onclick: janelaIniciar }, n ? `Iniciar envio (${n})` : 'Iniciar envio'))),
    acoes && h('div', { class: 'progresso' }, h('div', { class: 'barra', style: `--v:${pct}%` }, h('i')), `${pct}% · ${hj}/${c.limiteDiario} envios hoje`),
    pilulas ? h('div', { class: 'pilulas' }, pilulas) : h('div', { style: 'height:24px' }),
  ];
}
const seletorSite = () => h('select', { class: 'pilula', id: 'f-site', 'aria-label': 'Filtrar por site', onchange: (e) => { f.site = e.target.value; desenhar(true); } }, h('option', { value: '' }, 'Todos os sites'), E.contas.filter((c) => c.conectada || pagina !== 'vagas').map((c) => h('option', { value: c.id, selected: f.site === c.id }, c.nome)), h('option', { value: 'manual', selected: f.site === 'manual' }, 'Adicionadas por você'));
const campoBusca = () => h('input', { type: 'search', class: 'pilula', id: 'f-texto', placeholder: 'Cargo ou empresa', 'aria-label': 'Filtrar por cargo ou empresa', value: f.texto, oninput: (e) => { f.texto = e.target.value; desenhar(true); } });
// Liga e desliga áreas. Vale para a lista, a fila, a busca automática e o envio.
function faixaAreas(titulo = 'Quero vagas de') {
  const n = (a) => E.vagas.filter((v) => ['nova', 'fila'].includes(v.status) && conectado(v) && (v.categoria || 'geral') === a).length;
  const muda = (areas) => tentar(async () => { await api('config', { areas }); await atualizar(); });
  return h('div', { class: 'areas', role: 'group', 'aria-label': titulo }, h('span', {}, titulo), E.areas.map((a) => { const sim = E.config.areas.includes(a), q = n(a); return h('button', { type: 'button', class: 'pilula escolha', id: 'ar-' + a, 'aria-pressed': String(sim), onclick: muda(sim ? E.config.areas.filter((x) => x !== a) : [...E.config.areas, a]) }, q ? `${MODELOS[a]} ${q}` : MODELOS[a]); }));
}

function regua(dias, conta, rotulo) {
  return h('div', { class: 'dias', role: 'group', 'aria-label': rotulo }, dias.map((d) => { const k = chaveDia(d), n = conta(k); return h('button', { id: 'd-' + k, class: k === chaveDia(new Date()) ? 'hoje' : null, 'aria-pressed': f.dia === k ? 'true' : 'false', 'aria-label': `${porExtenso(d)}: ${n}`, onclick: () => { f.dia = f.dia === k ? null : k; desenhar(true); } }, h('span', {}, d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')), String(d.getDate()).padStart(2, '0'), h('em', {}, n || '')); }));
}
const linha = (v, ...celulas) => h('tr', { onclick: (e) => { if (!e.target.closest('button,select,input,a,label')) abrirGaveta(v.id); } }, celulas);
// A linha sai deslizando antes de a lista se refazer.
const some = (acao, id) => tentar(async (ev) => { const tr = ev.currentTarget.closest('tr'); tr?.classList.add('saindo'); try { await Promise.all([api('acao', { acao, ids: [id] }), new Promise((ok) => setTimeout(ok, 220))]); } catch (e) { tr?.classList.remove('saindo'); throw e; } await atualizar(); });
const celVaga = (v) => h('td', { class: 'vaga' }, h('button', { id: 'v-' + v.id, onclick: () => abrirGaveta(v.id) }, v.titulo), h('span', {}, v.empresa));

// ---------- versão nova ----------
const cartaoVersao = () => E.desatualizado && h('section', { class: 'cartao pedido' }, h('h2', {}, 'Há uma versão nova do programa'), h('p', {}, 'Reinicie para ela valer. Leva alguns segundos e nada se perde.'),
  h('div', { class: 'acoes' }, h('button', { class: 'bt forte', id: 'b-reiniciar', disabled: E.robo.ligado, onclick: tentar(async () => { await api('reiniciar', {}); recado('Reiniciando…'); }) }, 'Reiniciar agora'), E.robo.ligado && h('p', {}, 'Pause o envio antes.')));

// ---------- pedido do robô ----------
function cartaoPedido() {
  const p = E.robo.pedido; if (!p) return null;
  const v = E.vagas.find((x) => x.id === p.vagaId), irmas = v?.empresa && !/confidencial/i.test(v.empresa) ? E.vagas.filter((x) => x !== v && ['nova', 'fila'].includes(x.status) && x.empresa.trim().toLowerCase() === v.empresa.trim().toLowerCase()) : [];
  const manda = (acao, respostas) => tentar(async () => { await api('pedido', { id: p.id, acao, respostas }); await atualizar(); });
  const botoes = (form) => h('div', { class: 'acoes' },
    form ? h('button', { class: 'bt forte' }, 'Responder e continuar') : h('button', { class: 'bt forte', type: 'button', onclick: manda('continuar') }, { login: 'Já entrei, continuar', captcha: 'Já resolvi, continuar', confirmar: 'Pode enviar', completar: 'Já completei, continuar' }[p.tipo] || 'Continuar'),
    ['conferir', 'confirmar'].includes(p.tipo) && h('button', { class: 'bt', type: 'button', onclick: manda('enviada') }, 'Foi enviada'),
    p.noChrome && h('button', { class: 'bt', type: 'button', onclick: faz('chrome', { mostrar: true }) }, 'Trazer o Chrome para a frente'),
    h('button', { class: 'bt', type: 'button', id: 'b-pular', onclick: manda('pular') }, 'Não quero esta vaga'),
    irmas.length > 0 && h('button', { class: 'bt', type: 'button', id: 'b-pular-todas', onclick: faz('pedido', { id: p.id, acao: 'pular', empresa: true }) }, `Nenhuma de ${v.empresa} (${irmas.length + 1})`));
  const pergunta = (q) => {
    const id = 'r' + q.id, op = q.tipo === 'checkbox' ? ['Sim', 'Não'] : q.opcoes, comum = { id, name: id, required: q.obrigatorio };
    return h('div', { class: 'campo' }, h('label', { for: id }, q.texto, q.obrigatorio ? '' : ' (pode deixar em branco)'),
      op ? h('select', comum, h('option', { value: '' }, 'Escolha'), op.map((o) => h('option', { value: o, selected: o === q.sugestao }, o))) : q.tipo === 'textarea' ? h('textarea', { ...comum, value: q.sugestao || '' }) : h('input', { type: 'text', ...comum, value: q.sugestao || '' }),
      q.origem && h('small', {}, `${q.origem}.`),
      h('label', { class: 'marca' }, h('input', { type: 'checkbox', name: 'l' + q.id, checked: true }), 'Usar esta resposta nas próximas vagas'));
  };
  return h('section', { class: 'cartao pedido', role: 'alert' }, v && h('p', { class: 'de' }, `${v.titulo}, ${v.empresa}`), h('h2', {}, p.titulo), h('p', {}, p.texto),
    p.tipo !== 'perguntas' ? botoes(false) : h('form', { onsubmit: tentar(async (ev) => {
      const d = new FormData(ev.target);
      await api('pedido', { id: p.id, acao: 'continuar', respostas: Object.fromEntries(p.perguntas.map((q) => [q.id, { valor: d.get('r' + q.id) || '', lembrar: d.get('l' + q.id) === 'on' }])) }); await atualizar();
    }) }, h('div', { class: 'perguntas' + (p.perguntas.length > 3 ? ' muitas' : '') }, p.perguntas.map(pergunta)), botoes(true)));
}

// ---------- candidaturas ----------
const temTeste = (v) => !!v.etapaSite?.teste && ['avancou', 'entrevista'].includes(v.status);
function celEtapa(v) {
  const [n, t, tomBase] = ETAPA[v.status], espera = v.status === 'enviada' && v.enviadaEm ? diasAtras(v.enviadaEm) : 0, s = v.etapaSite, tom = temTeste(v) ? 'chama' : tomBase;
  const doSite = s && s.situacao === v.status && ['vista', 'avancou', 'entrevista'].includes(v.status) ? `${s.texto}${temTeste(v) ? '. Tem teste para você fazer' : ''}` : null;
  const obs = ['precisa', 'problema'].includes(v.status) ? v.motivoParada : s?.encerrada && !['contratada', 'recusada'].includes(v.status) ? 'A empresa fechou a vaga' : doSite ?? (espera >= 5 ? `Sem resposta há ${espera} dias` : null);
  return h('td', { class: 'et' }, h('div', { class: 'etapa ' + tom }, h('div', { class: 'passos', role: 'img', 'aria-label': `Etapa ${n} de 5` }, [1, 2, 3, 4, 5].map((i) => h('i', { class: i <= n ? 'ok' : null }))), h('b', {}, t), obs && h('small', {}, obs)));
}
function celMudar(v) {
  const b = (t, acao) => h('button', { class: 'bt', id: `a-${v.id}`, onclick: faz('acao', { acao, ids: [v.id] }) }, t);
  if (v.status === 'fila') return h('td', { class: 'fim' }, h('div', { class: 'botoes', style: 'justify-content:flex-end;flex-wrap:nowrap' }, h('button', { class: 'bt', id: `a-${v.id}`, onclick: some('voltar', v.id) }, 'Tirar da fila'), h('button', { class: 'x', title: 'Não quero mais esta vaga', 'aria-label': `Desistir de ${v.titulo}`, onclick: some('descartar', v.id) }, icone('x'))));
  if (v.status === 'aplicando') return h('td', { class: 'fim' });
  if (!DEPOIS.includes(v.status)) return h('td', { class: 'fim' }, h('div', { class: 'botoes', style: 'justify-content:flex-end;flex-wrap:nowrap' }, v.temUrl ? b('Tentar de novo', 'aprovar') : b('Já enviei', 'enviada'), h('button', { class: 'x', title: 'Desistir desta vaga', 'aria-label': `Desistir de ${v.titulo}`, onclick: some('descartar', v.id) }, icone('x'))));
  return h('td', { class: 'fim' }, h('select', { id: `a-${v.id}`, 'aria-label': `Etapa de ${v.titulo}`, onchange: (e) => faz('acao', { acao: e.target.value, ids: [v.id] })() }, DEPOIS.map((s) => h('option', { value: s, selected: s === v.status }, ETAPA[s][1]))));
}
const dataDe = (v) => v.enviadaEm || v.atualizadaEm || v.achadaEm;
function telaCandidaturas() {
  const todas = candidaturas(), base = todas.filter(passaFiltro);
  const peso = (v) => v.status === 'aplicando' ? 0 : v.status === 'precisa' ? 1 : 2;
  const vs = base.filter(GRUPOS[f.grupo][1]).filter((v) => !f.dia || (v.enviadaEm && chaveDia(v.enviadaEm) === f.dia)).sort((a, b) => peso(a) - peso(b) || String(dataDe(b)).localeCompare(String(dataDe(a))));
  const enviadas = todas.filter((v) => DEPOIS.includes(v.status));
  const dias = Array.from({ length: 14 }, (_, i) => somaDias(i - 13 + f.semana * 7));
  const anda = (n) => () => { f.semana = Math.min(0, f.semana + n); desenhar(true); };
  const prox = prontas().sort(ordemVagas);
  return [
    cabecalho('Minhas candidaturas', { pilulas: [seletorSite(), Object.entries(GRUPOS).map(([id, [t, tem]]) => { const n = todas.filter(tem).length; return h('button', { class: 'pilula' + (id === 'precisa' && n ? ' chama' : ''), id: 'g-' + id, 'aria-pressed': String(f.grupo === id), onclick: () => { f.grupo = id; desenhar(true); } }, n ? `${t} ${n}` : t); })] }),
    cartaoPedido(), cartaoRobo(), cartaoBusca(), avisoContas(), f.grupo === 'fila' && faixaAreas('Enviar só'),
    h('section', { class: 'cartao' },
      h('header', {}, h('div', {}, h('h2', {}, f.dia ? porExtenso(f.dia + 'T12:00') : 'Onde já enviei', f.dia === chaveDia(new Date()) && h('span', { class: 'selo' }, 'hoje')), h('p', {}, todas.length ? `${plural(enviadas.length, 'enviada', 'enviadas')} de ${plural(todas.length, 'candidatura', 'candidaturas')}${E.conferencia.ultima ? ` · etapas conferidas ${quando(E.conferencia.ultima.em).toLowerCase()}` : ''}` : 'Nenhuma candidatura ainda')),
        h('div', { class: 'botoes' }, E.conferencia.pode && f.grupo !== 'fila' && h('button', { class: 'bt' + (E.conferencia.rodando ? ' gira' : ''), id: 'b-etapas', disabled: E.conferencia.rodando || E.robo.ligado, title: 'Olha no Gupy e no InfoJobs se alguma candidatura andou', onclick: faz('etapas', {}) }, E.conferencia.rodando ? 'Conferindo…' : 'Conferir etapas'), f.grupo === 'fila' && vs.some((v) => v.status === 'fila') && h('button', { class: 'bt', id: 'b-esvaziar', onclick: faz('acao', { acao: 'voltar', ids: vs.filter((v) => v.status === 'fila').map((v) => v.id) }) }, `Tirar ${vs.filter((v) => v.status === 'fila').length === 1 ? 'a vaga' : `as ${vs.filter((v) => v.status === 'fila').length}`} da fila`), h('button', { class: 'bt seta', id: 's-antes', 'aria-label': 'Semana anterior', onclick: anda(-1) }, '‹'), h('button', { class: 'bt', id: 's-hoje', onclick: () => { f.semana = 0; f.dia = f.dia ? null : chaveDia(new Date()); desenhar(true); } }, f.dia ? 'Ver todas' : 'Hoje'), h('button', { class: 'bt seta', id: 's-depois', 'aria-label': 'Semana seguinte', disabled: f.semana === 0, onclick: anda(1) }, '›'))),
      h('div', { class: 'barra', style: `--v:${todas.length ? enviadas.length / todas.length * 100 : 0}%` }, h('i')),
      regua(dias, (k) => enviadas.filter((v) => v.enviadaEm && chaveDia(v.enviadaEm) === k).length, 'Envios por dia'),
      vs.length ? h('table', { class: 't-cand' }, h('thead', {}, h('tr', {}, ['Vaga', 'Site', 'Etapa', 'Data', 'Atualizar'].map((t, i) => h('th', { class: i === 1 ? 'sit' : null }, t)))), h('tbody', {}, vs.map((v) => linha(v, celVaga(v), h('td', { class: 'sit fraco' }, nomeSite(v.fonte)), celEtapa(v), h('td', { class: 'num fraco' }, DEPOIS.includes(v.status) ? quando(v.enviadaEm || v.atualizadaEm) : 'Não enviada'), celMudar(v)))))
        : h('div', { class: 'nada' }, f.dia ? 'Nenhum envio neste dia.' : todas.length ? 'Nenhuma candidatura com esse filtro.' : ['Quando você iniciar o envio, cada vaga aparece aqui com o site, a data e a etapa em que está: na fila, enviada, vista, entrevista ou resposta.'])),
    prox.length > 0 && h('section', { class: 'cartao' }, h('header', {}, h('div', {}, h('h2', {}, 'Próximas da lista', h('span', { class: 'selo' }, prox.length)), h('p', {}, 'Vagas que ainda não receberam seu currículo. As marcadas vão no próximo envio.')), h('button', { class: 'bt', id: 'b-todas', onclick: () => ir('vagas') }, 'Ver todas')), h('div', { class: 'barra', style: `--v:${prox.filter(marcada).length / prox.length * 100}%` }, h('i')), tabelaVagas(prox.slice(0, 6))),
  ];
}

// ---------- vagas ----------
const ordemVagas = (a, b) => b.nota - a.nota || String(b.publicada).localeCompare(String(a.publicada));
function tabelaVagas(vs) {
  return h('table', { class: 't-vagas' }, h('thead', {}, h('tr', {}, ['', 'Vaga', 'Salário', 'Publicada', 'Site', 'Combina', ''].map((t, i) => h('th', { class: i === 4 ? 'sit' : null }, t)))), h('tbody', {}, vs.map((v) => {
    const tr = linha(v, h('td', { class: 'tique' }, v.temUrl ? h('input', { type: 'checkbox', id: 't-' + v.id, 'aria-label': `Enviar para ${v.titulo}, ${v.empresa}`, checked: marcada(v), onchange: (e) => faz('acao', { acao: e.target.checked ? 'marcar' : 'desmarcar', ids: [v.id] })() }) : null), celVaga(v),
      h('td', { class: 'sal num' + (v.salario ? '' : ' fraco') }, salario(v.salario) || 'A combinar'), h('td', { class: 'pub num fraco' }, v.publicada ? faltam(v.publicada) : 'Sem data'), h('td', { class: 'sit fraco' }, v.temUrl ? nomeSite(v.fonte) : 'Por e-mail'),
      h('td', { class: 'com' }, h('div', { class: 'combina num', title: 'De 0 a 100: quanto a vaga combina com você' }, h('div', { class: 'barra', style: `--v:${v.nota}%` }, h('i')), v.nota)), h('td', { class: 'fim' }, h('button', { class: 'x', title: 'Não quero esta vaga', 'aria-label': `Descartar ${v.titulo}, ${v.empresa}`, onclick: some('descartar', v.id) }, icone('x'))));
    if (!marcada(v)) tr.classList.add('fora');
    return tr;
  })));
}
function telaVagas() {
  const todas = prontas(), vs = todas.filter(passaFiltro).filter((v) => !f.dia || (v.publicada && chaveDia(v.publicada) === f.dia)).sort(ordemVagas), m = todas.filter(marcada).length;
  const n = Math.min(14, E.config.maxDiasPublicada + 1), dias = Array.from({ length: n }, (_, i) => somaDias(i - n + 1));
  const lote = (acao) => faz('acao', { acao, ids: vs.filter((v) => v.temUrl).map((v) => v.id) });
  return [
    cabecalho('Vagas para enviar', { pilulas: [seletorSite(), campoBusca()] }), faixaAreas(), cartaoPedido(), cartaoRobo(), cartaoBusca(), avisoContas(),
    h('section', { class: 'cartao' },
      h('header', {}, h('div', {}, h('h2', {}, f.dia ? `Publicadas ${diasAtras(f.dia + 'T12:00') === 0 ? 'hoje' : porExtenso(f.dia + 'T12:00')}` : `Publicadas nos últimos ${E.config.maxDiasPublicada} dias`, h('span', { class: 'selo' }, vs.length)), h('p', {}, `${plural(m, 'marcada', 'marcadas')} de ${todas.length}. "Iniciar envio" manda seu currículo só para as marcadas.`)),
        vs.length > 0 && h('div', { class: 'botoes' }, h('button', { class: 'bt', id: 'l-sim', onclick: lote('marcar') }, 'Marcar todas'), h('button', { class: 'bt', id: 'l-nao', onclick: lote('desmarcar') }, 'Desmarcar'))),
      h('div', { class: 'barra', style: `--v:${todas.length ? m / todas.length * 100 : 0}%` }, h('i')),
      regua(dias, (k) => todas.filter((v) => v.publicada && chaveDia(v.publicada) === k).length, 'Vagas por dia de publicação'),
      vs.length ? tabelaVagas(vs) : h('div', { class: 'nada' }, f.dia || f.site || f.texto ? 'Nenhuma vaga com esse filtro.' : E.busca.rodando ? 'A busca está rodando. As vagas aparecem aqui conforme são encontradas.' : !temConta() ? 'Conecte uma conta para ver as vagas dela aqui.' : 'Nenhuma vaga pronta agora. Clique em "Buscar vagas" para procurar de novo.')),
  ];
}

// ---------- outras páginas ----------
async function telaDescartadas() {
  const vs = (await api('descartadas')).filter(passaFiltro);
  return [cabecalho('Descartadas', { acoes: false, sub: 'O que o filtro barrou ou você recusou, sempre com o motivo.', pilulas: [seletorSite(), campoBusca()] }),
    h('section', { class: 'cartao' }, h('header', {}, h('h2', {}, 'Fora da lista', h('span', { class: 'selo' }, vs.length))), vs.length ? h('table', { class: 't-desc', style: 'margin-top:12px' }, h('thead', {}, h('tr', {}, ['Vaga', 'Motivo', 'Publicada', ''].map((t) => h('th', {}, t)))), h('tbody', {}, vs.slice(0, 200).map((v) => linha(v, celVaga(v), h('td', { class: 'mot' }, v.descartadaPor === 'voce' ? 'Você descartou' : v.motivos?.[0] || ''), h('td', { class: 'num fraco' }, v.publicada ? faltam(v.publicada) : 'Sem data'), h('td', { class: 'fim' }, h('button', { class: 'bt', onclick: some('querer', v.id) }, 'Quero esta')))))) : h('div', { class: 'nada' }, 'Nada aqui.'), vs.length > 200 && h('p', { class: 'explica' }, `Mostrando as 200 mais recentes de ${vs.length}.`))];
}
function telaContas() {
  const cx = E.robo.conexao, entrandoNas = cx?.fase === 'entrando', abrindo = cx?.fase === 'abrindo', faltam = E.contas.filter((c) => !c.conectada).map((c) => c.id), preso = !!cx || E.robo.ligado;
  const conecta = (ids) => faz('conectar', { contas: ids });
  const situacao = (c) => cx?.sites.includes(c.id) && !(cx.fase === 'conferindo' && cx.sites.indexOf(c.id) < cx.sites.indexOf(cx.atual)) ? (abrindo ? 'Abrindo a janela' : !entrandoNas ? 'Conferindo o login' : cx.vistos?.includes(c.id) ? 'Percebi que você entrou' : 'Entre na janela do Chrome que abriu') : c.conectada ? `Conectada ${quando(c.em).toLowerCase()}` : c.caiu ? 'O site pediu login de novo' : c.em ? 'O login não foi encontrado' : 'Não conectada';
  const n = (c) => E.vagas.filter((v) => v.fonte === c.id && ['nova', 'fila'].includes(v.status) && querArea(v)).length;
  return [cabecalho('Contas nos sites', { acoes: false, sub: 'Você entra uma vez. O robô só busca e envia pelos sites conectados.' }),
    h('section', { class: 'cartao' + (entrandoNas ? ' pedido' : '') }, h('h2', {}, entrandoNas ? (cx.sites.length === 1 ? `Entre na sua conta: ${nomeSite(cx.sites[0])}` : 'Entre nas suas contas') : abrindo ? 'Abrindo a janela para você entrar' : cx ? 'Conferindo os logins' : 'Conectar minhas contas'),
      h('p', { class: 'explica' }, entrandoNas ? 'Entre pela janela do Chrome que abriu, pode ser com o Google. Depois clique em "Já entrei" ou feche aquela janela. O robô confere escondido.' : abrindo ? 'Na primeira vez leva alguns segundos a mais.' : cx ? 'Leva alguns segundos por site.' : 'Abre um Chrome comum com os sites. Você entra do seu jeito, inclusive com o Google, e fecha a janela. Marque "manter conectado" quando o site oferecer.'),
      cx && !entrandoNas && h('div', { class: 'barra corre', style: 'margin-top:14px;--v:100%' }, h('i')),
      h('div', { class: 'acoes' }, entrandoNas ? h('button', { class: 'bt forte', id: 'k-fim', onclick: faz('conectar', { terminei: true }) }, cx.sites.length === 1 ? 'Já entrei' : 'Já entrei em tudo') : h('button', { class: 'bt forte' + (cx ? ' gira' : ''), id: 'k-todas', disabled: preso, onclick: conecta(faltam.length ? faltam : E.contas.map((c) => c.id)) }, abrindo ? 'Abrindo' : cx ? 'Conferindo' : faltam.length && faltam.length < E.contas.length ? `Conectar as que faltam (${faltam.length})` : faltam.length ? 'Conectar todas' : 'Conferir de novo'), E.robo.ligado && h('p', { class: 'explica' }, 'Pause o envio para conectar contas.')),
      h('ul', { class: 'linhas' }, E.contas.map((c) => h('li', {}, h('div', {}, h('b', {}, c.nome, c.conectada && h('span', { class: 'selo', style: 'display:inline-block;margin-left:9px' }, 'conectada')), h('span', {}, situacao(c) + (c.conectada && n(c) ? ` · ${plural(n(c), 'vaga', 'vagas')} na lista` : ''))),
        !c.conectada && c.em && !cx && h('button', { class: 'elo', id: 'm1-' + c.id, onclick: faz('conta', { conta: c.id, conectada: true }) }, 'Entrei sim'), c.conectada && !cx && h('button', { class: 'elo', id: 'm0-' + c.id, onclick: faz('conta', { conta: c.id, conectada: false }) }, 'Não usar'), entrandoNas && cx.sites.includes(c.id) ? h('button', { class: 'bt forte', id: 'j-' + c.id, onclick: faz('conectar', { terminei: true }) }, cx.sites.length === 1 ? 'Já entrei' : 'Já entrei em tudo') : h('button', { class: 'bt', id: 'k-' + c.id, disabled: preso, onclick: conecta([c.id]) }, c.conectada ? 'Entrar de novo' : 'Conectar')))),
      h('p', { class: 'explica' }, 'No Gupy e no InfoJobs, a empresa vê o currículo cadastrado na sua conta de lá. Deixe os dois completos uma vez.')),
    h('section', { class: 'cartao' }, h('h2', {}, 'Ainda não tem conta em algum?'), h('p', { class: 'explica' }, 'Escolha o site, vá até o cadastro na janela que abrir e clique em preencher. O robô digita nome, e-mail, telefone e cidade, e anexa o currículo se houver campo. Senha, CPF, termos e o botão final ficam com você.'),
      h('div', { class: 'acoes' }, E.contas.map((c) => h('button', { class: 'bt', id: 'n-' + c.id, disabled: preso, onclick: tentar(() => api('abrir', { conta: c.id })) }, c.nome))),
      h('div', { class: 'acoes' }, h('button', { class: 'bt forte', id: 'b-preencher', onclick: tentar(async () => { const r = await api('preencher', {}); recado(r.feitos.length ? `Preenchi: ${r.feitos.join(', ')}.${r.faltam.length ? ` Falta você: ${r.faltam.join(', ')}.` : ''}` : 'Não achei campos que eu saiba preencher nesta página.'); }) }, 'Preencher a página aberta'), E.robo.chromeVisivel && h('button', { class: 'bt', id: 'b-esconde', onclick: faz('chrome', { mostrar: false }) }, 'Esconder o Chrome')))];
}

async function telaDados() {
  const d = await api('dados'), p = d.perfil, resp = Object.entries(d.respostas);
  return [cabecalho('Meus dados', { acoes: false, sub: 'É o que o robô digita nos formulários. Fica só neste computador.' }),
    h('form', { class: 'cartao', onsubmit: tentar(async (ev) => { await api('perfil', Object.fromEntries(new FormData(ev.target))); await atualizar(); recado('Dados salvos'); }) }, h('h2', {}, 'Cadastro'), h('div', { class: 'grade' },
      campo('nome', 'Nome completo', p.nome), campo('email', 'E-mail', p.email), campo('telefone', 'Telefone', p.telefone), campo('nascimento', 'Data de nascimento', p.nascimento, 'dd/mm/aaaa'), campo('cep', 'CEP', p.cep), campo('bairro', 'Bairro', p.bairro), campo('endereco', 'Endereço', p.endereco), campo('cidade', 'Cidade', p.cidade),
      campo('pretensao', 'Pretensão salarial', p.pretensao, 'Só o número, por exemplo 1800'), campo('escolaridade', 'Escolaridade', p.escolaridade), campo('cnh', 'CNH', p.cnh), campo('linkedin', 'LinkedIn', p.linkedin), campo('disponibilidade', 'Disponibilidade', p.disponibilidade, 'Como você responderia a uma vaga. Ex.: imediata, inclusive fins de semana'), campo('idiomas', 'Idiomas', p.idiomas)), h('div', { class: 'acoes' }, h('button', { class: 'bt forte' }, 'Salvar dados'))),
    h('section', { class: 'cartao' }, h('h2', {}, 'Respostas guardadas'), h('p', { class: 'explica' }, resp.length ? 'O robô reutiliza estas respostas quando a pergunta é a mesma.' : 'Quando uma vaga fizer uma pergunta nova, sua resposta fica aqui para as próximas.'),
      h('ul', { class: 'linhas' }, resp.map(([k, r]) => h('li', {}, h('label', { for: 'q' + k }, r.pergunta), h('input', { type: 'text', id: 'q' + k, value: r.valor, onchange: tentar(async (e) => { await api('resposta', { chave: k, valor: e.target.value }); recado('Resposta salva'); }) }), h('button', { class: 'bt', onclick: tentar(async () => { await api('resposta', { chave: k, apagar: true }); desenhar(true); }) }, 'Apagar')))))];
}
// ---------- ajustes ----------
let R = null, estados = null; // região em edição
function telaRegiao(redesenha) {
  const tira = (k, x) => () => { if (R[k].length > 1) R[k] = R[k].filter((y) => y !== x); else recado('Deixe pelo menos um lugar.'); redesenha(); };
  const lista = h('ul'), por = (v) => { if (!R.locais.includes(v)) R.locais = [...R.locais, v].slice(0, 8); redesenha(); $('#c-cidade')?.focus(); };
  let pedido = 0;
  const digita = async (e) => { const q = e.target.value.trim(), eu = ++pedido; if (q.length < 2) return lista.replaceChildren(); const r = await api('cidades?q=' + encodeURIComponent(q)).catch(() => []); if (eu === pedido) lista.replaceChildren(...r.map((c, i) => h('li', {}, h('button', { type: 'button', class: i ? null : 'alvo', onclick: () => por(c) }, c.replace('/', ', '))))); };
  return h('div', { id: 'regiao' }, opcoes([['cidades', 'Cidades que eu escolher', 'Só vagas nas cidades da lista'], ['estados', 'Estados inteiros', 'Capital e interior'], ['brasil', 'Brasil todo', 'Qualquer lugar do país']], R.alcance, (x) => { R.alcance = x; redesenha(); }),
    R.alcance === 'cidades' && h('div', { class: 'campo', style: 'margin-top:18px' }, h('label', { for: 'c-cidade' }, 'Cidades'), h('div', { class: 'fichas' }, R.locais.map((c) => h('span', { class: 'ficha' }, c.replace('/', ', '), h('button', { type: 'button', class: 'x', 'aria-label': `Tirar ${c}`, onclick: tira('locais', c) }, icone('x'))))),
      h('div', { class: 'sugestoes' }, h('input', { type: 'text', id: 'c-cidade', placeholder: 'Digite o nome de uma cidade', autocomplete: 'off', oninput: digita, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); lista.querySelector('button')?.click(); } } }), lista), h('small', {}, 'Até 8 cidades. Cada uma aumenta o tempo da busca. Para a Grande São Luís, inclua São José de Ribamar, Paço do Lumiar e Raposa.')),
    R.alcance === 'estados' && h('div', { class: 'campo', style: 'margin-top:18px' }, h('label', {}, 'Estados'), h('div', { class: 'fichas' }, estados.map(({ uf, nome }) => { const sim = R.estados.includes(uf); return h('button', { type: 'button', class: 'pilula escolha', id: 'uf-' + uf, 'aria-pressed': String(sim), title: nome, onclick: sim ? tira('estados', uf) : () => { R.estados = [...R.estados, uf]; redesenha(); } }, nome); })), h('small', {}, 'O BNE e o Trabalha Brasil não buscam por estado: neles eu procuro na capital.')),
    R.alcance === 'brasil' && h('p', { class: 'explica', style: 'margin-top:14px' }, 'Traz vagas presenciais de qualquer cidade. Antes de enviar, confira se dá para você se mudar.'));
}
async function telaAjustes() {
  const c = E.config, s = E.sistema || {}, num = (n, r, d) => campo(n, r, c[n], d, 'number');
  estados ??= await api('estados'); R = { alcance: c.alcance, locais: [...c.locais], estados: [...c.estados] };
  const refaz = () => $('#regiao').replaceWith(telaRegiao(refaz));
  const linhas = (nome, rot, dica) => h('label', { class: 'campo largo' }, h('span', {}, rot), h('textarea', { name: nome, value: c[nome].join('\n') }), h('small', {}, dica));
  return [cabecalho('Ajustes', { acoes: false, sub: 'Mudou aqui, as vagas são reavaliadas na hora.' }), h('form', { id: 'form-ajustes', onsubmit: tentar(async (ev) => {
    const d = new FormData(ev.target), o = { ...R };
    for (const [k, v] of Object.entries(c)) if (ev.target.elements[k]) o[k] = Array.isArray(v) ? String(d.get(k)).split(/\n|,/) : typeof v === 'boolean' ? d.get(k) === 'on' : d.get(k);
    const r = await api('config', o); await atualizar(); recado(r.buscando ? 'Ajustes salvos. Já estou buscando com eles.' : 'Ajustes salvos');
  }) },
  h('section', { class: 'cartao' }, h('h2', {}, 'Onde procurar'), telaRegiao(refaz), h('div', { class: 'grade' }, caixa('aceitarRemoto', 'Incluir vagas home office', c.aceitarRemoto, 'De empresas de qualquer lugar do Brasil'))),
  h('section', { class: 'cartao' }, h('h2', {}, 'O que procurar'), h('div', { class: 'grade' }, linhas('termos', 'Cargos', 'Um por linha'), num('maxDiasPublicada', 'Publicadas há no máximo, em dias'), num('salarioMin', 'Salário mínimo'), num('salarioMax', 'Salário máximo'), num('buscaAutomaticaHoras', 'Buscar sozinho a cada quantas horas', '0 desliga'),
    caixa('aceitarAcimaDoMax', 'Aceitar vagas que pagam acima do máximo', c.aceitarAcimaDoMax), caixa('aceitarSalarioNaoInformado', 'Aceitar vagas que não informam salário', c.aceitarSalarioNaoInformado, 'A maioria dos anúncios não informa.'), caixa('aceitarTemporario', 'Aceitar temporário e intermitente', c.aceitarTemporario), caixa('aceitarPcd', 'Incluir vagas exclusivas para PcD', c.aceitarPcd), linhas('ignorarPalavras', 'Ignorar vagas com estas palavras no título', 'Uma por linha')),
    h('p', { class: 'explica', style: 'margin-top:16px' }, 'As áreas (vendas, atendimento, restaurante…) você liga e desliga direto na tela Vagas.')),
  h('section', { class: 'cartao' }, h('h2', {}, 'Como enviar'), h('div', { class: 'grade' }, h('label', { class: 'campo' }, h('span', {}, 'Modo'), h('select', { name: 'modo' }, h('option', { value: 'aprovar', selected: c.modo === 'aprovar' }, 'Eu marco as vagas'), h('option', { value: 'automatico', selected: c.modo === 'automatico' }, 'Automático')), h('small', {}, 'No automático, vagas CLT com a nota mínima entram na fila sozinhas. O envio ainda depende de "Iniciar envio".')),
    num('notaMinima', 'Nota mínima', 'De 0 a 100. Acima dela, a vaga já vem marcada.'), num('limiteDiario', 'Máximo de envios por dia', 'Acima de 30 por dia, os sites podem desconfiar e bloquear a conta.'), num('intervaloSegundos', 'Segundos entre uma vaga e outra'), num('esperaHumanoMinutos', 'Minutos esperando você', 'Depois disso ele passa para outro site'),
    caixa('confirmarAntesDeEnviar', 'Pedir minha confirmação antes do último clique', c.confirmarAntesDeEnviar, 'Vale para vagas com formulário. Em sites de um clique só, iniciar o envio já autoriza.'), caixa('mostrarSuperior', 'Mostrar o curso superior no currículo', c.mostrarSuperior, 'Desmarque se achar que o diploma atrapalha em vagas de entrada.'), caixa('conferirEtapas', 'Conferir as etapas sozinho', c.conferirEtapas, 'De hora em hora olha suas candidaturas no Gupy e no InfoJobs e avisa quando uma avança ou é recusada.'), caixa('mostrarChrome', 'Deixar o Chrome do robô sempre à vista', c.mostrarChrome, 'Desligado, ele trabalha sem janela nenhuma e só abre uma quando precisa de você.'))),
  h('section', { class: 'cartao' }, h('h2', {}, 'O programa'), h('div', { class: 'grade' }, caixa('ficarNaBandeja', 'Continuar trabalhando quando eu fechar a janela', c.ficarNaBandeja, 'Fica perto do relógio, no ícone do cachorro.'),
    h('label', { class: 'marca largo' }, h('input', { type: 'checkbox', id: 'c-inicio', checked: !!s.inicio, onchange: tentar(async (e) => { await api('sistema', { acao: 'inicio', ligar: e.target.checked }); recado(e.target.checked ? 'Vai abrir junto com o Windows' : 'Não abre mais sozinho'); }) }), h('span', {}, 'Abrir junto com o Windows', h('small', {}, 'Abre escondido, perto do relógio.')))),
    h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'bt', id: 'b-atalho', onclick: tentar(async () => { await api('sistema', { acao: 'atalho' }); recado('Atalho criado na área de trabalho'); }) }, s.atalho ? 'Refazer atalho na área de trabalho' : 'Criar atalho na área de trabalho'), h('button', { type: 'button', class: 'bt', id: 'b-pasta', onclick: tentar(() => api('sistema', { acao: 'pasta' })) }, 'Abrir a pasta do programa'), h('button', { type: 'button', class: 'bt', id: 'b-sair', onclick: tentar(() => api('sistema', { acao: 'sair' })) }, 'Sair do programa'))),
  h('div', { class: 'salvar' }, h('span', {}, 'As mudanças valem depois de salvar.'), h('button', { class: 'bt forte', id: 'b-salvar' }, 'Salvar ajustes')))];
}

// ---------- janelas ----------
function janelaIniciar() {
  const vs = prontas().filter(marcada), fila = naFila(), j = $('#janela'), leva = { marcadas: vs.length > 0, fila: fila.length > 0 };
  if (!vs.length && !fila.length) {
    if (!temConta()) { ir('contas'); return recado('Conecte uma conta primeiro.'); }
    if (pagina !== 'vagas') ir('vagas'); return recado(prontas().length ? 'Marque pelo menos uma vaga para enviar.' : 'Nenhuma vaga pronta ainda. Busque vagas primeiro.');
  }
  const resta = Math.max(0, E.config.limiteDiario - E.robo.enviadasHoje), corpo = h('div');
  const pinta = () => {
    const por = (...x) => corpo.replaceChildren(...x.filter(Boolean)), alvo = [...(leva.fila ? fila : []), ...(leva.marcadas ? vs : [])], conta = (chave, nome) => { const m = {}; alvo.forEach((v) => { const k = nome(chave(v)); m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '); };
    const escolha = (k, t, d) => h('label', { class: 'marca' }, h('input', { type: 'checkbox', id: 'leva-' + k, checked: leva[k], onchange: (e) => { leva[k] = e.target.checked; pinta(); $('#leva-' + k)?.focus(); } }), h('span', {}, t, h('small', {}, d)));
    por(h('h2', {}, alvo.length ? `Enviar seu currículo para ${plural(alvo.length, 'vaga', 'vagas')}?` : 'Escolha o que enviar'),
      h('div', { style: 'display:grid;gap:13px;margin-top:18px' }, fila.length > 0 && escolha('fila', `${plural(fila.length, 'vaga que já está', 'vagas que já estão')} na fila`, leva.fila ? 'Continua de onde parou' : 'Elas saem da fila e ficam desmarcadas'), vs.length > 0 && escolha('marcadas', `${plural(vs.length, 'vaga marcada', 'vagas marcadas')} na lista`, 'As que estão com a caixinha ligada em Vagas')),
      alvo.length > 0 && h('dl', { class: 'fatos' }, h('dt', {}, 'Sites'), h('dd', {}, conta((v) => v.fonte, nomeSite)), h('dt', {}, 'Áreas'), h('dd', {}, conta((v) => v.categoria || 'geral', (k) => MODELOS[k]))),
      h('p', { class: 'explica' }, 'O robô trabalha escondido, uma vaga por vez. Se precisar de você, ele avisa.'), alvo.length > resta && h('p', {}, `Pelo limite diário, hoje vão até ${resta}. O resto fica na fila.`),
      h('div', { class: 'acoes' }, h('button', { class: 'bt forte', id: 'b-vai', disabled: !alvo.length, onclick: tentar(async () => { await api('iniciar', { ids: leva.marcadas ? vs.map((v) => v.id) : [], semFila: !leva.fila }); j.close(); ir('candidaturas'); await atualizar(); }) }, 'Iniciar envio'), h('button', { class: 'bt', onclick: () => j.close() }, 'Agora não')));
  };
  pinta(); j.replaceChildren(corpo); j.showModal();
}
function janelaAdicionar() {
  const j = $('#janela');
  j.replaceChildren(h('h2', {}, 'Adicionar vaga'), h('p', {}, 'Achou uma vaga no Instagram, no Indeed, na Catho ou no WhatsApp? Cole o link ou o e-mail para envio.'),
    h('form', { onsubmit: tentar(async (ev) => { const r = await api('vagas', Object.fromEntries(new FormData(ev.target))); j.close(); ir('vagas'); await atualizar(); abrirGaveta(r.id); if (r.aviso) recado(r.aviso); }) }, campo('url', 'Link da vaga', '', null, 'url'), campo('email', 'E-mail para envio', '', null, 'email'), campo('titulo', 'Cargo', '', 'Com o link, tento descobrir sozinho'), campo('empresa', 'Empresa', ''), h('label', { class: 'campo' }, h('span', {}, 'Descrição'), h('textarea', { name: 'descricao' })), h('div', { class: 'acoes' }, h('button', { class: 'bt forte' }, 'Adicionar'), h('button', { class: 'bt', type: 'button', onclick: () => j.close() }, 'Cancelar'))));
  j.showModal();
}
async function abrirGaveta(id) {
  let v; try { v = await api('vaga?id=' + encodeURIComponent(id)); } catch (e) { return recado(e.message); }
  const g = $('#gaveta'), fora = v.status === 'descartada', filtrada = fora && v.descartadaPor !== 'voce';
  const B = (t, acao, forte) => h('button', { class: 'bt' + (forte ? ' forte' : ''), onclick: tentar(async () => { await api('acao', { acao, ids: [v.id] }); g.close(); await atualizar(); }) }, t);
  const acoes = { nova: [v.url && B('Colocar na fila', 'aprovar', true), B('Não quero', 'descartar')], fila: [B('Tirar da fila', 'voltar'), B('Não quero', 'descartar')], descartada: [B('Quero esta vaga', 'querer', true)], precisa: [v.url && B('Tentar de novo', 'aprovar', true), B('Já foi enviada', 'enviada'), B('Desistir', 'descartar')] };
  acoes.problema = acoes.precisa;
  const sec = (t, ...x) => [h('h3', {}, t), ...x];
  g.replaceChildren(h('div', { class: 'cima' }, h('button', { class: 'elo', onclick: () => g.close() }, 'Fechar'), h('h2', {}, v.titulo), h('p', { class: 'explica' }, v.empresa), h('div', { class: 'acoes' }, acoes[v.status], v.etapaSite?.link && DEPOIS.includes(v.status) && h('button', { class: 'bt' + (temTeste(v) ? ' forte' : ''), id: 'b-candidatura', onclick: tentar(async () => { await api('abrir', { id: v.id, candidatura: true }); recado('Abrindo no Chrome do robô, já com a sua conta'); }) }, temTeste(v) ? 'Fazer o teste' : 'Ver minha candidatura'), v.url && h('a', { class: 'bt', href: v.url, target: '_blank', rel: 'noreferrer' }, 'Ver no site'))),
    h('div', { class: 'corpo' }, v.motivoParada && h('p', { class: 'parada' }, v.motivoParada),
      h('dl', { class: 'fatos' }, [['Salário', (salario(v.salario) || 'A combinar') + (v.salario?.origem === 'descrição' ? ' (citado no texto da vaga)' : '')], ['Contrato', v.contrato || 'Não informado'], ['Local', v.local || 'Não informado'], ['Publicada', v.publicada ? faltam(v.publicada) : 'Não informado'], ['Site', v.nomeFonte]].flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])),
      sec(filtrada ? 'Por que foi descartada' : `Combina ${v.nota} de 100`, h('ul', { class: 'sinais' }, (v.motivos || []).map((m) => h('li', { class: filtrada ? 'olho' : null }, m)), (v.alertas || []).map((m) => h('li', { class: 'olho' }, m)))),
      !fora && sec('Currículo para esta vaga', h('div', { class: 'botoes' }, h('select', { class: 'pilula', 'aria-label': 'Modelo de currículo', onchange: tentar(async (e) => { await api('modelo', { id: v.id, categoria: e.target.value }); abrirGaveta(v.id); }) }, E.curriculos.map((c) => h('option', { value: c, selected: c === v.categoria }, MODELOS[c]))), h('button', { class: 'bt', onclick: tentar(() => verCurriculo(v.categoria, E)) }, 'Ver currículo')), E.config.curriculoEnvio === 'meu' && E.meuCurriculo && h('p', { class: 'explica' }, `Hoje o robô anexa o seu arquivo: ${E.meuCurriculo.nome}. Você muda isso em Currículo.`)),
      v.email && !fora && sec('Esta vaga recebe currículo por e-mail', h('div', { class: 'email' }, `Para: ${v.email.para}\nAssunto: ${v.email.assunto}\n\n${v.email.corpo}`), h('div', { class: 'acoes' }, h('a', { class: 'bt forte', href: `mailto:${encodeURIComponent(v.email.para)}?subject=${encodeURIComponent(v.email.assunto)}&body=${encodeURIComponent(v.email.corpo)}` }, 'Abrir no meu e-mail'), h('button', { class: 'bt', onclick: tentar(async () => { const r = await api('curriculo/salvar', { modelo: v.categoria }); if (r.em) recado('Currículo salvo'); }) }, 'Salvar currículo para anexar'), h('button', { class: 'bt', onclick: tentar(async () => { await navigator.clipboard.writeText(v.email.corpo); recado('Texto copiado'); }) }, 'Copiar texto'), !DEPOIS.includes(v.status) && B('Já enviei', 'enviada'))),
      sec('Descrição', h('p', { class: 'descricao' }, v.descricao || v.resumo || 'O site não trouxe descrição.')),
      v.historico?.length > 0 && sec('Histórico', h('ol', { class: 'historico' }, v.historico.map((x) => h('li', {}, h('time', {}, quando(x.em)), x.texto))))));
  if (!g.open) g.showModal();
  g.scrollTop = 0;
}
for (const d of ['#gaveta', '#janela', '#papel']) $(d).addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// ---------- ciclo ----------
const TELAS = { candidaturas: telaCandidaturas, vagas: telaVagas, descartadas: telaDescartadas, contas: telaContas, dados: telaDados, curriculos: async () => [cabecalho('Currículo', { acoes: false, sub: 'Monte, analise e escolha o que o robô anexa nas vagas.' }), await telaCurriculos(E, atualizar, () => desenhar(true))], ajustes: telaAjustes };
const FORMULARIO = ['dados', 'ajustes', 'curriculos'];
let ultima = '', vez = 0;
async function desenhar(forcar) {
  moldura(); canto(); aoVivo();
  const { passo, ...robo } = E.robo;
  const marca = JSON.stringify([pagina, f, E.desatualizado, FORMULARIO.includes(pagina) ? 0 : [robo, E.busca.rodando, E.busca.parando, E.busca.ultima?.fim, E.vagas, E.contas, E.config, E.descartadas]]);
  if (marca === ultima && !forcar) return;
  // Se você está respondendo uma pergunta do robô, a tela não é trocada embaixo dos seus dedos.
  const ativo = document.activeElement;
  if (!forcar && ativo?.closest?.('.pedido form') && robo.pedido) return;
  ultima = marca;
  const minha = ++vez, nova = [].concat(await TELAS[pagina]());
  if (minha !== vez) return;
  const id = document.activeElement?.id, ini = document.activeElement?.selectionStart, rola = $('.dias')?.scrollLeft;
  const miolo = $('#miolo'), partes = [cartaoVersao(), ...nova.flat(3)].filter(Boolean);
  miolo.classList.toggle('entra', entrando);
  if (entrando) { partes.forEach((x, i) => x.style?.setProperty('--i', Math.min(i, 8))); partes.forEach((x) => x.querySelectorAll?.('tbody tr').forEach((tr, i) => tr.style.setProperty('--i', i))); clearTimeout(relogioEntrada); relogioEntrada = setTimeout(() => miolo.classList.remove('entra'), 1300); entrando = false; }
  miolo.replaceChildren(...partes);
  aoVivo(); ligarVisor();
  // Precisou de você: traz o cartão amarelo para a vista, sem interromper quem está digitando.
  const chama = E.robo.pedido?.id || (E.robo.conexao?.fase === 'entrando' ? 'entrar' : null);
  if (chama && chama !== chamou && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) miolo.querySelector('.cartao.pedido')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  chamou = chama;
  const dias = $('.dias'); if (dias) dias.scrollLeft = rola ?? dias.scrollWidth;
  if (id) { const e = document.getElementById(id); e?.focus({ preventScroll: true }); if (ini !== null && ini !== undefined && e?.type === 'search') e.setSelectionRange(ini, ini); }
}
// Cada currículo entregue merece uma festinha.
function festa(v) {
  recado(`Currículo enviado: ${v.titulo}, ${v.empresa}`);
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cores = ['#3e7d74', '#8fd6c8', '#f6cf52', '#e2756a', '#d7964f'];
  $('#festa').replaceChildren(...Array.from({ length: 34 }, (_, i) => { const a = Math.random() * 6.3, d = 130 + Math.random() * 300; return h('i', { style: `--c:${cores[i % 5]};--x:${Math.round(Math.cos(a) * d)}px;--y:${Math.round(Math.sin(a) * d * .7 + 190)}px;--r:${Math.round(Math.random() * 900 - 450)}deg;animation-delay:${i * 8}ms` }); }));
  setTimeout(() => $('#festa').replaceChildren(), 2200);
}
let buscandoEstado = null, outraVez = false;
// Um pedido por vez: se algo mudar no meio, pega o estado de novo no fim.
function atualizar() {
  if (buscandoEstado) { outraVez = true; return buscandoEstado; }
  buscandoEstado = (async () => { do { outraVez = false; const antes = E; E = await api('estado'); if (antes) for (const v of E.vagas) if (v.status === 'enviada' && antes.vagas.find((x) => x.id === v.id)?.status === 'aplicando') festa(v); await desenhar(); } while (outraVez); })().finally(() => { buscandoEstado = null; });
  return buscandoEstado;
}

$('.palco').addEventListener('scroll', (e) => document.body.classList.toggle('rolou', e.target.scrollTop > 180), { passive: true });
setInterval(canto, 20000);
document.addEventListener('visibilitychange', () => { document.body.classList.toggle('parado', document.hidden); if (!document.hidden) { atualizar().catch(() => {}); ligarVisor(); } });
programa.aoMudar(() => { if (!document.hidden) atualizar().catch(() => {}); });
programa.aoIr((p) => { if (PAGINAS[p]) ir(p); });

// ---------- abertura ----------
const desde = performance.now();
atualizar().then(async () => {
  $('#abertura-texto').textContent = 'Tudo pronto';
  await new Promise((ok) => setTimeout(ok, Math.max(0, 1100 - (performance.now() - desde))));
  entrando = true; await desenhar(true); $('#abertura').classList.add('pronta'); setTimeout(() => $('#abertura').remove(), 700);
}).catch((e) => { $('#abertura-texto').textContent = `Não consegui abrir: ${e.message}`; });
