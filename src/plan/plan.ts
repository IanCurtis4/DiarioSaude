import type { HealthCondition, PlanSettings, Profile } from '../types';

/**
 * Cálculo do plano de emagrecimento. Só fórmulas publicadas, com freios de segurança:
 *  - gasto em repouso: Mifflin-St Jeor (1990), https://pubmed.ncbi.nlm.nih.gov/2305711/
 *  - corte de ~500 kcal/dia, piso de 1.200 kcal (1.500 a partir de 114 kg; para homens, 1.500 é margem extra nossa), 0,5 a 1 kg por semana,
 *    5 a 10% do peso em 6 meses e 150 a 180 min de atividade por semana: Endotext, https://www.ncbi.nlm.nih.gov/books/NBK278952/
 * O resultado é uma estimativa educativa, não uma prescrição.
 */

export const DEFAULT_PLAN: PlanSettings = { atividade: 'sedentario', diasTreino: 3, acorda: '07:00', dorme: '23:00' };

export const ACTIVITY: Record<PlanSettings['atividade'], { label: string; factor: number; startMinutes: number }> = {
  sedentario: { label: 'Quase não me exercito', factor: 1.2, startMinutes: 75 },
  leve: { label: 'Atividade leve, 1 a 3 dias por semana', factor: 1.375, startMinutes: 100 },
  moderado: { label: 'Atividade moderada, 3 a 5 dias por semana', factor: 1.55, startMinutes: 150 },
  intenso: { label: 'Atividade intensa quase todo dia', factor: 1.725, startMinutes: 180 },
};

export interface Plan {
  /** Motivos para não calcular corte de calorias. Com qualquer um, kcal e cardápio ficam vazios. */
  blocks: string[];
  warnings: string[];
  imc: number;
  pesoKg: number;
  metaKg?: number;
  /** kcal/dia para manter o peso e para emagrecer. */
  gasto?: number;
  kcal?: number;
  proteinaG?: number;
  kgPorSemana?: number;
  semanas?: number;
  marcos: { kg: number; label: string }[];
}

const round = (n: number, step: number) => Math.round(n / step) * step;

/** Dados que faltam para calcular, em palavras para mostrar na tela. */
export function missingFields(profile: Profile, pesoKg?: number): string[] {
  return [!profile.idade && 'idade', !profile.alturaM && 'altura', !pesoKg && 'peso atual'].filter((x): x is string => Boolean(x));
}

export function restingKcal(p: Profile, pesoKg: number): number {
  const base = 10 * pesoKg + 6.25 * (p.alturaM! * 100) - 5 * p.idade!;
  // Sem sexo informado usa o meio-termo entre as duas constantes.
  return base + (p.sexo === 'M' ? 5 : p.sexo === 'F' ? -161 : -78);
}

export function computePlan(profile: Profile, pesoKg: number, s: PlanSettings, mine: Pick<HealthCondition, 'key'>[] = []): Plan {
  const h2 = profile.alturaM! ** 2;
  const imc = pesoKg / h2;
  const idade = profile.idade!;
  const saudavelMin = 18.5 * h2;
  const blocks: string[] = [];
  const warnings: string[] = [];

  // Sem meta definida, o primeiro passo é 5% do peso, sem entrar em baixo peso.
  const metaKg = s.metaKg ?? Math.max(round(pesoKg * 0.95, 0.5), Math.ceil(saudavelMin * 2) / 2);

  if (profile.alturaM! < 1.2 || profile.alturaM! > 2.3 || pesoKg < 25 || pesoKg > 350) blocks.push('Confira altura e peso: os valores parecem fora do comum. A altura é em metros, por exemplo 1,65.');
  if (idade < 18) blocks.push('Antes dos 18 anos o corpo ainda está em crescimento. Emagrecer precisa de acompanhamento com pediatra ou nutricionista.');
  if (s.gestante) blocks.push('Na gravidez e na amamentação não é hora de cortar calorias. Converse com quem faz seu pré-natal.');
  if (s.transtornoAlimentar) blocks.push('Com histórico de transtorno alimentar, contar calorias pode fazer mal. Um plano com psicólogo e nutricionista é o caminho mais seguro.');
  if (s.doencaRenal) blocks.push('Na doença renal, proteína e potássio precisam de ajuste individual. Peça o plano ao nefrologista ou nutricionista.');
  if (s.hipoglicemiante) blocks.push('Quem usa insulina ou remédio que baixa a glicose precisa ajustar as doses antes de cortar calorias. Combine o plano com quem cuida do seu diabetes.');
  if (imc < 18.5) blocks.push('Seu peso já está abaixo da faixa considerada saudável para a sua altura.');
  else if (metaKg >= pesoKg) blocks.push('A meta precisa ser menor que o peso atual.');
  else if (metaKg < saudavelMin) blocks.push(`A meta ficaria abaixo da faixa saudável. Para a sua altura, o mínimo é ${saudavelMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg.`);

  const marcos = [0.05, 0.1]
    .map((f) => ({ kg: round(pesoKg * (1 - f), 0.1), label: `${f * 100}% do peso` }))
    .filter((m) => m.kg > metaKg && m.kg > saudavelMin);
  if (blocks.length) return { blocks, warnings, imc, pesoKg, metaKg, marcos: [] };

  const gasto = restingKcal(profile, pesoKg) * ACTIVITY[s.atividade].factor;
  const piso = profile.sexo === 'M' || pesoKg >= 114 ? 1500 : 1200;
  // Quem já está na faixa saudável recebe um corte menor.
  const corte = Math.min(imc < 25 ? 250 : 500, gasto * 0.25);
  const kcal = round(Math.max(piso, gasto - corte), 10);
  const deficit = gasto - kcal;
  if (deficit < 100) {
    return { blocks: ['Pelas suas medidas, não há margem segura para cortar calorias. Foque em atividade física e procure um nutricionista.'], warnings, imc, pesoKg, metaKg, marcos: [] };
  }
  // ~7.700 kcal por kg é uma aproximação: na prática o ritmo diminui com o tempo.
  const kgPorSemana = Math.min(1, (deficit * 7) / 7700);
  const semanas = Math.ceil((pesoKg - metaKg) / kgPorSemana);
  // Proteína por peso de referência (até IMC 25), para não superestimar em quem tem mais gordura.
  const proteinaG = round(Math.max(60, 1.2 * Math.min(pesoKg, 25 * h2)), 5);

  if (idade >= 65) warnings.push('Depois dos 65 anos, emagrecer sem perder músculo exige cuidado. Faça o plano com um profissional e priorize exercícios de força.');
  if (imc < 25) warnings.push('Seu peso já está na faixa saudável. O corte é pequeno, e você pode preferir focar em força e hábitos.');
  if (metaKg < pesoKg * 0.9) warnings.push('A meta passa de 10% do peso. Vá por etapas: chegue ao primeiro marco, mantenha e reavalie.');
  if (!profile.sexo || profile.sexo === 'outro') warnings.push('Sem o sexo biológico, o gasto é uma média e pode errar um pouco mais.');
  if (mine.some((c) => c.key === 'diabetes')) warnings.push('Com diabetes, avise sua equipe de saúde antes de mudar a alimentação e acompanhe a glicose.');
  return { blocks, warnings, imc, pesoKg, metaKg, gasto: round(gasto, 10), kcal, proteinaG, kgPorSemana, semanas, marcos };
}

/* ---------------------------- Atividade ---------------------------- */

export interface Phase {
  label: string;
  minutes: number;
}
export interface Session {
  day: string;
  text: string;
}

const DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const SPREAD: Record<number, number[]> = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 5], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };
export const STRENGTH = 'sentar e levantar da cadeira, empurrar a parede ou o chão, remada com elástico ou garrafa, elevação de quadril e prancha: 2 a 3 séries de 8 a 12 repetições';

/** Sobe aos poucos até pelo menos 150 min por semana, com força em 2 dias. */
export function activityPlan(s: PlanSettings): { phases: Phase[]; week: Session[] } {
  const start = ACTIVITY[s.atividade].startMinutes;
  const goal = Math.max(150, Math.min(start + 30, 300));
  const at = (f: number) => round(start + (goal - start) * f, 5);
  const phases = [
    { label: 'Semanas 1 e 2', minutes: start },
    { label: 'Semanas 3 e 4', minutes: at(0.4) },
    { label: 'Semanas 5 a 8', minutes: at(0.7) },
    { label: 'Da semana 9 em diante', minutes: goal },
  ];
  const days = SPREAD[Math.min(6, Math.max(2, Math.round(s.diasTreino)))];
  const each = Math.max(10, round(start / days.length, 5));
  const strength = new Set([days[0], days[Math.ceil(days.length / 2)]]);
  const week = DAYS.map((day, i) => ({
    day,
    text: !days.includes(i) ? 'Descanso ativo: ande um pouco e alongue' : `${each} min de caminhada rápida, bicicleta ou dança${strength.has(i) ? ' + força' : ''}`,
  }));
  return { phases, week };
}

/* ----------------------------- Rotina ------------------------------ */

const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
const toTime = (min: number) => {
  const x = ((Math.round(min / 5) * 5) % 1440 + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};

export interface RoutineItem {
  time: string;
  title: string;
  text: string;
}

export function sleepHours(s: PlanSettings): number {
  return ((toMin(s.acorda) - toMin(s.dorme) + 1440) % 1440) / 60;
}

/** Distribui o dia entre acordar e dormir; o jantar fica 3 horas antes de deitar. */
export function routine(s: PlanSettings): RoutineItem[] {
  const wake = toMin(s.acorda);
  const bed = wake + ((toMin(s.dorme) - wake + 1440) % 1440);
  const breakfast = wake + 45;
  const dinner = Math.max(breakfast + 240, bed - 180);
  const at = (f: number) => breakfast + (dinner - breakfast) * f;
  return [
    { time: toTime(wake), title: 'Acordar', text: 'Beba um copo de água e pegue um pouco de luz do dia. Uma vez por semana, pese-se em jejum.' },
    { time: toTime(breakfast), title: 'Café da manhã', text: 'Com proteína e fruta, para chegar ao almoço sem muita fome.' },
    { time: toTime(at(0.43)), title: 'Almoço', text: 'Metade do prato com verduras, um quarto com proteína e um quarto com arroz ou raiz, mais feijão.' },
    { time: toTime(at(0.72)), title: 'Lanche', text: 'Leve de casa para não depender de salgado na rua.' },
    { time: toTime(dinner - 75), title: 'Atividade física', text: 'Nos dias de treino. Se de manhã for melhor para você, troque: o que conta é a constância.' },
    { time: toTime(dinner), title: 'Jantar', text: 'Mais leve que o almoço e pelo menos 3 horas antes de deitar.' },
    { time: toTime(bed - 45), title: 'Desacelerar', text: 'Luz baixa e celular longe da cama. Preencha o check diário antes.' },
    { time: toTime(bed), title: 'Dormir', text: 'Adultos precisam de 7 horas ou mais por noite.' },
  ];
}
