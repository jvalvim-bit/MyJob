// Analisa um currículo com regras simples e explicadas, e compara com as palavras que aparecem nas vagas da sua lista.
// Não usa internet nem inteligência artificial: cada observação diz exatamente o que foi visto no texto.
import { norm } from './util.js';
import { separarPartes, interpretar } from './leitor.js';

// [como aparece na tela, padrão no texto da vaga e no currículo]
const TERMOS = [
  ['Atendimento ao cliente', /\batend\w*( ao| a| de)?( cliente| publico)?/], ['Vendas', /\b(vendas?|vender|vendedor\w*)\b/], ['Negociação', /\bnegocia\w+/], ['Metas', /\bmetas?\b/], ['Pós-venda', /\bpos-? ?vendas?\b/],
  ['Operação de caixa', /\b(operador\w* de caixa|operacao de caixa|abertura e fechamento de caixa|fechamento de caixa|frente de caixa)\b/], ['Excel', /\bexcel\b/], ['Pacote Office', /\b(pacote office|word|powerpoint)\b/], ['Informática', /\binformatica\b/],
  ['Organização', /\borganiza\w+/], ['Comunicação', /\bcomunica\w+/], ['Trabalho em equipe', /\b(trabalho|trabalhar|atuar) em (equipe|time)\b/], ['Proatividade', /\bproativ\w+/], ['Pontualidade', /\bpontual\w*/], ['Agilidade', /\b(agil\w*|dinamic\w+)\b/],
  ['Estoque', /\bestoque\w*/], ['Reposição de mercadorias', /\brepo(r|sicao|sitor\w*)\b/], ['Inventário', /\binventario\w*/], ['Conferência', /\bconfer(ir|encia|ente)\b/], ['Entrega e expedição', /\b(expedicao|entregas?)\b/], ['Limpeza e conservação', /\b(limpeza|higieniza\w+)\b/],
  ['CRM', /\bcrm\b/], ['WhatsApp', /\bwhats ?app\b/], ['Telefone e e-mail', /\b(atendimento telefonico|por telefone|telefone,? e-?mail|ligacoes)\b/], ['Telemarketing', /\b(telemarketing|call ?center|teleatend\w+)\b/], ['Cobrança', /\bcobranca\w*/],
  ['Recepção', /\brecep\w+/], ['Agendamento', /\bagend\w+/], ['Cadastro', /\bcadastr\w+/], ['Controle de documentos', /\b(documentos?|documentacao|arquivo)\b/], ['Planilhas', /\bplanilhas?\b/], ['Notas fiscais', /\b(notas? fisca\w+|faturamento|nf-?e)\b/], ['Rotinas administrativas', /\b(rotinas?|auxiliar|apoio) administrativ\w+/], ['Financeiro', /\b(financeiro|contas a (pagar|receber))\b/],
  ['Liderança', /\b(lideranca|liderar|coordena\w+)\b/], ['Eventos', /\beventos?\b/], ['Restaurante', /\b(restaurante|salao|garcom|pedidos|cardapio)\b/], ['Manipulação de alimentos', /\bmanipulacao de alimentos\b/], ['CNH', /\b(cnh|habilitacao)\b/], ['Inglês', /\bingles\b/], ['Libras', /\blibras\b/], ['Suporte técnico', /\bsuporte\b/], ['Crediário e cartões', /\b(crediario|cartao|cartoes|emprestimos?)\b/], ['Merchandising', /\b(merchandising|vitrine|exposicao de produtos|layout de loja)\b/],
];

export function palavrasDasVagas(vagas, texto) {
  const t = norm(texto), ds = vagas.map((v) => norm(`${v.titulo} ${v.descricao || v.resumo || ''}`)).filter((d) => d.length > 120);
  return { total: ds.length, termos: TERMOS.map(([termo, re]) => ({ termo, vagas: ds.filter((d) => re.test(d)).length, tem: re.test(t) })).filter((x) => x.vagas >= Math.max(2, ds.length * 0.08)).sort((a, b) => b.vagas - a.vagas).slice(0, 18) };
}

export function analisar({ texto, paginas }, vagas = []) {
  const t = norm(texto), itens = [];
  const diz = (tipo, peso, titulo, txt) => itens.push({ tipo, peso, titulo, texto: txt });
  const letras = t.replace(/[^a-z]/g, '').length;
  if (letras < 200) return { nota: 5, ilegivel: true, itens: [{ tipo: 'falta', peso: 95, titulo: 'O arquivo não tem texto que dê para ler', texto: 'Parece uma foto ou um papel escaneado. Os sites de vaga também não conseguem ler. Crie um currículo aqui no programa ou exporte em PDF direto do Word.' }], termos: [], total: 0, palavras: 0, paginas };
  const p = separarPartes(texto), lido = interpretar(texto), palavras = texto.split(/\s+/).filter(Boolean).length;

  // contato
  if (!lido.contato.email) diz('falta', 12, 'Falta o e-mail', 'Sem ele, muita empresa não consegue responder.'); else diz('bom', 0, 'Tem e-mail', lido.contato.email);
  if (!lido.contato.telefone) diz('falta', 14, 'Falta o telefone com DDD', 'Em vaga de base, quase todo contato é por WhatsApp ou ligação.'); else diz('bom', 0, 'Tem telefone com DDD', lido.contato.telefone);
  const cabeca = norm([...(p.topo || []), ...(p.outros || [])].join(' '));
  if (!/\b(bairro|cidade|residente|moro|endereco|rua|avenida|maranhao)\b/.test(cabeca) && !/[-–/,(|] ?(ac|al|ap|am|ba|ce|df|es|go|ma|mt|ms|mg|pa|pb|pr|pe|pi|rj|rn|rs|ro|rr|sc|sp|se|to)\b/.test(cabeca)) diz('atencao', 5, 'Não achei sua cidade e bairro no começo', 'Quem contrata olha a distância até o trabalho. Cidade e bairro bastam, sem rua e número.');
  const demais = [[/\bcpf\b/, 'CPF'], [/\brg\b|\bidentidade\b(?! (visual|corporativa))/, 'RG'], [/\bctps\b|carteira de trabalho/, 'carteira de trabalho'], [/\bestado civil\b|\b(solteir|casad|divorciad)[oa]\b/, 'estado civil'], [/\bfiliacao\b|\bnome d[ao] (mae|pai)\b/, 'nome dos pais']].filter(([re]) => re.test(t)).map(([, n]) => n);
  if (demais.length) diz('atencao', 6, `Tire do currículo: ${demais.join(', ')}`, 'Não ajuda na escolha e expõe seus dados. A empresa pede na contratação.');

  // tamanho
  if (paginas > 2) diz('atencao', 12, `Está com ${paginas} páginas`, 'Para vagas de base, uma página é o ideal e duas é o limite. Quem seleciona costuma olhar só o começo.');
  else if (paginas) diz('bom', 0, paginas === 1 ? 'Cabe em uma página' : 'Tem duas páginas', paginas === 1 ? 'É o tamanho ideal para vaga de base.' : 'Aceitável. Se der para cortar, uma é melhor.');
  if (palavras < 110) diz('atencao', 10, `Pouco texto: ${palavras} palavras`, 'Conte em duas ou três frases o que você fazia em cada trabalho.');
  else if (palavras > 650) diz('atencao', 7, `Muito texto: ${palavras} palavras`, 'Deixe até três frases por experiência e corte o que não tem a ver com a vaga.');

  // partes
  const objetivoOuResumo = lido.objetivo || lido.resumo;
  if (!objetivoOuResumo) diz('falta', 9, 'Falta um objetivo ou resumo no começo', 'Duas linhas dizendo o que você procura e o que sabe fazer já ajudam.');
  else if (lido.resumo.length > 700) diz('atencao', 5, 'O resumo está comprido', `São ${lido.resumo.split(/\s+/).length} palavras. Três ou quatro linhas funcionam melhor.`);
  else diz('bom', 0, 'Começa com objetivo ou resumo', 'Quem lê entende logo o que você procura.');
  const ex = lido.experiencias;
  if (!p.experiencia?.length) diz('falta', 12, 'Não achei a parte de experiência', 'Use um título claro, como "Experiência profissional". Vale trabalho informal, voluntário e estágio.');
  else if (!ex.length) diz('atencao', 8, 'As experiências estão sem data', 'Coloque mês ou ano de início e fim em cada uma.');
  else {
    diz('bom', 0, `${ex.length} ${ex.length === 1 ? 'experiência' : 'experiências'} com data`, ex.slice(0, 4).map((e) => e.cargo || e.empresa).join(', '));
    const vazias = ex.filter((e) => !e.itens.length), longas = ex.filter((e) => e.itens.length > 4);
    if (vazias.length) diz('atencao', 6, `Sem descrição: ${vazias.map((e) => e.cargo || e.empresa).slice(0, 3).join(', ')}`, 'Escreva pelo menos uma frase do que você fazia.');
    if (longas.length) diz('atencao', 3, `Descrição longa em ${longas.map((e) => e.cargo || e.empresa).slice(0, 2).join(' e ')}`, 'Três frases por experiência são suficientes.');
    const falas = ex.flatMap((e) => e.itens).join(' ');
    if (falas && !/\b\d{1,5}\b(?!\/)/.test(falas.replace(/\b(19|20)\d{2}\b/g, ''))) diz('atencao', 4, 'Nenhum número nas experiências', 'Quando souber, diga quanto: "cerca de 80 atendimentos por dia", "equipe de 6 pessoas". Use só números verdadeiros.');
    const anos = ex.map((e) => Number((e.periodo.match(/(19|20)\d{2}(?!.*(19|20)\d{2})/) || [])[0])).filter(Boolean);
    if (anos.length > 1 && anos.some((a, i) => i && a > anos[i - 1])) diz('atencao', 3, 'As experiências não estão da mais recente para a mais antiga', 'É a ordem que quem seleciona espera.');
  }
  if (!p.formacao?.length) diz('falta', 8, 'Falta a escolaridade', 'Quase toda vaga de base pede ensino médio. Deixe isso escrito.');
  else if (!/ensino medio/.test(t)) diz('atencao', 5, 'Não cita o ensino médio', 'Muita triagem procura exatamente "ensino médio completo".');
  else diz('bom', 0, 'Cita o ensino médio', 'É o requisito mais comum nas vagas de base.');
  if (!p.habilidades?.length) diz('atencao', 5, 'Falta a parte de habilidades', 'Uma lista curta ajuda os sites a combinar seu currículo com as vagas.');

  // vagas
  const { termos, total } = palavrasDasVagas(vagas, texto), faltam = termos.filter((x) => !x.tem).slice(0, 6);
  if (termos.length) {
    const fortes = termos.slice(0, 10), acerto = fortes.filter((x) => x.tem).length;
    if (acerto / fortes.length < 0.6) diz('atencao', Math.round((1 - acerto / fortes.length) * 16), `Seu currículo tem ${acerto} das ${fortes.length} palavras mais pedidas`, `As vagas da sua lista também falam de: ${faltam.map((x) => /^([A-Z]{2}|WhatsApp|Excel|Pacote Office)/.test(x.termo) ? x.termo : x.termo.toLowerCase()).join(', ')}. Inclua só o que for verdade.`);
    else diz('bom', 0, `Tem ${acerto} das ${fortes.length} palavras mais pedidas`, 'Combina com o que as vagas da sua lista procuram.');
  }
  const nota = Math.max(5, 100 - itens.reduce((s, i) => s + i.peso, 0)), ordem = { falta: 0, atencao: 1, bom: 2 };
  return { nota, itens: itens.sort((a, b) => ordem[a.tipo] - ordem[b.tipo] || b.peso - a.peso), termos, total, palavras, paginas };
}
