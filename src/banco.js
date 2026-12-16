// Guarda tudo em dados/banco.json. A gravação é atômica: escreve num temporário e renomeia.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EventEmitter } from 'node:events';
import { lerLocal, escreverLocal } from './regiao.js';
import { AREAS } from './filtro.js';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DADOS = process.env.ROBO_DADOS || path.join(RAIZ, 'dados');
fs.mkdirSync(DADOS, { recursive: true });

const ARQ = path.join(DADOS, 'banco.json');
export const avisos = new EventEmitter();
avisos.setMaxListeners(50);

export const CONFIG_PADRAO = {
  termos: ['atendente', 'recepcionista', 'vendedor', 'garçom', 'operador de caixa', 'operador de loja',
    'auxiliar administrativo', 'assistente administrativo', 'assistente comercial', 'consultor de vendas',
    'promotor de vendas', 'operador de telemarketing', 'estoquista', 'repositor'],
  areas: AREAS,               // quais tipos de vaga você quer ver e enviar
  alcance: 'cidades',         // 'cidades' | 'estados' | 'brasil'
  locais: ['São Luís/MA'], estados: ['MA'], aceitarRemoto: false,
  salarioMin: 1600, salarioMax: 2000, aceitarAcimaDoMax: true,
  aceitarSalarioNaoInformado: true, aceitarTemporario: false, aceitarPcd: false,
  ignorarPalavras: [],
  paginas: 2, maxDiasPublicada: 7,
  buscaAutomaticaHoras: 6,
  conferirEtapas: true,       // de hora em hora vê no Gupy e no InfoJobs se alguma candidatura mudou de etapa
  modo: 'aprovar',            // 'aprovar' = você aprova cada vaga | 'automatico' = entra na fila sozinha
  notaMinima: 70,
  limiteDiario: 25, intervaloSegundos: 20, esperaHumanoMinutos: 10,
  confirmarAntesDeEnviar: false,
  mostrarChrome: false,       // false = o Chrome trabalha escondido e só aparece quando precisa de você
  curriculoEnvio: 'adaptado', // 'adaptado' = um para cada tipo de vaga | 'meu' = o arquivo que você enviou
  ficarNaBandeja: true,       // fechar a janela deixa o programa trabalhando perto do relógio
  mostrarSuperior: true,
};

// Na primeira vez (ou se a pasta dados sumir), começa dos dados que estão em modelo/.
for (const n of ['perfil.json', 'curriculo.json']) {
  const de = path.join(RAIZ, 'modelo', n), para = path.join(DADOS, n);
  if (!fs.existsSync(para) && fs.existsSync(de)) fs.copyFileSync(de, para);
}

const vazio = { vagas: {}, config: {}, respostas: {}, contas: {}, ultimaBusca: null, ultimaConferencia: null };
let banco = fs.existsSync(ARQ) ? { ...vazio, ...JSON.parse(fs.readFileSync(ARQ, 'utf8')) } : structuredClone(vazio);
// Até a versão 1 havia uma cidade só, em campos separados.
if (banco.config.cidade && !banco.config.locais) {
  const { cidade, uf, cidadesAceitas = [] } = banco.config;
  const locais = [cidade, ...cidadesAceitas].map((c) => lerLocal(`${c}/${uf}`)).filter(Boolean).map(escreverLocal);
  if (locais.length) Object.assign(banco.config, { locais: [...new Set(locais)], estados: [uf] });
}
for (const k of ['cidade', 'uf', 'estado', 'cidadesAceitas']) delete banco.config[k];
banco.config = { ...structuredClone(CONFIG_PADRAO), ...banco.config };
// Vaga que você pulou está descartada: não fica como pendência nem volta para o envio.
for (const v of Object.values(banco.vagas)) if (v.status === 'problema' && v.motivoParada === 'Você pulou esta vaga') Object.assign(v, { status: 'descartada', descartadaPor: 'voce', motivoParada: null });
// Vaga que você já tirou da fila não volta marcada.
for (const v of Object.values(banco.vagas)) if (v.status === 'nova' && v.marcada === undefined && v.historico?.at(-1)?.texto === 'Voltou para decidir') v.marcada = false;

for (const k of Object.keys(banco.respostas)) if (!k || /^(campo )?obrigatori[oa]$|^(escreva|digite|insira) |^(sua )?resposta$/.test(k)) delete banco.respostas[k];

export const db = banco;

let pendente = null;
export function gravarAgora() {
  clearTimeout(pendente); pendente = null;
  const tmp = ARQ + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
  fs.renameSync(tmp, ARQ);
}
export function salvar() {
  if (!pendente) pendente = setTimeout(gravarAgora, 150);
  avisos.emit('mudou');
}

export function lerJson(nome) {
  const f = path.join(DADOS, nome);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
}
export function gravarJson(nome, valor) {
  const f = path.join(DADOS, nome);
  fs.writeFileSync(f + '.tmp', JSON.stringify(valor, null, 2));
  fs.renameSync(f + '.tmp', f);
  avisos.emit('mudou');
}

export function registrar(vaga, texto) {
  (vaga.historico ??= []).push({ em: new Date().toISOString(), texto });
}
export function mudarStatus(vaga, status, texto) {
  vaga.status = status;
  vaga.atualizadaEm = new Date().toISOString();
  if (status === 'enviada' && !vaga.enviadaEm) vaga.enviadaEm = vaga.atualizadaEm;
  if (texto) registrar(vaga, texto);
  salvar();
}
