import type { Food, HealthCondition } from '../types';
import { evaluateFood } from '../health/engine';

/**
 * Monta um cardápio de 7 dias com alimentos do catálogo, no total de calorias do plano.
 * Alimentos que uma condição marcada manda evitar (ou que a pessoa ocultou no catálogo) não entram.
 * É determinístico: os mesmos dados geram sempre o mesmo cardápio.
 */

type Role = 'proteina' | 'energia' | 'fixo';
interface Slot {
  pool: [id: number, grams: number][];
  role: Role;
  /** Desloca o rodízio para o almoço e o jantar não repetirem o mesmo item. */
  shift?: number;
}
interface MealTemplate {
  name: string;
  slots: Slot[];
}

// Números = código do alimento na TACO; gramas = porção de partida.
const FRUIT: Slot['pool'] = [[182, 75], [226, 150], [222, 130], [214, 140], [239, 120], [200, 120], [164, 120], [243, 130], [235, 200], [236, 180]];
const PROTEIN: Slot['pool'] = [[410, 100], [301, 120], [377, 90], [318, 90], [408, 100], [351, 90], [313, 110], [317, 90], [488, 100]];
const VEG_PROTEIN: Slot['pool'] = [[488, 100], [584, 150], [577, 150], [461, 70], [563, 130]];
const CARB: Slot['pool'] = [[1, 110], [91, 140], [3, 100], [88, 120], [129, 90], [102, 110]];
const BEANS: Slot['pool'] = [[561, 90], [567, 90], [577, 90], [563, 80], [573, 90]];
const LEAVES: Slot['pool'] = [[78, 40], [152, 40], [75, 40], [149, 50], [111, 40]];
const VEG: Slot['pool'] = [[100, 80], [109, 70], [70, 90], [64, 90], [116, 60], [118, 80], [112, 90], [95, 80]];
const RAW: Slot['pool'] = [[157, 80], [142, 70], [110, 40], [150, 40]];
const OIL: Slot['pool'] = [[260, 5], [268, 5], [272, 5]];

function templates(vegetarian: boolean): MealTemplate[] {
  const main = vegetarian ? VEG_PROTEIN : PROTEIN;
  return [
    {
      name: 'Café da manhã',
      slots: [
        { role: 'energia', pool: [[52, 50], [7, 35], [533, 100], [88, 100], [53, 50], [129, 80]] },
        { role: 'proteina', pool: [[488, 50], [448, 170], [461, 40], [469, 60]] },
        { role: 'fixo', pool: FRUIT },
        { role: 'fixo', pool: [[471, 100], [475, 200]] },
      ],
    },
    {
      name: 'Almoço',
      slots: [
        { role: 'proteina', pool: main },
        { role: 'energia', pool: CARB },
        { role: 'energia', pool: BEANS },
        { role: 'fixo', pool: LEAVES },
        { role: 'fixo', pool: VEG },
        { role: 'fixo', pool: OIL },
      ],
    },
    {
      name: 'Lanche',
      slots: [
        { role: 'fixo', pool: FRUIT, shift: 4 },
        { role: 'proteina', pool: [[448, 120], [461, 30], [488, 50], [589, 12], [597, 15]] },
      ],
    },
    {
      name: 'Jantar',
      slots: [
        { role: 'proteina', pool: main, shift: 3 },
        { role: 'energia', pool: CARB, shift: 2 },
        { role: 'fixo', pool: VEG, shift: 3 },
        { role: 'fixo', pool: RAW },
        { role: 'fixo', pool: OIL },
      ],
    },
  ];
}

export interface MenuItem {
  food: Food;
  grams: number;
  /** Medida caseira aproximada, quando a base tem uma que combine. */
  measure?: string;
}
export interface Meal {
  name: string;
  items: MenuItem[];
  kcal: number;
}
export interface DayMenu {
  meals: Meal[];
  kcal: number;
  proteina: number;
  fibra: number;
}

const val = (f: Food, k: 'kcal' | 'proteina' | 'fibra', grams: number) => ((f.nutrients[k] ?? 0) * grams) / 100;
const fmtQty = (q: number) => q.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

const plural = (label: string) =>
  label.startsWith('colher') ? label.replace('colher', 'colheres') : label.replace(/^(\S+)( pequena| médio| grande| americano)?/, (_m, noun: string, adj?: string) => `${noun}s${adj ? `${adj}s` : ''}`);

/** "≈ 4 colheres de sopa": escolhe a medida que dá um número fácil de servir. */
export function toMeasure(food: Food, grams: number): string | undefined {
  const best = food.measures
    .filter((m) => !/prato|metade|colher de (caf|ch)|tulipa/.test(m.label))
    .map((m) => ({ m, q: Math.round((grams / m.grams) * 2) / 2 }))
    .filter(({ m, q }) => q >= 0.5 && q <= 8 && Math.abs(q * m.grams - grams) / grams <= 0.2)
    .sort((a, b) => Math.abs(a.q * a.m.grams - grams) - Math.abs(b.q * b.m.grams - grams) || a.q - b.q)[0];
  if (!best) return undefined;
  const { label } = best.m;
  if (best.q === 0.5) return `${/^(copo|pedaço|filé|bife|punhado|ramo|cacho|gomo)/.test(label) ? 'meio' : 'meia'} ${label}`;
  return `${fmtQty(best.q)} ${best.q > 1 ? plural(label) : label}`;
}

export function buildMenu(foods: Food[], mine: HealthCondition[], kcal: number, proteinaG: number, day: number, opts: { vegetarian?: boolean } = {}): DayMenu {
  const byId = new Map(foods.filter((f) => !f.hidden).map((f) => [f.id, f]));
  const verdicts = new Map<string, string>();
  const effect = (f: Food) => {
    if (!verdicts.has(f.id)) verdicts.set(f.id, evaluateFood(f, mine).effect);
    return verdicts.get(f.id)!;
  };

  const picked = templates(opts.vegetarian ?? false).map((meal) => ({
    name: meal.name,
    items: meal.slots.flatMap((slot) => {
      const ok = slot.pool.flatMap(([id, grams]) => {
        const food = byId.get(`taco-${id}`);
        return food && effect(food) !== 'evitar' ? [{ food, grams, role: slot.role }] : [];
      });
      // Se houver opções suficientes, os "com moderação" ficam de fora.
      const best = ok.filter((x) => effect(x.food) !== 'moderar');
      const list = best.length >= 2 ? best : ok;
      return list.length ? [{ ...list[(day + (slot.shift ?? 0)) % list.length] }] : [];
    }),
  }));

  const all = picked.flatMap((m) => m.items);
  const sum = (k: 'kcal' | 'proteina' | 'fibra', role?: Role) => all.filter((i) => !role || i.role === role).reduce((a, i) => a + val(i.food, k, i.grams), 0);
  const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
  const scale = (role: Role, f: number) => all.filter((i) => i.role === role).forEach((i) => (i.grams *= f));

  // 1) ajusta a proteína para a meta; 2) completa as calorias com arroz, raízes, pão e feijão; 3) corrige o que sobrar.
  const protNeeded = proteinaG - (sum('proteina') - sum('proteina', 'proteina'));
  scale('proteina', clamp(protNeeded / (sum('proteina', 'proteina') || 1), 0.7, 1.7));
  scale('energia', clamp((kcal - (sum('kcal') - sum('kcal', 'energia'))) / (sum('kcal', 'energia') || 1), 0.4, 2.2));
  const rest = kcal / (sum('kcal') || 1);
  if (Math.abs(rest - 1) > 0.03) all.forEach((i) => (i.grams *= clamp(rest, 0.75, 1.4)));

  const meals = picked.map((m) => {
    const items = m.items.map(({ food, grams }) => {
      const egg = food.id === 'taco-488';
      const g = egg ? Math.max(50, Math.round(grams / 50) * 50) : Math.max(5, Math.round(grams / 5) * 5);
      return { food, grams: g, measure: egg ? `${g / 50} ${g > 50 ? 'unidades' : 'unidade'}` : toMeasure(food, g) };
    });
    return { name: m.name, items, kcal: Math.round(items.reduce((a, i) => a + val(i.food, 'kcal', i.grams), 0)) };
  });
  const total = (k: 'kcal' | 'proteina' | 'fibra') => Math.round(meals.reduce((a, m) => a + m.items.reduce((b, i) => b + val(i.food, k, i.grams), 0), 0));
  return { meals, kcal: total('kcal'), proteina: total('proteina'), fibra: total('fibra') };
}
