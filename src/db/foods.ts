import { db, getSetting, setSetting, uid } from './db';
import { normalize } from '../ai/extract';
import { classify } from '../foods/classify';
import type { BaseFood } from '../foods/transform';
import type { Food } from '../types';

/** Aumente quando rodar "npm run etl" e a base mudar: quem já usa recebe a atualização. */
export const FOODS_VERSION = 1;

/**
 * Grava a base de alimentos no IndexedDB (uma vez por versão).
 * O arquivo é um pedaço separado do app, guardado pelo Service Worker, então funciona sem internet.
 * Alimentos que a pessoa editou ou ocultou não são sobrescritos.
 */
export async function ensureSeedFoods() {
  if ((await getSetting<number>('foodsVersion', 0)) >= FOODS_VERSION) return;
  const base = (await import('../data/foods.json')).default as unknown as BaseFood[];
  await seedFoods(base);
}

export async function seedFoods(base: BaseFood[], version = FOODS_VERSION) {
  await db.transaction('rw', db.foods, db.settings, async () => {
    const existing = new Map((await db.foods.where('origin').equals('base').toArray()).map((f) => [f.id, f]));
    const now = Date.now();
    const next = base
      .filter((f) => !existing.get(f.id)?.edited)
      .map((f): Food => ({ ...f, origin: 'base', hidden: existing.get(f.id)?.hidden, createdAt: existing.get(f.id)?.createdAt ?? now, updatedAt: now }));
    await db.foods.bulkPut(next);
    // Some com itens que saíram da base, a não ser que a pessoa os tenha editado.
    const ids = new Set(base.map((f) => f.id));
    await db.foods.bulkDelete([...existing.values()].filter((f) => !ids.has(f.id) && !f.edited).map((f) => f.id));
    await setSetting('foodsVersion', version);
  });
}

export type FoodInput = Pick<Food, 'name' | 'group' | 'nutrients' | 'measures'> &
  Partial<Pick<Food, 'id' | 'source' | 'description' | 'benefits' | 'restrictions' | 'howToUse' | 'aliases' | 'tags'>>;

/** Cria ou edita. Sem características informadas, descobre pelo nome e pelo grupo. */
export async function saveFood(input: FoodInput): Promise<Food> {
  const old = input.id ? await db.foods.get(input.id) : undefined;
  const now = Date.now();
  const food: Food = {
    ...old,
    ...input,
    id: old?.id ?? uid(),
    name: input.name.trim(),
    key: normalize(input.name).replace(/,/g, ''),
    aliases: input.aliases ?? old?.aliases ?? [],
    tags: input.tags ?? classify(input.name, input.group),
    source: input.source?.trim() || old?.source || 'Cadastrado por você',
    origin: old?.origin ?? 'usuario',
    edited: old?.origin === 'base' ? true : undefined,
    hidden: false,
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
  };
  await db.foods.put(food);
  return food;
}

/** Apaga de vez os da pessoa; os da base ficam ocultos e podem ser restaurados. */
export async function deleteFood(id: string) {
  const f = await db.foods.get(id);
  if (!f) return;
  if (f.origin === 'base') await db.foods.update(id, { hidden: true });
  else await db.foods.delete(id);
}

export const restoreFood = (id: string) => db.foods.update(id, { hidden: false });

/** Volta um alimento da base ao original. */
export async function resetFood(id: string) {
  const base = ((await import('../data/foods.json')).default as unknown as BaseFood[]).find((f) => f.id === id);
  if (!base) return;
  const now = Date.now();
  await db.foods.put({ ...base, origin: 'base', createdAt: now, updatedAt: now });
}
