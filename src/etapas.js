// De tempos em tempos olha a página "Minhas candidaturas" do Gupy e do InfoJobs, sem janela, e atualiza em que etapa está
// cada vaga que o programa enviou. Só lê: nunca clica em cancelar, desistir ou em teste.
import { load } from 'cheerio';
import { db, salvar, avisos, mudarStatus, registrar } from './banco.js';
import { FONTES } from './fontes.js';
import { robo, visitar, navegadorAberto } from './robo.js';
import { contaOk } from './lista.js';
import { norm, umaLinha, esperar } from './util.js';

const ORDEM = { enviada: 0, vista: 1, avancou: 2, entrevista: 3, contratada: 4 };
const ACOMPANHA = ['enviada', 'vista', 'avancou', 'entrevista'];
export const conferencia = { rodando: false };

// ---------- InfoJobs ----------
const DO_INFOJOBS = [[/finalista|selecionad/, 'avancou'], [/an[áa]lise|visualizad/, 'vista'], [/enviad/, 'enviada']];
/** Lê a página de candidaturas. Devolve { id da vaga: leitura }. */
export function lerInfojobs(html) {
  const $ = load(html), r = {};
  $('.js_matchListRow').each((_, e) => {
    const c = $(e), id = c.find('a[href*="detail.aspx?iv="]').attr('href')?.match(/iv=(\d+)/)?.[1]; if (!id) return;
    const aviso = umaLinha(c.find('.match-list-tag').text()), pasta = umaLinha(c.find('.match-list-folder.active .match-list-folder-text').last().text());
    const link = `https://www.infojobs.com.br/candidate/match/detail.aspx?iv=${id}`;
    if (/n[ãa]o (foi )?selecionad/i.test(aviso)) { r[id] = { situacao: 'recusada', texto: 'Sua candidatura não foi selecionada', link }; return; }
    const s = DO_INFOJOBS.find(([re]) => re.test(pasta.toLowerCase()))?.[1];
    if (s) r[id] = { situacao: s, texto: pasta, link };
  });
  return r;
}

// ---------- Gupy ----------
const doGupy = (v) => { try { return new URL(v.url).hostname.split('.')[0]; } catch { return ''; } };
/** Qual candidatura da lista do Gupy é esta vaga? Pelo número guardado, ou pela página da empresa e o nome da vaga. */
export function acharNoGupy(v, lista) {
  if (v.idNoSite) return lista.find((c) => String(c.applicationId) === String(v.idNoSite)) ?? null;
  const iguais = lista.filter((c) => c.careerPageSubdomain === doGupy(v) && norm(c.jobName) === norm(v.titulo));
  return iguais.length === 1 ? iguais[0] : null; // duas com o mesmo nome: melhor não adivinhar
}
/** Junta o que a lista diz com o detalhe da candidatura (que pode não ter sido lido). */
export function lerGupy(c, detalhe) {
  const passo = c.jobStepCurrent || 1, total = c.jobStepCount || passo, link = `https://${c.careerPageSubdomain}.gupy.io/candidates/applications/${c.applicationId}`;
  const base = { passo, total, link, encerrada: ['closed', 'canceled'].includes(c.jobStatus) };
  if (c.applicationStatus === 'reproved') return { ...base, situacao: 'recusada', texto: 'Candidatura não aprovada' };
  if (c.applicationStatus === 'hired') return { ...base, situacao: 'contratada', texto: 'Contratação' };
  if (c.applicationStatus !== 'in_process') return null; // desistência, ou algo novo que não sei ler
  const etapa = detalhe?.job?.jobSteps?.find((x) => x.id === detalhe.currentStepId);
  const texto = `Etapa ${passo} de ${total}${etapa?.name && passo > 1 ? `: ${umaLinha(etapa.name).slice(0, 60)}` : ''}`;
  if (passo <= 1) return { ...base, situacao: 'enviada', texto };
  return { ...base, texto, situacao: etapa?.category === 'interview' ? 'entrevista' : 'avancou', teste: etapa?.category === 'evaluation' && etapa.applicationStep?.status === 'not-started' };
}

// ---------- o que muda na lista ----------
/** Guarda a leitura e devolve uma frase se houve novidade. Só anda para a frente, e o que você marcou depois continua valendo. */
export function aplicarLeitura(v, l) {
  const antes = v.etapaSite, agora = new Date().toISOString(), mudou = antes?.situacao !== l.situacao || antes?.texto !== l.texto;
  v.etapaSite = { ...l, desde: mudou ? agora : antes.desde, em: agora };
  if (!mudou) return null;
  const anda = l.situacao === 'recusada' ? v.status !== 'contratada' : ORDEM[l.situacao] > ORDEM[v.status], nome = FONTES[v.fonte]?.nome ?? 'O site';
  const frase = l.situacao === 'recusada' ? 'não foi selecionada' : `${l.texto}${l.teste ? ' (tem teste para você fazer)' : ''}`;
  if (anda) mudarStatus(v, l.situacao, `O ${nome} mostra: ${l.texto}`);
  else if (antes && ORDEM[l.situacao] >= ORDEM[v.status]) registrar(v, `O ${nome} mostra: ${l.texto}`);
  else return null;
  return frase;
}

const LEITORES = {
  infojobs: async (vs, { pg, abrir }) => {
    if (!await abrir('https://www.infojobs.com.br/candidate/match/list.aspx')) return null;
    await pg.locator('.js_matchListRow').first().waitFor({ state: 'attached', timeout: 15000 });
    const lidas = lerInfojobs(await pg.content());
    return vs.map((v) => [v, lidas[v.idExterno ?? v.id.split('-')[1]]]);
  },
  gupy: async (vs, { pg, abrir, resposta }) => {
    const espera = resposta(/\/selection-process\/candidate\/applications(\?|$)/);
    if (!await abrir('https://portal.gupy.io/my/applications')) return null;
    const lista = (await espera)?.results; if (!Array.isArray(lista)) throw new Error('a lista de candidaturas não veio');
    const pares = [];
    for (const v of vs) {
      const c = acharNoGupy(v, lista); if (!c) continue;
      v.idNoSite ??= String(c.applicationId);
      // O nome da etapa só está na página da candidatura. Abre quando passou do cadastro e ainda não se sabe o nome, ou tem teste pendente.
      const s = v.etapaSite, ver = c.applicationStatus === 'in_process' && c.jobStepCurrent > 1 && (s?.passo !== c.jobStepCurrent || !s.texto.includes(':') || s.teste);
      let detalhe = null;
      if (ver) {
        await esperar(1500);
        const d = resposta(new RegExp(`/selection-process/candidate/application/${c.applicationId}/step(\\?|$)`));
        if (await abrir(lerGupy(c).link).catch(() => false)) detalhe = await d;
      }
      if (ver && !detalhe && s?.passo === c.jobStepCurrent) continue; // não abriu desta vez: fica o que já se sabia
      const l = lerGupy(c, detalhe);
      if (l && !ver && s?.passo === l.passo && s.situacao === l.situacao) Object.assign(l, { texto: s.texto, teste: s.teste });
      else if (l && !ver && s?.situacao === 'entrevista' && l.situacao === 'avancou') Object.assign(l, { situacao: s.situacao, texto: s.texto });
      pares.push([v, l]);
    }
    return pares;
  },
};

const paraConferir = (id) => Object.values(db.vagas).filter((v) => v.fonte === id && ACOMPANHA.includes(v.status));
export const sitesParaConferir = () => Object.keys(LEITORES).filter((id) => contaOk({ fonte: id }) && paraConferir(id).length);
export const podeConferir = () => !conferencia.rodando && !robo.ligado && !robo.conexao && !(navegadorAberto() && !robo.semJanela) && sitesParaConferir().length > 0;

/** Confere todos os sites conectados. Devolve as novidades: [{ vaga, texto }]. */
export async function conferirEtapas() {
  if (!podeConferir()) return [];
  conferencia.rodando = true; avisos.emit('mudou');
  const novidades = [], falhou = [];
  try {
    for (const id of sitesParaConferir()) {
      try {
        const pares = await visitar(id, (x) => LEITORES[id](paraConferir(id), x));
        if (!pares) { db.contas[id] = { conectada: false, caiu: true, em: new Date().toISOString() }; falhou.push(id); continue; } // pediu login
        for (const [v, l] of pares) { const texto = l && ACOMPANHA.includes(v.status) && aplicarLeitura(v, l); if (texto) novidades.push({ vaga: v, texto }); }
      } catch (e) { falhou.push(id); console.error(`${FONTES[id].nome}: não consegui conferir as etapas:`, e.message.split('\n')[0]); }
      if (robo.ligado || robo.conexao) break; // você pediu outra coisa: ela vem primeiro
    }
  } finally {
    db.ultimaConferencia = { em: new Date().toISOString(), falhou, novidades: novidades.length };
    conferencia.rodando = false; salvar();
  }
  if (novidades.length) avisos.emit('etapas', novidades);
  return novidades;
}
