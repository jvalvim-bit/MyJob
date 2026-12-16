// Decide o que responder em cada campo. Só usa o seu perfil e respostas que você já deu.
// O que não sabe, não chuta: devolve como pergunta para você.
import { norm } from './util.js';

const NUNCA = /\b(senha|password|cpf|rg|identidade|cnpj|pis|pasep|ctps|carteira de trabalho|cartao|card|cvv|conta bancaria|agencia|pix|titulo de eleitor|passaporte|token|codigo de verificacao|captcha)\b/;
export const ehSigiloso = (c) => c.tipo === 'password' || NUNCA.test(norm(`${c.rotulo} ${c.nome}`.replace(/[_-]/g, ' ')));

const REGRAS = [
  [/\be ?-?mail\b/, (p) => p.email],
  [/\b(celular|telefone|whats ?app|fone|tel)\b/, (p) => p.telefone],
  [/\b(sobrenome|ultimo nome|last name)\b/, (p) => p.nome?.split(' ').slice(2).join(' ')],
  [/\b(primeiro nome|first name)\b/, (p) => p.nome?.split(' ').slice(0, 2).join(' ')],
  [/\bcep\b/, (p) => p.cep],
  [/\bbairro\b/, (p) => p.bairro],
  [/\b(endereco|logradouro|rua)\b/, (p) => p.endereco],
  [/\bnascimento\b/, (p) => p.nascimento],
  [/\b(cidade|municipio)\b/, (p) => p.cidade],
  [/^(estado|uf|estado ?\(?uf\)?|estado\/uf)$/, (p) => p.estado],
  [/\b(pretensao|expectativa)\b.*\b(salari\w+|remuneracao)\b|\bsalario pretendido\b/, (p) => p.pretensao],
  [/\b(escolaridade|nivel de instrucao|grau de instrucao|formacao academica)\b/, (p) => p.escolaridade],
  [/\blinkedin\b/, (p) => p.linkedin],
  [/^(nome|nome completo|seu nome|full ?name|name)$/, (p) => p.nome],
];
const DE_OUTRA_PESSOA = /\b(mae|pai|empresa|social|emergencia|indicacao|indicou|conjuge|referencia|gestor|usuario|filiacao)\b/;

// Forma curta da pergunta, para reconhecer a mesma pergunta em outra vaga.
// "Você trabalha na empresa Tal?" vale para qualquer empresa.
export const chave = (c) => norm(c.rotulo).replace(/[*:?]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(voce trabalha na empresa) .+$/, '$1');

export function escolherOpcao(opcoes, resposta) {
  const r = norm(resposta);
  if (!r) return -1;
  const o = opcoes.map(norm);
  const exata = o.indexOf(r);
  if (exata >= 0) return exata;
  const comeca = o.findIndex((x) => x.startsWith(r + ' ') || x.startsWith(r + ','));
  if (comeca >= 0) return comeca;
  const contem = r.length > 4 ? o.map((x, k) => (x.includes(r) ? k : -1)).filter((k) => k >= 0) : [];
  return contem.length === 1 ? contem[0] : -1;
}

export function responder(campo, perfil, respostas) {
  if (ehSigiloso(campo)) return null;
  const k = chave(campo);
  if (k && Object.hasOwn(respostas, k)) return respostas[k].valor;
  if (['checkbox', 'file'].includes(campo.tipo)) return null;
  const limpo = k.replace(/[_-]+/g, ' ');
  if (limpo.length > 70 || DE_OUTRA_PESSOA.test(limpo)) return null; // pergunta longa não é campo de cadastro
  const v = REGRAS.find(([re]) => re.test(limpo))?.[1](perfil);
  if (!v) return null;
  // "Você tem WhatsApp?" com Sim/Não não é pedido do número.
  if (campo.opcoes && escolherOpcao(campo.opcoes, v) < 0) return null;
  return v;
}

// Separa o que dá para preencher do que precisa ser perguntado.
export function planejar(campos, perfil, respostas) {
  const preencher = [], perguntar = [], sigilosos = [];
  const vezes = {};
  for (const c of campos) vezes[chave(c)] = (vezes[chave(c)] || 0) + 1;
  for (const c of campos) {
    if (c.valor) continue;
    if (ehSigiloso(c)) { if (c.obrigatorio || c.tipo === 'password') sigilosos.push(c); continue; }
    if (c.tipo === 'file') {
      const r = norm(`${c.rotulo} ${c.nome}`);
      const soImagem = /image/.test(c.aceita) && !/pdf/.test(c.aceita);
      if (!soImagem && !/\b(foto|imagem)\b/.test(r)) preencher.push({ campo: c, arquivo: true });
      continue;
    }
    const r = responder(c, perfil, vezes[chave(c)] > 1 ? {} : respostas);
    if (r === '') continue; // você já disse que é para deixar em branco
    if (r !== null) { preencher.push({ campo: c, valor: r }); continue; }
    if (c.obrigatorio || ['radio', 'select', 'textarea'].includes(c.tipo)) perguntar.push(c);
  }
  return { preencher, perguntar, sigilosos };
}
