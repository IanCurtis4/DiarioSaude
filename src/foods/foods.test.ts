import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildFoods, OUTPUT, parseCSV, serialize } from '../../scripts/etl/pipeline';
import { db } from '../db/db';
import { deleteFood, saveFood, seedFoods } from '../db/foods';
import type { FoodGroup, RawImport } from '../types';
import { classify } from './classify';
import { describeFood, searchFoods } from './describe';
import { lookupBarcode, transformOFF, validBarcode } from './online';
import { transformOwn, validate } from './transform';

const { foods, errors } = buildFoods();
const byId = (n: number) => foods.find((f) => f.id === `taco-${n}`)!;

describe('ETL', () => {
  it('gera a base sem erros e o arquivo do app está atualizado (rode "npm run etl" se falhar)', () => {
    expect(errors).toEqual([]);
    expect(foods).toHaveLength(597);
    expect(readFileSync(OUTPUT, 'utf8')).toBe(serialize(foods));
  });

  it('mantém os valores publicados e não troca "sem dado" por zero', () => {
    expect(byId(3).nutrients).toMatchObject({ kcal: 128, proteina: 2.5, carbo: 28.1, fibra: 1.6, sodio: 1 });
    expect(byId(458).nutrients.kcal).toBeUndefined(); // leite integral: a TACO não publica
    expect(byId(3).measures).toContainEqual({ label: 'colher de sopa', grams: 25 });
  });

  it('lê CSV com aspas, vírgulas e linhas vazias', () => {
    expect(parseCSV('a,b\n"x, ""y""",2\n\n')).toEqual([{ a: 'x, "y"', b: '2' }]);
  });

  it('planilha própria exige fonte e grupo válido', () => {
    const row = { nome: 'Bolo de fubá', grupo: 'preparados', energia_kcal: '300,5', medida: 'fatia', medida_g: '60', apelidos: 'bolo caipira', fonte: 'Rótulo' };
    expect(transformOwn([row], ['preparados'])[0]).toMatchObject({ id: 'proprio-bolo-de-fuba', nutrients: { kcal: 300.5 }, measures: [{ label: 'fatia', grams: 60 }], aliases: ['bolo caipira'] });
    expect(() => transformOwn([{ ...row, fonte: '' }], ['preparados'])).toThrow(/fonte/);
    expect(() => transformOwn([{ ...row, grupo: 'xx' }], ['preparados'])).toThrow(/grupo/);
  });

  it('a validação pega valor impossível', () => {
    expect(validate([{ ...byId(3), nutrients: { kcal: 1200 } }]).errors).toHaveLength(1);
  });
});

describe('características', () => {
  const cases: [string, FoodGroup, string[], string[]][] = [
    ['Batata, doce, cozida', 'verduras', ['tuberculo'], ['doce']],
    ['Corvina de água doce, crua', 'pescados', ['peixe'], ['doce']],
    ['Pão, de queijo, assado', 'verduras', ['lactose'], ['gluten']],
    ['Fruta-pão, crua', 'frutas', ['fruta'], ['gluten', 'refinado']],
    ['Quibebe', 'preparados', [], ['gluten', 'carne-vermelha']],
    ['Leite, de coco', 'industrializados', [], ['lactose', 'laticinio']],
    ['Couve, manteiga, crua', 'verduras', ['verdura'], ['laticinio']],
    ['Castanha-de-caju, torrada, salgada', 'nozes', ['oleaginosa'], ['gluten']],
    ['Pimentão, verde, cru', 'verduras', ['verdura'], ['picante']],
    ['Caqui, chocolate, cru', 'frutas', ['fruta'], ['chocolate']],
    ['Cerveja, pilsen', 'bebidas', ['alcool', 'gluten'], []],
    ['Macarrão, trigo, cru', 'cereais', ['gluten', 'refinado', 'ingrediente'], []],
    ['Refrigerante zero', 'bebidas', ['ultraprocessado'], ['bebida-acucarada']],
    ['Tomate, com semente, cru', 'verduras', ['acido', 'verdura'], ['ingrediente']],
  ];
  it.each(cases)('%s', (name, group, yes, no) => {
    const tags = classify(name, group);
    expect(tags).toEqual(expect.arrayContaining(yes));
    no.forEach((t) => expect(tags).not.toContain(t));
  });
});

describe('catálogo no aparelho', () => {
  beforeEach(async () => {
    await db.foods.clear();
    await seedFoods(foods);
  });

  it('busca sem acento e por nome regional', async () => {
    const all = await db.foods.toArray();
    expect(searchFoods(all, 'feijao preto')[0].name).toBe('Feijão, preto, cozido');
    expect(searchFoods(all, 'aipim')[0].name).toMatch(/Mandioca|aipim/i);
  });

  it('atualizar a base preserva o que a pessoa editou, apagou e criou', async () => {
    const rice = (await db.foods.get('taco-3'))!;
    await saveFood({ ...rice, benefits: 'Meu texto' });
    await deleteFood('taco-5');
    const mine = await saveFood({ name: 'Farofa da vó', group: 'preparados', nutrients: {}, measures: [] });
    await seedFoods(foods, 99);
    expect(await db.foods.get('taco-3')).toMatchObject({ benefits: 'Meu texto', edited: true });
    expect((await db.foods.get('taco-5'))!.hidden).toBe(true);
    expect(await db.foods.get(mine.id)).toMatchObject({ origin: 'usuario' });
    await deleteFood(mine.id);
    expect(await db.foods.get(mine.id)).toBeUndefined();
  });

  it('descreve benefícios pelos números e deixa a pessoa trocar o texto', async () => {
    const lentil = (await db.foods.get('taco-577'))!;
    expect(describeFood(lentil).benefits.join()).toContain('Fibras');
    expect(describeFood({ ...lentil, benefits: 'a\nb' }).benefits).toEqual(['a', 'b']);
    expect(describeFood((await db.foods.get('taco-443'))!).restrictions).toContain('Alto em sódio.');
  });
});

describe('consulta on-line (ELT)', () => {
  const payload = {
    code: '3017624010701',
    status: 1,
    product: {
      product_name: 'Creme de avelã',
      brands: 'Marca',
      nutriments: { 'energy-kcal_100g': 539, sugars_100g: 56.3, sodium_100g: 0.0428, 'saturated-fat_100g': 10.6, fiber_100g: '' },
      nova_group: 4,
      allergens_tags: ['en:milk', 'en:nuts'],
      serving_quantity: '15',
    },
  };
  const ok = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  beforeEach(async () => {
    await db.foods.clear();
    await db.rawImports.clear();
  });

  it('confere o dígito verificador', () => {
    expect(validBarcode('3017624010701')).toBe(true);
    expect(validBarcode('3017624010702')).toBe(false);
    expect(validBarcode('123')).toBe(false);
  });

  it('transforma unidades e características, sem inventar o que falta', () => {
    const f = transformOFF({ id: 'openfoodfacts:3017624010701', source: 'openfoodfacts', fetchedAt: 1, payload } as RawImport)!;
    expect(f.nutrients).toEqual({ kcal: 539, acucar: 56.3, sodio: 42.8, saturada: 10.6 });
    expect(f.tags).toEqual(expect.arrayContaining(['ultraprocessado', 'lactose', 'oleaginosa', 'doce']));
    expect(f.measures).toEqual([{ label: 'porção do rótulo', grams: 15 }]);
  });

  it('guarda a resposta bruta e, na segunda vez, não usa a internet', async () => {
    expect(await lookupBarcode('3017624010701', ok(payload))).toMatchObject({ ok: true, cached: false });
    expect(await db.rawImports.get('openfoodfacts:3017624010701')).toMatchObject({ payload });
    const boom = (() => Promise.reject(new Error('sem rede'))) as unknown as typeof fetch;
    expect(await lookupBarcode('3017624010701', boom)).toMatchObject({ ok: true, cached: true });
  });

  it('explica cada falha', async () => {
    const boom = (() => Promise.reject(new Error('sem rede'))) as unknown as typeof fetch;
    expect(await lookupBarcode('999', boom)).toEqual({ ok: false, reason: 'codigo' });
    expect(await lookupBarcode('3017624010701', boom)).toEqual({ ok: false, reason: 'rede' });
    expect(await lookupBarcode('3017624010701', ok({ status: 0 }))).toEqual({ ok: false, reason: 'nao-encontrado' });
    expect(await lookupBarcode('3017624010701', ok({}, 429))).toEqual({ ok: false, reason: 'limite' });
  });
});
