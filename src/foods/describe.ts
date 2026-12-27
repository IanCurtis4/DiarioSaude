import { normalize } from '../ai/extract';
import { GROUP_TEXT, HIGH_LIMITS, NUTRIENT_INFO, TAG_CAUTION } from './groups';
import type { Food, FoodTag, NutrientKey } from '../types';

/** Textos de um alimento. O que a pessoa escreveu vale mais; o resto sai dos números e do grupo. */
export interface FoodText {
  about: string;
  benefits: string[];
  restrictions: string[];
  use: string;
}

const HIGHLIGHT: NutrientKey[] = ['fibra', 'proteina', 'vitC', 'calcio', 'ferro', 'potassio', 'magnesio', 'zinco'];
/** Critério do app para destacar um nutriente: pelo menos 15% do valor diário em 100 g. */
const HIGHLIGHT_MIN = 0.15;

const lines = (s?: string) => s?.split('\n').map((x) => x.trim()).filter(Boolean) ?? [];

export function dailyShare(key: NutrientKey, value: number): number | undefined {
  const vd = NUTRIENT_INFO[key].vd;
  return vd ? value / vd : undefined;
}

export function describeFood(f: Food): FoodText {
  const g = GROUP_TEXT[f.group];
  const auto = HIGHLIGHT.flatMap((k) => {
    const v = f.nutrients[k];
    const share = v === undefined ? undefined : dailyShare(k, v);
    return share !== undefined && share >= HIGHLIGHT_MIN ? [{ k, share }] : [];
  })
    .sort((a, b) => b.share - a.share)
    .slice(0, 4)
    .map(({ k, share }) => `${NUTRIENT_INFO[k].label}: 100 g têm ${Math.round(share * 100)}% do valor diário.`);

  const limits = f.group === 'bebidas' ? HIGH_LIMITS.liquido : HIGH_LIMITS.solido;
  const cautions = [
    ...((f.nutrients.sodio ?? 0) >= limits.sodio ? ['Alto em sódio.'] : []),
    ...((f.nutrients.saturada ?? 0) >= limits.saturada ? ['Alto em gordura saturada.'] : []),
    ...f.tags.flatMap((t) => TAG_CAUTION[t] ?? []),
  ];
  return {
    about: f.description?.trim() || g.about,
    benefits: lines(f.benefits).length ? lines(f.benefits) : auto,
    restrictions: lines(f.restrictions).length ? lines(f.restrictions) : cautions,
    use: f.howToUse?.trim() || g.use,
  };
}

/** Busca sem acento, em qualquer ordem; nomes que começam pelo termo vêm primeiro. */
export function searchFoods(foods: Food[], query: string): Food[] {
  const words = normalize(query).replace(/,/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return foods;
  const matches = (f: Food) => words.every((w) => [f.key, ...f.aliases].some((n) => n.includes(w)));
  const score = (f: Food) =>
    (f.key.startsWith(words[0]) ? 2 : 0) + (f.aliases.some((a) => a.startsWith(words[0])) ? 1 : 0) - (f.tags.includes('ingrediente') ? 1 : 0);
  return foods.filter(matches).sort((a, b) => score(b) - score(a) || a.key.localeCompare(b.key));
}

export const TAG_LABEL: Record<FoodTag, string> = {
  alcool: 'álcool', 'bebida-acucarada': 'bebida açucarada', doce: 'doce', chocolate: 'chocolate', ultraprocessado: 'ultraprocessado', embutido: 'embutido',
  fritura: 'fritura', 'carne-vermelha': 'carne vermelha', ave: 'frango e aves', peixe: 'peixe', 'peixe-gordo': 'sardinha, atum e salmão', laticinio: 'laticínio', lactose: 'com lactose',
  gluten: 'com glúten', leguminosa: 'feijões e afins', oleaginosa: 'castanhas e sementes', integral: 'integral', refinado: 'cereal refinado', fruta: 'fruta', suco: 'suco',
  verdura: 'verdura e legume', tuberculo: 'batata e raízes', cafeina: 'com cafeína', picante: 'com pimenta', acido: 'ácido', 'gordura-vegetal': 'óleo vegetal', ingrediente: 'cru ou em pó',
};
