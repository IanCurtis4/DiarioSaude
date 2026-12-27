import { normalize } from '../ai/extract';
import { db } from '../db/db';
import { classify } from './classify';
import type { Food, FoodTag, NutrientKey, RawImport } from '../types';

/**
 * Consulta opcional de produtos pelo código de barras (Open Food Facts, licença ODbL).
 * Segue o caminho ELT: a resposta é gravada como veio (rawImports) e só depois transformada.
 * Assim, se a transformação melhorar, dá para refazer sem internet.
 *
 * Privacidade: a única coisa enviada é o código de barras digitado. Fica desligado até a pessoa ativar.
 */

export const TRANSFORM_VERSION = 1;
export const OFF_SOURCE = 'Open Food Facts (ODbL)';
const FIELDS = 'code,product_name,product_name_pt,brands,nutriments,nova_group,allergens_tags,labels_tags,categories_tags,serving_quantity';

/** Confere o dígito verificador (EAN-8, UPC-A, EAN-13 e GTIN-14), para pegar erro de digitação sem gastar internet. */
export function validBarcode(code: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = [...code].map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((a, d, i) => a + d * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === check;
}

interface OffPayload {
  code?: string;
  status?: number;
  product?: {
    product_name?: string;
    product_name_pt?: string;
    brands?: string;
    nutriments?: Record<string, unknown>;
    nova_group?: number | string;
    allergens_tags?: string[];
    labels_tags?: string[];
    categories_tags?: string[];
    serving_quantity?: number | string;
  };
}

/** No Open Food Facts os campos "_100g" vêm em gramas; o app usa miligramas para os minerais. */
const OFF_NUTRIENTS: [NutrientKey, string, number][] = [
  ['kcal', 'energy-kcal_100g', 1], ['proteina', 'proteins_100g', 1], ['carbo', 'carbohydrates_100g', 1], ['acucar', 'sugars_100g', 1],
  ['gordura', 'fat_100g', 1], ['saturada', 'saturated-fat_100g', 1], ['trans', 'trans-fat_100g', 1], ['fibra', 'fiber_100g', 1],
  ['sodio', 'sodium_100g', 1000], ['potassio', 'potassium_100g', 1000], ['calcio', 'calcium_100g', 1000], ['ferro', 'iron_100g', 1000],
  ['magnesio', 'magnesium_100g', 1000], ['zinco', 'zinc_100g', 1000], ['colesterol', 'cholesterol_100g', 1000], ['vitC', 'vitamin-c_100g', 1000],
];

/** O "T" do ELT: transforma a resposta guardada em um alimento do catálogo. */
export function transformOFF(raw: RawImport): Food | undefined {
  const payload = raw.payload as OffPayload;
  const p = payload?.product;
  const product = (p?.product_name_pt || p?.product_name || '').trim();
  if (!p || !product) return undefined;
  const brand = p.brands?.split(',')[0]?.trim();
  const name = brand && !normalize(product).includes(normalize(brand)) ? `${product} (${brand})` : product;

  const nutrients: Food['nutrients'] = {};
  for (const [key, field, factor] of OFF_NUTRIENTS) {
    const v = Number(p.nutriments?.[field]);
    if (p.nutriments?.[field] !== undefined && p.nutriments[field] !== '' && Number.isFinite(v) && v >= 0) nutrients[key] = Math.round(v * factor * 100) / 100;
  }
  const cat = (re: RegExp) => p.categories_tags?.some((c) => re.test(c)) ?? false;
  const drink = cat(/:beverages$/) && !cat(/:plant-based-foods$/);
  const group = drink ? 'bebidas' : 'industrializados';
  const tags = new Set<FoodTag>(classify(product, group));
  const labels = p.labels_tags ?? [];
  const allergens = p.allergens_tags ?? [];
  if (Number(p.nova_group) === 4) tags.add('ultraprocessado');
  if (allergens.includes('en:gluten')) tags.add('gluten');
  else if (labels.some((l) => /:(no-gluten|gluten-free|sem-gluten)$/.test(l))) tags.delete('gluten');
  if (allergens.includes('en:milk')) tags.add('laticinio').add('lactose');
  if (labels.some((l) => /:(no-lactose|lactose-free|sem-lactose)$/.test(l))) tags.delete('lactose');
  if (allergens.some((a) => /:(nuts|peanuts|sesame-seeds)$/.test(a))) tags.add('oleaginosa');
  if (cat(/:alcoholic-beverages$/)) tags.add('alcool');
  // Limites de "alto em açúcar" do rótulo, aplicados ao açúcar total por falta do adicionado.
  if ((nutrients.acucar ?? 0) >= (drink ? 7.5 : 15)) tags.add(drink ? 'bebida-acucarada' : 'doce');

  const serving = Number(p.serving_quantity);
  const code = raw.id.split(':')[1];
  return {
    id: `off-${code}`,
    name,
    key: normalize(name).replace(/,/g, ''),
    aliases: [],
    group,
    tags: [...tags],
    nutrients,
    measures: serving > 0 && serving < 2500 ? [{ label: 'porção do rótulo', grams: serving }] : [],
    source: OFF_SOURCE,
    barcode: code,
    origin: 'online',
    createdAt: raw.fetchedAt,
    updatedAt: raw.fetchedAt,
  };
}

export type LookupResult = { ok: true; food: Food; cached: boolean } | { ok: false; reason: 'codigo' | 'nao-encontrado' | 'sem-dados' | 'limite' | 'rede' };

export async function lookupBarcode(input: string, fetcher: typeof fetch = fetch): Promise<LookupResult> {
  const code = input.replace(/\D/g, '');
  if (!validBarcode(code)) return { ok: false, reason: 'codigo' };
  const have = await db.foods.get(`off-${code}`);
  if (have) return { ok: true, food: have, cached: true };

  let payload: OffPayload;
  try {
    const res = await fetcher(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${FIELDS}`, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(12_000),
    });
    if (res.status === 404) return { ok: false, reason: 'nao-encontrado' };
    if (res.status === 429 || res.status === 503) return { ok: false, reason: 'limite' };
    if (!res.ok) return { ok: false, reason: 'rede' };
    payload = await res.json();
  } catch {
    return { ok: false, reason: 'rede' };
  }
  if (payload.status === 0 || !payload.product) return { ok: false, reason: 'nao-encontrado' };

  const raw: RawImport = { id: `openfoodfacts:${code}`, source: 'openfoodfacts', fetchedAt: Date.now(), payload };
  await db.rawImports.put(raw);
  const food = transformOFF(raw);
  if (!food) return { ok: false, reason: 'sem-dados' };
  await db.foods.put(food);
  return { ok: true, food, cached: false };
}

/** Refaz a transformação dos produtos já baixados (sem internet) quando TRANSFORM_VERSION aumenta. */
export async function retransformRaw() {
  const done = (await db.settings.get('offTransformVersion'))?.value as number | undefined;
  if ((done ?? 0) >= TRANSFORM_VERSION) return;
  for (const raw of await db.rawImports.toArray()) {
    const current = await db.foods.get(`off-${raw.id.split(':')[1]}`);
    const next = transformOFF(raw);
    // Só atualiza o que ainda está no catálogo e não foi editado pela pessoa.
    if (next && current && current.updatedAt === current.createdAt) await db.foods.put(next);
  }
  await db.settings.put({ key: 'offTransformVersion', value: TRANSFORM_VERSION });
}
