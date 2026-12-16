// Roda DENTRO da página aberta no Chrome do robô: lê texto visível, acha botões e campos.
// Vai para page.evaluate, por isso a função é autossuficiente.

export function instalar() {
  if (window.__robo) return;
  const uma = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const visivel = (e) => {
    if (!e || !e.isConnected) return false;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    return e.checkVisibility ? e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : getComputedStyle(e).visibility !== 'hidden';
  };
  // Se há uma janela aberta por cima da página, é nela que se trabalha.
  const escopo = () => {
    const modais = [...document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true],.modal.show,.modal.in,.modal--active,.modal.active,.modal.open')]
      .filter((m) => visivel(m) && uma(m.innerText).length > 10 && !/cookie/i.test(m.innerText.slice(0, 400)));
    return modais.length ? { raiz: modais[modais.length - 1], modal: true } : { raiz: document.body, modal: false };
  };
  const foraDoConteudo = (e) => !!e.closest('header nav,footer,[role=search],[role=navigation],form[action*=busca],form[action*=search],[class*=newsletter]');
  // Cartões de outras vagas na mesma página têm botão igual: nunca podem ser tocados.
  const deOutraVaga = (e) => !!e.closest('[class*=imilar],[id*=imilar],[class*=elated],[data-typesimilar],[class*=relacionad],[class*=recomendad],.js_rowCard,article.job-card,[data-job-list]');

  // Texto de enfeite que os sites põem perto do campo. Não é a pergunta.
  const GENERICO = /^[\s*:.()!-]*((este |esse )?(campo|item|resposta|pergunta)? ?([ée] )?(obrigat[óo]ri[oa]s?|requerid[oa]|required|opcional)|(escreva|digite|insira|informe)( aqui)?( (a |o )?(sua |seu )?(resposta|texto))?( aqui)?|(a )?(sua )?resposta( aqui)?|selecione( uma)?( op[çc][ãa]o)?|escolha( uma)?( op[çc][ãa]o)?|preencha (este|o) campo|caracteres:? ?[\d.]+ ?(de|\/) ?[\d.]+|[\d.]+ ?\/ ?[\d.]+)[\s*:.()!-]*$/i;
  const CONTROLE = 'input:not([type=hidden]),select,textarea';
  // Texto visível do elemento, sem os controles, sem mensagens escondidas e sem enfeites.
  const limpo = (e, tirar = []) => {
    const c = e.cloneNode(true), vivos = e.querySelectorAll('*'), copias = c.querySelectorAll('*');
    vivos.forEach((v, i) => {
      if (tirar.includes(v) || v.matches('input,select,textarea,button,script,style,svg,option') || (v.checkVisibility && !v.checkVisibility({ visibilityProperty: true })) || (!v.childElementCount && GENERICO.test(uma(v.textContent)))) copias[i].remove();
    });
    const t = uma(c.textContent);
    return GENERICO.test(t) ? '' : t;
  };
  // Sobe a partir do campo procurando o texto logo acima. Para quando encontra outro campo: dali em diante a pergunta é dele.
  const acima = (e) => {
    let p = e;
    for (let i = 0; i < 6 && p && p !== document.body && p.tagName !== 'FORM'; i++) {
      for (let a = p.previousElementSibling; a; a = a.previousElementSibling) {
        if (a.matches(CONTROLE) || a.querySelector(CONTROLE)) return '';
        const t = visivel(a) ? limpo(a) : '';
        if (t.length > 1 && t.length < 400) return t;
      }
      p = p.parentElement;
    }
    return '';
  };
  const dito = (t) => { t = uma(t); return GENERICO.test(t) ? '' : t; };
  const rotulo = (e) => {
    if (e.id) { const l = document.querySelector(`label[for="${CSS.escape(e.id)}"]`); if (l && limpo(l)) return limpo(l); }
    const dentro = e.closest('label');
    if (dentro && limpo(dentro)) return limpo(dentro);
    const por = e.getAttribute('aria-labelledby');
    if (por) { const t = dito(por.split(/\s+/).map((i) => document.getElementById(i)?.textContent || '').join(' ')); if (t) return t; }
    if (e.type === 'checkbox') return rotuloOpcao(e);
    return dito(e.getAttribute('aria-label')) || acima(e) || dito(e.placeholder) || (/^(nome|name|e-?mail|telefone|celular|phone|cep|cidade|bairro)$/i.test(e.name) ? e.name : '');
  };
  const rotuloOpcao = (e) => {
    const l = (e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`)) || e.closest('label');
    if (l && uma(l.textContent)) return uma(l.textContent);
    if (e.getAttribute('aria-label')) return uma(e.getAttribute('aria-label'));
    for (let x = e.nextSibling; x; x = x.nextSibling) { if (x.nodeType === 1 && x.matches(CONTROLE)) break; if (uma(x.textContent)) return uma(x.textContent); }
    return uma(e.value);
  };
  // Texto da pergunta de um grupo de opções (bolinhas).
  const pergunta = (grupo) => {
    const lg = grupo[0].closest('fieldset')?.querySelector('legend');
    if (lg && limpo(lg)) return limpo(lg);
    const rg = grupo[0].closest('[role=radiogroup],[role=group]');
    const por = rg?.getAttribute('aria-labelledby');
    const dita = dito(por ? document.getElementById(por)?.textContent : rg?.getAttribute('aria-label'));
    if (dita) return dita;
    const rotulos = grupo.flatMap((x) => [x.closest('label'), x.id && document.querySelector(`label[for="${CSS.escape(x.id)}"]`)]).filter(Boolean);
    const opcoes = new Set(grupo.map((x) => rotuloOpcao(x).toLowerCase()));
    let p = grupo[0].parentElement;
    while (p && !grupo.every((x) => p.contains(x))) p = p.parentElement;
    for (let i = 0; i < 6 && p && p !== document.body; i++) {
      if ([...p.querySelectorAll(CONTROLE)].some((x) => !grupo.includes(x) && visivel(x))) break; // já pegaria a pergunta vizinha
      const soltos = [...p.querySelectorAll('*')].filter((x) => !x.childElementCount && opcoes.has(uma(x.textContent).toLowerCase()));
      const t = limpo(p, [...rotulos, ...soltos]);
      if (t.length > 4 && t.length < 400) return t;
      p = p.parentElement;
    }
    let comum = grupo[0].parentElement;
    while (comum && !grupo.every((x) => comum.contains(x))) comum = comum.parentElement;
    return comum ? acima(comum) : '';
  };
  const exigido = (e) => e.required || e.getAttribute('aria-required') === 'true' || e.hasAttribute('data-val-required');

  let n = 0;
  const marcar = (e) => (e.dataset.robo ||= String(++n));
  const doFormulario = (e) => { const f = e.closest('form'); return f ? marcar(f) : null; };

  window.__robo = {
    texto: () => (document.body?.innerText || '').split('\n').map(uma).filter(Boolean),
    modal: () => escopo().modal,
    senha: () => [...document.querySelectorAll('input[type=password]')].some(visivel),
    botoes: () => {
      const { raiz, modal } = escopo();
      return [...raiz.querySelectorAll('button,a,input[type=submit],input[type=button],[role=button]')]
        .filter((b) => visivel(b) && (modal || !foraDoConteudo(b)) && !deOutraVaga(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true')
        .map((b) => ({ id: marcar(b), texto: uma(b.innerText || b.value || b.getAttribute('aria-label') || b.title).slice(0, 90), form: doFormulario(b), modal }))
        .filter((b) => b.texto);
    },
    campos: () => {
      const { raiz, modal } = escopo();
      const todos = [...raiz.querySelectorAll('input,select,textarea')].filter((e) => {
        if (e.disabled || e.readOnly || (!modal && foraDoConteudo(e))) return false;
        if (['hidden', 'submit', 'button', 'image', 'reset', 'search'].includes(e.type)) return false;
        if (/^(q|busca|search|palabra|keyword)$/i.test(e.name) || /captcha|turnstile/i.test(e.name)) return false;
        // Campos de arquivo, opção e caixinha costumam ficar escondidos atrás de um desenho.
        if (['file', 'radio', 'checkbox'].includes(e.type)) return visivel(e) || visivel(e.closest('label')) || visivel(e.parentElement) || (e.id && visivel(document.querySelector(`label[for="${CSS.escape(e.id)}"]`)));
        return visivel(e);
      });
      const saida = [];
      const grupos = new Map();
      for (const e of todos) {
        if (e.type === 'radio') {
          const k = e.name || marcar(e.closest('fieldset') || e.parentElement);
          if (!grupos.has(k)) grupos.set(k, []);
          grupos.get(k).push(e);
          continue;
        }
        const r = rotulo(e);
        const c = {
          id: marcar(e), tipo: e.tagName === 'SELECT' ? 'select' : e.tagName === 'TEXTAREA' ? 'textarea' : e.type || 'text',
          rotulo: r, nome: e.name || e.id || '', form: doFormulario(e), aceita: e.accept || '', dica: e.placeholder || '',
          obrigatorio: exigido(e) || /\*\s*$/.test(r), valor: '',
        };
        if (e.tagName === 'SELECT') {
          const op = [...e.options].filter((o) => !o.disabled && o.value && !/^(selecion|escolh|-+$)/i.test(uma(o.textContent)));
          c.opcoes = op.map((o) => uma(o.textContent));
          c.valor = op.includes(e.selectedOptions[0]) ? uma(e.selectedOptions[0].textContent) : '';
        } else if (e.type === 'checkbox') c.valor = e.checked ? 'sim' : '';
        else if (e.type === 'file') c.valor = e.files?.length ? e.files[0].name : '';
        else c.valor = e.value;
        saida.push(c);
      }
      for (const g of grupos.values()) {
        const p = pergunta(g);
        const marcado = g.find((x) => x.checked);
        saida.push({
          id: marcar(g[0]), tipo: 'radio', rotulo: p, nome: g[0].name, form: doFormulario(g[0]), aceita: '',
          obrigatorio: g.some(exigido) || /\*\s*$/.test(p), opcoes: g.map(rotuloOpcao), ids: g.map(marcar), valor: marcado ? rotuloOpcao(marcado) || 'sim' : '',
        });
      }
      return saida;
    },
    captcha: () => {
      const resolvido = (nome) => [...document.querySelectorAll(`[name="${nome}"]`)].some((t) => t.value);
      const quadro = [...document.querySelectorAll('iframe')].some((f) => {
        const s = f.src || '';
        const r = f.getBoundingClientRect();
        if (!visivel(f) || r.width < 90 || r.height < 50 || r.top < -500) return false;
        if (/recaptcha\/(api2|enterprise)\/bframe|hcaptcha\.com.*challenge/.test(s)) return true;
        if (/recaptcha\/(api2|enterprise)\/anchor/.test(s)) return !/size=invisible/.test(s) && !resolvido('g-recaptcha-response');
        if (/hcaptcha\.com.*checkbox/.test(s)) return !resolvido('h-captcha-response');
        return /challenges\.cloudflare\.com/.test(s) && !resolvido('cf-turnstile-response');
      });
      const t = (document.body?.innerText || '').slice(0, 6000);
      return quadro || /^(just a moment|um momento)/i.test(document.title)
        || /(confirme|verifique|verificar|confirmar) (se |que )?(você |voce )?(é|e) (um )?(ser )?humano|verifica[çc][ãa]o adicional necess[áa]ria|n[ãa]o sou um rob[ôo]/i.test(t);
    },
  };
}
