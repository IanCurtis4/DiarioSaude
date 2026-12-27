import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSetting, setSetting, uid } from '../../db/db';
import ProfileForm from '../../components/ProfileForm';
import { ACTIVITY, activityPlan, computePlan, DEFAULT_PLAN, missingFields, routine, sleepHours, STRENGTH } from '../../plan/plan';
import { buildMenu } from '../../plan/menu';
import type { Food, HealthCondition, PlanSettings, Profile } from '../../types';
import type { HealthSection } from '../Health';

const fmt = (n: number, d = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });
const DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

/** Peso mais recente: o último registrado no diário ou o das medidas, o que for mais novo. */
async function latestWeight(profile: Profile): Promise<number | undefined> {
  const last = await db.entries.orderBy('createdAt').reverse().filter((e) => e.data.weightKg !== undefined).first();
  if (last && last.createdAt > (profile.atualizadoEm ?? 0)) return last.data.weightKg;
  return profile.pesoKg ?? last?.data.weightKg;
}

export default function PlanView({ foods, mine, onSection }: { foods: Food[]; mine: HealthCondition[]; onSection: (s: HealthSection) => void }) {
  const data = useLiveQuery(async () => {
    const profile = await getSetting<Profile>('perfil', {});
    const goal = await db.goals.where('status').equals('ativo').filter((g) => g.kind === 'perder_peso').first();
    return { profile, peso: await latestWeight(profile), saved: await getSetting<PlanSettings | null>('plano', null), goal };
  }, []);
  const [editing, setEditing] = useState(false);
  if (!data) return null;
  const { profile, peso, saved, goal } = data;
  const missing = missingFields(profile, peso);

  if (missing.length) {
    return (
      <>
        <section className="card">
          <h2>Plano para emagrecer</h2>
          <p>
            Para montar alimentação, atividade e rotina, faltam: <strong>{missing.join(', ')}</strong>. Preencha abaixo; fica só neste aparelho.
          </p>
        </section>
        <ProfileForm />
      </>
    );
  }
  const settings: PlanSettings = { ...DEFAULT_PLAN, metaKg: goal?.target, ...saved };
  if (!saved || editing) return <PlanForm initial={settings} onDone={() => setEditing(false)} canCancel={Boolean(saved)} goalId={goal?.id} />;
  return <PlanResult key={JSON.stringify(settings)} foods={foods} mine={mine} profile={profile} peso={peso!} settings={settings} onEdit={() => setEditing(true)} onSection={onSection} />;
}

function PlanForm({ initial, onDone, canCancel, goalId }: { initial: PlanSettings; onDone: () => void; canCancel: boolean; goalId?: string }) {
  const [s, setS] = useState(initial);
  const [meta, setMeta] = useState(initial.metaKg !== undefined ? String(initial.metaKg).replace('.', ',') : '');
  const [error, setError] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const metaKg = meta.trim() ? Number(meta.replace(',', '.')) : undefined;
    if (metaKg !== undefined && !(metaKg > 0)) return setError('Confira o peso que você quer alcançar.');
    await setSetting('plano', { ...s, metaKg });
    // O objetivo "Emagrecer" acompanha a mesma meta, para o Insights medir o progresso.
    if (goalId && metaKg) await db.goals.update(goalId, { target: metaKg });
    onDone();
  }
  const check = (key: 'gestante' | 'transtornoAlimentar' | 'doencaRenal' | 'hipoglicemiante' | 'vegetariano', label: string) => (
    <label className="option">
      <input type="checkbox" checked={s[key] ?? false} onChange={(e) => setS({ ...s, [key]: e.target.checked })} />
      <span>{label}</span>
    </label>
  );
  return (
    <form className="card form" onSubmit={submit}>
      <h2>Seu plano para emagrecer</h2>
      <label>
        Peso que quero alcançar (kg) <span className="muted small">(vazio = primeiro passo de 5%)</span>
        <input inputMode="decimal" value={meta} onChange={(e) => setMeta(e.target.value)} />
      </label>
      <label>
        Como é minha rotina hoje
        <select value={s.atividade} onChange={(e) => setS({ ...s, atividade: e.target.value as PlanSettings['atividade'] })}>
          {Object.entries(ACTIVITY).map(([k, a]) => <option key={k} value={k}>{a.label}</option>)}
        </select>
      </label>
      <label>
        Dias por semana para me exercitar
        <select value={s.diasTreino} onChange={(e) => setS({ ...s, diasTreino: Number(e.target.value) })}>
          {[2, 3, 4, 5, 6].map((d) => <option key={d}>{d}</option>)}
        </select>
      </label>
      <div className="grid2">
        <label>
          Acordo às
          <input type="time" required value={s.acorda} onChange={(e) => setS({ ...s, acorda: e.target.value })} />
        </label>
        <label>
          Durmo às
          <input type="time" required value={s.dorme} onChange={(e) => setS({ ...s, dorme: e.target.value })} />
        </label>
      </div>
      <fieldset>
        <legend>Marque o que vale para você</legend>
        {check('vegetariano', 'Não como carne nem peixe')}
        {check('gestante', 'Estou grávida ou amamentando')}
        {check('hipoglicemiante', 'Uso insulina ou remédio que pode baixar demais a glicose')}
        {check('doencaRenal', 'Tenho doença nos rins')}
        {check('transtornoAlimentar', 'Tenho ou já tive transtorno alimentar')}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        {canCancel ? (
          <button type="button" className="link" onClick={onDone}>
            Cancelar
          </button>
        ) : (
          <span />
        )}
        <button className="primary">Montar meu plano</button>
      </div>
    </form>
  );
}

function PlanResult({ foods, mine, profile, peso, settings, onEdit, onSection }: { foods: Food[]; mine: HealthCondition[]; profile: Profile; peso: number; settings: PlanSettings; onEdit: () => void; onSection: (s: HealthSection) => void }) {
  const [day, setDay] = useState((new Date().getDay() + 6) % 7);
  const plan = useMemo(() => computePlan(profile, peso, settings, mine), [profile, peso, settings, mine]);
  const menu = useMemo(
    () => (plan.kcal && plan.proteinaG ? buildMenu(foods, mine, plan.kcal, plan.proteinaG, day, { vegetarian: settings.vegetariano }) : undefined),
    [plan, foods, mine, day, settings.vegetariano],
  );
  const activity = useMemo(() => activityPlan(settings), [settings]);
  const hasGoal = useLiveQuery(() => db.goals.where('status').equals('ativo').filter((g) => g.kind === 'perder_peso').count(), []);
  const sleep = sleepHours(settings);

  return (
    <>
      <section className="card">
        <div className="row">
          <h2>{plan.blocks.length ? 'Antes de cortar calorias' : `De ${fmt(plan.pesoKg)} para ${fmt(plan.metaKg!)} kg`}</h2>
          <button className="link inline" onClick={onEdit}>
            Ajustar
          </button>
        </div>
        {plan.blocks.map((b) => <p key={b} className="alert-box">{b}</p>)}
        {plan.kcal && (
          <>
            <dl className="stats">
              <div>
                <dt>Por dia</dt>
                <dd>{fmt(plan.kcal, 0)} kcal</dd>
              </div>
              <div>
                <dt>Proteína</dt>
                <dd>{plan.proteinaG} g</dd>
              </div>
              <div>
                <dt>Ritmo</dt>
                <dd>~{fmt(plan.kgPorSemana!)} kg/semana</dd>
              </div>
              <div>
                <dt>Tempo estimado</dt>
                <dd>{plan.semanas} semanas</dd>
              </div>
            </dl>
            <p className="small">
              Para manter o peso atual você gasta cerca de {fmt(plan.gasto!, 0)} kcal por dia. IMC atual: {fmt(plan.imc)}. O ritmo costuma cair com o tempo, então use o prazo como referência.
            </p>
            {plan.marcos.length > 0 && <p className="small">Marcos no caminho: {plan.marcos.map((m) => `${fmt(m.kg)} kg (${m.label})`).join(' e ')}.</p>}
          </>
        )}
        {plan.warnings.map((w) => <p key={w} className="alert-box">{w}</p>)}
        {plan.kcal && hasGoal === 0 && (
          <button className="primary" onClick={() => db.goals.add({ id: uid(), kind: 'perder_peso', title: 'Emagrecer', target: plan.metaKg, createdAt: Date.now(), status: 'ativo' })}>
            Acompanhar como objetivo
          </button>
        )}
      </section>

      {menu && (
        <section className="card">
          <h2>Alimentação</h2>
          <div className="tabs small-tabs" role="group" aria-label="Dia do cardápio">
            {DAYS.map((d, i) => (
              <button key={d} className={day === i ? 'on' : ''} aria-pressed={day === i} onClick={() => setDay(i)}>
                {d}
              </button>
            ))}
          </div>
          {menu.meals.map((m) => (
            <div key={m.name} className="meal">
              <div className="row">
                <h3>{m.name}</h3>
                <span className="muted small">{m.kcal} kcal</span>
              </div>
              <ul className="plain">
                {m.items.map((i) => (
                  <li key={i.food.id}>
                    {i.food.name.replace(/,/g, '')}: {i.measure ? `${i.measure} (${i.grams} g)` : `${i.grams} g`}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="small">
            Total do dia: {fmt(menu.kcal, 0)} kcal, {menu.proteina} g de proteína e {menu.fibra} g de fibras.
          </p>
          <p className="muted small">
            {mine.length ? `Já considera: ${mine.map((c) => c.label).join(', ')}. ` : ''}Não gosta de algum item? Apague-o em{' '}
            <button className="link inline" onClick={() => onSection('alimentos')}>
              Alimentos
            </button>{' '}
            e o cardápio troca por outro. Valores da TACO, com medidas aproximadas do IBGE.
          </p>
        </section>
      )}

      {!settings.gestante && (
        <section className="card">
          <h2>Atividade física</h2>
          <ul className="plain">
            {activity.phases.map((p) => (
              <li key={p.label}>
                {p.label}: <strong>{p.minutes} min por semana</strong>
              </li>
            ))}
          </ul>
          <h3>Semana inicial</h3>
          <ul className="plain">
            {activity.week.map((w) => (
              <li key={w.day}>
                <strong>{w.day}:</strong> {w.text}
              </li>
            ))}
          </ul>
          <p className="small">
            <strong>Força:</strong> {STRENGTH}.
          </p>
          <p className="muted small">Ritmo certo: dá para falar, mas não cantar. Pare se tiver dor no peito, tontura ou falta de ar. Com doença ou muito tempo sem treinar, fale antes com um médico.</p>
        </section>
      )}

      <section className="card">
        <h2>Rotina do dia</h2>
        <ol className="timeline">
          {routine(settings).map((r) => (
            <li key={r.title}>
              <time>{r.time}</time>
              <div>
                <strong>{r.title}</strong>
                <p className="small">{r.text}</p>
              </div>
            </li>
          ))}
        </ol>
        {sleep < 7 && <p className="alert-box">Esses horários dão {fmt(sleep)} horas de sono. Dormir menos de 7 horas atrapalha o emagrecimento: tente deitar mais cedo.</p>}
      </section>
      <p className="muted small disclaimer">Estimativa educativa com fórmulas publicadas (Mifflin-St Jeor e recomendações do Endotext/NIH). Não é prescrição: um nutricionista ajusta para o seu caso.</p>
    </>
  );
}
