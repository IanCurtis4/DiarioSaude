/**
 * ETL da base de alimentos: npm run etl
 *   Extrai   data/raw/*.csv (TACO e medidas do IBGE) e data/fontes/alimentos-proprios.csv
 *   Transforma  nomes, unidades, características (src/foods/transform.ts e classify.ts)
 *   Carrega  src/data/foods.json, que o app grava no IndexedDB na primeira abertura
 */
import { writeFileSync } from 'node:fs';
import { buildFoods, OUTPUT, serialize } from './pipeline.ts';

const { foods, errors, warnings } = buildFoods();
console.log(`${foods.length} alimentos, ${foods.filter((f) => f.measures.length).length} com medida caseira`);
if (warnings.length) console.log(`\n${warnings.length} avisos:\n- ${warnings.join('\n- ')}`);
if (errors.length) {
  console.error(`\n${errors.length} erros, nada foi gravado:\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
writeFileSync(OUTPUT, serialize(foods));
console.log(`\nGravado em ${OUTPUT}. Aumente FOODS_VERSION em src/db/foods.ts para quem já usa receber a atualização.`);
