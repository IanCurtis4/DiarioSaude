import { beforeEach, describe, expect, it } from 'vitest';
import { buildFoods } from '../../scripts/etl/pipeline';
import { extractHeuristic, toFactors } from '../ai/extract';
import { addCondition } from '../db/checks';
import { deleteHealthCondition, ensureSeedConditions, myConditions, saveHealthCondition, setMine } from '../db/conditions';
import { db } from '../db/db';
import { guidanceFor } from '../guidance/engine';
import type { Entry, Food, HealthCondition } from '../types';
import { asConditions, conditionGuidelines, evaluateFood } from './engine';
import { SEED_CONDITIONS } from './seed';

const foods: Food[] = buildFoods().foods.map((f) => ({ ...f, origin: 'base', createdAt: 0, updatedAt: 0 }));
const food = (n: number) => foods.find((f) => f.id === `taco-${n}`)!;
const cond = (...keys: string[]): HealthCondition[] =>
  keys.map((k) => ({ ...SEED_CONDITIONS.find((c) => c.key === k)!, mine: true, origin: 'base', createdAt: 0, updatedAt: 0 }));
const effect = (n: number, ...keys: string[]) => evaluateFood(food(n), cond(...keys)).effect;

const entry = (text: string): Entry => {
  const data = extractHeuristic(text);
  return { id: text, createdAt: Date.now(), day: '2026-01-01', source: 'texto', transcript: text, data, factors: toFactors(data), photoIds: [], extractedBy: 'regras' };
};
const alerts = (text: string, ...keys: string[]) => {
  const e = entry(text);
  return guidanceFor([e], [e], conditionGuidelines(cond(...keys)), [], Date.now(), asConditions(cond(...keys))).map((g) => g.guideline.id);
};

describe('catálogo de condições', () => {
  it('toda indicação alimentar tem motivo, conselho e fonte, e cada condição tem fontes e alerta', () => {
    for (const c of SEED_CONDITIONS) {
      expect(c.sources.length, c.label).toBeGreaterThan(0);
      expect(c.alert, c.label).not.toBe('');
      for (const r of c.rules) expect(Boolean(r.why && r.advice && r.source), r.id).toBe(true);
    }
    const ids = SEED_CONDITIONS.flatMap((c) => c.rules.map((r) => r.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('indica e contraindica conforme a condição', () => {
    expect(effect(480, 'diabetes')).toBe('evitar'); // refrigerante
    expect(effect(561, 'diabetes')).toBe('preferir'); // feijão cozido
    expect(effect(88, 'diabetes')).toBe('moderar'); // batata-doce: carboidrato, não doce
    expect(effect(474, 'psoriase')).toBe('evitar'); // cerveja
    expect(effect(589, 'herpes')).toBe('moderar'); // castanha
    expect(effect(443, 'pressao alta')).toBe('evitar'); // salame
    expect(effect(458, 'intolerancia a lactose')).toBe('moderar');
    expect(effect(319, 'intolerancia a lactose')).toBe('preferir'); // sardinha
    expect(effect(561)).toBe('neutro');
  });

  it('celíaca: tudo com trigo, centeio, cevada ou aveia é "evitar"', () => {
    for (const n of [7, 13, 32, 35, 40, 51, 53, 56, 340, 386, 442, 474, 518, 549]) expect(effect(n, 'doenca celiaca'), food(n).name).toBe('evitar');
    for (const n of [3, 43, 129, 561]) expect(effect(n, 'doenca celiaca'), food(n).name).toBe('preferir');
  });

  it('quando duas condições discordam, vale a mais cautelosa e as duas aparecem', () => {
    const v = evaluateFood(food(587), cond('intestino preso', 'herpes')); // amêndoa
    expect(v.effect).toBe('moderar');
    expect(new Set(v.reasons.map((r) => r.condition.key))).toEqual(new Set(['intestino preso', 'herpes']));
  });
});

describe('avisos a partir dos registros', () => {
  it('avisa só o que vale para a condição marcada', () => {
    expect(alerts('almocei e tomei refrigerante', 'diabetes')).toContain('cond-diabetes:dm-bebidas');
    expect(alerts('tomei cerveja', 'psoriase')).toEqual(['cond-psoriase:ps-alcool']);
    expect(alerts('almocei arroz e feijão', 'diabetes', 'psoriase')).toEqual([]);
  });
  it('não confunde nomes parecidos nem negações', () => {
    expect(alerts('comi batata doce com frango', 'diabetes')).toEqual([]);
    expect(alerts('comi pão sem glúten', 'doenca celiaca')).toEqual([]);
    expect(alerts('tomei leite sem lactose', 'intolerancia a lactose')).toEqual([]);
    expect(alerts('não tomei refrigerante', 'diabetes')).toEqual([]);
    expect(alerts('comi pão', 'doenca celiaca')).toEqual(['cond-celiaca:ce-gluten']);
  });
});

describe('marcar, criar e apagar', () => {
  beforeEach(async () => {
    await Promise.all([db.healthConditions.clear(), db.conditions.clear(), db.settings.clear()]);
  });

  it('quem já acompanhava herpes no check diário começa com ela marcada', async () => {
    await addCondition('herpes');
    await ensureSeedConditions();
    expect((await myConditions()).map((c) => c.key)).toEqual(['herpes']);
  });

  it('marcar uma condição em crises entra no check; contínua não; desmarcar pausa', async () => {
    await ensureSeedConditions();
    await setMine('cond-psoriase', true);
    await setMine('cond-diabetes', true);
    expect((await db.conditions.toArray()).map((c) => [c.key, c.label, c.active])).toEqual([['psoriase', 'psoríase', true]]);
    await setMine('cond-psoriase', false);
    expect((await db.conditions.toArray())[0].active).toBe(false);
    expect((await myConditions()).map((c) => c.key)).toEqual(['diabetes']);
  });

  it('acompanhar pela aba Objetivos também marca no catálogo', async () => {
    await ensureSeedConditions();
    await addCondition('candidíase');
    expect((await myConditions()).map((c) => c.key)).toEqual(['candidiase']);
  });

  it('CRUD: cria com regra própria, edita e apaga; a da base fica oculta', async () => {
    await ensureSeedConditions();
    const base = { kind: 'continua' as const, description: '', habitsDo: [], habitsAvoid: [], alert: '', sources: [] };
    const gota = await saveHealthCondition({ ...base, label: 'Gota', mine: true, rules: [{ id: 'r', effect: 'evitar', label: 'Camarão', foodTerms: ['camarao'], alertTerms: ['camarao'], why: 'x', advice: 'y', evidence: 'pessoal' }] });
    expect(evaluateFood(food(284), await myConditions()).effect).toBe('evitar');
    await saveHealthCondition({ ...gota, label: 'Gota', rules: [] });
    expect(evaluateFood(food(284), await myConditions()).effect).toBe('neutro');
    await deleteHealthCondition(gota.id);
    await deleteHealthCondition('cond-azia');
    expect(await db.healthConditions.get(gota.id)).toBeUndefined();
    expect((await db.healthConditions.get('cond-azia'))!.hidden).toBe(true);
  });
});
