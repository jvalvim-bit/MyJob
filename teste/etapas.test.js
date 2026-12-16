// Testa a leitura das etapas com páginas inventadas no formato do Gupy e do InfoJobs. Nada aqui acessa os sites.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'etapas-teste-'));
Object.assign(process.env, { ROBO_DADOS: tmp, ROBO_CHROME: path.join(tmp, 'chrome'), ROBO_INVISIVEL: '1', ROBO_SEM_AGENDA: '1' });
const { db, gravarAgora } = await import('../src/banco.js');
const { robo } = await import('../src/robo.js');
const { lerInfojobs, acharNoGupy, lerGupy, aplicarLeitura, podeConferir, sitesParaConferir } = await import('../src/etapas.js');
after(() => { gravarAgora(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

const pastas = (ativa) => ['Enviada', 'Em análise', 'Selecionada', 'Finalista'].map((t) => `<div class="match-list-folder ${t === ativa ? 'active' : ''}"><div class="match-list-folder-text">${t}</div><div class="match-list-folder-date"></div></div>`).join('');
const cartao = (id, ativa, aviso = '') => `<div class="js_matchListRow"><a href="detail.aspx?iv=${id}">Maranhão - MA</a><a class="js_btDelCandidate" href="javascript:void(0)">Cancelar candidatura</a><a class="match-list-folders ${aviso ? 'match-list-folders-cancelled' : ''}" href="detail.aspx?iv=${id}">${pastas(ativa)}</a>${aviso ? `<span class="match-list-tag"> ${aviso} </span>` : ''}</div>`;
const gupy = (x = {}) => ({ applicationId: 500, applicationStatus: 'in_process', jobStatus: 'published', jobName: 'Vendedor  Loja', careerPageSubdomain: 'empresa', jobStepCurrent: 1, jobStepCount: 4, ...x });
const detalhe = (atual, status = 'not-started') => ({ currentStepId: atual, job: { id: 77, jobSteps: [{ id: 1, name: 'Cadastro', category: 'registration' }, { id: 2, name: 'Teste de perfil', category: 'evaluation', applicationStep: { status } }, { id: 3, name: 'Entrevista com RH', category: 'interview' }] } });
const vaga = (x = {}) => ({ id: 'gupy-77', fonte: 'gupy', url: 'https://empresa.gupy.io/job/abc', titulo: 'Vendedor Loja', status: 'enviada', enviadaEm: '2026-01-01', historico: [], ...x });

test('InfoJobs: lê a etapa de cada vaga e a recusa', () => {
  const r = lerInfojobs(cartao(1, 'Enviada') + cartao(2, 'Em análise') + cartao(3, 'Selecionada') + cartao(4, 'Finalista') + cartao(5, null, 'Sua candidatura não foi selecionada') + cartao(6, null));
  assert.deepEqual(Object.entries(r).map(([id, l]) => [id, l.situacao]), [['1', 'enviada'], ['2', 'vista'], ['3', 'avancou'], ['4', 'avancou'], ['5', 'recusada']]); // a 6 não diz nada: não inventa
  assert.equal(r[2].texto, 'Em análise');
});
test('Gupy: acha a candidatura certa, e não adivinha quando há duas iguais', () => {
  const lista = [gupy(), gupy({ applicationId: 501, careerPageSubdomain: 'outra' }), gupy({ applicationId: 502, jobName: 'Caixa' })];
  assert.equal(acharNoGupy(vaga(), lista).applicationId, 500);
  assert.equal(acharNoGupy(vaga(), [...lista, gupy({ applicationId: 503 })]), null);
  assert.equal(acharNoGupy(vaga({ idNoSite: '503' }), [...lista, gupy({ applicationId: 503 })]).applicationId, 503);
});
test('Gupy: etapa, teste pendente, entrevista e fim', () => {
  assert.deepEqual([lerGupy(gupy()).situacao, lerGupy(gupy()).texto], ['enviada', 'Etapa 1 de 4']);
  const t = lerGupy(gupy({ jobStepCurrent: 2 }), detalhe(2)); assert.equal(t.situacao, 'avancou'); assert.equal(t.texto, 'Etapa 2 de 4: Teste de perfil'); assert.equal(t.teste, true);
  assert.equal(lerGupy(gupy({ jobStepCurrent: 2 }), detalhe(2, 'done')).teste, false);
  assert.equal(lerGupy(gupy({ jobStepCurrent: 3 }), detalhe(3)).situacao, 'entrevista');
  assert.equal(lerGupy(gupy({ jobStepCurrent: 3 }), null).situacao, 'avancou'); // sem o nome da etapa, não diz que é entrevista
  assert.equal(lerGupy(gupy({ applicationStatus: 'reproved' })).situacao, 'recusada'); assert.equal(lerGupy(gupy({ applicationStatus: 'hired' })).situacao, 'contratada');
  assert.equal(lerGupy(gupy({ applicationStatus: 'give_up' })), null); assert.equal(lerGupy(gupy({ jobStatus: 'closed' })).encerrada, true);
});
test('a lista só anda para a frente e avisa uma vez só', () => {
  const v = vaga(), l = (x) => lerGupy(gupy(x), detalhe(x?.jobStepCurrent));
  assert.equal(aplicarLeitura(v, l()), null); assert.equal(v.status, 'enviada'); assert.equal(v.historico.length, 0);
  assert.match(aplicarLeitura(v, l({ jobStepCurrent: 2 })), /Etapa 2 de 4: Teste de perfil \(tem teste/); assert.equal(v.status, 'avancou');
  assert.equal(aplicarLeitura(v, l({ jobStepCurrent: 2 })), null); assert.equal(v.historico.length, 1);
  aplicarLeitura(v, l({ jobStepCurrent: 3 })); assert.equal(v.status, 'entrevista');
  assert.equal(aplicarLeitura(v, lerGupy(gupy({ applicationStatus: 'reproved' }))), 'não foi selecionada'); assert.equal(v.status, 'recusada');
});
test('o que você marcou à mão continua valendo', () => {
  const v = vaga({ status: 'entrevista' });
  assert.equal(aplicarLeitura(v, lerGupy(gupy({ jobStepCurrent: 2 }), detalhe(2))), null); assert.equal(v.status, 'entrevista');
  const c = vaga({ status: 'contratada' }); aplicarLeitura(c, lerGupy(gupy({ applicationStatus: 'reproved' }))); assert.equal(c.status, 'contratada');
  const w = vaga(); aplicarLeitura(w, lerGupy(gupy({ jobStepCurrent: 2 }), detalhe(2))); w.status = 'enviada'; // você voltou a etapa
  assert.equal(aplicarLeitura(w, lerGupy(gupy({ jobStepCurrent: 2 }), detalhe(2))), null); assert.equal(w.status, 'enviada');
});
test('só confere site conectado, com vaga enviada, e nunca durante um envio', () => {
  assert.deepEqual(sitesParaConferir(), []); db.vagas.a = vaga(); assert.deepEqual(sitesParaConferir(), []);
  db.contas.gupy = { conectada: true }; assert.deepEqual(sitesParaConferir(), ['gupy']); assert.equal(podeConferir(), true);
  robo.ligado = true; assert.equal(podeConferir(), false); robo.ligado = false;
  db.vagas.a.status = 'recusada'; assert.equal(podeConferir(), false);
});
