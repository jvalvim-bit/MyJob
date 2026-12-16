// Página "Currículos": montar o seu, conferir como está e mandar o arquivo que você já tem.
import { $, h, icone, api, recado, tentar, plural, quando, MODELOS, ossos, campo, caixa, opcoes } from '/base.js';

// Tudo aqui fica na memória da página: trocar de aba, ir para outra página ou redesenhar não apaga o que foi digitado.
const ABAS = [['montar', 'Montar'], ['analisar', 'Analisar'], ['enviar', 'Enviar o meu']];
const ESTILOS = { classico: ['Clássico', 'Letra simples, títulos em preto.'], verde: ['Verde', 'Letra simples, títulos em verde escuro.'], serifa: ['Tradicional', 'Letra com serifa, como a de um livro.'] };
const VAZIO = { experiencias: () => ({ cargo: '', empresa: '', periodo: '', itens: [] }), formacao: () => ({ titulo: '', local: '', periodo: '', superior: false }), habilidades: () => ({ texto: '' }) };
const CABEM = { experiencias: 20, formacao: 12, habilidades: 30 };
const LIMITE = 10 * 1024 * 1024;
const LADO_A_LADO = 'grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr))';

const tela = { aba: 'montar', modelo: null, enviando: null, apagando: false };
const analise = { de: 'programa', modelo: null, prontas: {}, vez: 0, marca: '' };
let fora = {};      // E, atualizar e redesenhar, como vieram da página
let ed = null;      // o que está no editor: { dados, salvo, estilos, tirado, trazido }
let corpo = null;   // onde a aba aberta é desenhada
let pecas = {};     // partes do editor que são redesenhadas uma a uma

const poe = (no, ...filhos) => { no.replaceChildren(...filhos.flat(9).filter((f) => f !== null && f !== undefined && f !== false)); return no; };
const mudou = () => !!ed && JSON.stringify(ed.dados) !== ed.salvo;
const botao = (rotulo, ao, classe = 'bt') => h('button', { type: 'button', class: classe, onclick: ao }, rotulo);
/** Botão de coisa demorada: gira enquanto trabalha. */
const demora = (rotulo, f, classe = 'bt') => botao(rotulo, tentar(async (ev) => { const b = ev.currentTarget; b.classList.add('gira'); try { await f(); } finally { b.classList.remove('gira'); } }), classe);
const soLeitor = (t) => h('span', { style: 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap' }, t);
const escolherTipo = (atual, ao, rotulo) => h('select', { class: 'pilula', 'aria-label': rotulo, onchange: (ev) => ao(ev.target.value) }, fora.E.curriculos.map((c) => h('option', { value: c, selected: c === atual }, MODELOS[c] ?? c)));

// ---------- a folha A4 ----------
function papel() {
  const c = h('div', { class: 'a4' });
  new ResizeObserver(([e], o) => { if (!c.isConnected) return o.disconnect(); c.style.setProperty('--s', e.contentRect.width / 794); }).observe(c);
  return c;
}
/** A folha nova só aparece depois de pronta, por cima da antiga: assim não pisca a cada letra. */
function mostrarFolha(c, html) {
  const nova = h('iframe', { sandbox: '', title: 'Prévia do currículo', style: 'visibility:hidden', srcdoc: html });
  nova.addEventListener('load', () => { for (const f of [...c.querySelectorAll('iframe')]) { if (f === nova) break; f.remove(); } nova.style.visibility = ''; c.classList.remove('lendo'); });
  c.append(nova);
}
const previa = { vez: 0, relogio: null, caixa: null, html: '', avisou: false };
function pedirPrevia(espera = 350) {
  const vez = ++previa.vez, c = previa.caixa; // resposta de pedido antigo é ignorada
  clearTimeout(previa.relogio);
  if (!c) return;
  c.classList.add('lendo');
  previa.relogio = setTimeout(async () => {
    try {
      const { html } = await api('curriculo/previa', { modelo: tela.modelo, dados: ed.dados });
      if (vez !== previa.vez) return;
      previa.avisou = false;
      if (html === previa.html && c.querySelector('iframe')) return c.classList.remove('lendo');
      previa.html = html; mostrarFolha(c, html);
    } catch (e) {
      if (vez !== previa.vez) return;
      c.classList.remove('lendo');
      if (!previa.avisou) recado('Não consegui atualizar a prévia. O que você digitou continua aqui.');
      previa.avisou = true; console.warn(e.message);
    }
  }, espera);
}
const abrirPdf = (pedido) => api('curriculo/abrir', pedido);
const salvarCopia = async (pedido, diz = recado) => { const { em } = await api('curriculo/salvar', pedido); if (em) diz(`Cópia salva em ${em}`); };

/** Janela com o currículo de um tipo de vaga, do jeito que está salvo. */
export async function verCurriculo(categoria, E) {
  const c = E.curriculos.includes(categoria) ? categoria : 'geral', d = $('#papel'), folha = papel();
  const fala = h('p', { role: 'status', class: 'explica', style: 'margin:0 0 12px' });
  const diz = (t) => { fala.textContent = t; fala.hidden = !t; };
  diz(E.config.curriculoEnvio === 'meu' && E.meuCurriculo ? `Hoje o robô anexa o seu arquivo, ${E.meuCurriculo.nome}. Este aqui é o do programa.` : '');
  // A faixa de recados fica atrás desta janela, então os avisos aparecem aqui dentro.
  const faz = (rotulo, f) => demora(rotulo, () => f().catch((e) => diz(e.message)));
  poe(d, h('div', { class: 'barrinha' }, h('h2', {}, `Currículo: ${MODELOS[c] ?? c}`), h('div', { class: 'botoes' },
    faz('Abrir PDF', () => abrirPdf({ modelo: c })), faz('Salvar cópia', () => salvarCopia({ modelo: c }, diz)), botao('Fechar', () => d.close()))), fala, folha);
  d.onclick = (ev) => { if (ev.target === d) d.close(); };
  d.onclose = () => { if (!d.open) d.replaceChildren(); };
  if (!d.open) d.showModal();
  d.scrollTop = 0; folha.classList.add('lendo');
  try { const { html } = await api('curriculo/previa', { modelo: c }); if (folha.isConnected) mostrarFolha(folha, html); }
  catch { folha.classList.remove('lendo'); diz('Não consegui montar a prévia. Feche e tente de novo.'); }
}

// ---------- editor ----------
async function carregar() {
  const { estilos, perfil, meu, ...dados } = await api('curriculo');
  if (mudou()) return; // digitou enquanto carregava: vale o que está na tela
  ed = { dados, salvo: JSON.stringify(dados), estilos, tirado: null, trazido: null };
}
function mexeu(espera) { barraSalvar(); pedirPrevia(espera); }
function desenhar(parte) { const nova = PARTES[parte](); pecas[parte]?.replaceWith(nova); return (pecas[parte] = nova); }
const focar = (no) => no?.focus();

function linha(nome, rot, obj, chave, { max, dica, exemplo }) {
  const c = campo(nome, rot, obj[chave], dica), i = c.querySelector('input');
  i.maxLength = max; i.autocomplete = 'off'; if (exemplo) i.placeholder = exemplo;
  i.addEventListener('input', () => { obj[chave] = i.value; mexeu(); });
  return c;
}
function texto(nome, rot, valor, ao, { max, dica, exemplo } = {}) {
  const nota = h('small', {}, dica), a = h('textarea', { id: 'c-' + nome, name: nome, maxlength: max, placeholder: exemplo, style: 'field-sizing:content;max-height:360px', value: valor });
  a.addEventListener('input', () => { const aviso = ao(a.value); nota.textContent = aviso || dica; mexeu(); });
  return h('label', { class: 'campo largo' }, h('span', {}, rot), a, nota);
}

const PARTES = {
  trazer() {
    const { E } = fora, x = ed.trazido;
    if (x) return h('div', { class: 'aviso chama', role: 'status' }, h('p', {}, h('b', {}, 'Trouxe do seu arquivo: '), `${x.texto}. Confira cada campo, porque a leitura automática erra. Nada foi salvo ainda.`),
      botao('Voltar como estava', () => { ed.dados = JSON.parse(x.antes); ed.trazido = null; ed.tirado = null; desenharEditor(); mexeu(0); }));
    if (!E.meuCurriculo) return h('div', { hidden: true });
    return h('div', { class: 'aviso' }, h('p', {}, `Quer começar pelo seu arquivo, ${E.meuCurriculo.nome}? O programa copia os dados para cá e você confere antes de salvar.`), demora('Trazer para o editor', trazer));
  },
  textos() {
    const m = (ed.dados.modelos[tela.modelo] ??= { objetivo: '', resumo: '' });
    return h('section', { class: 'cartao' }, h('h2', {}, 'Objetivo e resumo'), h('p', { class: 'explica' }, 'Cada tipo de vaga pode ter um texto próprio. Escolha o tipo, escreva, e o resto do currículo é o mesmo.'),
      h('div', { class: 'pilulas', role: 'group', 'aria-label': 'Tipo de vaga', style: 'margin-bottom:0' }, fora.E.curriculos.map((c) => h('button', { type: 'button', class: 'pilula', 'data-tipo': c, 'aria-pressed': String(c === tela.modelo), onclick: () => { trocarModelo(c); focar(pecas.textos.querySelector(`[data-tipo="${c}"]`)); } }, MODELOS[c] ?? c))),
      h('div', { class: 'grade' },
        h('div', { class: 'largo' }, linha('objetivo', `Objetivo para ${MODELOS[tela.modelo] ?? tela.modelo}`, m, 'objetivo', { max: 160, exemplo: 'Ex.: Atendimento ao público' })),
        texto('resumo', 'Resumo', m.resumo, (v) => { m.resumo = v; }, { max: 1200, exemplo: 'Em três ou quatro linhas, diga o que você já fez e o que faz bem.', dica: tela.modelo === 'geral' ? 'Vale para todos os tipos que estão sem resumo próprio.' : 'Se ficar em branco, entra o resumo de Geral.' })));
  },
  experiencias() {
    const d = ed.dados;
    return h('section', { class: 'cartao' }, h('h2', {}, 'Experiências'), h('p', { class: 'explica' }, 'Vale emprego com ou sem carteira, estágio e trabalho voluntário. Cada tipo de vaga mostra as que mais combinam com ela, então nem sempre aparecem todas.'),
      h('div', { style: 'margin-top:14px' }, ordemDaLista()),
      d.experiencias.map((e, i) => h('div', { class: 'item', role: 'group', 'aria-label': `Experiência ${i + 1}`, 'data-i': i }, h('div', { class: 'grade', style: LADO_A_LADO },
        linha(`exp-${i}-cargo`, 'Cargo', e, 'cargo', { max: 120, exemplo: 'Ex.: Atendente' }), linha(`exp-${i}-empresa`, 'Empresa ou lugar', e, 'empresa', { max: 120 }), linha(`exp-${i}-periodo`, 'Período', e, 'periodo', { max: 60, exemplo: 'Ex.: 03/2021 a 08/2023' }),
        texto(`exp-${i}-itens`, 'O que você fazia', e.itens.join('\n'), (v) => { e.itens = v.split('\n'); return frases(e.itens); }, { max: 4200, dica: frases(e.itens) || 'Uma frase por linha. O currículo costuma mostrar até três.', exemplo: 'Atendimento no balcão e pelo WhatsApp.' })), pe('experiencias', i))),
      voltar('experiencias'), mais('experiencias', 'Adicionar experiência'));
  },
  formacao() {
    const some = fora.E.config.mostrarSuperior === false;
    return h('section', { class: 'cartao' }, h('h2', {}, 'Formação e cursos'), h('p', { class: 'explica' }, 'Escreva sempre o ensino médio: quase toda vaga pede. Cursos livres também entram aqui.'),
      ed.dados.formacao.map((f, i) => h('div', { class: 'item', role: 'group', 'aria-label': `Formação ${i + 1}`, 'data-i': i }, h('div', { class: 'grade', style: LADO_A_LADO },
        linha(`for-${i}-titulo`, 'Curso ou escolaridade', f, 'titulo', { max: 160, exemplo: 'Ex.: Ensino médio completo' }), linha(`for-${i}-local`, 'Escola', f, 'local', { max: 120 }), linha(`for-${i}-periodo`, 'Ano ou período', f, 'periodo', { max: 60, exemplo: 'Ex.: 2019' }),
        chave(`for-${i}-superior`, 'É curso superior', f, 'superior', some && 'Não aparece no currículo, como você escolheu em Ajustes.')), pe('formacao', i))),
      voltar('formacao'), mais('formacao', 'Adicionar formação ou curso'));
  },
  habilidades() {
    const l = ed.dados.habilidades;
    return h('section', { class: 'cartao' }, h('h2', {}, 'Habilidades e idiomas'), h('p', { class: 'explica' }, 'Uma em cada linha, com as mais importantes primeiro. Inclua só o que for verdade.'),
      h('div', { style: 'margin-top:14px' }, l.map((x, i) => h('div', { class: 'linha-hab', 'data-i': i },
        h('input', { type: 'text', name: `hab-${i}`, id: `c-hab-${i}`, 'aria-label': `Habilidade ${i + 1}`, maxlength: 300, autocomplete: 'off', value: x.texto, placeholder: 'Ex.: Pacote Office', oninput: (ev) => { x.texto = ev.target.value; mexeu(); }, onkeydown: (ev) => { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); somar('habilidades', i + 1); } } }),
        h('button', { type: 'button', class: 'x', 'aria-label': `Tirar habilidade ${i + 1}`, onclick: () => tirar('habilidades', i) }, icone('x'))))),
      voltar('habilidades'), mais('habilidades', 'Adicionar habilidade'));
  },
  estilo() {
    return h('section', { class: 'cartao' }, h('h2', {}, 'Aparência'), opcoes(ed.estilos.map((id) => [id, ...(ESTILOS[id] ?? [id, ''])]), ed.dados.estilo, (id) => { ed.dados.estilo = id; focar(desenhar('estilo').querySelector('#op-' + id)); mexeu(0); }));
  },
};
const chave = (nome, rot, obj, qual, dica, ao) => { const c = caixa(nome, rot, obj[qual], dica); c.querySelector('input').addEventListener('change', (ev) => { obj[qual] = ev.target.checked; ao?.(); mexeu(0); }); return c; };
const ordemDaLista = () => chave('ordem', 'Seguir a ordem desta lista', ed.dados, 'ordemDaLista', 'Desligado, cada tipo de vaga mostra primeiro o que mais combina com ela.');
/** Diz antes de salvar o que não vai caber, para nada sumir sem aviso. */
function frases(itens) {
  const cheias = itens.filter((i) => i.trim());
  return cheias.length > 10 ? `Cabem 10 frases. As ${cheias.length - 10} últimas não serão salvas.` : cheias.some((i) => i.trim().length > 400) ? 'Uma das frases passou de 400 letras e vai ser cortada.' : '';
}
const nomeDe = (x) => (x.cargo || x.empresa || x.titulo || x.texto || '').trim();
const temTexto = (x) => Object.entries(x).some(([k, v]) => k !== 'id' && (Array.isArray(v) ? v.some((i) => i.trim()) : typeof v === 'string' && v.trim()));
function pe(parte, i) {
  const l = ed.dados[parte], um = parte === 'formacao' ? 'formação' : 'experiência', b = (d, nome, rot, fim) => h('button', { type: 'button', class: `bt seta ${nome}`, 'aria-label': `${rot} ${um} ${i + 1}`, title: rot, disabled: fim, onclick: () => mover(parte, i, d) }, h('span', { style: 'width:18px' }, icone(nome)));
  return h('div', { class: 'pe' }, b(-1, 'sobe', 'Subir', i === 0), b(1, 'desce', 'Descer', i === l.length - 1), botao('Tirar', () => tirar(parte, i)));
}
function mover(parte, i, d) {
  const l = ed.dados[parte], para = i + d;
  [l[i], l[para]] = [l[para], l[i]];
  if (parte === 'experiencias' && !ed.dados.ordemDaLista) { ed.dados.ordemDaLista = true; recado('Agora o currículo segue a ordem desta lista.'); }
  const item = desenhar(parte).querySelector(`[data-i="${para}"]`);
  focar(item.querySelector(`${d < 0 ? '.sobe' : '.desce'}:not(:disabled)`) ?? item.querySelector('.seta:not(:disabled)'));
  mexeu(0);
}
function somar(parte, onde = ed.dados[parte].length) {
  if (ed.dados[parte].length >= CABEM[parte]) return recado(`Cabem até ${CABEM[parte]} itens aqui.`);
  ed.dados[parte].splice(onde, 0, VAZIO[parte]());
  focar(desenhar(parte).querySelector(`[data-i="${onde}"] input`)); mexeu();
}
function tirar(parte, i) {
  const [x] = ed.dados[parte].splice(i, 1);
  ed.tirado = temTexto(x) ? { parte, i, x } : null;
  const no = desenhar(parte);
  focar(no.querySelector('[data-volta]') ?? no.querySelector('[data-mais]')); mexeu(0);
}
function voltar(parte) {
  const t = ed.tirado; if (t?.parte !== parte) return null;
  return h('div', { class: 'aviso', style: 'margin:12px 0 0' }, h('p', { role: 'status' }, nomeDe(t.x) ? `Saiu da lista: ${nomeDe(t.x)}` : 'Saiu da lista.'),
    h('button', { type: 'button', class: 'bt', 'data-volta': true, onclick: () => { ed.dados[parte].splice(t.i, 0, t.x); ed.tirado = null; focar(desenhar(parte).querySelector(`[data-i="${t.i}"] input`)); mexeu(0); } }, 'Trazer de volta'));
}
const mais = (parte, rotulo) => h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'bt', 'data-mais': true, onclick: () => somar(parte) }, rotulo));

function trocarModelo(c) {
  tela.modelo = c; desenhar('textos');
  const s = pecas.folha?.querySelector('select'); if (s) s.value = c;
  pedirPrevia(0);
}
async function trazer() {
  const p = await api('curriculo/ler', {}), d = ed.dados, achou = [];
  const antes = JSON.stringify(d);
  const troca = (parte, um, varios) => { const l = (p[parte] || []).slice(0, CABEM[parte]); if (l.length) { d[parte] = l.map((x) => ({ ...VAZIO[parte](), ...x })); achou.push(plural(l.length, um, varios)); } };
  troca('experiencias', 'experiência', 'experiências'); troca('formacao', 'formação ou curso', 'formações e cursos'); troca('habilidades', 'habilidade', 'habilidades');
  if (p.objetivo || p.resumo) {
    const g = (d.modelos.geral ??= { objetivo: '', resumo: '' });
    if (p.objetivo) g.objetivo = p.objetivo; if (p.resumo) g.resumo = p.resumo.slice(0, 1200);
    tela.modelo = 'geral'; achou.push('objetivo e resumo, que ficaram no tipo Geral');
  }
  if (!achou.length) throw new Error('Não consegui separar as partes deste arquivo. Você pode abrir e copiar os textos para cá.');
  ed.trazido = { antes, texto: achou.join(', ') }; ed.tirado = null;
  abrirAba('montar'); pecas.trazer?.scrollIntoView({ block: 'center' });
}

// ---------- salvar ----------
let desistindo = false;
function barraSalvar() {
  const b = pecas.salvar; if (!b) return;
  const sim = mudou();
  if (!sim) { desistindo = false; if (pecas.naoSalvo) pecas.naoSalvo.hidden = true; }
  const jeito = sim ? (desistindo ? 'desistindo' : 'mudou') : '';
  if (b.dataset.jeito === jeito) return; // não mexe na barra a cada letra
  b.dataset.jeito = jeito; b.hidden = !sim;
  poe(b, desistindo
    ? [h('span', {}, 'Apagar o que você mudou e voltar ao que está salvo?'), h('div', { class: 'botoes' }, botao('Continuar editando', () => { desistindo = false; barraSalvar(); focar(b.querySelector('.forte')); }), botao('Sim, desfazer', desfazer))]
    : [h('span', {}, 'Você mudou o currículo e ainda não salvou.'), h('div', { class: 'botoes' }, botao('Desfazer', () => { desistindo = true; barraSalvar(); focar(b.querySelector('button')); }), demora('Salvar', salvar, 'bt forte'))]);
}
function desfazer() {
  ed.dados = JSON.parse(ed.salvo); ed.tirado = null; ed.trazido = null; desistindo = false;
  desenharEditor(); mexeu(0); recado('Voltou ao que estava salvo.');
}
/** Sem o nome principal o item não entra no currículo: avisa em vez de sumir com ele. */
function conferir() {
  const d = ed.dados, e = d.experiencias.findIndex((x) => temTexto(x) && !x.cargo.trim() && !x.empresa.trim()), f = d.formacao.findIndex((x) => temTexto(x) && !x.titulo.trim());
  const [i, parte, msg] = e >= 0 ? [e, 'experiencias', `Escreva o cargo ou o lugar na experiência ${e + 1}.`] : f >= 0 ? [f, 'formacao', `Escreva o curso ou a escolaridade na formação ${f + 1}.`] : [];
  if (!msg) return;
  if (tela.aba === 'montar') focar(pecas[parte]?.querySelector(`[data-i="${i}"] input`));
  throw new Error(msg);
}
async function salvar() {
  conferir();
  const enviado = JSON.stringify(ed.dados);
  await api('curriculo', ed.dados);
  analise.prontas = analise.prontas.meu ? { meu: analise.prontas.meu } : {};
  recado('Currículo salvo.');
  ed.salvo = enviado;
  if (mudou()) return barraSalvar(); // continuou digitando enquanto salvava
  try { await carregar(); } catch { /* já está salvo: segue com o que está na tela */ }
  if (mudou()) return barraSalvar();
  if (tela.aba === 'montar') { desenharEditor(); pecas.editor.focus({ preventScroll: true }); }
  mexeu(0);
}

// ---------- aba Montar ----------
const estreita = matchMedia('(max-width: 1120px)');
estreita.addEventListener('change', () => { if (pecas.irPrevia) pecas.irPrevia.hidden = !estreita.matches; });
function desenharEditor() {
  if (tela.aba !== 'montar' || !pecas.editor) return;
  const { editor, folha, irPrevia, naoSalvo } = pecas;
  pecas = { editor, folha, irPrevia, naoSalvo };
  pecas.salvar = h('div', { class: 'salvar', hidden: true });
  poe(editor, desenhar('trazer'), irPrevia, desenhar('textos'), desenhar('experiencias'), desenhar('formacao'), desenhar('habilidades'), desenhar('estilo'), pecas.salvar);
  barraSalvar();
}
function abaMontar() {
  const naoSalvo = h('div', { class: 'aviso chama', style: 'margin:12px 0 0', hidden: true, role: 'status' });
  // O PDF sai do que está salvo. Se há mudança, pergunta antes.
  const comSalvo = (rotulo, verbo, f) => demora(rotulo, async () => {
    naoSalvo.hidden = true;
    if (!mudou()) return f();
    poe(naoSalvo, h('p', { style: 'flex-basis:100%' }, 'O PDF sai do que está salvo, e você tem mudanças que ainda não salvou.'), h('div', { class: 'botoes' },
      demora(`Salvar e ${verbo}`, async () => { await salvar(); naoSalvo.hidden = true; await f(); }, 'bt forte'), demora('Usar o que está salvo', async () => { await f(); naoSalvo.hidden = true; })));
    naoSalvo.hidden = false;
  });
  const abrir = () => abrirPdf({ modelo: tela.modelo }), copia = () => salvarCopia({ modelo: tela.modelo });
  previa.caixa = papel();
  if (previa.html) mostrarFolha(previa.caixa, previa.html);
  pecas = { naoSalvo, editor: h('div', { tabindex: -1, style: 'outline:0' }) };
  pecas.folha = h('div', { class: 'folha', id: 'cv-folha', style: 'scroll-margin-top:60px' }, h('div', { class: 'barrinha' }, h('b', {}, 'Prévia para'), escolherTipo(tela.modelo, trocarModelo, 'Ver a prévia para qual tipo de vaga')), previa.caixa,
    h('div', { class: 'acoes' }, comSalvo('Abrir PDF', 'abrir', abrir), comSalvo('Salvar cópia', 'copiar', copia)), naoSalvo,
    h('p', { class: 'explica' }, 'Nome, telefone, e-mail e bairro vêm de Meus dados.'));
  pecas.irPrevia = h('div', { class: 'botoes', style: 'margin-bottom:18px', hidden: !estreita.matches }, botao('Ver a prévia', () => pecas.folha.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })));
  desenharEditor(); pedirPrevia(0);
  return h('div', { class: 'oficina' }, pecas.editor, pecas.folha);
}

// ---------- aba Analisar ----------
const SINAIS = { falta: ['x', 'Falta'], atencao: ['olho', 'Atenção'], bom: ['certo', 'Está bom'] };
function anel(nota) {
  const m = document.createElement('template'); m.innerHTML = '<svg viewBox="0 0 132 132" aria-hidden="true"><circle cx="66" cy="66" r="60"/><circle cx="66" cy="66" r="60" pathLength="100"/></svg>';
  const cor = nota >= 80 ? 'var(--medio)' : nota >= 60 ? '#e3b23c' : 'var(--coral)';
  return h('div', { class: 'anel', role: 'img', 'aria-label': `Nota ${nota} de 100`, style: `--n:${nota};--cor:${cor}` }, m.content.firstChild, h('div', {}, h('b', {}, nota), h('small', { style: 'display:block' }, 'de 100')));
}
function resultado(r, meu) {
  const acertar = r.itens.filter((i) => i.tipo !== 'bom').length;
  const titulo = r.ilegivel ? 'Não dá para ler este arquivo' : r.nota >= 80 ? 'Está muito bom' : r.nota >= 60 ? 'Está bom e dá para melhorar' : 'Precisa de ajustes';
  const tamanho = [r.paginas && plural(r.paginas, 'página', 'páginas'), r.palavras && plural(r.palavras, 'palavra', 'palavras')].filter(Boolean).join(' e ');
  const semVagas = !r.total ? 'Ainda não há vagas na sua lista para comparar. Busque vagas e volte aqui.' : !r.termos.length ? `Só ${plural(r.total, 'vaga da sua lista tem', 'vagas da sua lista têm')} texto para comparar. É pouco para saber o que mais pedem.` : null;
  return [
    h('section', { class: 'cartao' }, h('div', { class: 'placar' }, anel(r.nota), h('div', {}, h('h2', {}, titulo), h('p', { class: 'explica', style: 'overflow-wrap:anywhere' }, [meu ? r.de : `Currículo para ${MODELOS[analise.modelo] ?? analise.modelo}`, tamanho].filter(Boolean).join(': ')),
      h('p', { class: 'explica' }, 'Esta nota é uma conferência do programa, com regras simples. Não é a nota de quem contrata.'),
      h('div', { class: 'acoes' }, meu ? [demora('Usar no editor', trazer), botao('Escolher o que o robô anexa', () => abrirAba('enviar'))] : botao('Editar este currículo', () => { tela.modelo = analise.modelo; abrirAba('montar'); }))))),
    h('section', { class: 'cartao' }, h('h2', {}, 'O que conferir', acertar > 0 && h('span', { class: 'selo' }, plural(acertar, 'ponto', 'pontos'))), !acertar && h('p', { class: 'explica' }, 'Nada para acertar agora.'),
      h('ul', { class: 'pontos' }, r.itens.map((i) => h('li', { class: i.tipo }, h('i', {}, icone(SINAIS[i.tipo]?.[0] ?? 'olho')), h('div', {}, h('b', {}, soLeitor(`${SINAIS[i.tipo]?.[1] ?? ''}: `), i.titulo), h('span', { style: 'overflow-wrap:anywhere' }, i.texto)))))),
    !r.ilegivel && h('section', { class: 'cartao' }, h('h2', {}, 'O que as vagas mais pedem'), semVagas ? h('p', { class: 'explica' }, semVagas) : [
      h('p', { class: 'explica' }, `Saiu de ${plural(r.total, 'vaga da sua lista', 'vagas da sua lista')}, só das áreas que estão ligadas. O número mostra em quantas a palavra aparece.`),
      h('ul', { class: 'termos' }, r.termos.map((x) => h('li', { class: !x.tem && 'nao' }, h('em', {}, x.termo, h('span', { class: 'fraco' }, ` ${x.vagas}`)), h('div', { class: 'barra', 'aria-hidden': 'true' }, h('i', { style: `--v:${Math.round(x.vagas / r.total * 100)}%` })), h('span', { title: x.tem ? 'Está no currículo' : 'Não está no currículo' }, icone(x.tem ? 'certo' : 'x'), soLeitor(x.tem ? 'Está no currículo' : 'Não está no currículo'))))),
      h('p', { class: 'explica', style: 'margin-top:16px' }, h('b', {}, 'Em amarelo, o que não achei no seu currículo. '), 'Inclua só o que for verdade sobre você. Na entrevista vão perguntar.')]),
  ];
}
async function analisarAgora(saida, denovo) {
  const meu = analise.de === 'meu', qual = meu ? 'meu' : analise.modelo, vez = ++analise.vez;
  if (denovo) delete analise.prontas[qual];
  if (!analise.prontas[qual]) {
    poe(saida, h('p', { class: 'explica', role: 'status', style: 'margin:0 0 14px' }, meu ? 'Lendo o seu arquivo.' : 'Montando o PDF e conferindo. Leva alguns segundos.'), ossos(3));
    try { analise.prontas[qual] = await api('curriculo/analisar', meu ? { meu: true } : { modelo: qual }); }
    catch (e) {
      if (vez !== analise.vez) return;
      return poe(saida, h('section', { class: 'cartao' }, h('h2', {}, 'Não consegui analisar'), h('p', { class: 'explica' }, e.message), h('div', { class: 'acoes' }, botao('Tentar de novo', () => analisarAgora(saida, true)))));
    }
  }
  if (vez === analise.vez) poe(saida, resultado(analise.prontas[qual], meu)); // trocou de ideia no caminho: a resposta antiga não aparece
}
function abaAnalisar() {
  const { E } = fora, saida = h('div', {}), topo = h('section', { class: 'cartao' });
  if (!E.meuCurriculo) analise.de = 'programa';
  analise.modelo ??= tela.modelo;
  const pintar = () => {
    const meu = analise.de === 'meu', o = opcoes([['programa', 'O currículo do programa', 'Um para cada tipo de vaga, feito com o que você escreveu em Montar.'], ['arquivo', 'O seu arquivo', E.meuCurriculo?.nome ?? 'Você ainda não enviou um.']], meu ? 'arquivo' : 'programa', (id) => { analise.de = id === 'arquivo' ? 'meu' : 'programa'; pintar(); focar(topo.querySelector('#op-' + id)); analisarAgora(saida); });
    if (!E.meuCurriculo) desligar(o.querySelector('#op-arquivo'));
    poe(topo, h('h2', {}, 'O que você quer conferir?'), o,
      h('div', { class: 'acoes' }, !meu && escolherTipo(analise.modelo, (c) => { analise.modelo = c; analisarAgora(saida); }, 'Conferir o currículo de qual tipo de vaga'), botao('Analisar de novo', () => analisarAgora(saida, true))),
      !meu && mudou() && h('div', { class: 'aviso chama', style: 'margin:16px 0 0' }, h('p', {}, 'A análise usa o que está salvo. Em Montar há mudanças que você ainda não salvou.'), botao('Voltar para Montar', () => abrirAba('montar'))));
  };
  pintar(); analisarAgora(saida);
  return [topo, saida];
}

// ---------- aba Enviar o meu ----------
const desligar = (b) => { b.disabled = true; b.style.opacity = '.6'; b.style.pointerEvents = 'none'; };
async function mudarE() { await fora.atualizar(); await fora.redesenhar(); }
async function mandar(arquivos) {
  const f = arquivos?.[0];
  if (!f || tela.enviando) return;
  if (/\.doc$/i.test(f.name)) return recado('Este é um Word antigo (.doc). Abra no Word e salve como PDF ou .docx.');
  if (!/\.(pdf|docx)$/i.test(f.name)) return recado('Use um arquivo PDF ou Word (.docx).');
  if (f.size > LIMITE) return recado('O arquivo passou de 10 MB. Salve uma versão menor, sem fotos.');
  if (!f.size) return recado('Este arquivo está vazio.');
  tela.enviando = f.name; pecas.solte?.replaceWith(solte());
  try {
    const r = await api('curriculo/arquivo', f);
    analise.prontas.meu = r.analise; analise.de = 'meu'; tela.aba = 'analisar'; tela.apagando = false;
    recado('Arquivo recebido. Veja como ele está.');
  } finally { tela.enviando = null; if (pecas.solte?.isConnected) pecas.solte.replaceWith(solte()); }
  await mudarE(); $('#cv-corpo')?.closest('.palco')?.scrollTo?.(0, 0);
}
function solte() {
  if (tela.enviando) return (pecas.solte = h('div', { class: 'solte', role: 'status', 'aria-busy': 'true', style: 'cursor:default' }, h('span', { class: 'bt gira', style: 'border:0;background:none;min-height:30px;padding:0' }), h('b', {}, 'Lendo o seu arquivo'), h('small', { style: 'overflow-wrap:anywhere' }, tela.enviando)));
  const entrada = h('input', { type: 'file', accept: '.pdf,.docx', onchange: (ev) => tentar(() => mandar(ev.target.files))(), onclick: (ev) => { ev.target.value = ''; } });
  const c = h('label', { class: 'solte', tabindex: 0, role: 'button', onkeydown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); entrada.click(); } } },
    icone('enviar'), h('b', {}, fora.E.meuCurriculo ? 'Solte aqui um arquivo novo para trocar' : 'Solte aqui o seu currículo'), h('small', {}, 'Ou clique para escolher no computador. PDF ou Word (.docx), até 10 MB.'), entrada);
  const sobre = (sim) => (ev) => { ev.preventDefault(); c.classList.toggle('sobre', sim); };
  c.addEventListener('dragenter', sobre(true)); c.addEventListener('dragover', sobre(true));
  c.addEventListener('dragleave', (ev) => { if (!c.contains(ev.relatedTarget)) c.classList.remove('sobre'); });
  c.addEventListener('drop', (ev) => { sobre(false)(ev); tentar(() => mandar(ev.dataTransfer.files))(); });
  return (pecas.solte = c);
}
function abaEnviar() {
  const { E } = fora, meu = E.meuCurriculo, envio = h('div', {});
  pecas = {};
  const ficha = h('div', {});
  const pintarFicha = () => poe(ficha, meu && h('ul', { class: 'linhas' }, h('li', {}, h('div', {}, h('b', { style: 'overflow-wrap:anywhere' }, meu.nome), h('span', {}, `Enviado: ${quando(meu.em)}`)),
    tela.apagando ? h('div', { class: 'aviso chama', style: 'margin:0;flex:1 1 100%' }, h('p', {}, `Apagar este arquivo do programa? O original no seu computador continua lá.${fora.E.config.curriculoEnvio === 'meu' ? ' O robô volta a anexar o currículo do programa.' : ''}`),
      h('div', { class: 'botoes' }, botao('Não apagar', () => { tela.apagando = false; pintarFicha(); focar(ficha.querySelector('[data-apagar]')); }), demora('Sim, apagar', apagar)))
      : h('div', { class: 'botoes' }, demora('Abrir', () => abrirPdf({ meu: true })), botao('Analisar', () => { analise.de = 'meu'; abrirAba('analisar'); }), demora('Usar no editor', trazer), h('button', { type: 'button', class: 'bt', 'data-apagar': true, onclick: () => { tela.apagando = true; pintarFicha(); focar(ficha.querySelector('.aviso button')); } }, 'Apagar')))));
  const apagar = async () => { await api('curriculo/apagar', {}); tela.apagando = false; delete analise.prontas.meu; analise.de = 'programa'; recado('Arquivo apagado do programa.'); await mudarE(); };
  const pintarEnvio = (atual) => {
    const o = opcoes([['adaptado', 'Um para cada tipo de vaga', 'O currículo do programa, com o que mais combina com cada vaga.'], ['meu', 'Sempre o meu arquivo', meu ? `${meu.nome}, igual para todas as vagas.` : 'Envie um arquivo para poder escolher.']], atual, tentar(async (id) => {
      if (id === atual) return;
      await api('config', { curriculoEnvio: id }); recado(id === 'meu' ? 'O robô vai anexar o seu arquivo.' : 'O robô vai anexar o currículo do programa.'); fora.E = { ...fora.E, config: { ...fora.E.config, curriculoEnvio: id } }; pintarEnvio(id); pintarFicha(); focar(envio.querySelector('#op-' + id)); await fora.atualizar();
    }));
    o.querySelector('#op-meu b').style.overflowWrap = o.querySelector('#op-meu small').style.overflowWrap = 'anywhere';
    if (!meu) desligar(o.querySelector('#op-meu'));
    poe(envio, o);
  };
  pintarFicha(); pintarEnvio(meu ? E.config.curriculoEnvio : 'adaptado');
  return [h('section', { class: 'cartao' }, h('h2', {}, 'O seu arquivo'), h('p', { class: 'explica' }, 'Já tem um currículo pronto? Mande aqui. O programa confere, e você decide se o robô usa este ou o que você montou. Ele fica só neste computador.'), ficha, solte()),
    h('section', { class: 'cartao' }, h('h2', {}, 'O que o robô anexa nas vagas'), envio,
      h('p', { class: 'explica', style: 'margin-top:14px' }, 'O arquivo vai quando o site tem campo de anexo. InfoJobs e Gupy usam o currículo que está cadastrado na sua conta de lá, então confira nesses sites também.'))];
}

// ---------- a página ----------
const DESENHOS = { montar: abaMontar, analisar: abaAnalisar, enviar: abaEnviar };
function abrirAba(id) {
  tela.aba = id; tela.apagando = false; pecas = {}; previa.caixa = null;
  for (const b of corpo.parentNode?.querySelectorAll('.abas button') ?? []) b.setAttribute('aria-pressed', String(b.dataset.aba === id));
  poe(corpo, DESENHOS[id]());
}
let pedidos = 0, ultima = null;
/** Se a página pedir a tela duas vezes seguidas, os dois pedidos recebem a mesma, a mais nova. */
export function telaCurriculos(E, atualizar, redesenhar) { return (ultima = montarTela(++pedidos, E, atualizar, redesenhar)); }
async function montarTela(vez, E, atualizar, redesenhar) {
  fora = { E, atualizar, redesenhar };
  tela.modelo ??= E.curriculos.find((c) => E.config.areas?.includes(c)) ?? E.curriculos[0];
  // A lista de vagas ou as áreas mudaram: as análises guardadas não valem mais.
  const marca = JSON.stringify([E.config.areas, E.vagas?.length]);
  if (analise.marca && marca !== analise.marca) analise.prontas = {};
  analise.marca = marca;
  try { if (!mudou()) await carregar(); }
  catch (e) { if (!ed && vez === pedidos) return h('section', { class: 'cartao' }, h('h2', {}, 'Não consegui abrir o seu currículo'), h('p', { class: 'explica' }, e.message), h('div', { class: 'acoes' }, botao('Tentar de novo', () => redesenhar()))); }
  if (vez !== pedidos) return ultima;
  corpo = h('div', { id: 'cv-corpo' }); pecas = {}; previa.caixa = null;
  const abas = h('div', { class: 'abas', role: 'group', 'aria-label': 'Partes desta página' }, ABAS.map(([id, nome]) => h('button', { type: 'button', 'data-aba': id, 'aria-pressed': String(id === tela.aba), onclick: () => { if (tela.aba !== id) abrirAba(id); } }, nome)));
  poe(corpo, DESENHOS[tela.aba]());
  // Com a barra de salvar na tela, os recados sobem para não cobrir os botões dela.
  return [abas, corpo, h('style', {}, 'body:has(.salvar:not([hidden])) .recado{bottom:104px}')];
}
