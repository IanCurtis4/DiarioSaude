import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getSetting } from '../../db/db';
import { deleteFood, resetFood, restoreFood, saveFood } from '../../db/foods';
import { dailyShare, describeFood, searchFoods, TAG_LABEL } from '../../foods/describe';
import { GROUP_LABEL, NUTRIENT_INFO } from '../../foods/groups';
import { lookupBarcode } from '../../foods/online';
import { EFFECT_LABEL, EVIDENCE_LABEL, evaluateFood, type Verdict } from '../../health/engine';
import type { Food, FoodGroup, FoodTag, HealthCondition, NutrientKey } from '../../types';
import type { HealthSection } from '../Health';

const PAGE = 30;
const GROUPS = Object.keys(GROUP_LABEL) as FoodGroup[];
const NUTRIENTS = Object.keys(NUTRIENT_INFO) as NutrientKey[];
const TAGS = Object.keys(TAG_LABEL) as FoodTag[];
const fmt = (n: number, d: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });

const LOOKUP_ERROR = {
  codigo: 'Esse código não parece certo. Confira os números embaixo das barras.',
  'nao-encontrado': 'Produto não encontrado no Open Food Facts. Você pode cadastrar pelo rótulo.',
  'sem-dados': 'O produto existe lá, mas sem nome ou informações. Você pode cadastrar pelo rótulo.',
  limite: 'Muitas consultas agora. Espere um minuto e tente de novo.',
  rede: 'Não consegui consultar a internet. O banco do aparelho continua funcionando.',
};

export function Badge({ verdict }: { verdict: Verdict }) {
  return verdict.effect === 'neutro' ? null : <span className={`verdict ${verdict.effect}`}>{EFFECT_LABEL[verdict.effect]}</span>;
}

export default function Foods({ foods, mine, onSection }: { foods: Food[]; mine: HealthCondition[]; onSection: (s: HealthSection) => void }) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<FoodGroup | ''>('');
  const [effect, setEffect] = useState<Verdict['effect'] | 'ocultos' | ''>('');
  const [raw, setRaw] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string>();
  const [editing, setEditing] = useState<Food | 'novo'>();
  const hidden = foods.filter((f) => f.hidden);

  const verdicts = useMemo(() => new Map(foods.map((f) => [f.id, evaluateFood(f, mine)])), [foods, mine]);
  const list = useMemo(() => {
    const base = foods.filter(
      (f) =>
        (effect === 'ocultos' ? f.hidden : !f.hidden) &&
        (!group || f.group === group) &&
        (!effect || effect === 'ocultos' || verdicts.get(f.id)!.effect === effect) &&
        // Quem busca pelo nome quer achar tudo; na lista solta, crus e em pó atrapalham.
        (raw || query.trim() !== '' || effect === 'ocultos' || f.origin !== 'base' || !f.tags.includes('ingrediente')),
    );
    return query.trim() ? searchFoods(base, query) : base.sort((a, b) => Number(a.origin === 'base') - Number(b.origin === 'base') || a.key.localeCompare(b.key));
  }, [foods, verdicts, query, group, effect, raw]);

  if (editing) return <FoodForm food={editing === 'novo' ? undefined : editing} onClose={(id) => { setEditing(undefined); if (id) setOpen(id); }} />;
  const current = open ? foods.find((f) => f.id === open) : undefined;
  if (current) return <FoodDetail food={current} verdict={verdicts.get(current.id)!} onBack={() => setOpen(undefined)} onEdit={() => setEditing(current)} />;

  const reset = () => setLimit(PAGE);
  return (
    <>
      <section className="card">
        <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); reset(); }} placeholder="Buscar: banana, feijão, pão francês…" aria-label="Buscar alimento" />
        <div className="filters">
          <select value={group} onChange={(e) => { setGroup(e.target.value as FoodGroup | ''); reset(); }} aria-label="Grupo">
            <option value="">Todos os grupos</option>
            {GROUPS.map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}
          </select>
          <select value={effect} onChange={(e) => { setEffect(e.target.value as typeof effect); reset(); }} aria-label="Indicação">
            <option value="">Todas as indicações</option>
            {mine.length > 0 && (['preferir', 'moderar', 'evitar'] as const).map((e) => <option key={e} value={e}>{EFFECT_LABEL[e]}</option>)}
            {hidden.length > 0 && <option value="ocultos">Apagados ({hidden.length})</option>}
          </select>
        </div>
        <label className="switch">
          <input type="checkbox" checked={raw} onChange={(e) => setRaw(e.target.checked)} /> Mostrar também crus e em pó
        </label>
        {!mine.length && (
          <p className="muted small">
            Quer ver o que combina com você?{' '}
            <button className="link inline" onClick={() => onSection('condicoes')}>
              Marque suas condições
            </button>
          </p>
        )}
      </section>

      <div className="row wrap">
        <button className="primary" onClick={() => setEditing('novo')}>
          + Novo alimento
        </button>
        <span className="muted small">{list.length} alimento(s)</span>
      </div>

      <OnlineLookup onFound={setOpen} onSection={onSection} />

      <ul className="card food-list">
        {list.slice(0, limit).map((f) => (
          <li key={f.id}>
            <button onClick={() => setOpen(f.id)}>
              <span>
                <strong>{f.name}</strong>
                <small className="muted block">
                  {GROUP_LABEL[f.group]}
                  {f.nutrients.kcal !== undefined && <> · {fmt(f.nutrients.kcal, 0)} kcal em 100 g</>}
                </small>
              </span>
              <Badge verdict={verdicts.get(f.id)!} />
            </button>
          </li>
        ))}
        {!list.length && <li className="empty">Nada encontrado. Tente outro nome ou cadastre um novo alimento.</li>}
      </ul>
      {list.length > limit && (
        <button className="link block" onClick={() => setLimit(limit + PAGE)}>
          Mostrar mais
        </button>
      )}
    </>
  );
}

function OnlineLookup({ onFound, onSection }: { onFound: (id: string) => void; onSection: (s: HealthSection) => void }) {
  const enabled = useLiveQuery(() => getSetting('onlineFoods', false), []);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  if (enabled === undefined) return null;
  if (!enabled) {
    return (
      <p className="muted small">
        Produto de mercado?{' '}
        <button className="link inline" onClick={() => onSection('recursos')}>
          Ligue a consulta pela internet
        </button>
      </p>
    );
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    const r = await lookupBarcode(code);
    setBusy(false);
    if (r.ok) {
      setCode('');
      onFound(r.food.id);
    } else setMsg(LOOKUP_ERROR[r.reason]);
  }
  return (
    <section className="card">
      <form className="text-entry flat" onSubmit={submit}>
        <input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Código de barras do produto" aria-label="Código de barras" />
        <button className="primary" disabled={busy || !code.trim()}>
          {busy ? 'Buscando…' : 'Buscar'}
        </button>
      </form>
      {msg && <p className="small" role="status">{msg}</p>}
      <p className="muted small">Só o número é enviado ao Open Food Facts. O resultado fica salvo no aparelho.</p>
    </section>
  );
}

function FoodDetail({ food, verdict, onBack, onEdit }: { food: Food; verdict: Verdict; onBack: () => void; onEdit: () => void }) {
  const [measure, setMeasure] = useState(0);
  const text = describeFood(food);
  const options = [{ label: '100 g', grams: 100 }, ...food.measures];
  const grams = options[measure]?.grams ?? 100;
  const rows = NUTRIENTS.filter((k) => food.nutrients[k] !== undefined);

  async function remove() {
    const ask = food.origin === 'base' ? `Tirar “${food.name}” do seu catálogo? Ele também sai do cardápio, e dá para restaurar.` : `Apagar “${food.name}”?`;
    if (!confirm(ask)) return;
    await deleteFood(food.id);
    onBack();
  }
  return (
    <>
      <button className="link back" onClick={onBack}>
        ← Voltar para a lista
      </button>
      <article className="card">
        <div className="row">
          <h2>{food.name}</h2>
          <Badge verdict={verdict} />
        </div>
        <p>{text.about}</p>
        {verdict.reasons.length > 0 && (
          <div className="why">
            <h3>Para você</h3>
            <ul className="plain">
              {verdict.reasons.map(({ condition, rule }) => (
                <li key={condition.id + rule.id}>
                  <strong>
                    {EFFECT_LABEL[rule.effect]} ({condition.label}):
                  </strong>{' '}
                  {rule.why} {rule.advice} <span className="muted small">{EVIDENCE_LABEL[rule.evidence]}.</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <h3>Benefícios</h3>
        {text.benefits.length ? <ul className="plain">{text.benefits.map((b) => <li key={b}>{b}</li>)}</ul> : <p className="muted">Nenhum nutriente se destaca nos dados disponíveis.</p>}
        <h3>Restrições e cuidados</h3>
        {text.restrictions.length ? <ul className="plain">{text.restrictions.map((b) => <li key={b}>{b}</li>)}</ul> : <p className="muted">Nenhum cuidado especial identificado.</p>}
        <h3>Como usar</h3>
        <p>{text.use}</p>
      </article>

      <section className="card">
        <div className="row">
          <h2>Nutrientes</h2>
          <select className="compact" value={measure} onChange={(e) => setMeasure(Number(e.target.value))} aria-label="Quantidade">
            {options.map((m, i) => (
              <option key={i} value={i}>
                {i === 0 ? m.label : `1 ${m.label} (${fmt(m.grams, 1)} g)`}
              </option>
            ))}
          </select>
        </div>
        <table className="nutrients">
          <tbody>
            {rows.map((k) => {
              const v = (food.nutrients[k]! * grams) / 100;
              const share = dailyShare(k, v);
              return (
                <tr key={k}>
                  <th scope="row">{NUTRIENT_INFO[k].label}</th>
                  <td>
                    {fmt(v, NUTRIENT_INFO[k].decimals)} {NUTRIENT_INFO[k].unit}
                  </td>
                  <td className="muted">{share !== undefined && `${Math.round(share * 100)}% VD`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted small">
          VD = valor diário de referência da Anvisa. O que não aparece não foi informado pela fonte. Fonte: {food.source}
          {food.measures.length > 0 && food.origin === 'base' && '; medidas caseiras: IBGE, POF 2008-2009'}.
        </p>
      </section>

      <div className="row wrap">
        {food.hidden ? (
          <button className="primary" onClick={() => restoreFood(food.id)}>
            Restaurar
          </button>
        ) : (
          <>
            <button className="primary" onClick={onEdit}>
              Editar
            </button>
            <button className="link danger" onClick={remove}>
              Apagar
            </button>
          </>
        )}
        {food.origin === 'base' && food.edited && (
          <button className="link" onClick={() => confirm('Descartar suas mudanças neste alimento?') && resetFood(food.id)}>
            Voltar ao original
          </button>
        )}
      </div>
    </>
  );
}

const FORM_NUTRIENTS: NutrientKey[] = ['kcal', 'carbo', 'acucar', 'proteina', 'gordura', 'saturada', 'fibra', 'sodio'];

function FoodForm({ food, onClose }: { food?: Food; onClose: (id?: string) => void }) {
  const [name, setName] = useState(food?.name ?? '');
  const [group, setGroup] = useState<FoodGroup>(food?.group ?? 'preparados');
  const [n, setN] = useState<Partial<Record<NutrientKey, string>>>(Object.fromEntries(FORM_NUTRIENTS.map((k) => [k, food?.nutrients[k] !== undefined ? String(food.nutrients[k]).replace('.', ',') : ''])));
  const [mLabel, setMLabel] = useState(food?.measures[0]?.label ?? '');
  const [mGrams, setMGrams] = useState(food?.measures[0] ? String(food.measures[0].grams).replace('.', ',') : '');
  const [texts, setTexts] = useState({ description: food?.description ?? '', benefits: food?.benefits ?? '', restrictions: food?.restrictions ?? '', howToUse: food?.howToUse ?? '', source: food?.source ?? '' });
  // null = o app descobre as características pelo nome.
  const [tags, setTags] = useState<FoodTag[] | null>(food?.tags ?? null);
  const [error, setError] = useState('');
  const num = (s?: string) => (s?.trim() ? Number(s.replace(',', '.')) : undefined);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const nutrients = { ...food?.nutrients };
    for (const k of FORM_NUTRIENTS) {
      const v = num(n[k]);
      if (v !== undefined && !(v >= 0)) return setError(`Confira o valor de ${NUTRIENT_INFO[k].label.toLowerCase()}.`);
      if (v === undefined) delete nutrients[k];
      else nutrients[k] = v;
    }
    if ((nutrients.kcal ?? 0) > 902) return setError('Calorias altas demais para 100 g. Confira se o rótulo não está por porção.');
    if ((nutrients.carbo ?? 0) + (nutrients.proteina ?? 0) + (nutrients.gordura ?? 0) > 105) return setError('Carboidratos, proteínas e gorduras passam de 100 g. Confira se os valores são por 100 g.');
    const grams = num(mGrams);
    if (mLabel.trim() && !(grams && grams > 0)) return setError('Informe quantos gramas tem a medida caseira.');
    const rest = food?.measures.slice(1) ?? [];
    const saved = await saveFood({
      id: food?.id,
      name,
      group,
      nutrients,
      measures: mLabel.trim() && grams ? [{ label: mLabel.trim(), grams }, ...rest] : rest,
      ...texts,
      ...(tags ? { tags } : {}),
    });
    onClose(saved.id);
  }
  const area = (key: 'description' | 'benefits' | 'restrictions' | 'howToUse', label: string, hint: string) => (
    <label>
      {label} <span className="muted small">{hint}</span>
      <textarea rows={2} value={texts[key]} onChange={(e) => setTexts({ ...texts, [key]: e.target.value })} />
    </label>
  );

  return (
    <form className="card form" onSubmit={submit}>
      <h2>{food ? 'Editar alimento' : 'Novo alimento'}</h2>
      <label>
        Nome
        <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Ex.: Bolo de aveia da minha mãe" />
      </label>
      <label>
        Grupo
        <select value={group} onChange={(e) => setGroup(e.target.value as FoodGroup)}>
          {GROUPS.map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}
        </select>
      </label>
      <fieldset>
        <legend>
          Valores em 100 g <span className="muted small">(copie do rótulo; pode deixar em branco)</span>
        </legend>
        <div className="grid2">
          {FORM_NUTRIENTS.map((k) => (
            <label key={k}>
              {NUTRIENT_INFO[k].label} ({NUTRIENT_INFO[k].unit})
              <input inputMode="decimal" value={n[k]} onChange={(e) => setN({ ...n, [k]: e.target.value })} />
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid2">
        <label>
          Medida caseira
          <input value={mLabel} onChange={(e) => setMLabel(e.target.value)} placeholder="fatia" />
        </label>
        <label>
          Gramas da medida
          <input inputMode="decimal" value={mGrams} onChange={(e) => setMGrams(e.target.value)} placeholder="40" />
        </label>
      </div>
      <fieldset>
        <legend>
          Características <span className="muted small">(ligam as indicações das condições)</span>
        </legend>
        {tags === null ? (
          <p className="small">
            O app descobre pelo nome.{' '}
            <button type="button" className="link inline" onClick={() => setTags([])}>
              Escolher eu mesmo
            </button>
          </p>
        ) : (
          <div className="suggestions">
            {TAGS.map((t) => (
              <button type="button" key={t} className={`chip-btn ${tags.includes(t) ? 'on' : ''}`} aria-pressed={tags.includes(t)} onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>
                {TAG_LABEL[t]}
              </button>
            ))}
          </div>
        )}
      </fieldset>
      {area('description', 'Descrição', '(vazio = texto do grupo)')}
      {area('benefits', 'Benefícios', '(um por linha; vazio = pelos números)')}
      {area('restrictions', 'Restrições e cuidados', '(um por linha)')}
      {area('howToUse', 'Como usar', '')}
      <label>
        Fonte
        <input value={texts.source} onChange={(e) => setTexts({ ...texts, source: e.target.value })} placeholder="Ex.: rótulo do produto" />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button type="button" className="link" onClick={() => onClose(food?.id)}>
          Cancelar
        </button>
        <button className="primary">Salvar</button>
      </div>
    </form>
  );
}
