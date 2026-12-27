import { normalize } from '../ai/extract.ts';
import { classify } from './classify.ts';
import type { Food, FoodGroup, Measure, NutrientKey } from '../types';

/** Alimento como sai do ETL: sem os campos que só existem no aparelho da pessoa. */
export type BaseFood = Pick<Food, 'id' | 'name' | 'key' | 'aliases' | 'group' | 'tags' | 'nutrients' | 'measures' | 'source'>;

export const TACO_SOURCE = 'TACO, 4ª ed. (NEPA/UNICAMP, 2011)';

const TACO_GROUP: Record<string, FoodGroup> = {
  'Cereais e derivados': 'cereais',
  'Verduras, hortaliças e derivados': 'verduras',
  'Frutas e derivados': 'frutas',
  'Gorduras e óleos': 'gorduras',
  'Pescados e frutos do mar': 'pescados',
  'Carnes e derivados': 'carnes',
  'Leite e derivados': 'leites',
  'Bebidas (alcoólicas e não alcoólicas)': 'bebidas',
  'Ovos e derivados': 'ovos',
  'Produtos açucarados': 'acucarados',
  Miscelâneas: 'miscelanea',
  'Outros alimentos industrializados': 'industrializados',
  'Alimentos preparados': 'preparados',
  'Leguminosas e derivados': 'leguminosas',
  'Nozes e sementes': 'nozes',
};

const TACO_COLUMN: Partial<Record<NutrientKey, string>> = {
  kcal: 'energy_kcal', proteina: 'protein_g', carbo: 'carbohydrate_g', gordura: 'lipids_g', saturada: 'saturated_g', fibra: 'dietary_fiber_g',
  colesterol: 'cholesterol_mg', sodio: 'sodium_mg', potassio: 'potassium_mg', calcio: 'calcium_mg', ferro: 'iron_mg', magnesio: 'magnesium_mg',
  zinco: 'zinc_mg', vitC: 'vitamin_c_mg',
};

/** Nomes regionais e populares que ajudam na busca: [trecho do nome, apelidos]. */
const ALIASES: [RegExp, string[]][] = [
  [/^mandioca/, ['aipim', 'macaxeira']],
  [/^abobora/, ['jerimum']],
  [/^batata baroa/, ['mandioquinha', 'batata salsa']],
  [/^mexerica|^tangerina/, ['bergamota', 'mexerica', 'tangerina']],
  [/^pao trigo frances/, ['paozinho', 'cacetinho', 'pao de sal']],
  [/^cana aguardente/, ['cachaca', 'pinga']],
  [/^castanha-do-brasil/, ['castanha do para']],
  [/^refrigerante tipo cola/, ['coca']],
  [/queijo mozarela/, ['mussarela', 'mucarela']],
  [/queijo \(tofu\)/, ['tofu']],
  [/^acai/, ['acai na tigela']],
  [/^carne bovina/, ['boi', 'bife']],
  [/^pipoca/, ['milho de pipoca']],
  [/^inhame|^cara\b/, ['cara', 'inhame']],
  [/^ciriguela/, ['seriguela']],
];

const plain = (s: string) => normalize(s).replace(/,/g, '').replace(/\s+/g, ' ');

/** Corrige grafias antigas ou erradas da tabela, sem mudar o sentido. */
const fixName = (s: string) =>
  s.trim().replace(/\s+/g, ' ').replace(/,(?=\S)/g, ', ').replace(/Lingüiça/g, 'Linguiça').replace(/mingnon/g, 'mignon').replace('Geléia', 'Geleia').replace('65%de', '65% de').replace(/\bcozida\/10minutos/, 'cozida (10 minutos)').replace(/\bcozido\/10minutos/, 'cozido (10 minutos)');

/** "Tr" (traço) vira 0; célula vazia fica ausente, porque a fonte não informa. */
export function parseValue(raw: string | undefined): number | undefined {
  const s = (raw ?? '').trim();
  if (s === '') return undefined;
  if (s === 'Tr') return 0;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

export type Row = Record<string, string>;

export function transformTaco(rows: Row[], measureRows: Row[]): BaseFood[] {
  const measures = new Map<string, Measure[]>();
  for (const m of measureRows) {
    // "porção" repete outras medidas e confunde; o resto entra como veio do IBGE.
    if (m.medida.startsWith('porção')) continue;
    const list = measures.get(m.taco_id) ?? [];
    list.push({ label: m.medida, grams: Number(m.gramas) });
    measures.set(m.taco_id, list);
  }
  return rows.map((r) => {
    const name = fixName(r.nome);
    const group = TACO_GROUP[r.categoria];
    if (!group) throw new Error(`Categoria desconhecida na TACO: ${r.categoria}`);
    const nutrients: BaseFood['nutrients'] = {};
    for (const [key, col] of Object.entries(TACO_COLUMN) as [NutrientKey, string][]) {
      const v = parseValue(r[col]);
      if (v !== undefined) nutrients[key] = v;
    }
    const trans = [parseValue(r.trans_c18_1_g), parseValue(r.trans_c18_2_g)].filter((v) => v !== undefined);
    // A tabela traz um caso impossível (saturada maior que a gordura total): melhor "sem dado" do que um alerta errado.
    if ((nutrients.saturada ?? 0) > (nutrients.gordura ?? Infinity) + 0.5) delete nutrients.saturada;
    if (trans.length) nutrients.trans = Math.round(trans.reduce((a, b) => a + b, 0) * 100) / 100;
    const key = plain(name);
    return {
      id: `taco-${r.id}`,
      name,
      key,
      aliases: [...new Set(ALIASES.filter(([re]) => re.test(key)).flatMap(([, a]) => a))].filter((a) => !key.includes(a)),
      group,
      tags: classify(name, group),
      nutrients,
      measures: measures.get(r.id) ?? [],
      source: TACO_SOURCE,
    };
  });
}

/** Planilha própria (data/fontes/alimentos-proprios.csv): a fonte é obrigatória em cada linha. */
export function transformOwn(rows: Row[], groups: readonly string[]): BaseFood[] {
  const cols: [NutrientKey, string][] = [
    ['kcal', 'energia_kcal'], ['proteina', 'proteina_g'], ['carbo', 'carboidrato_g'], ['gordura', 'gordura_g'], ['saturada', 'gordura_saturada_g'], ['fibra', 'fibra_g'], ['sodio', 'sodio_mg'],
  ];
  return rows.map((r, i) => {
    const where = `alimentos-proprios.csv, linha ${i + 2}`;
    if (!r.nome?.trim()) throw new Error(`${where}: falta o nome`);
    if (!r.fonte?.trim()) throw new Error(`${where}: falta a fonte de "${r.nome}"`);
    if (!groups.includes(r.grupo)) throw new Error(`${where}: grupo inválido "${r.grupo}"`);
    const name = r.nome.trim();
    const key = plain(name);
    const nutrients: BaseFood['nutrients'] = {};
    for (const [k, col] of cols) {
      const v = parseValue(r[col]);
      if (v !== undefined) nutrients[k] = v;
    }
    const grams = parseValue(r.medida_g);
    return {
      id: `proprio-${key.replace(/[^a-z0-9]+/g, '-')}`,
      name,
      key,
      aliases: (r.apelidos ?? '').split(';').map(plain).filter(Boolean),
      group: r.grupo as FoodGroup,
      tags: classify(name, r.grupo as FoodGroup),
      nutrients,
      measures: r.medida && grams ? [{ label: r.medida, grams }] : [],
      source: r.fonte.trim(),
    };
  });
}

/** Confere os dados antes de gravar. Erros param o ETL; avisos só aparecem no relatório. */
export function validate(foods: BaseFood[]): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const ids = new Set<string>();
  for (const f of foods) {
    if (ids.has(f.id)) errors.push(`id repetido: ${f.id}`);
    ids.add(f.id);
    const n = f.nutrients;
    for (const [k, v] of Object.entries(n)) if (!(v >= 0)) errors.push(`${f.name}: ${k} inválido (${v})`);
    if ((n.kcal ?? 0) > 902) errors.push(`${f.name}: ${n.kcal} kcal/100 g é impossível`);
    if ((n.proteina ?? 0) + (n.carbo ?? 0) + (n.gordura ?? 0) > 105) errors.push(`${f.name}: macronutrientes passam de 100 g`);
    if ((n.saturada ?? 0) > (n.gordura ?? Infinity) + 0.5) warnings.push(`${f.name}: gordura saturada maior que a total`);
    if (n.kcal === undefined) warnings.push(`${f.name}: a fonte não informa calorias`);
    else if (n.proteina !== undefined && n.carbo !== undefined && n.gordura !== undefined && !f.tags.includes('alcool')) {
      const est = 4 * n.proteina + 4 * n.carbo + 9 * n.gordura;
      if (Math.abs(est - n.kcal) > Math.max(40, n.kcal * 0.25)) warnings.push(`${f.name}: ${n.kcal} kcal, mas os macronutrientes somam ~${Math.round(est)}`);
    }
    for (const m of f.measures) if (!(m.grams > 0 && m.grams < 2500)) errors.push(`${f.name}: medida "${m.label}" com ${m.grams} g`);
  }
  return { errors, warnings };
}
