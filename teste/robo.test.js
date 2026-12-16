// Testa o robô contra um site de vagas falso, neste computador. Nenhuma candidatura real é enviada.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'robo-teste-'));
process.env.ROBO_DADOS = path.join(tmp, 'dados');
process.env.ROBO_CHROME = path.join(tmp, 'chrome');
process.env.ROBO_INVISIVEL = '1';
fs.mkdirSync(process.env.ROBO_DADOS, { recursive: true });
fs.writeFileSync(path.join(process.env.ROBO_DADOS, 'perfil.json'), JSON.stringify({ nome: 'Maria Teste da Silva', email: 'maria@exemplo.test', telefone: '(98) 90000-0000', cidade: 'São Luís', uf: 'MA', estado: 'Maranhão', cep: '', bairro: '', endereco: '', nascimento: '', pretensao: '1800', escolaridade: 'Ensino Médio Completo', linkedin: '', cnh: 'B' }));
fs.writeFileSync(path.join(process.env.ROBO_DADOS, 'curriculo.json'), JSON.stringify({ experiencias: { sampaio: { empresa: 'Loja', cargo: 'Atendente', periodo: '2020 – 2022', itens: ['Atendimento ao público no balcão.'] } }, formacao: [], habilidades: {} }));

const { db } = await import('../src/banco.js');
const { FONTES } = await import('../src/fontes.js');
const { robo, ligar, desligar, responderPedido, navegador, navegadorAberto, fecharNavegador, fecharJanelaComum, conectar } = await import('../src/robo.js');
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const batidas = []; // tudo que o site falso recebeu
const similares = '<section class="vagas-similares"><h3>Vagas similares</h3><button onclick="fetch(\'/ERRADA\')">Candidatar-me</button></section>';
const vagaCom = (acao, extra = '') => `<main><h1>Atendente</h1><p>Vaga CLT em São Luís. Após a candidatura enviada, aguarde contato do RH.</p><button id="candidatar" onclick="${acao}">Candidatar-me</button><div id="r"></div></main>${extra}${similares}`;
const PAGINAS = {
  '/um-clique': () => vagaCom("fetch('/ENVIOU-um').then(()=>r.textContent='Candidatura enviada com sucesso!')"),
  '/com-login': (c) => c.includes('logado=1') ? vagaCom("fetch('/ENVIOU-login').then(()=>r.textContent='Currículo enviado!')") : vagaCom("location='/login'"),
  '/login': () => '<form action="/entrou"><label>E-mail <input name="email"></label><label>Senha <input type="password" name="s"></label><button>Entrar</button></form>',
  '/login-por-email': (c) => c.includes('logado=1') ? vagaCom("fetch('/ENVIOU-email').then(()=>r.textContent='Currículo enviado!')") : vagaCom("location='/RegisterSimplified'"),
  '/RegisterSimplified': () => '<h1>Entre para se candidatar</h1><button>Continuar com o Google</button><form action="/entrou"><label>Digite seu e-mail: <input name="email"></label><button>Continuar</button></form>',
  '/coberto': () => vagaCom("fetch('/ENVIOU-coberto').then(()=>r.textContent='Candidatura enviada')", '<div style="position:fixed;inset:0;z-index:9;background:#0003">Usamos cookies</div>'),
  '/perguntas': () => vagaCom("m.showModal()", `<dialog id="m"><form onsubmit="event.preventDefault();fetch('/ENVIOU-perguntas?'+new URLSearchParams(new FormData(this))).then(()=>{m.close();r.textContent='Candidatura realizada'})">
    <h2>Perguntas da empresa</h2>
    <div><p>Você tem disponibilidade para trabalhar aos sábados?</p><label><input type="radio" name="sab" value="1" required> Sim</label><label><input type="radio" name="sab" value="0"> Não</label></div>
    <label for="p">Pretensão salarial</label><input id="p" name="pret" required><label for="o">Por que quer trabalhar aqui? *</label><textarea id="o" name="motivo"></textarea>
    <button type="button" onclick="m.close()">Cancelar</button><button>Enviar respostas</button></form></dialog>`),
  // Como o InfoJobs: a pergunta é um título, a caixa tem rótulo escondido de enfeite e as opções têm aviso "Obrigatório".
  '/infojobs': () => vagaCom("qs.hidden=false", `<div id="qs" hidden><h3>Para concluir a candidatura responda as seguintes perguntas:</h3>
    <div class="q"><div class="t">Tem experiência com venda de empréstimo? Se sim, quanto tempo?</div><div><label for="a1">Escreva a sua resposta aqui</label><textarea id="a1" placeholder="Escreva a sua resposta aqui" data-val-required="x"></textarea></div><div>Caracteres: 0 de 2.000</div></div>
    <div class="q"><div class="t">Tem experiência com atendimento ao cliente?</div><div><label for="a2">Escreva a sua resposta aqui</label><textarea id="a2" placeholder="Escreva a sua resposta aqui"></textarea></div><div>Caracteres: 0 de 2.000</div></div>
    <div class="q"><div class="t">Você mora em São Luís?</div><div><div><input type="radio" id="s1" name="z1"><label for="s1">Sim</label></div><div><input type="radio" id="n1" name="z1"><label for="n1">Não</label></div></div><span>Obrigatório</span></div>
    <div class="q"><label>Possui moto própria?</label><div><label><input type="radio" name="z2" value="1">Sim</label><label><input type="radio" name="z2" value="2">Não</label></div><span style="display:none">Obrigatório</span></div>
    <a href="javascript:void 0" onclick="fetch('/ENVIOU-info?'+new URLSearchParams({a:a1.value,b:a2.value,c:s1.checked,d:document.querySelector('[name=z2]:checked')?.value})).then(()=>{qs.hidden=true;r.textContent='Candidatura enviada com sucesso'})">CONCLUIR CANDIDATURA</a></div>`),
  '/ilegivel': () => vagaCom("qs.hidden=false", `<form id="qs" hidden onsubmit="event.preventDefault();fetch('/ENVIOU-ilegivel?'+x1.value+x2.value).then(()=>r.textContent='Candidatura enviada')"><textarea id="x1" placeholder="Sua resposta" required></textarea><textarea id="x2" placeholder="Sua resposta" required></textarea><button>Enviar</button></form>`),
  '/captcha': (c) => c.includes('humano=1') ? vagaCom("fetch('/ENVIOU-captcha').then(()=>r.textContent='Inscrição realizada')") : '<h1>Verificação adicional necessária</h1><p>Confirme que você é humano</p>',
  '/pergunta-e-cpf': () => vagaCom("m.showModal()", `<dialog id="m"><form id="q1" onsubmit="event.preventDefault();q1.hidden=true;q2.hidden=false"><label for="pq">Por que quer esta vaga? *</label><textarea id="pq" required></textarea><button>Próximo</button></form>
    <form id="q2" hidden onsubmit="event.preventDefault();fetch('/ENVIOU-cpf?'+pq.value+cpf.value).then(()=>{m.close();r.textContent='Candidatura realizada'})"><label>CPF * <input id="cpf" name="cpf" required></label><button>Enviar</button></form></dialog>`),
  '/pago': () => vagaCom("v.showModal()", '<dialog id="v"><p>Falta pouco! Assine o Plano VIP para enviar seu currículo</p><button onclick="fetch(\'/COMPROU\')">Continuar</button><button onclick="fetch(\'/COMPROU\')">Assinar agora</button></dialog>'),
  '/ja-foi': () => '<main><h1>Atendente</h1><p>Você já se candidatou a esta vaga</p></main>' + similares,
  '/encerrada': () => '<main><h1>Atendente</h1><p>Esta vaga foi encerrada</p></main>' + similares,
  '/sem-botao': () => '<main><h1>Atendente</h1><p>Você já se candidatou antes? Veja as dúvidas frequentes.</p></main>' + similares,
  '/mudo': () => vagaCom(''),
  // Como o Gupy: depois do "Candidatar-se" vêm telas com um botão só e nenhum campo. Textos copiados das páginas de lá.
  '/gupy': () => '<main><h1>Atendente</h1><a id="candidatar" href="/candidates/jobs/77/apply" onclick="if(!window.pronta){event.preventDefault()}">Candidatar-se</a></main>',
  '/candidates/jobs/77/apply': (c) => !c.includes('logado=1') ? "<script>location='/candidates/signin'</script>" : `<a href="#">Meu currículo</a><div id="g"></div><script>
    const tela=(h)=>{g.innerHTML=h}; const cv=${c.includes('cv=1')};
    window.t1=()=>tela('<h1>Olá Maria, vamos continuar sua candidatura?</h1><p>Você está se candidatando para a vaga Atendente na empresa X.</p><button onclick="t2()">Continuar</button>');
    window.t2=()=>tela('<h1>Dados adicionais</h1><fieldset><legend>Você trabalha na empresa X?</legend><label><input type="radio" name="tr" value="s">Sim</label><label><input type="radio" name="tr" value="n">Não</label></fieldset><label for="sal">Pretensão salarial</label><input id="sal" placeholder="Ex: R$ 2.000,00" oninput="const d=this.value.replace(/[^0-9]/g,\\'\\');this.value=d?\\'R$ \\'+(d/100).toLocaleString(\\'pt-BR\\',{minimumFractionDigits:2}):\\'\\'"><button onclick="window.d={tr:document.querySelector(\\'[name=tr]:checked\\').value,sal:sal.value};t3()">Salvar e continuar</button>');
    window.t3=()=>tela('<h1>Perguntas da vaga</h1><button onclick="t4()">Responder agora</button>');
    window.t4=()=>tela('<h2>Agora você pode fazer uma apresentação pessoal</h2><button onclick="fetch(\\'/ERRADA\\')">Personalizar candidatura</button><button onclick="fetch(\\'/ENVIOU-gupy?\\'+new URLSearchParams(d)).then(()=>tela(\\'<h1>Candidatura finalizada!</h1><button>Acompanhar candidatura</button>\\'))">Finalizar candidatura</button>');
    setTimeout(()=>cv?t1():tela('<h1>Olá Maria</h1><p>Para continuar com a sua candidatura você precisa <b>preencher seu Currículo.</b></p><button>Preencher currículo</button>'),1500)</script>`,
  '/candidates/signin': () => '<h1>Acessar conta</h1><label>E-mail <input name="username"></label><label>Senha <input type="password"></label><button>Acessar conta</button>',
  '/area': (c) => c.includes('logado=1') ? '<h1>Minhas candidaturas</h1>' : "<script>location='/candidates/signin'</script>",
  '/externo': () => `<main><h1>Trabalhe conosco</h1><form id="f1" onsubmit="event.preventDefault();f1.hidden=true;f2.hidden=false"><label>Nome completo * <input name="nome" required></label><label>E-mail <input type="email" name="email"></label><label>Celular <input type="tel" name="cel"></label><label>Nome da mãe <input name="mae"></label>
    <label>Cidade <select name="cid"><option value="">Selecione</option><option>Imperatriz</option><option>São Luís</option></select></label><button>Próximo</button></form>
    <form id="f2" hidden onsubmit="event.preventDefault();const d=new FormData(f2);fetch('/ENVIOU-externo?cpf='+d.get('cpf')+'&arq='+d.get('cv').name+'&tam='+d.get('cv').size+'&termos='+d.get('t')+'&'+new URLSearchParams(new FormData(f1))).then(()=>document.querySelector('main').textContent='Inscrição concluída. Obrigado!')">
    <label>CPF * <input name="cpf" required></label><label>Anexe seu currículo <input type="file" name="cv" accept=".pdf" required></label><label><input type="checkbox" name="t" required> Li e aceito os termos</label><button>Finalizar candidatura</button></form></main>`,
};
const site = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  if (u.pathname === '/auto-fixo') { r.writeHead(200, { 'set-cookie': 'logado=1; path=/; max-age=3600', 'content-type': 'text/html' }); return r.end('entrou'); }
  if (u.pathname === '/entrou') { r.writeHead(302, { 'set-cookie': 'logado=1; path=/', location: '/' }); return r.end(); }
  if (/^\/(ENVIOU|ERRADA|COMPROU)/.test(u.pathname)) { batidas.push(decodeURIComponent(q.url.replace(/\+/g, ' '))); return r.end('ok'); }
  const p = PAGINAS[u.pathname];
  r.writeHead(p || u.pathname === '/' ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
  r.end(`<!doctype html><meta charset="utf-8"><style>[hidden]{display:none}</style><header><nav><a href="/login">${/logado=1/.test(q.headers.cookie || '') ? 'Minha conta' : 'Login'}</a></nav></header>${p ? p(q.headers.cookie || '') : 'início'}`);
});

let base;
before(async () => {
  await new Promise((ok) => site.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${site.address().port}`;
  const { etapas, botaoEtapa, painel, ajuda, login } = FONTES.gupy;
  FONTES.gfalso = { nome: 'Gupy Falso', dominio: /^x/, entrar: base + '/auto-fixo', conferir: base + '/area', botao: '#candidatar', etapas, botaoEtapa, painel, ajuda, login };
  db.contas.gfalso = { conectada: true, em: '2020-01-01' }; db.contas.falso = { conectada: true, em: '2020-01-01' };
  FONTES.falso = { nome: 'Site Falso', dominio: /^127/, entrar: base + '/auto-fixo', botao: '#candidatar' };
  FONTES.quieto = { ...FONTES.falso, nome: 'Site Quieto', semJanela: true }; db.contas.quieto = { conectada: true, em: '2020-01-01' };
  Object.assign(db.config, { intervaloSegundos: 0, limiteDiario: 999, esperaHumanoMinutos: 1 });
});
after(async () => { desligar(); await fecharNavegador(); site.close(); site.closeAllConnections(); await esperar(500); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); });

// Manda o robô numa vaga e faz o papel da pessoa quando ele pede ajuda.
async function rodar(rota, pessoa = {}, fonte = 'falso') {
  const id = `t-${Math.random()}`; batidas.length = 0;
  const v = db.vagas[id] = { id, fonte, url: base + rota, titulo: 'Atendente', empresa: 'X', categoria: 'atendimento', nota: 50, status: 'fila', historico: [] };
  const pedidos = [];
  ligar();
  const fim = Date.now() + 60000;
  while (['fila', 'aplicando'].includes(v.status)) {
    if (Date.now() > fim) throw new Error(`travou em ${rota}: ${robo.passo} ${JSON.stringify(robo.pedido)}`);
    const p = robo.pedido;
    if (p) {
      pedidos.push(p);
      assert.ok(pessoa[p.tipo], `pediu ${p.tipo} sem esperar: ${p.titulo}`);
      const pg = p.comum ? null : (await navegador()).pages().at(-1); // a janela comum é da pessoa: o robô nem encosta
      if (p.comum) await esperar(3000);
      responderPedido(await pessoa[p.tipo](p, pg) || { acao: 'continuar' });
    }
    await esperar(100);
  }
  desligar(); await esperar(1200);
  return { v, pedidos };
}
const soEnviou = (n) => { assert.equal(batidas.length, n, batidas.join('\n')); assert.ok(!batidas.some((b) => /ERRADA|COMPROU/.test(b)), batidas.join('\n')); };

test('um clique: envia uma vez e reconhece a confirmação', async () => {
  const { v, pedidos } = await rodar('/um-clique');
  assert.equal(v.status, 'enviada'); assert.equal(pedidos.length, 0); soEnviou(1); assert.ok(v.enviadaEm);
});
// "Com janela" aqui é só a intenção: nos testes nenhuma aparece de verdade.
test('trabalha sem janela, e ao terminar não deixa Chrome aberto', async () => {
  const janelas = new Set(), ver = setInterval(() => robo.vagaAtual && navegadorAberto() && janelas.add(robo.semJanela), 20);
  const { v } = await rodar('/um-clique', {}, 'quieto'); clearInterval(ver);
  assert.equal(v.status, 'enviada'); soEnviou(1); assert.deepEqual([...janelas], [true]); assert.equal(navegadorAberto(), false);
});
test('sem janela e apareceu captcha: só então abre a janela, e envia uma vez', async () => {
  const { v, pedidos } = await rodar('/captcha', { captcha: async (_, pg) => { assert.equal(robo.semJanela, false); await pg.context().addCookies([{ name: 'humano', value: '1', url: base }]); await pg.reload(); } }, 'quieto');
  assert.equal(v.status, 'enviada', v.motivoParada); assert.equal(pedidos.length, 1); soEnviou(1); await (await navegador()).clearCookies(); await fecharNavegador();
});
test('sem janela e a vaga pede CPF: recomeça com janela sem repetir a pergunta já respondida', async () => {
  const { v, pedidos } = await rodar('/pergunta-e-cpf', {
    perguntas: (p) => { assert.equal(robo.semJanela, true); return { acao: 'continuar', respostas: { [p.perguntas[0].id]: { valor: 'Gosto da loja', lembrar: false } } }; },
    sigiloso: async (_, pg) => { assert.equal(robo.semJanela, false); await pg.fill('#cpf', '000'); },
  }, 'quieto');
  assert.equal(v.status, 'enviada', v.motivoParada); assert.deepEqual(pedidos.map((p) => p.tipo), ['perguntas', 'sigiloso']); soEnviou(1); assert.match(batidas[0], /Gosto da loja000/);
  assert.ok(!Object.values(db.respostas).some((r) => r.valor === 'Gosto da loja')); // não pediu para guardar
});
const semLogin = async () => (await navegador()).clearCookies();
const entrarNa = async (ids) => { await conectar(ids); await esperar(3000); await fecharJanelaComum(); for (let k = 0; k < 250 && robo.conexao; k++) await esperar(100); };
test('login caiu no meio: volta para a fila sem abrir janela, e o envio continua sozinho depois de conectar', async () => {
  await semLogin(); FONTES.falso.entrar = base + '/auto-fixo'; // entra sozinho, no papel da pessoa
  const id = 't-caiu', v = db.vagas[id] = { id, fonte: 'falso', url: base + '/com-login', titulo: 'Atendente', empresa: 'X', categoria: 'atendimento', nota: 50, status: 'fila', historico: [] }; batidas.length = 0;
  await ligar();
  assert.equal(v.status, 'fila'); assert.equal(db.contas.falso.conectada, false); assert.equal(robo.pedido, null); assert.match(robo.aviso, /Site Falso pediu login/); soEnviou(0);
  await entrarNa(['falso']);
  for (let k = 0; k < 300 && v.status !== 'enviada'; k++) await esperar(100);
  assert.equal(v.status, 'enviada', robo.aviso); soEnviou(1); desligar(); await esperar(1200);
});
test('site desconectado ou área desligada: a vaga fica fora do envio', async () => {
  const id = 't-fora', v = db.vagas[id] = { id, fonte: 'falso', url: base + '/um-clique', titulo: 'Atendente', empresa: 'X', categoria: 'vendas', nota: 50, status: 'fila', historico: [] }; batidas.length = 0;
  db.contas.falso.conectada = false; await ligar(); assert.equal(v.status, 'fila');
  db.contas.falso.conectada = true; const todas = db.config.areas; db.config.areas = ['atendimento']; await ligar(); assert.equal(v.status, 'fila'); soEnviou(0);
  db.config.areas = todas; delete db.vagas[id];
});
test('Gupy: confere o login na área de candidaturas, não na tela de entrar', async () => {
  await semLogin(); await entrarNa(['gfalso']); assert.equal(db.contas.gfalso.conectada, true);
  await semLogin(); FONTES.gfalso.entrar = base; await entrarNa(['gfalso']); assert.equal(db.contas.gfalso.conectada, false);
  FONTES.gfalso.entrar = base + '/auto-fixo'; await entrarNa(['gfalso']); assert.equal(db.contas.gfalso.conectada, true);
});
test('Gupy: passa pelas telas de um botão só até finalizar', async () => {
  const { v, pedidos } = await rodar('/gupy', {
    completar: async (p, pg) => { assert.match(p.titulo, /currículo no Gupy/); await pg.context().addCookies([{ name: 'cv', value: '1', url: base, expires: Date.now() / 1000 + 3600 }]); await pg.reload(); },
    perguntas: (p) => { assert.deepEqual(p.perguntas.map((q) => q.texto), ['Você trabalha na empresa X?']); return { acao: 'continuar', respostas: { [p.perguntas[0].id]: { valor: 'Não', lembrar: true } } }; },
  }, 'gfalso');
  assert.equal(v.status, 'enviada', v.motivoParada); assert.deepEqual(pedidos.map((p) => p.tipo), ['completar', 'perguntas']); soEnviou(1); assert.match(batidas[0], /tr=n&sal=R\$ 1\.800,00/);
  const b = await rodar('/gupy', {}, 'gfalso'); assert.equal(b.v.status, 'enviada', b.v.motivoParada); assert.equal(b.pedidos.length, 0); soEnviou(1);
});
test('login que o site não guarda (só e-mail, como no BNE): pede na janela do robô', async () => {
  await semLogin(); FONTES.falso.entrar = base; db.contas.falso = { conectada: true, em: new Date().toISOString() }; // acabou de conectar, mas o site esqueceu
  const { v, pedidos } = await rodar('/login-por-email', { login: async (p, pg) => { assert.equal(await pg.locator('[name=email]').inputValue(), ''); await pg.fill('[name=email]', 'x'); await pg.click('form button'); await pg.waitForLoadState(); } });
  assert.equal(v.status, 'enviada', v.motivoParada); assert.deepEqual(pedidos.map((p) => !!p.comum), [false]); soEnviou(1);
});
test('conectar contas: confere quem entrou e quem não entrou', async () => {
  await semLogin(); FONTES.outro = { nome: 'Outro', dominio: /^x/, entrar: base + '/login', botao: '#x' }; FONTES.falso.entrar = base + '/auto-fixo'; FONTES.falso.conferir = base + '/area';
  await conectar(['falso', 'outro']); assert.equal(robo.conexao.fase, 'entrando');
  await esperar(3000); await fecharJanelaComum();
  for (let k = 0; k < 200 && robo.conexao; k++) await esperar(100);
  assert.equal(robo.conexao, null); assert.equal(db.contas.falso.conectada, true); assert.equal(db.contas.outro.conectada, false);
});
test('perguntas como as do InfoJobs: lê o texto certo, sugere pelo currículo e envia', async () => {
  const { v, pedidos } = await rodar('/infojobs', { perguntas: (p) => ({ acao: 'continuar', respostas: Object.fromEntries(p.perguntas.map((q) => [q.id, { valor: q.sugestao || 'Não', lembrar: false }])) }) });
  const q = pedidos[0].perguntas;
  assert.deepEqual(q.map((x) => x.texto), ['Tem experiência com venda de empréstimo? Se sim, quanto tempo?', 'Tem experiência com atendimento ao cliente?', 'Você mora em São Luís?', 'Possui moto própria?']);
  assert.match(q[0].sugestao, /^Ainda não trabalhei com venda de empréstimo, mas/); assert.match(q[1].sugestao, /^Sim, como Atendente \(Loja, 2020/); assert.equal(q[2].sugestao, 'Sim'); assert.equal(q[3].sugestao, '');
  assert.equal(v.status, 'enviada', v.motivoParada); soEnviou(1); assert.match(batidas[0], /c=true&d=2/);
});
test('perguntas sem texto legível: a pessoa responde no Chrome e nada é guardado', async () => {
  const antes = Object.keys(db.respostas).length;
  const { v, pedidos } = await rodar('/ilegivel', { sigiloso: async (_, pg) => { await pg.fill('#x1', 'um'); await pg.fill('#x2', 'dois'); } });
  assert.equal(v.status, 'enviada', v.motivoParada); assert.match(pedidos[0].titulo, /2 perguntas/); assert.match(batidas[0], /umdois/); assert.equal(Object.keys(db.respostas).length, antes);
});
test('botão coberto por aviso de cookies: clica uma vez só', async () => {
  const { v } = await rodar('/coberto'); assert.equal(v.status, 'enviada'); soEnviou(1);
});
test('perguntas: pergunta uma vez, guarda e reutiliza', async () => {
  const pessoa = { perguntas: (p) => ({ acao: 'continuar', respostas: Object.fromEntries(p.perguntas.map((q) => [q.id, { valor: q.opcoes ? 'Sim' : 'Gosto de atender pessoas', lembrar: true }])) }) };
  const a = await rodar('/perguntas', pessoa);
  assert.equal(a.v.status, 'enviada'); soEnviou(1);
  assert.deepEqual(a.pedidos[0].perguntas.map((q) => q.texto).sort(), ['Por que quer trabalhar aqui? *', 'Você tem disponibilidade para trabalhar aos sábados?']);
  assert.match(batidas[0], /sab=1&pret=1800&motivo=Gosto de atender pessoas/);
  const b = await rodar('/perguntas');
  assert.equal(b.v.status, 'enviada'); assert.equal(b.pedidos.length, 0); assert.match(batidas[0], /sab=1&pret=1800&motivo=Gosto/);
});
test('captcha: espera a pessoa e continua', async () => {
  const { v, pedidos } = await rodar('/captcha', { captcha: async (_, pg) => { await pg.context().addCookies([{ name: 'humano', value: '1', url: base }]); await pg.reload(); } });
  assert.equal(v.status, 'enviada'); assert.equal(pedidos[0].tipo, 'captcha'); soEnviou(1);
});
test('plano pago: para e não clica em nada', async () => {
  const { v } = await rodar('/pago');
  assert.equal(v.status, 'problema'); assert.match(v.motivoParada, /plano pago/); soEnviou(0);
});
test('já candidatado e encerrada', async () => {
  assert.equal((await rodar('/ja-foi')).v.status, 'enviada'); soEnviou(0);
  const e = await rodar('/encerrada'); assert.equal(e.v.status, 'problema'); assert.match(e.v.motivoParada, /encerrada/); soEnviou(0);
});
test('sem botão próprio: nunca clica no botão de vaga similar', async () => {
  const { v, pedidos } = await rodar('/sem-botao', { conferir: () => ({ acao: 'pular' }) });
  assert.equal(v.status, 'descartada'); assert.equal(v.descartadaPor, 'voce'); assert.equal(v.enviadaEm, undefined); assert.equal(pedidos[0].tipo, 'conferir'); soEnviou(0); // pulou: sai da lista
});
test('site que não responde: não finge que enviou', async () => {
  const { v, pedidos } = await rodar('/mudo', { conferir: () => ({ acao: 'pular' }) });
  assert.equal(v.status, 'descartada'); assert.equal(v.descartadaPor, 'voce'); assert.equal(v.enviadaEm, undefined); assert.equal(pedidos[0].tipo, 'conferir'); soEnviou(0); // pulou: sai da lista
});
test('site externo: preenche etapas, anexa PDF, deixa CPF para a pessoa e confirma antes do envio', async () => {
  const { v, pedidos } = await rodar('/externo', {
    conferir: () => {}, // não há botão "candidatar-se": a página já é o formulário
    perguntas: (p) => ({ acao: 'continuar', respostas: Object.fromEntries(p.perguntas.map((q) => [q.id, { valor: 'Sim', lembrar: false }])) }),
    sigiloso: async (p, pg) => { assert.match(p.texto, /CPF/); await pg.fill('[name=cpf]', '000'); },
    confirmar: () => { soEnviou(0); },
  }, 'manual');
  assert.equal(v.status, 'enviada', JSON.stringify(v.historico)); soEnviou(1);
  assert.match(batidas[0], /cpf=000&arq=curriculo-maria-teste-atendimento\.pdf&tam=\d{4,}&termos=on&nome=Maria Teste da Silva&email=maria@exemplo.test&cel=\(98\) 90000-0000&mae=&cid=São Luís/);
  assert.equal(pedidos.at(-1).tipo, 'confirmar');
});
