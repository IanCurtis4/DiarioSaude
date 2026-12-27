import { db, getSetting, setSetting, uid } from './db';
import { addCondition, setConditionActive } from './checks';
import { normalize } from '../ai/extract';
import { SEED_CONDITIONS } from '../health/seed';
import type { HealthCondition } from '../types';

/** Aumente ao mudar src/health/seed.ts. As condições editadas pela pessoa não são tocadas. */
export const CONDITIONS_VERSION = 1;

export async function ensureSeedConditions() {
  if ((await getSetting<number>('conditionsVersion', 0)) >= CONDITIONS_VERSION) return;
  await db.transaction('rw', db.healthConditions, db.conditions, db.settings, async () => {
    const existing = new Map((await db.healthConditions.toArray()).map((c) => [c.id, c]));
    // Quem já acompanhava a condição no check diário começa com ela marcada.
    const tracked = new Set((await db.conditions.toArray()).filter((c) => c.active).map((c) => c.key));
    const now = Date.now();
    await db.healthConditions.bulkPut(
      SEED_CONDITIONS.filter((s) => !existing.get(s.id)?.edited).map((s) => {
        const old = existing.get(s.id);
        return { ...s, mine: old?.mine ?? tracked.has(s.key), hidden: old?.hidden, origin: 'base' as const, createdAt: old?.createdAt ?? now, updatedAt: now };
      }),
    );
    await setSetting('conditionsVersion', CONDITIONS_VERSION);
  });
}

export type HealthConditionInput = Pick<HealthCondition, 'label' | 'kind' | 'description' | 'rules' | 'habitsDo' | 'habitsAvoid' | 'alert' | 'sources'> &
  Partial<Pick<HealthCondition, 'id' | 'aliases' | 'mine'>>;

export async function saveHealthCondition(input: HealthConditionInput): Promise<HealthCondition> {
  const old = input.id ? await db.healthConditions.get(input.id) : undefined;
  const now = Date.now();
  // O nome de uma condição da base pode mudar, mas a chave continua: é ela que liga ao check diário.
  const key = old?.origin === 'base' ? old.key : normalize(input.label);
  const c: HealthCondition = {
    ...old,
    ...input,
    id: old?.id ?? uid(),
    label: input.label.trim().toLowerCase(),
    key,
    aliases: [...new Set([key, ...(input.aliases ?? old?.aliases ?? [])].map(normalize).filter(Boolean))],
    mine: input.mine ?? old?.mine ?? false,
    origin: old?.origin ?? 'usuario',
    edited: old?.origin === 'base' ? true : undefined,
    hidden: false,
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
  };
  await db.healthConditions.put(c);
  return c;
}

/** "Tenho esta condição". As que vêm em crises entram também no check diário. */
export async function setMine(id: string, mine: boolean) {
  const c = await db.healthConditions.get(id);
  if (!c) return;
  await db.healthConditions.update(id, { mine });
  if (mine && c.kind === 'crises') await addCondition(c.label, c);
  if (!mine) {
    const tracked = await db.conditions.where('key').equals(c.key).first();
    if (tracked) await setConditionActive(tracked.id, false); // o histórico do check fica guardado
  }
}

export async function deleteHealthCondition(id: string) {
  const c = await db.healthConditions.get(id);
  if (!c) return;
  if (c.mine) await setMine(id, false);
  if (c.origin === 'base') await db.healthConditions.update(id, { hidden: true, mine: false });
  else await db.healthConditions.delete(id);
}

export const restoreHealthCondition = (id: string) => db.healthConditions.update(id, { hidden: false });

export async function resetHealthCondition(id: string) {
  const seed = SEED_CONDITIONS.find((s) => s.id === id);
  const old = await db.healthConditions.get(id);
  if (!seed || !old) return;
  await db.healthConditions.put({ ...seed, mine: old.mine, origin: 'base', createdAt: old.createdAt, updatedAt: Date.now() });
}

export const myConditions = async () => (await db.healthConditions.toArray()).filter((c) => c.mine && !c.hidden);
