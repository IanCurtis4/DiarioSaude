import { normalize } from '../ai/extract.ts';
import type { FoodGroup, FoodTag } from '../types';

/**
 * Descobre as características de um alimento (tags) a partir do nome e do grupo.
 * É usado pelo ETL (base que acompanha o app), pelo cadastro manual e pelos
 * produtos consultados na internet, para as regras das condições valerem igual em todos.
 * Este arquivo roda também no Node, por isso os imports levam ".ts".
 */

const has = (n: string, re: RegExp) => re.test(n);

export function classify(name: string, group: FoodGroup): FoodTag[] {
  // Expressões que confundem as regras: "batata doce" não é doce, "peixe de água doce" também não.
  const n = normalize(name)
    .replace(/[,;()/%]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/batata doce|polvilho doce|erva-doce|erva doce|agua doce/g, (m) => m.replace(/.?doce/, ''));
  const t = new Set<FoodTag>();
  const add = (tag: FoodTag, cond: boolean) => cond && t.add(tag);
  const diet = has(n, /dietetic|diet\b|zero\b|sem acucar/);

  // Bebidas
  add('alcool', has(n, /aguardente|cerveja|vinho|cachaca|vodka|whisky|\bgin\b|licor|caipirinha|espumante/));
  add('bebida-acucarada', !diet && has(n, /refrigerante|caldo de|isotonica|bebida lactea|leite fermentado|achocolatado|nectar|energetico|refresco/) && !has(n, /caldo de (carne|galinha)|tablete/));
  if (has(n, /cana caldo de/)) t.add('bebida-acucarada');
  add('cafeina', has(n, /\bcafe\b|cha mate|cha preto|cha verde|tipo cola|tipo guarana|capuccino|cappuccino|energetico/));
  add('suco', has(n, /\bsuco\b/) && !has(n, /limao/));

  // Doces e chocolate
  const sweetGroup = group === 'acucarados' && !has(n, /amargo 8|cacau em po/);
  add('doce', !diet && (sweetGroup || has(n, /\bdoce\b|em calda|\bcalda\b|bolo (pronto|mistura|de|simples)|recheado|wafer|petit suisse|iogurte sabor|condensado|curau|pacoca|pe-de-moleque|gelatina|chantilly|farinha lactea|milho acucar|sorvete|brigadeiro|pudim|capuccino|xarope|\bmel\b|acucar\b/)) && !has(n, /sem acucar/));
  add('chocolate', has(n, /chocolate|\bcacau\b|achocolatado/) && !has(n, /caqui/));

  // Grau de processamento (critério aproximado, inspirado na classificação do Guia Alimentar)
  add('embutido', has(n, /apresuntado|linguica|mortadela|presunto|salame|salsicha|bacon|peito de peru/));
  add(
    'ultraprocessado',
    has(n, /biscoito (doce|salgado|recheado)|instantaneo|refrigerante|isotonica|tipo chips|salgadinho|hamburguer|caldo de .*tablete|margarina|achocolatado|gelatina|cereal matinal|mistura para|petit suisse|iogurte sabor|bebida lactea|maionese tradicional|chantilly|leite fermentado|pao .*forma|bolo pronto|farinha lactea|molho industrializado|tempero a base|apresuntado|mortadela|presunto|salame|salsicha|linguica|nuggets|energetico|sorvete/),
  );
  add('fritura', has(n, /\bfrit[oa]s?\b|milanesa|tipo chips|acaraje|bolinho de arroz|coxinha/));

  // Origem animal
  add('carne-vermelha', has(n, /carne bovina|\bporco\b|\bbife\b|charque|hamburguer|\bquibe\b|toucinho|estrogonofe de carne|almondega|picanha|barreado|vaca atolada|feijoada|sarapatel|carne seca|cordeiro/));
  add('ave', has(n, /\bfrango\b|\bperu\b/) && !t.has('embutido'));
  const seafood = has(n, /camarao|caranguejo|lula|polvo|marisco/);
  add('peixe', (group === 'pescados' && !seafood) || has(n, /\bpeixe\b|\batum\b|sardinha|salmao|bacalhau|tilapia/));
  add('peixe-gordo', has(n, /sardinha|salmao|\batum\b|cavala|arenque/));
  const milk =
    (group === 'leites' || has(n, /\bleite\b|queijo|iogurte|manteiga|requeijao|lactea|estrogonofe|capuccino|creme de leite|bolo pronto|pudim|sorvete/)) &&
    !has(n, /leite de coco|coco leite|couve manteiga|leite de soja|queijo \(?tofu|soja|tofu|sem lactose|zero lactose/);
  add('laticinio', milk);
  // Queijos duros e manteiga têm bem menos lactose que leite e queijos frescos.
  add('lactose', milk && !has(n, /parmesao|meia cura|queijo prato|manteiga/));

  // Vegetais
  add('leguminosa', (group === 'leguminosas' || has(n, /feijao|feijoada|feijoes|lentilha|grao-de-bico|grao de bico|ervilha|\bsoja\b/)) && !has(n, /amendoim|oleo|pao|feijao broto/));
  add('oleaginosa', has(n, /amendoim|amendoa|castanha|\bnoz\b|nozes|gergelim|linhaca|pacoca|pistache|avela|semente de|girassol semente/) && !has(n, /\boleo\b/));
  const tuber = has(n, /\bbatata\b|mandioca|\bcara\b|inhame|aipim|macaxeira/) && !has(n, /bolo|biscoito|nhoque/);
  add('tuberculo', tuber && !has(n, /fecula|farinha|farofa/));
  const fruitProduct = t.has('doce') || t.has('suco') || t.has('bebida-acucarada');
  add('fruta', group === 'frutas' && !fruitProduct && !t.has('chocolate') && !has(n, /suco/));
  add('verdura', group === 'verduras' && !tuber && !t.has('fritura') && !has(n, /farinha|fecula|polvilho|pao|nhoque|biscoito|molho/));
  add('acido', has(n, /laranja|limao|tangerina|mexerica|tomate|abacaxi|maracuja|vinagre/) && !has(n, /refrigerante|iogurte/));
  add('picante', has(n, /\bpimentas?\b/));

  // Cereais
  const bread = has(n, /\bpao\b|^torrada|pao torrado/) && !has(n, /queijo|fruta-pao/);
  const wheat =
    bread ||
    has(n, /trigo|centeio|cevada|aveia|macarrao|lasanha|\bpastel\b|farinha de rosca|milanesa|coxinha|croquete|empada|\bquibe\b|tabule|nhoque|cerveja|shoyu|yakisoba|farinha lactea|vatapa|almondega|pizza|esfiha|seitan/) ||
    (has(n, /biscoito|bolacha/) && !has(n, /polvilho/)) ||
    (has(n, /\bbolo\b/) && !has(n, /bolo de arroz/));
  add('gluten', wheat && !has(n, /sem gluten/));
  add('integral', (has(n, /integral|\baveia\b/) && !milk) || has(n, /pipoca/));
  add(
    'refinado',
    !t.has('integral') &&
      (bread || has(n, /arroz (tipo|carreteiro)|bolinho de arroz|macarrao|lasanha|biscoito|\bbolo\b|^farinha (de )?(trigo|arroz|rosca|mandioca|puba)|amido|fecula|tapioca|^polvilho|cereal matinal|milho flocos|creme de (arroz|milho)|pastel|nhoque|cuscuz|torrada/)),
  );

  add('gordura-vegetal', group === 'gorduras' && has(n, /oleo|azeite/) && !has(n, /dende|babacu|margarina/));

  // Cru ou em pó, que precisa de preparo antes de comer.
  const raw = has(n, /\bcru[as]?\b/);
  add(
    'ingrediente',
    (raw && (['cereais', 'leguminosas', 'carnes', 'pescados', 'ovos', 'miscelanea'].includes(group) || tuber || has(n, /pao de queijo|berinjela|jurubeba|jilo|quiabo/)) && !has(n, /aveia|amendoim/)) ||
      has(n, /\bpo\b|^farinha|fermento|^sal\b|tablete|amido|fecula|^polvilho|mistura para|tempero|suco concentrado/),
  );
  return [...t];
}
