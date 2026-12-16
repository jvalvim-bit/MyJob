import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { avaliar, cidadeOk, extrairSalario, extrairContrato, categoria, impressaoDigital } from '../src/filtro.js';
// Pasta temporária: sem isso o teste criaria a pasta dados/ dentro do programa.
process.env.ROBO_DADOS = fs.mkdtempSync(path.join(os.tmpdir(), 'filtro-teste-'));
const { CONFIG_PADRAO } = await import('../src/banco.js');
after(() => fs.rmSync(process.env.ROBO_DADOS, { recursive: true, force: true }));
const cfg = CONFIG_PADRAO;
const vaga = (x = {}) => ({ fonte: 'infojobs', titulo: 'Atendente', local: 'São Luís - MA', contrato: 'CLT', salario: { min: 1787, max: 1787 }, descricao: 'Ensino médio completo.', ...x });

test('só aceita São Luís do Maranhão', () => {
  for (const l of ['São Luís - MA', 'Sao Luis', 'São Luis', 'São Luís/MA', 'São Luís / MA', 'São Luís - Maranhão', 'São Luís do Maranhão', 'Sao Luis - MA']) assert.equal(cidadeOk(l, cfg), true, l);
  for (const l of ['São Luís de Montes Belos - GO', 'São Luís do Paraitinga - SP', 'São Luís - RS', 'São Luís Gonzaga do Maranhão - MA', 'Imperatriz - MA', 'São José de Ribamar - MA', 'Paço do Lumiar - MA', 'São Paulo + 26 cidades', 'Todo Brasil', 'Remoto']) assert.equal(cidadeOk(l, cfg), false, l);
  assert.equal(avaliar(vaga({ local: '' }), cfg).serve, false);
});
test('região: estado inteiro, outras cidades, Brasil e home office', () => {
  const ma = { ...cfg, alcance: 'estados', estados: ['MA'] }, sp = { ...cfg, locais: ['São Paulo/SP', 'Teresina/PI'], aceitarRemoto: true };
  for (const l of ['Imperatriz - MA', 'São José de Ribamar/MA', 'Coroatá - Maranhão', 'Imperatriz']) assert.equal(cidadeOk(l, ma), true, l);
  for (const l of ['Teresina - PI', 'São Luís - RS', 'Todo Brasil', 'Remoto']) assert.equal(cidadeOk(l, ma), false, l);
  for (const l of ['São Paulo + 26 cidades', 'Sao Paulo - São Paulo', 'Teresina/PI', 'Remoto', 'Home Office']) assert.equal(cidadeOk(l, sp), true, l);
  assert.equal(cidadeOk('São Luís - MA', sp), false); assert.equal(cidadeOk('Niterói / RJ', { ...cfg, alcance: 'brasil' }), true);
});
test('outra cidade no título barra, mesmo com o site dizendo que é aqui', () => {
  const fora = ['Vendedor Imperatriz - MA', 'APRENDIZ DE LOJA - IMPERATRIZ - MA - ID: 10', 'Promotor De Vendas - Parauapebas/PA', 'Vendedor (Bacabal - MA)'];
  for (const t of fora) { const a = avaliar(vaga({ titulo: t.replace('APRENDIZ ', '') }), cfg); assert.equal(a.serve, false, t); assert.match(a.motivos[0], /^O título diz (Imperatriz|Bacabal)\/MA|^O título diz Parauapebas\/PA/); }
  for (const t of ['Atendente - São Luís/MA', 'Recepcionista - São Luiz, MA', 'Vendedor - São Luís e Imperatriz - MA', 'Operador de Loja | Campanha Natal', 'Atendente Central Telemarketing', 'Vendedor SLZ', 'Operador(a) de Loja Mercearia CENTRO', 'Atendente ( CENTRO - SAO LUIS/MA)']) assert.equal(avaliar(vaga({ titulo: t }), cfg).serve, true, t);
  assert.equal(avaliar(vaga({ titulo: 'Vendedor Imperatriz - MA' }), { ...cfg, alcance: 'estados', estados: ['MA'] }).serve, true);
});
test('lê salários como os sites escrevem', () => {
  assert.deepEqual(extrairSalario('R$ 1.787,00'), { min: 1787, max: 1787, origem: 'anúncio' });
  assert.deepEqual(extrairSalario('R$ 1.600,00 a R$ 2.000,00'), { min: 1600, max: 2000, origem: 'anúncio' });
  assert.equal(extrairSalario('A combinar', 'Vale de R$ 600,00 por mês'), null);
  assert.equal(extrairSalario('', 'Salário: R$ 1.650,00 + comissão').max, 1650);
});
test('reconhece o tipo de contrato', () => {
  assert.equal(extrairContrato('Regime de contratação de tipo Efetivo – CLT'), 'CLT');
  assert.equal(extrairContrato('vacancy_type_effective'), 'CLT');
  assert.equal(extrairContrato('vacancy_type_apprentice'), 'Aprendiz');
  assert.equal(extrairContrato('Autônomo, Estágio'), 'Estágio');
  assert.equal(extrairContrato(''), null);
});
test('barra o que não serve', () => {
  assert.equal(avaliar(vaga(), cfg).serve, true);
  for (const x of [{ contrato: 'Estágio' }, { contrato: 'PJ/Autônomo' }, { contrato: 'Temporário' }, { titulo: 'Operador de Loja - PCD' }, { titulo: 'Técnico de Enfermagem' }, { titulo: 'Gerente Comercial' }, { salario: { min: 900, max: 1200 } }, { titulo: 'Motorista', descricao: 'CNH categoria D' }]) assert.equal(avaliar(vaga(x), cfg).serve, false, JSON.stringify(x));
});
test('só aceita vaga publicada há no máximo 7 dias', () => {
  const ha = (n) => new Date(Date.now() - n * 864e5).toISOString();
  assert.equal(avaliar(vaga({ publicada: ha(0) }), cfg).serve, true);
  assert.equal(avaliar(vaga({ publicada: ha(7) }), cfg).serve, true);
  assert.equal(avaliar(vaga({ publicada: ha(8) }), cfg).serve, false);
  assert.equal(avaliar(vaga({ publicada: null, detalhada: true }), cfg).serve, false);
});
test('não barra vaga aberta a todos só por citar PcD', () => {
  assert.equal(avaliar(vaga({ descricao: 'Esta vaga também é destinada a pessoas com deficiência (PCD).' }), cfg).serve, true);
});
test('categoriza pelo título', () => {
  assert.equal(categoria('Atendente de Restaurante II'), 'restaurante');
  assert.equal(categoria('Atendente de Farmácia'), 'atendimento');
  assert.equal(categoria('Vendedor Interno'), 'vendas');
  assert.equal(categoria('Auxiliar Administrativo'), 'administrativo');
  assert.equal(categoria('Garçom'), 'restaurante');
});
test('a mesma vaga em dois sites tem a mesma digital', () => {
  const corpo = 'Atendimento ao cliente, organização do espaço, preparo de cafés e bebidas e limpeza geral do salão.';
  assert.equal(impressaoDigital({ titulo: 'Vaga de Atendente', descricao: 'Descrição Geral:' + corpo }), impressaoDigital({ titulo: 'ATENDENTE', descricao: corpo }));
});
