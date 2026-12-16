// Abre as vagas aprovadas num Chrome, preenche e envia. O Chrome trabalha sem janela nenhuma, então não há o que aparecer na
// tela nem na barra do Windows. A janela só é aberta quando a etapa é de gente: senha, captcha, documento, termo de aceite ou
// algo que ele não sabe resolver. Pergunta de vaga você responde no painel.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { chromium } from 'playwright-core';
import { db, salvar, avisos, mudarStatus, registrar, lerJson } from './banco.js';
import { FONTES } from './fontes.js';
import { arquivoPara } from './curriculo.js';
import { instalar } from './pagina.js';
import { planejar, chave, escolherOpcao } from './formulario.js';
import { sugerir } from './sugestoes.js';
import { valeAgora, contaOk } from './lista.js';
import { arrumarJanela, olharTitulo } from './janela.js';
import { esperar, norm, hoje } from './util.js';

// O perfil do Chrome fica fora do projeto: guarda seus logins e sobrevive se você mover a pasta.
export const DIR_CHROME = process.env.ROBO_CHROME || path.join(os.homedir(), '.robo-de-vagas', 'chrome');

export const robo = { ligado: false, vagaAtual: null, passo: '', pedido: null, aviso: null, conexao: null, chromeVisivel: false, semJanela: true };
const avisar = () => avisos.emit('mudou');
const passo = (t) => { if (robo.passo !== t) { robo.passo = t; avisar(); } };

// ---------- navegador ----------
let contexto = null;
let abrindo = null, fechando = null;
let atual = null; // página em que o robô está agora
const INVISIVEL = process.env.ROBO_INVISIVEL === '1'; // só nos testes: nem quando pede janela ela aparece
const LONGE = { left: -32000, top: -32000 }, PERTO = { left: 90, top: 50, width: 1280, height: 860 };

async function posicionar(pg, bounds) {
  const s = await contexto.newCDPSession(pg);
  try {
    const { windowId } = await s.send('Browser.getWindowForTarget');
    await s.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
    await s.send('Browser.setWindowBounds', { windowId, bounds });
  } finally { await s.detach().catch(() => {}); }
}
/** Traz o Chrome do robô para a tela. */
export async function mostrarChrome(pg = atual) {
  if (!contexto || INVISIVEL || robo.semJanela) return;
  pg = pg && !pg.isClosed() ? pg : contexto.pages().at(-1);
  if (!pg) return;
  await arrumarJanela('mostrar', DIR_CHROME);
  await pg.bringToFront().catch(() => {});
  await posicionar(pg, PERTO).catch(() => {});
  robo.chromeVisivel = true; avisar();
}
/** Devolve o Chrome para fora da tela e tira da barra de tarefas. Ele continua trabalhando. */
export async function esconderChrome() {
  if (!contexto || INVISIVEL || robo.semJanela || db.config.mostrarChrome) return;
  await arrumarJanela('esconder', DIR_CHROME);
  for (const pg of contexto?.pages() ?? []) await posicionar(pg, LONGE).catch(() => {});
  if (robo.chromeVisivel) { robo.chromeVisivel = false; avisar(); }
}
/** Uma foto do que o robô está vendo, para o painel mostrar. */
export async function espiar() {
  if (!atual || atual.isClosed()) return null;
  return atual.screenshot({ type: 'jpeg', quality: 55, timeout: 4000 }).catch(() => null);
}
/** Com ou sem janela? Trocar de um para o outro fecha o Chrome e abre de novo, com os mesmos logins. Sem dizer, usa o que estiver aberto. */
export async function navegador(comJanela) {
  if (comJanela === undefined && db.config.mostrarChrome) comJanela = true;
  if (abrindo) await abrindo.catch(() => {});
  if (contexto && comJanela !== undefined && robo.semJanela === comJanela) await fecharNavegador();
  if (contexto) return contexto;
  abrindo ??= (async () => {
    await fechando; await fecharJanelaComum();
    fs.mkdirSync(DIR_CHROME, { recursive: true }); limparAbas();
    const sem = INVISIVEL || !comJanela;
    if (!sem) await arrumarJanela(db.config.mostrarChrome ? 'livre' : 'esconder', DIR_CHROME); // antes de abrir, para nem piscar na barra
    // chromiumSandbox: sem isso o Playwright desliga a proteção que isola as páginas do seu computador.
    const c = await chromium.launchPersistentContext(DIR_CHROME, { channel: 'chrome', headless: sem, viewport: sem ? { width: 1280, height: 860 } : null, chromiumSandbox: true, args: db.config.mostrarChrome || sem ? [] : [`--window-position=${LONGE.left},${LONGE.top}`, '--window-size=1280,900'] })
      .catch((e) => { throw /existing browser session|has been closed|in use/i.test(e.message) ? new Error('Já existe uma janela do Chrome do robô aberta. Feche-a e tente de novo.') : e; });
    c.on('close', () => { if (contexto !== c) return; contexto = null; atual = null; robo.chromeVisivel = false; responderPedido({ acao: 'fechou' }); avisar(); });
    contexto = c; robo.semJanela = !comJanela;
    for (const velha of c.pages().slice(1)) await velha.close().catch(() => {}); // aba que sobrou da última vez
    robo.chromeVisivel = db.config.mostrarChrome && !sem;
    esconderChrome();
    if (!INVISIVEL && !guardaLogins()) await ligarGuardaLogins(c);
    return c;
  })().finally(() => { abrindo = null; });
  return abrindo;
}
// Alguns sites (o Gupy é um) guardam o login só enquanto o Chrome está aberto. Com a opção do próprio Chrome
// "Continuar de onde você parou", esse login continua valendo depois de fechar. Vale só para o Chrome do robô.
const guardaLogins = () => ['Preferences', 'Secure Preferences'].some((f) => { try { return JSON.parse(fs.readFileSync(path.join(DIR_CHROME, 'Default', f), 'utf8')).session?.restore_on_startup === 1; } catch { return false; } });
async function ligarGuardaLogins(c) {
  const pg = await c.newPage();
  try { await pg.goto('chrome://settings/onStartup'); await pg.locator('controlled-radio-button[name="1"]').click({ timeout: 8000 }); await esperar(700); }
  catch (e) { console.error('Não consegui ligar "continuar de onde parou" no Chrome do robô:', e.message.split('\n')[0]); }
  finally { await pg.close().catch(() => {}); }
}
// As abas da última vez não precisam voltar, só os logins.
const limparAbas = () => { for (const d of ['Sessions', 'Sessions_Encrypted']) try { fs.rmSync(path.join(DIR_CHROME, 'Default', d), { recursive: true, force: true }); } catch { /* o Chrome ainda está fechando */ } };
export const navegadorAberto = () => !!contexto;
export async function fecharNavegador() {
  const c = contexto; contexto = null; atual = null; robo.chromeVisivel = false;
  if (c) fechando = c.close().catch(() => {}).then(() => { fechando = null; });
  await fechando;
}

// ---------- janela comum, para você entrar nas contas ----------
// O Google recusa login em Chrome controlado por programa. Para você entrar, abre o Chrome normal, sem o robô no
// controle, guardando os logins no mesmo lugar. Enquanto ela está aberta o robô espera: só um dos dois usa o perfil.
let janela = null;
const chromeInstalado = () => [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
  .map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')).find((f) => fs.existsSync(f));
async function abrirJanelaComum(urls) {
  const exe = chromeInstalado();
  if (!exe) throw new Error('Não achei o Google Chrome instalado neste computador.');
  await fecharJanelaComum();
  if (!INVISIVEL && !guardaLogins()) await navegador(false); // só na primeira vez: liga a opção que guarda os logins
  await fecharNavegador();
  fs.mkdirSync(DIR_CHROME, { recursive: true }); limparAbas();
  if (!INVISIVEL) await arrumarJanela('livre', DIR_CHROME);
  const longe = INVISIVEL ? ['--window-position=-32000,-32000'] : [];
  const proc = spawn(exe, [`--user-data-dir=${DIR_CHROME}`, '--no-first-run', '--no-default-browser-check', ...longe, ...urls], { stdio: 'ignore' });
  const desde = Date.now(), j = { proc };
  // Fechou na hora? Então já havia uma janela do robô aberta, e o Chrome só repassou o endereço para ela.
  j.fim = new Promise((ok) => { proc.once('exit', ok); proc.once('error', ok); }).then(() => { if (janela === j) janela = null; return { repassou: Date.now() - desde < 2000 }; });
  janela = j;
  return j;
}
export async function fecharJanelaComum() {
  const j = janela;
  if (!j) return;
  // Pede para fechar como quem clica no X, para o Chrome gravar os logins antes de sair.
  if (process.platform === 'win32') execFile('taskkill', ['/PID', String(j.proc.pid)], () => {}); else j.proc.kill();
  const forca = setTimeout(() => j.proc.kill(), 8000);
  await j.fim; clearTimeout(forca);
}

const LINK_ENTRAR = /^(entrar|login( candidato)?|log in|entrar como candidato|clique para entrar|fa[çc]a (o )?(seu )?login|fazer login|acess(ar|e)( (a )?(sua|minha) conta)?|entrar ?\/ ?cadastrar|(quero me )?cadastr(ar|e-se)( (gr[áa]tis|curr[íi]culo|meu curr[íi]culo))?|criar (uma )?conta( gr[áa]tis)?)$/i;
async function estaDentro(pg, id) {
  const fonte = FONTES[id];
  // Nunca confere na própria tela de login: ela pede senha até de quem já entrou.
  await pg.goto(fonte.conferir ?? fonte.entrar, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await assentar(pg, 3500);
  const dentro = !ehLogin(pg.url(), fonte) && fonte.tituloDentro?.test(await pg.title()) || !(await pedeLogin(pg, fonte));
  if (!dentro) { // para descobrir o motivo depois: só endereço, nome e validade do que o site guardou, nunca o conteúdo
    const u = new URL(pg.url()), guardados = await contexto.cookies([fonte.conferir ?? fonte.entrar, pg.url()]).catch(() => []);
    console.error(`${fonte.nome}: login não encontrado em ${u.host}${u.pathname}. O site guardou: ${guardados.filter((c) => /tok|auth|sess|log|user|cand/i.test(c.name)).map((c) => `${c.name.slice(0, 40)} (${c.expires < 0 ? 'só com o Chrome aberto' : new Date(c.expires * 1000).toISOString().slice(0, 10)})`).slice(0, 12).join(', ') || 'nada de login'}`);
  }
  return dentro;
}
async function pedeLogin(pg, fonte) {
  if (ehLogin(pg.url(), fonte) || await ler(pg, 'senha') || frase(await ler(pg, 'texto'), PEDE_LOGIN)) return true;
  const textos = await pg.evaluate(() => [...document.querySelectorAll('a,button')].filter((e) => e.checkVisibility?.() ?? true).map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  return textos.some((t) => LINK_ENTRAR.test(t));
}
// "Conectar contas": abre os sites numa janela comum, espera você entrar e fechar, e confere um por um.
export async function conectar(ids) {
  if (robo.ligado) throw new Error('Pause o envio antes de conectar contas.');
  if (robo.conexao) throw new Error('A janela para entrar nas contas já está aberta.');
  robo.conexao = { fase: 'abrindo', sites: ids }; robo.aviso = null; avisar();
  let j;
  try { j = await abrirJanelaComum(ids.map((id) => FONTES[id].entrar)); } catch (e) { robo.conexao = null; avisar(); throw e; }
  const novas = [], vistos = robo.conexao.vistos = [];
  robo.conexao.fase = 'entrando'; avisar();
  // Percebe pelo título da janela que você já entrou. Quando entrou em todos, fecha e confere sozinho.
  if (!INVISIVEL) olharTitulo(j.proc.pid, DIR_CHROME, (t) => {
    const novo = ids.filter((id) => !vistos.includes(id) && FONTES[id].tituloDentro?.test(t)); if (!novo.length || robo.conexao?.fase !== 'entrando') return;
    vistos.push(...novo); avisar();
    if (vistos.length === ids.length) setTimeout(() => { if (janela === j) fecharJanelaComum(); }, 2500);
  });
  j.fim.then(async ({ repassou }) => {
    if (repassou) { robo.aviso = 'Já existe uma janela do Chrome do robô aberta. Feche-a e clique em conectar de novo.'; return; }
    for (const id of [...ids].sort((a, b) => !!FONTES[b].semJanela - !!FONTES[a].semJanela)) {
      robo.conexao = { fase: 'conferindo', sites: ids, atual: id }; avisar();
      const pg = await (await navegador(!FONTES[id].semJanela)).newPage();
      let dentro = false;
      try { dentro = await estaDentro(pg, id); } catch (e) { console.error(`${FONTES[id].nome}: não respondeu na conferência:`, e.message.split('\n')[0]); }
      await pg.close().catch(() => {});
      db.contas[id] = { conectada: dentro, em: new Date().toISOString() }; salvar();
      if (dentro) novas.push(id);
    }
  }).catch((e) => { robo.aviso = `Não consegui conferir as contas: ${e.message.split('\n')[0].slice(0, 140)}`; })
    .finally(async () => {
      await fecharNavegador(); robo.conexao = null;
      if (novas.length) avisos.emit('conectou', novas);
      // O envio tinha parado por falta desse login: segue de onde estava.
      if (novas.some((id) => caiu.has(id))) { caiu.clear(); ligar().catch((e) => console.error('Robô falhou:', e)); }
      avisar();
    });
}
const caiu = new Set(); // sites que pediram login no meio do último envio

/** Abre páginas de um site sem janela, só para ler. f recebe { pg, abrir, resposta }; abrir devolve false se o site pediu login. */
export async function visitar(id, f) {
  const fonte = FONTES[id], pg = await (await navegador(false)).newPage();
  const abrir = async (url) => {
    for (let i = 0; i < 2; i++) { // o site pode passar pela tela de login só para renovar o acesso: confirma antes de dizer que caiu
      await pg.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }); await assentar(pg, i ? 3000 : 800);
      if (!ehLogin(pg.url(), fonte)) return true;
    }
    return false;
  };
  // O que a própria página pede ao site dela, do jeito que chegou.
  const resposta = (re) => pg.waitForResponse((r) => r.request().method() === 'GET' && re.test(r.url()) && r.ok(), { timeout: 30000 }).then((r) => r.json()).catch(() => null);
  try { return await f({ pg, abrir, resposta }); }
  finally {
    await pg.close().catch(() => {});
    if (!trabalhando && !robo.conexao && robo.semJanela) await fecharNavegador();
  }
}

async function assentar(pg, ms = 1200) {
  await pg.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {});
  await pg.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await esperar(ms);
}
async function ler(pg, nome) {
  for (let i = 0; ; i++) {
    try { await pg.evaluate(instalar); return await pg.evaluate((n) => window.__robo[n](), nome); }
    catch (e) { if (i >= 2 || !/context|navigat/i.test(e.message)) throw e; await assentar(pg); } // página trocou no meio da leitura
  }
}

// ---------- conversa com você ----------
let resolverPedido = null;
// Esta etapa é de gente e o Chrome está sem janela: a candidatura recomeça com uma.
class PrecisaJanela extends Error {}
// tipo: login | captcha | perguntas | sigiloso | conferir | confirmar
async function pedir(pedido, pg) {
  // Pergunta se responde no painel. O resto precisa de você dentro do Chrome, então ele aparece.
  const noChrome = !!pg && pedido.tipo !== 'perguntas';
  if (noChrome && robo.semJanela) throw new PrecisaJanela();
  if (noChrome) await mostrarChrome(pg);
  if (!robo.ligado) return { acao: 'pausou' };
  const r = await new Promise((ok) => {
    const relogio = setTimeout(() => responderPedido({ acao: 'tempo' }), db.config.esperaHumanoMinutos * 60000);
    resolverPedido = (r) => { clearTimeout(relogio); resolverPedido = null; robo.pedido = null; avisar(); ok(r); };
    robo.pedido = { id: `${Date.now()}`, vagaId: robo.vagaAtual, noChrome, ...pedido };
    avisar();
  });
  if (noChrome) await esconderChrome();
  return r;
}
export function responderPedido(r) { if (!resolverPedido) return false; resolverPedido(r); return true; }

class Parar extends Error { constructor(status, motivo) { super(motivo); this.status = status; } }
async function humano(pedido, pg) {
  const r = await pedir(pedido, pg);
  const fim = {
    pular: ['descartada', 'Você pulou esta vaga'], // pulou, saiu: não volta para a fila nem para as buscas
    tempo: ['precisa', pedido.titulo],
    fechou: ['precisa', 'A janela do Chrome foi fechada'],
    pausou: ['fila', 'Robô pausado no meio da candidatura'],
    enviada: ['enviada', 'Você confirmou que foi enviada'],
  }[r.acao];
  if (fim) throw new Parar(...fim);
  return r;
}

// ---------- leitura da tela ----------
const JA_FOI = /(voc[êe] j[áa] (se candidatou|enviou|est[áa] (inscrit|participando|candidatad)|participa)|curr[íi]culo j[áa] (foi )?enviado|j[áa] (se )?candidat(ado|ou)\b|candidatura j[áa] (foi )?(enviada|realizada))/i;
const DEU_CERTO = /((candidatura|inscri[çc][ãa]o)( foi| est[áa])? ?(enviada|realizada|efetuada|conclu[íi]da|registrada|confirmada|feita|finalizada)|curr[íi]culo (foi )?enviado|voc[êe] (j[áa] )?(se candidatou|est[áa] (participando|inscrit[oa])|enviou seu curr)|candidatou-se|parab[ée]ns.{0,60}(candidat|inscri))/i;
const ENCERRADA = /(vaga (foi |est[áa] )?(encerrada|expirada|finalizada|indispon[íi]vel|fechada|inativa)|inscri[çc][õo]es encerradas|vaga n[ãa]o (est[áa] mais )?(dispon[íi]vel|encontrada)|n[ãa]o (est[áa]|estamos) mais (aceitando|recebendo)|processo seletivo encerrado)/i;
const PAGO = /(assine|torne-se|seja|ative).{0,25}\b(vip|premium|plano)\b|plano (vip|premium).{0,60}(para|candidat|enviar)|compre.{0,20}(envio|plano)/i;
const PEDE_LOGIN = /(cadastre-se para se candidatar|fa[çc]a (o )?(seu )?login|acess(e|ar) (a )?(sua|minha) conta|entr(e|ar) (na|em) sua conta|j[áa] (tem|tenho|possui) (uma )?conta|entre ou cadastre|entre para se candidatar|acesse com sua rede social|(continuar|entrar) com (o )?google)/i;
const URL_LOGIN = /\/(login|entrar|signin|sign-in|auth|acesso|cadastro|cadastro-inicial|sala-vip|login-candidatos|register\w*)\b|^\/\/(login|auth|sso|conta|id)\b[^/]*\./i;
const ehLogin = (url, fonte) => { if (fonte?.login) return fonte.login.test(url); const u = new URL(url); return URL_LOGIN.test(u.pathname) || URL_LOGIN.test(`//${u.hostname}`); };
// Vale só frase curta e afirmativa: descrição de vaga e "dúvidas frequentes" não contam como confirmação.
const frase = (linhas, re) => linhas.find((l) => l.length < 180 && !l.includes('?') && re.test(l));

const BOTAO_CANDIDATAR = /^(quero (me )?(candidatar|inscrever)|candidatar(-?me|-?se)?|me candidatar|candidate-se|enviar (meu )?curr[íi]culo|tenho interesse|(quero )?me inscrever|inscrever(-?me|-?se)?|inscreva-se)(\s|$)/i;
const BOTAO_AVANCAR = /^(continuar|pr[óo]xim[oa]|avan[çc]ar|salvar e continuar|seguinte|prosseguir)(\s|$)/i;
const BOTAO_FINAL = /^(enviar|finalizar|concluir|confirmar|submeter|responder|salvar e (enviar|finalizar))(\s|$)/i;
// Nunca clica em nada que cobre, entre por rede social, compartilhe ou saia da candidatura.
const BOTAO_PROIBIDO = /(turbo|\bvip\b|premium|\bcompr(e|ar)\b|\bassin(e|ar)\b|\bplanos?\b|\bpag(ar|amento)\b|whats ?app|google|facebook|linkedin|apple|microsoft|compartilh|denunci|similar|cancelar|excluir|desistir|\bsair\b|mensagem|alerta)/i;
const permitido = (b, re) => re.test(b.texto) && !BOTAO_PROIBIDO.test(norm(b.texto));

// Escolhe o botão que segue a candidatura. Fora de janela modal, tem que pertencer ao mesmo formulário dos campos.
// "etapa" vem do site quando a página inteira é da candidatura: ali o botão vale mesmo sozinho, sem campo nenhum na tela.
export function escolherBotao(botoes, campos, etapa = null) {
  if (etapa) {
    const b = [...botoes.filter((x) => x.modal), ...botoes].filter((x) => etapa.test(x.texto) && !BOTAO_PROIBIDO.test(norm(x.texto)));
    const fim = b.find((x) => /^finalizar/i.test(x.texto)) ?? b[0];
    if (fim) return { ...fim, final: /^(finalizar|enviar)/i.test(fim.texto) };
  }
  const forms = new Set(campos.map((c) => c.form).filter(Boolean));
  const doMesmo = (b) => b.modal || (forms.size ? forms.has(b.form) : campos.length > 0 && !b.form);
  const avancar = botoes.find((b) => permitido(b, BOTAO_AVANCAR) && doMesmo(b));
  if (avancar) return { ...avancar, final: false };
  const final = botoes.find((b) => permitido(b, BOTAO_FINAL) && doMesmo(b))
    // "Candidatar-me" só conta como envio se estiver na janela ou no formulário desta vaga.
    || botoes.find((b) => permitido(b, BOTAO_CANDIDATAR) && (b.modal || (b.form && forms.has(b.form))));
  if (final) return { ...final, final: true };
  const claros = campos.length ? botoes.filter((b) => /^(concluir|finalizar|enviar|confirmar) (a |minha )?(candidatura|inscri[çc][ãa]o|respostas)$/i.test(b.texto) && !BOTAO_PROIBIDO.test(norm(b.texto))) : [];
  return claros.length === 1 ? { ...claros[0], final: true } : null;
}

async function clicar(pg, id) {
  const alvo = pg.locator(`[data-robo="${id}"]`).first();
  await alvo.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
  const url = pg.url();
  await alvo.click({ timeout: 5000 }).catch(async (e) => {
    if (pg.isClosed() || pg.url() !== url || !(await alvo.count().catch(() => 0))) return; // o clique valeu e a página trocou
    if (!/timeout|intercepts pointer/i.test(e.message)) throw e;
    await alvo.evaluate((x) => x.click()).catch(() => {}); // aviso de cookies por cima do botão
  });
}

async function preencher(pg, { campo, valor, arquivo }, pdf) {
  const alvo = pg.locator(`[data-robo="${campo.id}"]`).first();
  if (arquivo) return alvo.setInputFiles(pdf);
  if (campo.tipo === 'select' || campo.tipo === 'radio') {
    const i = escolherOpcao(campo.opcoes, valor);
    if (i < 0) throw new Error('opção não existe');
    if (campo.tipo === 'radio') return pg.locator(`[data-robo="${campo.ids[i]}"]`).first().evaluate((e) => e.click());
    return alvo.evaluate((e, txt) => {
      e.value = [...e.options].find((o) => o.textContent.replace(/\s+/g, ' ').trim() === txt).value;
      for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true }));
    }, campo.opcoes[i]);
  }
  if (campo.tipo === 'checkbox') {
    if (/^(sim|true|aceito)$/i.test(valor)) await alvo.evaluate((e) => { if (!e.checked) e.click(); });
    return;
  }
  if (campo.tipo === 'date') { const m = String(valor).match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if (m) valor = `${m[3]}-${m[2]}-${m[1]}`; }
  if (campo.tipo === 'number') valor = String(valor).replace(/[^\d,.-]/g, '').replace(',', '.');
  await alvo.fill(String(valor), { timeout: 5000 });
  // Campo de dinheiro com máscara pode entender 1800 como 18,00. Confere e corrige.
  if (campo.tipo !== 'number' && /^\d{3,6}$/.test(String(valor))) {
    const lido = async () => { const t = await alvo.inputValue(); return /\d/.test(t) ? Number(t.replace(/[^\d,]/g, '').replace(',', '.')) : NaN; };
    if (/R\$|,00/.test(`${campo.dica} ${await alvo.inputValue()}`) && await lido() !== Number(valor)) {
      await alvo.fill(`${valor},00`, { timeout: 5000 });
      if (await lido() !== Number(valor)) { await alvo.fill(''); throw new Error('máscara desconhecida'); }
    }
  }
}

// Preenche o que souber na tela atual e devolve o que ficou faltando.
async function preencherTela(pg, categoria, daVez = {}) {
  const campos = await ler(pg, 'campos');
  const plano = planejar(campos, lerJson('perfil.json'), { ...db.respostas, ...daVez });
  const pdf = plano.preencher.some((p) => p.arquivo) ? await arquivoPara(categoria) : null;
  const feitos = [];
  let anexou = false;
  for (const p of plano.preencher) {
    try { await preencher(pg, p, pdf); feitos.push(p.campo.rotulo || p.campo.nome); anexou ||= !!p.arquivo; }
    catch { if (!p.arquivo && (p.campo.obrigatorio || p.campo.opcoes)) plano.perguntar.push(p.campo); }
  }
  return { ...plano, campos, feitos, anexou };
}

async function perguntar(pg, todas, daVez) {
  const conta = {};
  for (const c of todas) conta[chave(c)] = (conta[chave(c)] || 0) + 1;
  const perguntas = todas.filter((c) => chave(c) && conta[chave(c)] === 1), ilegiveis = todas.length - perguntas.length;
  if (ilegiveis) {
    await humano({ tipo: 'sigiloso', titulo: ilegiveis === 1 ? 'Não consegui ler uma pergunta' : `Não consegui ler ${ilegiveis} perguntas`, texto: 'Responda direto na janela do Chrome, sem enviar ainda, e depois clique em continuar. O resto o robô preenche.' }, pg);
    if (!perguntas.length) return;
  }
  const base = { perfil: lerJson('perfil.json'), cv: lerJson('curriculo.json'), respostas: db.respostas };
  const r = await humano({
    tipo: 'perguntas', titulo: perguntas.length === 1 ? 'A vaga tem uma pergunta para você' : `A vaga tem ${perguntas.length} perguntas para você`,
    texto: 'Confira, corrija se precisar e continue. O robô digita as respostas na página e guarda para quando a mesma pergunta aparecer.',
    perguntas: perguntas.map((c) => { const s = sugerir(c, base); return { id: c.id, texto: c.rotulo, tipo: c.tipo, opcoes: c.opcoes || null, obrigatorio: !!c.obrigatorio, sugestao: s.valor, origem: s.origem }; }),
  }, pg);
  for (const c of perguntas) {
    const x = r.respostas?.[c.id];
    if (!x) continue;
    const valor = String(x.valor ?? '').trim();
    const resposta = { pergunta: c.rotulo, valor, opcoes: c.opcoes || null, em: new Date().toISOString() };
    if (chave(c)) daVez[chave(c)] = resposta; // se a candidatura recomeçar com janela, não pergunta de novo
    if (x.lembrar && chave(c)) db.respostas[chave(c)] = resposta;
    if (valor) await preencher(pg, { campo: c, valor }).catch(() => {});
  }
  salvar();
}

// ---------- uma candidatura. Sempre termina lançando Parar com o resultado. ----------
async function aplicar(vaga) {
  const memo = { respostas: {}, perguntei: new Set(), anexou: false };
  if (FONTES[vaga.fonte]?.semJanela && !db.config.mostrarChrome) {
    try { return await tentar(vaga, memo, false); }
    catch (e) { if (!(e instanceof PrecisaJanela)) throw e; }
  }
  return tentar(vaga, memo, true);
}
async function tentar(vaga, memo, comJanela) {
  const fonte = FONTES[vaga.fonte];
  const nomeSite = fonte?.nome ?? new URL(vaga.url).hostname;
  let pg;
  const abas = new Set();
  const acompanhar = (p) => { abas.add(p); atual = p; p.on('popup', (n) => { pg = n; acompanhar(n); if (!robo.pedido) esconderChrome(); }); };
  const novaAba = async () => { pg = await (await navegador(comJanela)).newPage(); acompanhar(pg); };
  await novaAba();

  let clicou = false, logins = 0, ultima = '', semResposta = 0;
  let antes = new Set();
  const jaPerguntei = memo.perguntei;

  const abrirVaga = async () => {
    passo(`Abrindo a vaga no ${nomeSite}`);
    const r = await pg.goto(vaga.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await assentar(pg);
    if (r && [404, 410].includes(r.status())) throw new Parar('problema', 'A vaga saiu do ar');
    clicou = false; ultima = ''; semResposta = 0; antes = new Set();
  };
  const entrar = async () => {
    if (++logins > 2) throw new Parar('precisa', `O ${nomeSite} continua pedindo login`);
    const conta = fonte && db.contas[vaga.fonte], recente = memo.recente ??= !!conta?.conectada && Date.now() - new Date(conta.em) < 30 * 60000;
    if (fonte) { db.contas[vaga.fonte] = { conectada: false, caiu: true, em: new Date().toISOString() }; salvar(); }
    const titulo = `Entre na sua conta do ${nomeSite}`;
    if (fonte && logins === 1 && !recente) { caiu.add(vaga.fonte); throw new Parar('fila', `O ${nomeSite} pediu login de novo`); } // segue com os outros sites, sem abrir janela
    if (!fonte && logins === 1) {
      const j = await abrirJanelaComum([pg.url()]);
      let respondido = false;
      j.fim.then(({ repassou }) => { if (!respondido && !repassou) responderPedido({ acao: 'continuar' }); });
      try { await humano({ tipo: 'login', comum: true, titulo, texto: 'Abri um Chrome comum para você entrar. Pode usar o Google. Se ainda não tem conta, crie por lá. Quando terminar, feche a janela ou clique em continuar, e o robô segue sozinho.' }); }
      finally { respondido = true; await fecharJanelaComum(); }
      await novaAba();
    } else await humano({ tipo: 'login', titulo, texto: `O ${nomeSite} não guardou o login anterior. Desta vez entre por esta janela do Chrome, com e-mail e senha (o Google não aceita esta janela), e clique em continuar sem fechá-la.` }, pg);
    if (fonte) { db.contas[vaga.fonte] = { conectada: true, em: new Date().toISOString() }; salvar(); }
    await abrirVaga();
  };

  try {
    await abrirVaga();
    for (let volta = 0; volta < 25; volta++) {
      if (!robo.ligado) throw new Parar('fila', 'Robô pausado');
      vaga.idNoSite = pg.url().match(/\/candidates\/applications\/(\d+)/)?.[1] ?? vaga.idNoSite; // para achar esta candidatura depois

      if (await ler(pg, 'captcha')) {
        await humano({ tipo: 'captcha', titulo: `Resolva a verificação do ${nomeSite}`, texto: 'O site quer confirmar que tem uma pessoa aí. Resolva na janela do Chrome e continue.' }, pg);
        await assentar(pg);
        continue;
      }
      const linhas = await ler(pg, 'texto');

      if (!clicou) {
        if (frase(linhas, JA_FOI)) throw new Parar('enviada', 'O site já mostrava sua candidatura nesta vaga');
        if (frase(linhas, ENCERRADA)) throw new Parar('problema', 'A vaga foi encerrada');
        if (await ler(pg, 'senha')) { await entrar(); continue; }
        let alvo = null, destino = null;
        if (fonte) {
          const l = pg.locator(fonte.botao).filter({ visible: true }).first();
          if (await l.count()) { alvo = await l.evaluate((e) => (e.dataset.robo ||= 'alvo')); destino = await l.evaluate((e) => e.href || null); }
        } else alvo = (await ler(pg, 'botoes')).find((b) => permitido(b, BOTAO_CANDIDATAR))?.id;
        antes = new Set(linhas);
        if (alvo) {
          passo('Clicando em candidatar');
          const de = pg.url(), abasAntes = abas.size;
          await clicar(pg, alvo); await assentar(pg, 1500);
          // O clique não levou a lugar nenhum (página ainda carregando): vai direto ao endereço do próprio botão.
          if (destino && /^https?:/.test(destino) && destino.split('#')[0] !== de.split('#')[0] && pg.url() === de && abas.size === abasAntes) await pg.goto(destino, { waitUntil: 'domcontentloaded', timeout: 45000 });
        }
        else await humano({ tipo: 'conferir', titulo: 'Não achei o botão de candidatura', texto: 'Clique você no botão de se candidatar, na janela do Chrome, e depois em continuar. O robô segue dali.' }, pg);
        clicou = true;
        await assentar(pg, 2000);
        continue;
      }

      // Depois do clique, só vale o que apareceu agora.
      const novas = linhas.filter((l) => !antes.has(l));
      const ok = frase(novas, DEU_CERTO) || frase(novas, JA_FOI);
      if (ok) throw new Parar('enviada', `O ${nomeSite} confirmou: "${ok.slice(0, 140)}"`);
      if (frase(novas, ENCERRADA)) throw new Parar('problema', 'A vaga foi encerrada');
      const naEtapa = !!fonte?.etapas?.test(pg.url());
      if (await ler(pg, 'senha') || (!naEtapa && frase(novas, PEDE_LOGIN)) || (fonte && ehLogin(pg.url(), fonte))) { await entrar(); continue; }
      if (novas.some((l) => PAGO.test(l))) throw new Parar('problema', `O ${nomeSite} pede plano pago para esta vaga`);

      const botoes = await ler(pg, 'botoes'), etapa = naEtapa ? fonte.botaoEtapa : null;
      const ajuda = naEtapa && fonte.ajuda?.find(([re]) => frase(linhas, re));
      if (ajuda) {
        await humano({ tipo: 'completar', titulo: ajuda[1], texto: ajuda[2] }, pg);
        ultima = ''; semResposta = 0; await assentar(pg, 2000); continue;
      }
      if (naEtapa && fonte.painel && frase(linhas, fonte.painel) && !botoes.some((b) => etapa.test(b.texto))) throw new Parar('enviada', `Sua candidatura já aparece no ${nomeSite}`);

      const modal = await ler(pg, 'modal');
      if (!modal && !(etapa && botoes.some((b) => etapa.test(b.texto))) && !(await ler(pg, 'campos')).length && semResposta++ < 3) { passo('Esperando a resposta do site'); await assentar(pg, 2500); continue; }

      passo('Preenchendo o formulário');
      const tela = await preencherTela(pg, vaga.categoria, memo.respostas);
      if (tela.anexou && !memo.anexou) { memo.anexou = true; registrar(vaga, 'Currículo anexado'); }
      const pendentes = tela.perguntar.filter((c) => c.obrigatorio || !jaPerguntei.has(chave(c)));
      if (pendentes.length) {
        pendentes.forEach((c) => jaPerguntei.add(chave(c)));
        await perguntar(pg, pendentes, memo.respostas);
        passo('Preenchendo o formulário');
      }
      if (tela.sigilosos.length) {
        await humano({ tipo: 'sigiloso', titulo: 'A página pede um dado que só você deve digitar', texto: `Preencha na janela do Chrome: ${tela.sigilosos.map((c) => c.rotulo || c.nome).join(', ')}. O robô não digita nem guarda senhas e documentos.` }, pg);
      }

      const botao = escolherBotao(await ler(pg, 'botoes'), tela.campos, etapa);
      const marca = botao && `${pg.url()}|${botao.texto}|${tela.campos.map((c) => c.rotulo).join(',')}|${novas.slice(0, 5).join(',')}`;
      if (botao && marca !== ultima) {
        // Site desconhecido, ou você pediu para conferir: mostra antes do envio definitivo.
        if (botao.final && (db.config.confirmarAntesDeEnviar || !fonte)) {
          await humano({ tipo: 'confirmar', titulo: 'Tudo preenchido. Posso enviar?', texto: `Confira na janela do Chrome. Ao continuar, o robô clica em "${botao.texto}".` }, pg);
        }
        ultima = marca;
        passo(botao.final ? 'Enviando' : 'Indo para a próxima etapa');
        antes = new Set(await ler(pg, 'texto'));
        await clicar(pg, botao.id);
        await assentar(pg, 2000);
        continue;
      }
      await humano({ tipo: 'conferir', titulo: 'Não tive certeza se foi enviada', texto: 'Olhe a janela do Chrome. Se faltar algo, complete e clique em continuar. Se já foi, clique em "Foi enviada".' }, pg);
      ultima = ''; semResposta = 0;
      await assentar(pg);
    }
    throw new Parar('precisa', 'A candidatura tem etapas demais para o robô');
  } finally {
    atual = null;
    for (const a of abas) await a.close().catch(() => {});
  }
}

// ---------- fila ----------
const naFila = () => Object.values(db.vagas).filter((v) => v.status === 'fila' && valeAgora(v));
export const enviadasHoje = () => Object.values(db.vagas).filter((v) => v.enviadaEm && hoje(new Date(v.enviadaEm)) === hoje()).length;
let trabalhando = false;

export async function ligar() {
  robo.ligado = true; robo.aviso = null; avisar();
  if (trabalhando) return;
  trabalhando = true; caiu.clear(); esconderChrome();
  let enviadas = 0, pendentes = 0;
  const travados = new Set(); // sites que chamaram você e ninguém veio: pula o resto deles nesta rodada
  try {
    while (robo.ligado) {
      if (enviadasHoje() >= db.config.limiteDiario) { robo.aviso = `Limite de ${db.config.limiteDiario} envios por dia atingido. Ligue de novo amanhã ou aumente o limite em Ajustes.`; break; }
      const vaga = naFila().filter((v) => !travados.has(v.fonte)).sort((a, b) => b.nota - a.nota)[0];
      if (!vaga) {
        if (naFila().length) { robo.aviso = `Parei porque preciso de você em: ${[...travados].map((t) => FONTES[t]?.nome ?? 'um site').join(', ')}. Entre na conta e ligue de novo.`; break; }
        // No modo automático ele fica de plantão; no manual, termina e conta como foi.
        if (db.config.modo === 'automatico') { passo(''); await esperar(1000); continue; }
        const sem = [...caiu].filter((id) => !contaOk({ fonte: id })).map((id) => FONTES[id].nome);
        robo.aviso = `Envio terminado: ${enviadas} ${enviadas === 1 ? 'enviada' : 'enviadas'}${pendentes ? `, ${pendentes} com pendência` : ''}.${sem.length ? ` O ${sem.join(' e o ')} pediu login de novo: conecte em Contas e o envio continua sozinho.` : ''}`;
        break;
      }
      robo.vagaAtual = vaga.id;
      mudarStatus(vaga, 'aplicando', 'O robô começou a candidatura');
      let fim;
      try { await aplicar(vaga); }
      catch (e) { fim = e instanceof Parar ? e : new Parar('precisa', /has been closed|target.*closed/i.test(e.message) ? 'A janela do Chrome foi fechada' : `O robô tropeçou: ${e.message.split('\n')[0].slice(0, 160)}`); }
      if (fim.status === 'precisa') travados.add(vaga.fonte);
      if (fim.status === 'enviada') enviadas++; else if (!['fila', 'descartada'].includes(fim.status)) pendentes++;
      if (fim.status === 'descartada') vaga.descartadaPor = 'voce';
      vaga.motivoParada = ['problema', 'precisa'].includes(fim.status) ? fim.message : null;
      mudarStatus(vaga, fim.status, fim.message);
      robo.vagaAtual = null;
      const ate = Date.now() + db.config.intervaloSegundos * 1000;
      while (robo.ligado && Date.now() < ate && naFila().length) { passo(`Próxima vaga em ${Math.ceil((ate - Date.now()) / 5000) * 5} s`); await esperar(1000); }
    }
  } finally {
    trabalhando = false; robo.ligado = false; robo.vagaAtual = null; robo.passo = ''; avisar();
    if (!robo.chromeVisivel) await fecharNavegador(); // terminou: não deixa Chrome nenhum aberto por trás
  }
}
export function desligar() { robo.ligado = false; caiu.clear(); responderPedido({ acao: 'pausou' }); avisar(); }

// ---------- uso manual ----------
export const enviando = () => trabalhando;
export async function abrirNoRobo(url) {
  const ctx = await navegador(true);
  const pg = ctx.pages().find((p) => p.url() === 'about:blank') || await ctx.newPage();
  await pg.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await mostrarChrome(pg);
}
// Botão "Preencher a página aberta": você navega, ele digita o que sabe. Não envia nada.
export async function preencherPaginaAberta(categoria = 'geral') {
  if (!contexto) throw new Error('Abra primeiro um site na janela do robô.');
  const pgs = contexto.pages().filter((p) => /^https?:/.test(p.url()));
  let pg = pgs.at(-1);
  for (const p of pgs) if (await p.evaluate(() => document.visibilityState === 'visible').catch(() => false)) pg = p;
  if (!pg) throw new Error('Nenhuma página aberta na janela do robô.');
  const t = await preencherTela(pg, categoria);
  return { feitos: t.feitos, faltam: [...t.perguntar, ...t.sigilosos].map((c) => c.rotulo || c.nome).filter(Boolean) };
}
