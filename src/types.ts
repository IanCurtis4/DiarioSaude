/** Dados estruturados extraídos de um relato (voz ou texto). */
export interface Extraction {
  foods: string[];
  symptoms: { name: string; intensity?: number }[];
  moods: string[];
  activities: { name: string; minutes?: number }[];
  sleep?: { hours?: number; quality?: 'ruim' | 'regular' | 'boa' };
  waterLiters?: number;
  weightKg?: number;
  notes?: string;
}

export type EntrySource = 'voz' | 'texto';

export interface Entry {
  id: string;
  createdAt: number; // data e hora em milissegundos desde 1970 (Date.now())
  day: string; // AAAA-MM-DD no fuso local (índice para análises por dia)
  source: EntrySource;
  transcript: string;
  data: Extraction;
  /** Chaves normalizadas usadas nas correlações, ex.: "food:cafe", "symptom:dor de cabeca". */
  factors: string[];
  photoIds: string[];
  /** Quem estruturou o relato. Hoje é sempre 'regras'; 'llm' só aparece em registros antigos, da época do LLM opcional. */
  extractedBy: 'regras' | 'llm';
}

export interface Photo {
  id: string;
  entryId?: string;
  createdAt: number;
  day: string;
  kind: 'refeicao' | 'sintoma' | 'progresso' | 'outro';
  blob: Blob;
  thumb: Blob;
}

export type GoalKind =
  | 'perder_peso'
  | 'ganhar_massa'
  | 'melhorar_sono'
  | 'reduzir_sintoma'
  | 'mais_atividade'
  | 'beber_agua'
  | 'livre';

export interface Goal {
  id: string;
  kind: GoalKind;
  title: string;
  /** Alvo numérico, quando faz sentido (kg, horas de sono, dias de treino/semana, litros/dia, episódios/semana). */
  target?: number;
  /** Para reduzir_sintoma: qual sintoma acompanhar. */
  symptom?: string;
  createdAt: number;
  status: 'ativo' | 'concluido' | 'pausado';
}

export interface Setting {
  key: string;
  value: unknown;
}

/**
 * Condição que a pessoa quer acompanhar dia a dia (ex.: herpes, candidíase).
 * Cada condição ganha um "check" diário de sim/não.
 */
export interface Condition {
  id: string;
  /** Nome para exibição, ex.: "candidíase". */
  label: string;
  /** Chave normalizada (sem acento, minúscula), ex.: "candidiase". */
  key: string;
  /** Formas de falar a condição, já normalizadas (usadas para entender a voz). */
  aliases: string[];
  createdAt: number;
  active: boolean;
}

/** Resposta do check diário: "hoje teve a condição?". Um por condição por dia. */
export interface DailyCheck {
  id: string; // `${conditionId}|${day}`
  conditionId: string;
  day: string; // AAAA-MM-DD
  occurred: boolean;
  /** 'manual' = a pessoa marcou; 'voz' = o app entendeu de uma fala (pode ser corrigido). */
  source: 'manual' | 'voz';
  updatedAt: number;
}

/** Área de hábito de uma referência/diretriz. */
export type GuidelineCategory = 'alimentacao' | 'atividade' | 'sono' | 'hidratacao' | 'bem-estar' | 'outro';

/** Medida numérica de um registro que uma diretriz pode checar. */
export type GuidelineMetric = 'sono_horas' | 'agua_litros' | 'atividade_minutos';

/**
 * Referência de hábito saudável (base de conhecimento local).
 * Quando um registro "bate" com o gatilho, o app mostra a orientação.
 * Tudo fica no aparelho; a pessoa pode criar, editar, importar e exportar.
 */
export interface Guideline {
  id: string;
  title: string;
  category: GuidelineCategory;
  /** Gatilho: basta UM fator OU UM termo (ou a métrica) para disparar. */
  trigger: {
    /** Fatores do extrator, ex.: "food:doce", "activity:corrida", "symptom:febre". */
    factors?: string[];
    /** Palavras/frases livres procuradas no relato (sem acento, minúsculas), ex.: "refrigerante". */
    terms?: string[];
    /** Fatores que precisam aparecer JUNTOS no mesmo registro, ex.: ["symptom:febre", "activity:corrida"]. */
    allFactors?: string[];
    /** Só dispara se o registro foi feito a partir desta hora (0–23), ex.: café depois das 15h. */
    afterHour?: number;
    /** Só dispara se o registro NÃO tem nenhum destes fatores (ex.: refeição sem proteína). */
    missingFactors?: string[];
    /** Checagem numérica, ex.: sono_horas < 7. */
    metric?: { name: GuidelineMetric; op: '<' | '>'; value: number };
  };
  /** Só dispara quando o hábito aparece em MAIS de N dias nos últimos 7 (evita bronca por um deslize). */
  maxDaysPerWeek?: number;
  /** Se preenchido, só vale quando a pessoa tem um desses objetivos ativos. Vazio = vale sempre. */
  goalKinds?: GoalKind[];
  /** Se preenchido, só vale quando a pessoa acompanha uma destas condições no check diário (chave sem acento, ex.: "herpes"). */
  conditionKeys?: string[];
  /** Por que o hábito registrado não combina com a referência. */
  why: string;
  /** O que fazer no lugar (orientação prática). */
  advice: string;
  /** De onde veio a informação (guia, profissional, artigo, anotação pessoal). */
  source?: string;
  /** 'base' = veio com o app; 'usuario' = criada no app; 'importada' = veio de arquivo/texto colado. */
  origin: 'base' | 'usuario' | 'importada';
  active: boolean;
  createdAt: number;
}

/** Medidas pessoais digitadas pela pessoa (ficam só no aparelho, em settings 'perfil'). */
export interface Profile {
  idade?: number;
  sexo?: 'F' | 'M' | 'outro';
  alturaM?: number;
  pesoKg?: number;
  gorduraPct?: number;
  cinturaCm?: number;
  quadrilCm?: number;
  atualizadoEm?: number;
}

/* ------------------------------------------------------------------ */
/* Alimentos, condições de saúde e plano                              */
/* ------------------------------------------------------------------ */

/** Nutrientes guardados por 100 g. Ausente = a fonte não informa (não é zero). */
export type NutrientKey =
  | 'kcal' | 'proteina' | 'carbo' | 'gordura' | 'saturada' | 'trans' | 'fibra' | 'acucar' | 'colesterol'
  | 'sodio' | 'potassio' | 'calcio' | 'ferro' | 'magnesio' | 'zinco' | 'vitC';

export type FoodGroup =
  | 'cereais' | 'verduras' | 'frutas' | 'gorduras' | 'pescados' | 'carnes' | 'leites' | 'bebidas'
  | 'ovos' | 'acucarados' | 'miscelanea' | 'industrializados' | 'preparados' | 'leguminosas' | 'nozes';

/** Características usadas pelas regras das condições (calculadas em src/foods/classify.ts). */
export type FoodTag =
  | 'alcool' | 'bebida-acucarada' | 'doce' | 'chocolate' | 'ultraprocessado' | 'embutido' | 'fritura' | 'carne-vermelha' | 'ave'
  | 'peixe' | 'peixe-gordo' | 'laticinio' | 'lactose' | 'gluten' | 'leguminosa' | 'oleaginosa' | 'integral' | 'refinado' | 'fruta'
  | 'suco' | 'verdura' | 'tuberculo' | 'cafeina' | 'picante' | 'acido' | 'gordura-vegetal' | 'ingrediente';

export interface Measure {
  label: string;
  grams: number;
}

export interface Food {
  id: string;
  name: string;
  /** Nome sem acento e em minúsculas (busca). */
  key: string;
  /** Outros nomes, já normalizados (ex.: aipim, macaxeira). */
  aliases: string[];
  group: FoodGroup;
  tags: FoodTag[];
  /** Valores por 100 g (ou 100 ml, em bebidas de rótulo). */
  nutrients: Partial<Record<NutrientKey, number>>;
  measures: Measure[];
  source: string;
  /** Textos escritos pela pessoa; vazios = o app mostra o texto do grupo e o que os números indicam. */
  description?: string;
  benefits?: string;
  restrictions?: string;
  howToUse?: string;
  barcode?: string;
  origin: 'base' | 'usuario' | 'online';
  /** Alimento de base alterado pela pessoa: atualizações do app não o sobrescrevem. */
  edited?: boolean;
  /** Alimento de base "apagado": fica oculto e dá para restaurar. */
  hidden?: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Resposta original de uma API, guardada como veio (o "L" antes do "T" do ELT). */
export interface RawImport {
  id: string; // `${source}:${código}`
  source: 'openfoodfacts';
  fetchedAt: number;
  payload: unknown;
}

export type RuleEffect = 'evitar' | 'moderar' | 'preferir';

/** Força da evidência: 'boa' = diretriz ou entidade médica; 'limitada' = estudos fracos ou opinião; 'geral' = alimentação saudável em geral; 'pessoal' = cadastrada pela pessoa. */
export type Evidence = 'boa' | 'limitada' | 'geral' | 'pessoal';

/** Indicação ou contraindicação alimentar de uma condição. Vale para o alimento que bater em QUALQUER critério. */
export interface FoodRule {
  id: string;
  effect: RuleEffect;
  label: string;
  tags?: FoodTag[];
  /** Palavras do nome do alimento no catálogo (sem acento): "arroz integral" acha "Arroz, integral, cozido". */
  foodTerms?: string[];
  /** Palavras que, ditas ou escritas num registro, geram um aviso na tela Hoje. */
  alertTerms?: string[];
  nutrient?: { key: NutrientKey; op: '>=' | '<='; value: number };
  why: string;
  advice: string;
  evidence: Evidence;
  source?: string;
  /** Avisa na tela Hoje só quando aparecer em mais de N dias na semana. Ausente = avisa sempre. */
  maxDaysPerWeek?: number;
  /** Não gera aviso a partir dos registros (só classifica os alimentos). */
  noAlert?: boolean;
}

/** Condição de saúde do catálogo, com regras de alimentação e hábitos. */
export interface HealthCondition {
  id: string;
  label: string;
  key: string;
  aliases: string[];
  /** 'crises' vai para o check diário (teve hoje?); 'continua' não precisa. */
  kind: 'crises' | 'continua';
  description: string;
  rules: FoodRule[];
  habitsDo: string[];
  habitsAvoid: string[];
  /** Quando procurar atendimento. */
  alert: string;
  sources: { label: string; url?: string }[];
  /** A pessoa marcou que tem esta condição. */
  mine: boolean;
  origin: 'base' | 'usuario';
  edited?: boolean;
  hidden?: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Respostas do plano de emagrecimento (settings 'plano'). */
export interface PlanSettings {
  atividade: 'sedentario' | 'leve' | 'moderado' | 'intenso';
  diasTreino: number;
  acorda: string; // HH:MM
  dorme: string; // HH:MM
  metaKg?: number;
  /** Situações em que o app não calcula corte de calorias. */
  gestante?: boolean;
  transtornoAlimentar?: boolean;
  doencaRenal?: boolean;
  /** Usa insulina ou remédio que pode causar hipoglicemia. */
  hipoglicemiante?: boolean;
  /** Não come carne nem peixe. */
  vegetariano?: boolean;
}
