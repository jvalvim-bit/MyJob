// Sugere respostas para perguntas das vagas. Só usa o que está no seu currículo, no seu perfil ou no que você já respondeu.
// É sempre sugestão: aparece escrita no painel e só vai para o site depois que você confere.
import { norm } from './util.js';
import { chave, escolherOpcao } from './formulario.js';

// [assunto na pergunta, prova no currículo]. A ordem importa: do mais específico para o mais geral.
const ASSUNTOS = [
  [/\b(vend\w+|comercial|prospec\w+)\b/, /\b(vendas?|vendedor\w*)\b/],
  [/\b(operador\w* de caixa|caixa|fechamento)\b/, /\boperador\w* de caixa\b/],
  [/\b(telemarketing|call ?center|cobranca|sac)\b/, /\b(telemarketing|call ?center|cobranca)\b/],
  [/\b(garcom|garconete|restaurante|cozinha|bar|barista|salao)\b/, /\b(garcom|restaurante|cozinha|barista)\b/],
  [/\b(estoque|estoquista|reposi\w+|almoxarifado|logistica|deposito)\b/, /\b(estoquista|repositor|almoxarif\w+|controle de estoque)\b/],
  [/\bcrm\b/, /\bcrm\b/],
  [/\bwhats ?app\b/, /\bwhatsapp\b/],
  [/\b(lideranca|liderar|coordena\w+|supervis\w+|gestao de (pessoas|equipes?))\b/, /\b(lideranca|coordena\w+)\b/],
  [/\beventos?\b/, /\beventos\b/],
  [/\b(suporte|informatica|tecnologia|ti)\b/, /\bsuporte tecnico\b/],
  [/\b(administrativ\w+|escritorio|documentos?|arquivo)\b/, /\b(organizacao e controle de documentos|rotinas administrativas)\b/],
  [/\b(atend\w+|recep\w+|publico|clientes?)\b/, /\batendimento ao publico\b/],
];
const VAZIAS = new Set('a o as os um uma de da do das dos em no na nos nas com por para pra que se e ou ao aos voce vc tem possui ja seu sua qual quais quanto como esta vaga'.split(' '));
const palavras = (t) => new Set(norm(t).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter((p) => p.length > 1 && !VAZIAS.has(p)));
function parecidas(a, b) {
  const x = palavras(a), y = palavras(b);
  const comuns = [...x].filter((p) => y.has(p)).length;
  return comuns < 2 ? 0 : comuns / (x.size + y.size - comuns);
}

const textoDe = (e) => norm(`${e.cargo} ${e.itens.join(' ')}`);
function relato(cv, prova) {
  const e = Object.values(cv.experiencias || {}).find((x) => prova.test(textoDe(x)));
  if (!e) return null;
  const item = e.itens.find((i) => prova.test(norm(i))) || e.itens[0] || '';
  return { cargo: e.cargo, onde: `${e.empresa}, ${e.periodo}`, item };
}

function peloCurriculo(p, campo, perfil, cv) {
  const curto = campo.tipo !== 'textarea';
  const habil = Object.values(cv.habilidades || {});
  const sim = (texto) => ({ sim: true, texto });
  if (/\bbairro\b/.test(p)) return perfil.bairro ? sim(perfil.bairro) : null;
  if (/\b(mora|moro|reside|residente|residencia)\b/.test(p)) return p.includes(norm(perfil.cidade)) || /\b(onde|qual)\b/.test(p) ? sim(`${curto ? '' : 'Moro em '}${perfil.cidade}, ${perfil.uf}`) : null;
  if (/\bensino medio\b/.test(p) && (cv.formacao || []).some((f) => /ensino medio completo/.test(norm(f.titulo)))) return sim('Sim, ensino médio completo.');
  if (/\b(cnh|habilitacao|carteira de motorista)\b/.test(p) && perfil.cnh && !/\b(moto|categoria a|cnh a|ab|c|d|e)\b/.test(p.replace(/\be\b/g, ''))) return sim(`Sim, categoria ${perfil.cnh}.`);
  if (/\b(ingles|espanhol|idiomas?)\b/.test(p) && perfil.idiomas) return sim(`${perfil.idiomas}.`);
  if (/\b(excel|word|pacote office|informatica)\b/.test(p)) { const h = habil.find((x) => /excel|word/i.test(x)); if (h) return sim(`Sim. ${h}.`); }
  if (/\b(disponibilidade|horarios?|turnos?|escala)\b/.test(p)) return perfil.disponibilidade ? { sim: false, texto: perfil.disponibilidade } : null;

  if (!/\b(experiencia|trabalh\w+|atu\w+|conhecimento|vivencia)\b/.test(p)) return null;
  const a = ASSUNTOS.find(([q]) => q.test(p));
  if (!a) return null;
  const r = relato(cv, a[1]);
  if (r) return sim(`Sim, como ${r.cargo} (${r.onde}). ${r.item}`);
  // Não está no currículo: diz isso com franqueza e mostra o mais próximo.
  const perto = relato(cv, /\batendimento ao publico\b/);
  const tema = campo.rotulo.match(/(?:experi[êe]ncia|trabalh\w+|atu\w+|conhecimento|viv[êe]ncia)\s+(?:pr[ée]via\s+|anterior\s+)?(com|em|na|no|como|de)\s+([^?.,;:]{3,70})/i);
  return { sim: false, falta: true, texto: perto && tema ? `Ainda não trabalhei ${/^(como|na|no|em)$/i.test(tema[1]) ? tema[1].toLowerCase() : 'com'} ${tema[2].trim()}, mas tenho experiência com atendimento ao público (${perto.onde}) e facilidade de aprendizado.` : '' };
}

/** Devolve { valor, origem } para mostrar já escrito no painel, ou { valor: '', origem } com o motivo de não sugerir. */
export function sugerir(campo, { perfil, cv, respostas }) {
  const p = norm(campo.rotulo);
  const melhor = Object.values(respostas).filter((r) => r.valor && r.pergunta).map((r) => ({ r, nota: parecidas(r.pergunta, campo.rotulo) })).sort((a, b) => b.nota - a.nota)[0];
  if (melhor?.nota >= 0.6 && (!campo.opcoes || escolherOpcao(campo.opcoes, melhor.r.valor) >= 0) && chave({ rotulo: melhor.r.pergunta }) !== chave(campo)) {
    return { valor: melhor.r.valor, origem: `Sua resposta para "${melhor.r.pergunta.slice(0, 90)}"` };
  }
  if (campo.tipo === 'number' || campo.tipo === 'date') return { valor: '', origem: '' };
  const c = peloCurriculo(p, campo, perfil, cv);
  if (!c) return { valor: '', origem: '' };
  if (campo.opcoes || campo.tipo === 'checkbox') {
    if (c.falta) return { valor: '', origem: 'Não achei isso no seu currículo' };
    const k = c.sim && escolherOpcao(campo.opcoes || ['Sim', 'Não'], 'Sim');
    return c.sim && k >= 0 ? { valor: (campo.opcoes || ['Sim', 'Não'])[k], origem: 'Sugestão do seu currículo' } : { valor: '', origem: '' };
  }
  return { valor: c.texto, origem: c.falta ? 'Isso não está no seu currículo. Se você já fez, corrija a resposta' : 'Sugestão do seu currículo' };
}
