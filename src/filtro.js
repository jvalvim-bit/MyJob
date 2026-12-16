// Decide se uma vaga serve e dá uma nota de 0 a 100, sempre dizendo o motivo.
import { norm, hash, diasDesde } from './util.js';
import { cidadeOk, outraCidade } from './regiao.js';
export { cidadeOk };

export function lerReais(txt) {
  return [...String(txt ?? '').matchAll(/R?\$\s*([\d.]+)(?:,(\d{2}))?/g)]
    .map((m) => Number(m[1].replace(/\./g, '') + '.' + (m[2] || '0')))
    .filter((n) => n >= 500 && n <= 30000);
}

// Campo de salário do site primeiro; se vier "a combinar", tenta achar no texto da vaga.
export function extrairSalario(campo, descricao = '') {
  let v = lerReais(campo);
  let origem = 'anúncio';
  if (!v.length) {
    const trecho = String(descricao).match(/(sal[áa]rio|remunera[çc][ãa]o|fixo|piso)[^\n]{0,60}?R?\$\s*[\d.]+(?:,\d{2})?(?:\s*(?:a|à|até|-|–)\s*R?\$?\s*[\d.]+(?:,\d{2})?)?/i);
    if (trecho) { v = lerReais(trecho[0]); origem = 'descrição'; }
  }
  if (!v.length) return null;
  const ate = /^\s*até/i.test(String(campo));
  const min = Math.min(...v), max = Math.max(...v);
  return { min: ate && v.length === 1 ? null : min, max, origem };
}

export function extrairContrato(...textos) {
  const t = norm(textos.filter(Boolean).join(' | '));
  if (/\b(jovem aprendiz|aprendiz|vacancy_type_apprentice)\b/.test(t)) return 'Aprendiz';
  if (/\b(clt|efetivo|effective|vacancy_type_effective)\b/.test(t) && !/\b(temporario|temporaria|intermitente)\b/.test(t)) return 'CLT';
  if (/\bintermitente\b/.test(t)) return 'Intermitente';
  if (/\b(temporari[oa]|vacancy_type_temporary)\b/.test(t)) return 'Temporário';
  if (/\b(estagio|estagiari[oa]|vacancy_type_internship)\b/.test(t)) return 'Estágio';
  if (/\b(pj|pessoa juridica|autonomo|freelancer|prestador|mei|vacancy_legal_entity|vacancy_type_freelancer|associado)\b/.test(t)) return 'PJ/Autônomo';
  return null;
}

// Cada categoria: [id, padrão no título, quanto combina com o currículo]
export const CATEGORIAS = [
  ['suporte', /\b(suporte|help ?desk|informatica|tecnico de ti|service desk)\b/, 30],
  ['eventos', /\b(eventos?|audiovisual|painel de led|operador de som|cerimonial)\b/, 30],
  ['administrativo', /\b(administrativ[oa]|escritorio|secretari[oa]|juridic[oa]|documentos|back ?office|faturamento|financeiro|departamento pessoal|rh|recursos humanos|cadastro|digitador|arquivista|almoxarife)\b/, 30],
  ['atendimento', /\b(atend\w*|recepc\w*|call ?center|telemarketing|sac|relacionamento|concierge|bilheteria|bilheteiro|guiche|portaria|porteiro|hospitalidade|teleatend\w*|cobranca)\b/, 30],
  ['restaurante', /\b(garcom|garconete|cumim|barman|bartender|barista|restaurante|lanchonete|cozinha|copeir[oa]|maitre|salao|fast ?food)\b/, 20],
  ['vendas', /\b(vend\w*|comercia\w*|caixa|loja|promotor\w*|consultor\w*|balconista|varejo|crediario|trade|fiscal)\b/, 24],
  ['logistica', /\b(estoqu\w*|repositor\w*|logistic\w*|conferente|separador|expedicao|deposito|entregador|motorista|almoxarifado|embalador)\b/, 18],
];
export const AREAS = [...CATEGORIAS.map(([id]) => id), 'geral'];
export function categoria(titulo) {
  const t = norm(titulo);
  // Atendente de restaurante/lanchonete é vaga de salão; atendente de loja é vaga de balcão.
  if (/atendente.*(restaurante|lanchonete|cafeteria)/.test(t)) return 'restaurante';
  return CATEGORIAS.find(([, re]) => re.test(t))?.[0] ?? 'geral';
}

const PROFISSAO_REGULADA = /\b(enfermeir[oa]|tecnic[oa] (de|em) (enfermagem|seguranca|radiologia|laboratorio|edificacoes|eletr\w+|mecanica|refrigeracao)|farmaceutic[oa]|medic[oa]|engenheir[oa]|arquitet[oa]|nutricionista|psicolog[oa]|fisioterapeuta|dentista|professor\w*|contador\w*|advogad[oa]|veterinari[oa]|assistente social|fonoaudiolog[oa]|eletricista|soldador\w*|mecanic[oa]|terapeutic[oa]|cuidador\w*|cabeleireir[oa]|manicure|costureir[oa])\b/;
const CARGO_ALTO = /\b(gerente|diretor\w*|coordenador\w*|especialista|senior|head|supervisor\w*|analista|executiv[oa])\b/;
const EXIGE_SUPERIOR = /(ensino )?superior (completo|cursando|em andamento|incompleto)|graduacao (completa )?em|formacao superior/;

export function avaliar(v, cfg) {
  const t = norm(v.titulo);
  const d = norm(v.descricao || v.resumo || '');
  const barrar = (motivo) => ({ serve: false, nota: 0, motivos: [motivo], alertas: [], categoria: categoria(v.titulo) });

  const cid = cidadeOk(v.local, cfg);
  if (cid === false) return barrar(`Fora da sua região (${v.local})`);

  const outra = outraCidade(v.titulo, cfg);
  if (outra) return barrar(`O título diz ${outra}, fora da sua região`);
  if (cid === null && v.fonte !== 'manual') return barrar('Não informa a cidade');

  const contrato = v.contrato;
  if (contrato === 'Estágio' || /\bestagi(o|ari)/.test(t)) return barrar('É estágio');
  if (contrato === 'Aprendiz' || /\baprendiz/.test(t)) return barrar('É vaga de aprendiz');
  if (contrato === 'PJ/Autônomo' || /\b(pj|autonomo|freelancer)\b/.test(t)) return barrar('É PJ ou autônomo, não CLT');
  const curto = /\bintermitente\b/.test(t) ? 'Intermitente' : /\btemporari[oa]\b/.test(t) ? 'Temporário' : contrato;
  if ((curto === 'Temporário' || curto === 'Intermitente') && !cfg.aceitarTemporario) return barrar(`Contrato ${curto.toLowerCase()}`);

  if (/\b(50|60)\s*(\+|mais\b|anos ou mais)|\b(terceira|melhor) idade\b/.test(t)) return barrar('Só para pessoas com 50 anos ou mais');
  const pcd = /\b(pcd|pessoas? com deficiencia)\b/;
  if (!cfg.aceitarPcd && (pcd.test(t) || /(exclusiv\w+|afirmativ\w+)[^.]{0,50}(pcd|pessoas? com deficiencia)/.test(d))) return barrar('Exclusiva para PcD');

  if (PROFISSAO_REGULADA.test(t)) return barrar('Exige formação ou ofício específico');
  if (CARGO_ALTO.test(t) && !/\b(auxiliar|assistente|atendente)\b/.test(t)) return barrar('Cargo acima do que você procura');
  if (/\b(motorista|entregador)\b/.test(t) && /\b(cnh|categoria|habilitacao)[^.]{0,15}\b(a|ac|ad|ae|c|d|e)\b/.test(`${t} ${d}`)) return barrar('Exige CNH diferente da sua (B)');
  if (/\b(motoboy|motociclista)\b/.test(t)) return barrar('Exige CNH A');

  const ignorada = cfg.ignorarPalavras.find((p) => p && t.includes(norm(p)));
  if (ignorada) return barrar(`Você pediu para ignorar "${ignorada}"`);

  const s = v.salario;
  if (s) {
    const topo = s.max ?? s.min;
    if (topo < cfg.salarioMin) return barrar(`Paga até R$ ${topo.toLocaleString('pt-BR')}, abaixo do seu mínimo`);
    if (!cfg.aceitarAcimaDoMax && (s.min ?? topo) > cfg.salarioMax) return barrar('Acima da sua faixa');
  } else if (!cfg.aceitarSalarioNaoInformado) return barrar('Não informa salário');

  if (v.publicada) {
    const dias = diasDesde(v.publicada);
    if (dias > cfg.maxDiasPublicada) return barrar(`Publicada há ${dias} dias`);
  } else if (v.detalhada && v.fonte !== 'manual') return barrar('Não informa quando foi publicada');

  const cat = categoria(v.titulo);
  const motivos = [], alertas = [];
  let nota = 20;
  const peso = CATEGORIAS.find(([id]) => id === cat)?.[2] ?? 8;
  nota += peso;
  motivos.push(peso >= 30 ? 'Combina bem com sua experiência' : peso >= 18 ? 'Combina em parte com sua experiência' : 'Pouca relação com sua experiência');

  if (s) {
    const topo = s.max ?? s.min;
    nota += 20;
    motivos.push(topo <= cfg.salarioMax ? 'Salário na sua faixa' : 'Salário acima da sua faixa');
    if ((s.min ?? topo) >= 3000 && cat === 'vendas') { nota -= 20; alertas.push('Valor alto para o cargo: pode depender de comissão'); }
  } else { nota += 8; alertas.push('Salário não informado'); }

  if (contrato === 'CLT') { nota += 15; motivos.push('CLT'); }
  else if (!contrato) { nota += 4; alertas.push('Tipo de contrato não informado'); }
  else alertas.push(`Contrato ${contrato.toLowerCase()}`);

  if (cid) nota += 5; else alertas.push('Cidade não informada');

  if (/sem experiencia|nao (e |eh )?(necessari[oa]|exig\w+)[^.]{0,20}experiencia|primeiro emprego|experiencia nao (e )?(necessaria|exigida)/.test(d + ' ' + t)) { nota += 10; motivos.push('Não exige experiência'); }
  else if (/experiencia (minima|comprovada|previa|anterior)|necessario experiencia|minimo de \d+ (meses|anos?)|\d+ (meses|anos?) de experiencia|experiencia (na funcao|na area)/.test(d) && !/(diferencial|desejavel)[^.]{0,30}experiencia|experiencia[^.]{0,40}(diferencial|desejavel)/.test(d)) {
    nota -= cat === 'atendimento' || cat === 'administrativo' ? 4 : 12;
    alertas.push('Pede experiência na função');
  }
  if (/ensino medio/.test(d)) { nota += 5; motivos.push('Pede ensino médio'); }
  if (EXIGE_SUPERIOR.test(d) && !/ensino medio/.test(d)) { nota -= /direito|qualquer area/.test(d) ? 0 : 10; alertas.push('Cita ensino superior'); }
  if (/\bingles\b/.test(d)) { nota += 5; motivos.push('Valoriza inglês'); }
  if (/\b(part ?time|meio periodo)\b/.test(t)) { nota -= 15; alertas.push('Meio período: o salário costuma ser menor'); }
  const idade = t.match(/a partir de (\d{2}) anos/);
  if (idade) alertas.push(`Anúncio pede a partir de ${idade[1]} anos`);
  if (/\b(pague|taxa de inscricao|investimento inicial|compre seu kit|renda extra|ganhos ilimitados)\b/.test(d)) { nota -= 25; alertas.push('Atenção: pode não ser emprego de verdade'); }

  return { serve: true, nota: Math.max(5, Math.min(100, nota)), motivos, alertas, categoria: cat };
}

// Quanto do texto das duas vagas é igual, de 0 a 1.
export function semelhanca(a, b) {
  const palavras = (v) => new Set(norm(v.descricao || v.resumo || '').split(/[^a-z0-9]+/).filter((p) => p.length > 3));
  const A = palavras(a), B = palavras(b);
  if (A.size < 8 || B.size < 8) return 0;
  let comuns = 0; for (const p of A) if (B.has(p)) comuns++;
  return comuns / (A.size + B.size - comuns);
}

// A mesma vaga costuma aparecer em vários sites (BNE e Trabalha Brasil, por exemplo).
export function impressaoDigital(v) {
  const titulo = norm(v.titulo).replace(/^vaga de /, '').replace(/[^a-z0-9 ]/g, '');
  const corpo = norm(v.descricao || v.resumo || '').replace(/[^a-z0-9]/g, '').replace(/^descricaogeral/, '').slice(0, 160);
  return corpo.length > 60 ? hash(titulo + '|' + corpo) : null;
}
