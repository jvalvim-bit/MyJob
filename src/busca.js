import { db, salvar, registrar, avisos } from './banco.js';
import { FONTES, buscarPagina, detalhar, completar, pausa } from './fontes.js';
import { avaliar, impressaoDigital, semelhanca } from './filtro.js';
import { alvos, nomeAlvo } from './regiao.js';
import { areaOk, conectadas } from './lista.js';
import { esperar, norm } from './util.js';

// sites: { [id]: { feitos, total, achadas, agora, fim } } alimenta as barras de progresso do painel.
export const busca = { rodando: false, sites: {}, parar: false };
const diz = (id, x) => { Object.assign(busca.sites[id], x); avisos.emit('mudou'); };

export function aplicarAvaliacao(v) {
  const a = avaliar(v, db.config);
  v.nota = a.nota; v.motivos = a.motivos; v.alertas = a.alertas; v.categoria = a.categoria;
  return a;
}

// Quando as preferências mudam, reavalia só o que ainda não foi decidido por você.
export function reavaliarTudo() {
  for (const v of Object.values(db.vagas)) {
    if (!(v.status === 'nova' || (v.status === 'descartada' && v.descartadaPor === 'filtro'))) continue;
    const a = aplicarAvaliacao(v);
    if (v.escolhida) { v.alertas = [...a.alertas, ...(a.serve ? [] : a.motivos)]; if (!a.serve) v.motivos = []; continue; } // você quis esta: o filtro só avisa
    v.status = a.serve ? 'nova' : 'descartada';
    v.descartadaPor = a.serve ? null : 'filtro';
  }
  salvar();
}

function guardar(v, conta) {
  v.id = `${v.fonte}-${v.idExterno}`;
  v.achadaEm = new Date().toISOString();
  const digital = impressaoDigital(v);
  v.digital = digital;
  // Compara só com vagas que estão valendo ou que você mesmo já decidiu.
  const gemea = Object.values(db.vagas).find((o) => !['filtro', 'repetida'].includes(o.descartadaPor)
    && ((digital && o.digital === digital) || (norm(o.titulo) === norm(v.titulo) && semelhanca(o, v) >= 0.6)));
  const a = aplicarAvaliacao(v);
  if (gemea && a.serve) {
    (gemea.tambemEm ??= []).push({ fonte: v.fonte, url: v.url });
    v.status = 'descartada'; v.descartadaPor = 'repetida'; v.motivos = [`Repetida: já está na lista pelo ${FONTES[gemea.fonte]?.nome ?? 'cadastro manual'}`];
    conta.repetidas++;
  } else if (!a.serve) { v.status = 'descartada'; v.descartadaPor = 'filtro'; conta.filtradas++; }
  else {
    v.status = 'nova'; conta.novas++;
    if (db.config.modo === 'automatico' && v.nota >= db.config.notaMinima && v.contrato === 'CLT' && areaOk(v)) {
      v.status = 'fila'; registrar(v, `Entrou na fila sozinha (modo automático, nota ${v.nota})`);
    }
  }
  db.vagas[v.id] = v;
  salvar();
}

async function buscarNaFonte(id, termos, conta) {
  const cfg = db.config, vistos = new Set();
  // O mesmo endereço pode sair de dois alvos (estado sem busca própria vai na capital): visita uma vez só.
  const endereco = (t, a) => FONTES[id].urlBusca(t, a, 1), jaFui = new Set();
  const tarefas = alvos(cfg).flatMap((a) => termos.map((t) => [t, a])).filter(([t, a]) => { const u = endereco(t, a); return u && !jaFui.has(u) && jaFui.add(u); });
  let erros = 0, feitos = 0;
  diz(id, { total: tarefas.length });
  const recusou = (e) => { conta.erros.push(`${FONTES[id].nome}: ${e.message}`); diz(id, { recusou: true }); };
  for (const [termo, alvo] of tarefas) {
    for (let p = 1; p <= cfg.paginas; p++) {
      if (busca.parar) return;
      diz(id, { agora: `${termo}, ${nomeAlvo(alvo)}${p > 1 ? ` (página ${p})` : ''}` });
      let lista = [];
      try { lista = await buscarPagina(id, termo, alvo, p); erros = 0; }
      catch (e) {
        if ([401, 403, 429].includes(e.codigo) || ++erros >= 3) return recusou(e); // recusou ou caiu: não insiste
        conta.erros.push(`${FONTES[id].nome}: ${e.message}`);
      }
      const ineditas = lista.filter((v) => !vistos.has(v.idExterno) && !db.vagas[`${id}-${v.idExterno}`]);
      lista.forEach((v) => vistos.add(v.idExterno));
      for (const v of ineditas) {
        if (busca.parar) return;
        conta.vistas++;
        completar(v);
        // Só abre a página da vaga se o cartão já não a descartou.
        if (avaliar(v, cfg).serve) {
          await esperar(pausa(id));
          try { await detalhar(v); } catch (e) { if ([403, 429].includes(e.codigo)) return recusou(e); }
        }
        const antes = conta.novas;
        guardar(v, conta);
        if (conta.novas > antes) diz(id, { achadas: busca.sites[id].achadas + 1 });
      }
      await esperar(pausa(id));
      if (!ineditas.length) break;
    }
    diz(id, { feitos: ++feitos });
  }
}

let depois = new Set(); // sites pedidos enquanto outra busca rodava
// Sem dizer quais, procura nos sites conectados: é de lá que dá para enviar.
export async function buscarTudo({ termos = db.config.termos, fontes = conectadas() } = {}) {
  if (busca.rodando) { fontes.forEach((x) => depois.add(x)); return null; }
  if (!fontes.length) return null;
  busca.rodando = true; busca.parar = false;
  busca.sites = Object.fromEntries(fontes.map((id) => [id, { feitos: 0, total: 0, achadas: 0, agora: '', fim: false }]));
  const conta = { vistas: 0, novas: 0, filtradas: 0, repetidas: 0, erros: [], sites: fontes, inicio: new Date().toISOString() };
  avisos.emit('mudou');
  try { await Promise.all(fontes.map((x) => buscarNaFonte(x, termos, conta).catch((e) => conta.erros.push(`${FONTES[x].nome}: ${e.message}`)).finally(() => diz(x, { fim: true, agora: '' })))); }
  finally {
    conta.erros = [...new Set(conta.erros)];
    conta.fim = new Date().toISOString();
    reavaliarTudo(); // tira da lista o que passou do prazo
    db.ultimaBusca = conta; busca.rodando = false; salvar();
  }
  const resto = [...depois]; depois = new Set();
  if (resto.length && !busca.parar) return buscarTudo({ termos, fontes: resto });
  return conta;
}
export const pararBusca = () => { busca.parar = true; depois = new Set(); avisos.emit('mudou'); };
