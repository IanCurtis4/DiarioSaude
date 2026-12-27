import { describe, expect, it } from 'vitest';
import { buildFoods } from '../../scripts/etl/pipeline';
import { evaluateFood } from '../health/engine';
import { SEED_CONDITIONS } from '../health/seed';
import type { Food, HealthCondition, Profile } from '../types';
import { buildMenu, toMeasure } from './menu';
import { activityPlan, computePlan, DEFAULT_PLAN, restingKcal, routine, sleepHours } from './plan';

const foods: Food[] = buildFoods().foods.map((f) => ({ ...f, origin: 'base', createdAt: 0, updatedAt: 0 }));
const conds = (keys: string[]): HealthCondition[] => SEED_CONDITIONS.filter((c) => keys.includes(c.key)).map((c) => ({ ...c, mine: true, origin: 'base', createdAt: 0, updatedAt: 0 }));
const p: Profile = { idade: 40, alturaM: 1.65, sexo: 'F' };
const s = { ...DEFAULT_PLAN, atividade: 'leve' as const };

describe('cálculo', () => {
  it('usa Mifflin-St Jeor', () => {
    expect(restingKcal(p, 80)).toBeCloseTo(10 * 80 + 6.25 * 165 - 200 - 161);
    expect(restingKcal({ ...p, sexo: 'M' }, 80) - restingKcal(p, 80)).toBe(166);
  });

  it('corta cerca de 500 kcal e estima ritmo e prazo', () => {
    const plan = computePlan(p, 80, { ...s, metaKg: 74 });
    expect(plan.blocks).toEqual([]);
    expect(plan.gasto! - plan.kcal!).toBeGreaterThan(480);
    expect(plan.gasto! - plan.kcal!).toBeLessThan(520);
    expect(plan.kgPorSemana!).toBeCloseTo(0.45, 1);
    expect(plan.semanas).toBe(Math.ceil(6 / plan.kgPorSemana!));
    expect(plan.marcos.map((m) => m.kg)).toEqual([76]);
  });

  it('nunca passa do piso de calorias nem de 1 kg por semana', () => {
    for (const sexo of ['F', 'M', undefined] as const)
      for (const peso of [55, 70, 95, 120, 180])
        for (const idade of [20, 45, 80]) {
          const plan = computePlan({ idade, alturaM: 1.5, sexo }, peso, { ...DEFAULT_PLAN });
          if (!plan.kcal) continue;
          expect(plan.kcal).toBeGreaterThanOrEqual(sexo === 'M' || peso >= 114 ? 1500 : 1200);
          expect(plan.kgPorSemana!).toBeLessThanOrEqual(1);
          expect(plan.kcal).toBeLessThan(plan.gasto!);
        }
  });

  it.each([
    ['menor de idade', { ...p, idade: 16 }, 80, s],
    ['gestante', p, 80, { ...s, gestante: true }],
    ['transtorno alimentar', p, 80, { ...s, transtornoAlimentar: true }],
    ['doença renal', p, 80, { ...s, doencaRenal: true }],
    ['remédio que baixa a glicose', p, 80, { ...s, hipoglicemiante: true }],
    ['já abaixo do peso', p, 48, s],
    ['meta abaixo da faixa saudável', p, 60, { ...s, metaKg: 45 }],
    ['meta maior que o peso', p, 80, { ...s, metaKg: 90 }],
    ['altura em centímetros', { ...p, alturaM: 165 }, 80, s],
  ])('não calcula corte: %s', (_n, profile, peso, settings) => {
    const plan = computePlan(profile, peso, settings);
    expect(plan.blocks.length).toBeGreaterThan(0);
    expect(plan.kcal).toBeUndefined();
  });

  it('a meta automática não leva a baixo peso', () => {
    const plan = computePlan(p, 51, s);
    expect(plan.metaKg! / 1.65 ** 2).toBeGreaterThanOrEqual(18.5);
  });
});

describe('cardápio', () => {
  it('fica a até 10% das calorias em todos os dias, com e sem carne', () => {
    for (const vegetarian of [false, true])
      for (const [kcal, prot] of [[1200, 65], [1500, 75], [1900, 85], [2400, 100]])
        for (let d = 0; d < 7; d++) {
          const m = buildMenu(foods, [], kcal, prot, d, { vegetarian });
          expect(Math.abs(m.kcal / kcal - 1), `${kcal} kcal, dia ${d}, veg ${vegetarian}: ${m.kcal}`).toBeLessThan(0.1);
          expect(m.proteina, `${kcal} kcal, dia ${d}, veg ${vegetarian}`).toBeGreaterThanOrEqual(prot * 0.8);
        }
  });

  it('nunca inclui o que uma condição manda evitar, nem o que a pessoa apagou', () => {
    for (const c of SEED_CONDITIONS) {
      const mine = conds([c.key]);
      for (let d = 0; d < 7; d++) for (const m of buildMenu(foods, mine, 1500, 75, d).meals) for (const i of m.items) expect(evaluateFood(i.food, mine).effect, `${c.label}: ${i.food.name}`).not.toBe('evitar');
    }
    const noChicken = foods.map((f) => (f.key.startsWith('frango') ? { ...f, hidden: true } : f));
    for (let d = 0; d < 7; d++) expect(JSON.stringify(buildMenu(noChicken, [], 1500, 75, d))).not.toContain('Frango');
  });

  it('funciona com todas as condições juntas', () => {
    const mine = conds(SEED_CONDITIONS.map((c) => c.key));
    const m = buildMenu(foods, mine, 1500, 75, 0);
    expect(m.meals.every((x) => x.items.length > 0)).toBe(true);
  });

  it('mostra medida caseira no plural certo', () => {
    const f = foods.find((x) => x.id === 'taco-3')!;
    expect(toMeasure({ ...f, measures: [{ label: 'colher de sopa', grams: 25 }] }, 100)).toBe('4 colheres de sopa');
    expect(toMeasure({ ...f, measures: [{ label: 'unidade', grams: 100 }] }, 100)).toBe('1 unidade');
    expect(toMeasure({ ...f, measures: [{ label: 'unidade pequena', grams: 50 }] }, 100)).toBe('2 unidades pequenas');
    expect(toMeasure({ ...f, measures: [{ label: 'xícara de chá', grams: 200 }] }, 100)).toBe('meia xícara de chá');
    expect(toMeasure({ ...f, measures: [] }, 100)).toBeUndefined();
  });
});

describe('atividade e rotina', () => {
  it('começa aos poucos e chega a pelo menos 150 minutos', () => {
    const { phases, week } = activityPlan(DEFAULT_PLAN);
    expect(phases[0].minutes).toBe(75);
    expect(phases.at(-1)!.minutes).toBeGreaterThanOrEqual(150);
    expect(week.filter((w) => w.text.includes('força'))).toHaveLength(2);
    expect(week.filter((w) => w.text.startsWith('Descanso'))).toHaveLength(4);
  });
  it('janta 3 horas antes de dormir, mesmo dormindo depois da meia-noite', () => {
    const night = { ...DEFAULT_PLAN, acorda: '09:00', dorme: '01:00' };
    expect(routine(night).find((r) => r.title === 'Jantar')!.time).toBe('22:00');
    expect(sleepHours(night)).toBe(8);
  });
});
