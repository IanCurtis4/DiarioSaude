import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GROUP_LABEL } from '../../src/foods/groups.ts';
import { transformOwn, transformTaco, validate, type Row } from '../../src/foods/transform.ts';

const ROOT = new URL('../../', import.meta.url);
export const OUTPUT = fileURLToPath(new URL('src/data/foods.json', ROOT));
const read = (path: string) => readFileSync(new URL(path, ROOT), 'utf8');

/** Leitor de CSV com aspas (o suficiente para as planilhas deste projeto). */
export function parseCSV(text: string): Row[] {
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const endCell = () => {
    rows[rows.length - 1].push(cell);
    cell = '';
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') cell += src[++i];
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') endCell();
    else if (c === '\n') {
      endCell();
      rows.push([]);
    } else cell += c;
  }
  if (cell || rows[rows.length - 1].length) endCell();
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim() !== ''));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])));
}

/** Extrai as fontes de data/, transforma para o formato do app e valida. */
export function buildFoods() {
  const foods = [
    ...transformTaco(parseCSV(read('data/raw/taco-4ed-composicao.csv')), parseCSV(read('data/raw/pof-2008-2009-medidas.csv'))),
    ...transformOwn(parseCSV(read('data/fontes/alimentos-proprios.csv')), Object.keys(GROUP_LABEL)),
  ];
  return { foods, ...validate(foods) };
}

export const serialize = (foods: unknown[]) => `[\n${foods.map((f) => JSON.stringify(f)).join(',\n')}\n]\n`;
