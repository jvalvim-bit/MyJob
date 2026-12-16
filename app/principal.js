// O programa: janela própria, ícone perto do relógio e nenhum endereço de internet ou porta aberta.
import { app, BrowserWindow, Menu, Tray, dialog, net, nativeImage, powerSaveBlocker, protocol, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { estatico } from './estaticos.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICONE = path.join(RAIZ, 'app', 'icone.ico');
const NOME = 'Painel de Vagas', ID = 'PainelDeVagas';
const TESTE = !!process.env.ROBO_APP; // nos testes: pasta própria, sem atalho e sem mexer no Windows
const PASTA = process.env.ROBO_APP || path.join(os.homedir(), '.robo-de-vagas', 'app');
const ESCONDIDO = process.argv.includes('--escondido');

fs.mkdirSync(PASTA, { recursive: true });
app.setName(NOME); app.setPath('userData', PASTA); app.setAppUserModelId(ID);
protocol.registerSchemesAsPrivileged([{ scheme: 'painel', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

// Sem janela preta, os erros vão para um arquivo.
const REGISTRO = path.join(PASTA, 'registro.txt');
const anotar = (...x) => { try { if (fs.existsSync(REGISTRO) && fs.statSync(REGISTRO).size > 500000) fs.renameSync(REGISTRO, REGISTRO + '.antigo'); fs.appendFileSync(REGISTRO, `${new Date().toISOString()} ${x.map((e) => e?.stack || String(e)).join(' ')}\n`); } catch { /* sem registro, segue */ } };
console.error = anotar;
process.on('uncaughtException', anotar); process.on('unhandledRejection', anotar);

let janela = null, bandeja = null, rotas = null, saindo = false;

// ---------- janela ----------
const ARQ_JANELA = path.join(PASTA, 'janela.json');
function medidas() { try { const m = JSON.parse(fs.readFileSync(ARQ_JANELA, 'utf8')); if (m.width > 600 && m.height > 400) return m; } catch { /* primeira vez */ } return { width: 1320, height: 860, cheia: false }; }
function criarJanela() {
  const { cheia, ...m } = medidas();
  janela = new BrowserWindow({
    ...m, minWidth: 1000, minHeight: 600, show: false, title: NOME, icon: ICONE, backgroundColor: '#dcefea',
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#1d3b34', height: 38 },
    webPreferences: { preload: path.join(RAIZ, 'app', 'ponte.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  janela.setAppDetails({ appId: ID, appIconPath: ICONE, appIconIndex: 0, relaunchCommand: `"${process.execPath}" "${RAIZ}"`, relaunchDisplayName: NOME });
  janela.once('ready-to-show', () => { if (cheia) janela.maximize(); if (!ESCONDIDO) janela.show(); });
  const guardar = () => { try { fs.writeFileSync(ARQ_JANELA, JSON.stringify({ ...janela.getNormalBounds(), cheia: janela.isMaximized() })); } catch { /* sem importância */ } };
  janela.on('close', (ev) => {
    guardar();
    if (saindo || !rotas?.db.config.ficarNaBandeja) return;
    ev.preventDefault(); janela.hide();
    if (!rotas.db.avisouBandeja) { rotas.db.avisouBandeja = true; avisarWindows('Continuo trabalhando aqui', 'O painel ficou perto do relógio. Clique no cachorro para abrir. Para fechar de vez, clique nele com o botão direito.'); }
  });
  janela.on('closed', () => { janela = null; if (!saindo) app.quit(); });
  // A janela só mostra o próprio programa. Link de fora abre no seu navegador.
  janela.webContents.on('will-navigate', (ev, url) => { if (!url.startsWith('painel://app/')) { ev.preventDefault(); abrirFora(url); } });
  janela.webContents.setWindowOpenHandler(({ url }) => { abrirFora(url); return { action: 'deny' }; });
  janela.webContents.session.setPermissionRequestHandler((_, tipo, ok) => ok(tipo === 'clipboard-sanitized-write'));
  janela.loadURL('painel://app/');
}
const abrirFora = (url) => { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url).catch(anotar); };
function abrir(pagina) { if (!janela) return; if (janela.isMinimized()) janela.restore(); janela.show(); janela.focus(); if (pagina) janela.webContents.send('ir', pagina); }

// ---------- perto do relógio ----------
function criarBandeja() {
  if (TESTE) return; // nos testes não aparece um segundo cachorro perto do relógio
  bandeja = new Tray(nativeImage.createFromPath(ICONE));
  bandeja.on('click', () => abrir()); bandeja.on('balloon-click', () => abrir('candidaturas'));
  arrumarBandeja();
}
let dica = '';
function arrumarBandeja() {
  if (!bandeja || !rotas) return;
  const { robo, busca } = rotas, t = robo.pedido ? 'Precisa de você' : robo.ligado ? 'Enviando currículos' : busca.rodando ? 'Buscando vagas' : 'Parado';
  const marca = [t, robo.ligado, busca.rodando].join(); if (marca === dica) return; dica = marca;
  bandeja.setToolTip(`${NOME}: ${t.toLowerCase()}`);
  const chama = (url, corpo) => () => rotas.atender({ metodo: 'POST', url, corpo: Buffer.from(JSON.stringify(corpo)) }).then((r) => { if (r.codigo >= 400) avisarWindows(NOME, JSON.parse(r.corpo).erro); });
  bandeja.setContextMenu(Menu.buildFromTemplate([
    { label: t, enabled: false }, { type: 'separator' }, { label: 'Abrir o painel', click: () => abrir() },
    robo.ligado ? { label: 'Pausar envio', click: chama('/api/robo', { ligar: false }) } : { label: 'Continuar enviando a fila', click: chama('/api/iniciar', { ids: [] }) },
    { label: busca.rodando ? 'Buscando…' : 'Buscar vagas agora', enabled: !busca.rodando, click: chama('/api/buscar', {}) },
    { type: 'separator' }, { label: 'Sair do programa', click: () => app.quit() },
  ]));
}
function avisarWindows(titulo, texto) { try { bandeja?.displayBalloon({ icon: nativeImage.createFromPath(path.join(RAIZ, 'app', 'icone.png')), title: titulo.slice(0, 60), content: texto.slice(0, 250), noSound: false }); } catch (e) { anotar(e); } }

// ---------- o que mudou ----------
let visto = { pedido: null, ligado: false, status: new Map() }, relogio = null, acordado = null;
function mudou() {
  relogio ??= setTimeout(() => {
    relogio = null;
    janela?.webContents.send('mudou'); arrumarBandeja();
    const { robo, db } = rotas, naFrente = janela?.isVisible() && janela.isFocused();
    if (robo.pedido && robo.pedido.id !== visto.pedido) { janela?.flashFrame(true); if (!naFrente) avisarWindows(robo.pedido.titulo, 'O robô está esperando você. Clique aqui para responder.'); }
    if (visto.ligado && !robo.ligado && robo.aviso && !naFrente) avisarWindows('Envio parado', robo.aviso);
    for (const v of Object.values(db.vagas)) { if (v.status === 'enviada' && visto.status.get(v.id) === 'aplicando' && !naFrente) avisarWindows('Currículo enviado', `${v.titulo}, ${v.empresa}`); visto.status.set(v.id, v.status); }
    visto.pedido = robo.pedido?.id ?? null; visto.ligado = robo.ligado;
    // Enquanto envia ou busca, o computador não dorme sozinho. A tela pode apagar normalmente.
    const ativo = robo.ligado || rotas.busca.rodando;
    if (ativo && acordado === null) acordado = powerSaveBlocker.start('prevent-app-suspension');
    else if (!ativo && acordado !== null) { powerSaveBlocker.stop(acordado); acordado = null; }
  }, 150);
}

// ---------- Windows ----------
const atalhoEm = (pasta) => path.join(pasta, `${NOME}.lnk`);
const dadosAtalho = { target: process.execPath, args: `"${RAIZ}"`, cwd: RAIZ, icon: ICONE, iconIndex: 0, description: 'Busca vagas e envia seu currículo', appUserModelId: ID };
const inicio = { path: process.execPath, args: [RAIZ, '--escondido'] };
let situacao = null;
const verSituacao = () => situacao ??= { atalho: fs.existsSync(atalhoEm(app.getPath('desktop'))), inicio: !TESTE && app.getLoginItemSettings(inicio).openAtLogin };
// O atalho na pasta do programa abre sem janela preta. Se você mudar a pasta de lugar, ele se conserta na próxima abertura.
function atalhoDaPasta() {
  if (TESTE || process.platform !== 'win32') return;
  const arq = atalhoEm(RAIZ); let certo = false;
  try { const l = shell.readShortcutLink(arq); certo = l.target === dadosAtalho.target && l.args === dadosAtalho.args; } catch { /* ainda não existe */ }
  if (!certo) shell.writeShortcutLink(arq, 'create', dadosAtalho);
}
const ACOES = {
  sair: () => { setTimeout(() => app.quit(), 100); return {}; },
  reiniciar: () => { app.relaunch({ args: [RAIZ] }); setTimeout(() => app.quit(), 200); return {}; },
  atalho: () => { if (!shell.writeShortcutLink(atalhoEm(app.getPath('desktop')), 'create', dadosAtalho)) throw new Error('O Windows não deixou criar o atalho.'); situacao = null; return {}; },
  inicio: ({ ligar }) => { app.setLoginItemSettings({ ...inicio, openAtLogin: !!ligar, name: NOME }); situacao = null; return {}; },
  pasta: () => { shell.openPath(RAIZ); return {}; },
};

// ---------- começar ----------
// A versão 1 era um site local. Aberta junto, as duas gravariam no mesmo arquivo.
async function semVersaoAntiga() {
  if (TESTE) return true;
  for (;;) {
    const r = await net.fetch('http://127.0.0.1:4747/api/estado', { signal: AbortSignal.timeout(900) }).catch(() => null);
    if (!r?.ok) return true;
    const { response } = await dialog.showMessageBox(janela, { type: 'info', title: NOME, message: 'A versão antiga ainda está aberta', detail: 'Feche a janela preta "Robo de vagas" e clique em continuar. Daqui para a frente ela não é mais usada.', buttons: ['Já fechei, continuar', 'Sair'], defaultId: 0, cancelId: 1 });
    if (response === 1) return false;
  }
}
let pronto;
if (!app.requestSingleInstanceLock()) app.exit(0);
else {
  app.on('second-instance', () => abrir());
  Menu.setApplicationMenu(null);
  app.whenReady().then(async () => {
    let ok; pronto = new Promise((r) => { ok = r; });
    protocol.handle('painel', async (req) => {
      const u = new URL(req.url);
      if (u.host !== 'app') return new Response(null, { status: 404 });
      const pagina = req.method === 'GET' && estatico(RAIZ, u.pathname);
      if (pagina) return pagina;
      await pronto;
      const corpo = req.method === 'GET' ? null : Buffer.from(await req.arrayBuffer());
      const r = await rotas.atender({ metodo: req.method, url: u.pathname + u.search, corpo, nome: decodeURIComponent(req.headers.get('x-nome') || '') });
      return new Response(r.codigo === 204 ? null : r.corpo, { status: r.codigo, headers: { 'content-type': r.tipo, 'cache-control': 'no-store' } });
    });
    criarJanela();
    if (!await semVersaoAntiga()) { saindo = true; return app.exit(0); }
    rotas = await import('../src/rotas.js');
    Object.assign(rotas.sistema, {
      abrirFora,
      abrirArquivo: async (f) => { const erro = await shell.openPath(f); if (erro) throw new Error('O Windows não conseguiu abrir o arquivo.'); },
      salvarComo: async (f) => {
        const { canceled, filePath } = await dialog.showSaveDialog(janela, { title: 'Salvar currículo', defaultPath: path.join(app.getPath('downloads'), path.basename(f)), filters: [{ name: 'Currículo', extensions: [path.extname(f).slice(1)] }] });
        if (canceled || !filePath) return null;
        fs.copyFileSync(f, filePath); return filePath;
      },
      executar: async (acao, x) => { if (!Object.hasOwn(ACOES, acao)) throw new Error('Ação desconhecida'); return ACOES[acao](x); },
      situacao: verSituacao,
    });
    rotas.avisos.on('mudou', mudou);
    rotas.avisos.on('etapas', (l) => { if (janela?.isVisible() && janela.isFocused()) return; avisarWindows(l.length === 1 ? 'Uma candidatura mudou de etapa' : `${l.length} candidaturas mudaram de etapa`, l.slice(0, 4).map(({ vaga, texto }) => `${vaga.titulo.slice(0, 38)}: ${texto}`).join('\n')); });
    for (const v of Object.values(rotas.db.vagas)) visto.status.set(v.id, v.status);
    ok(); criarBandeja(); atalhoDaPasta();
  }).catch((e) => { anotar(e); dialog.showErrorBox(NOME, `O programa não conseguiu abrir.\n\n${e.message}`); app.exit(1); });

  app.on('window-all-closed', () => app.quit());
  let fechou = false;
  app.on('before-quit', (ev) => {
    saindo = true;
    if (fechou || !rotas) return;
    ev.preventDefault();
    janela?.hide();
    // Espera o Chrome do robô fechar direito, para não perder os logins.
    Promise.race([rotas.encerrar(), new Promise((r) => setTimeout(r, 12000))]).catch(anotar).finally(() => { fechou = true; bandeja?.destroy(); bandeja = null; app.quit(); });
  });
}
