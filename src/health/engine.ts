import { normalize } from '../ai/extract';
import type { Condition, Food, FoodRule, Guideline, HealthCondition, RuleEffect } from '../types';

/**
 * Cruza alimentos com as condições que a pessoa marcou.
 * Só regras, sem IA: roda offline e sempre dá para ver o motivo e a fonte.
 */

export interface Reason {
  condition: HealthCondition;
  rule: FoodRule;
}
export interface Verdict {
  effect: RuleEffect | 'neutro';
  reasons: Reason[];
}

const ORDER: Record<Verdict['effect'], number> = { evitar: 0, moderar: 1, preferir: 2, neutro: 3 };
export const EFFECT_LABEL: Record<Verdict['effect'], string> = { evitar: 'Evitar', moderar: 'Com moderação', preferir: 'Bom para você', neutro: 'Sem indicação específica' };
export const EVIDENCE_LABEL = { boa: 'recomendado por diretriz ou entidade médica', limitada: 'evidência limitada', geral: 'alimentação saudável em geral', pessoal: 'indicação cadastrada por você' } as const;

/** Todas as palavras do termo precisam estar no nome, em qualquer ordem ("arroz integral" acha "Arroz, integral, cozido"). */
export function nameHas(food: Pick<Food, 'key' | 'aliases'>, term: string): boolean {
  const words = normalize(term).split(/[\s,]+/).filter((w) => w && !['de', 'da', 'do', 'com', 'e', 'a', 'o', 'em'].includes(w));
  if (!words.length) return false;
  return [food.key, ...food.aliases].some((name) => {
    const tokens = name.split(/[\s,()/]+/);
    return words.every((w) => tokens.some((t) => t === w || t === `${w}s` || `${t}s` === w));
  });
}

export function ruleMatches(rule: FoodRule, food: Food): boolean {
  if (rule.tags?.some((t) => food.tags.includes(t))) return true;
  if (rule.nutrient) {
    const v = food.nutrients[rule.nutrient.key];
    // Sem dado na fonte não é zero: a regra não se aplica.
    if (v !== undefined && (rule.nutrient.op === '>=' ? v >= rule.nutrient.value : v <= rule.nutrient.value)) return true;
  }
  return rule.foodTerms?.some((t) => nameHas(food, t)) ?? false;
}

/** Vale a indicação mais cautelosa; os motivos de todas as condições aparecem juntos. */
export function evaluateFood(food: Food, mine: HealthCondition[]): Verdict {
  const reasons = mine
    .flatMap((condition) => condition.rules.filter((r) => ruleMatches(r, food)).map((rule) => ({ condition, rule })))
    .sort((a, b) => ORDER[a.rule.effect] - ORDER[b.rule.effect]);
  return { effect: reasons[0]?.rule.effect ?? 'neutro', reasons };
}

/** Transforma as regras de "evitar" e "moderar" em referências, para o motor de orientações avisar quando aparecem num registro. */
export function conditionGuidelines(mine: HealthCondition[]): Guideline[] {
  return mine.flatMap((c) =>
    c.rules
      .filter((r) => r.effect !== 'preferir' && !r.noAlert && r.alertTerms?.length)
      .map((r) => ({
        id: `${c.id}:${r.id}`,
        title: r.label,
        category: 'alimentacao' as const,
        trigger: { terms: r.alertTerms },
        maxDaysPerWeek: r.maxDaysPerWeek,
        conditionKeys: [c.key],
        why: r.why,
        advice: r.advice,
        source: r.source,
        origin: 'base' as const,
        active: true,
        createdAt: c.createdAt,
      })),
  );
}

/** Condições marcadas no catálogo contam como acompanhadas, mesmo sem check diário (ex.: diabetes). */
export function asConditions(mine: HealthCondition[]): Condition[] {
  return mine.map((c) => ({ id: c.id, label: c.label, key: c.key, aliases: c.aliases, createdAt: c.createdAt, active: true }));
}
