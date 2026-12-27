import { useState } from 'react';
import { uid } from '../../db/db';
import { deleteHealthCondition, resetHealthCondition, restoreHealthCondition, saveHealthCondition, setMine } from '../../db/conditions';
import { normalize } from '../../ai/extract';
import { TAG_LABEL } from '../../foods/describe';
import { EVIDENCE_LABEL } from '../../health/engine';
import type { FoodRule, FoodTag, HealthCondition, RuleEffect } from '../../types';

const EFFECT_NAME: Record<RuleEffect, string> = { evitar: 'Evitar', moderar: 'Moderar', preferir: 'Preferir' };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Catálogo de condições: marcar "tenho", ver, criar, editar e apagar. */
export default function Conditions({ conditions }: { conditions: HealthCondition[] }) {
  const [editing, setEditing] = useState<HealthCondition | 'nova'>();
  if (editing) return <ConditionForm condition={editing === 'nova' ? undefined : editing} onClose={() => setEditing(undefined)} />;
  const visible = conditions.filter((c) => !c.hidden).sort((a, b) => Number(b.mine) - Number(a.mine) || a.label.localeCompare(b.label));
  const hidden = conditions.filter((c) => c.hidden);

  return (
    <>
      <p className="muted">Marque o que você tem. As indicações, os alimentos, os avisos do dia e o cardápio se ajustam na hora.</p>
      {visible.map((c) => (
        <article key={c.id} className="card">
          <div className="row">
            <h2>{cap(c.label)}</h2>
            <label className="switch big">
              <input type="checkbox" checked={c.mine} onChange={(e) => setMine(c.id, e.target.checked)} aria-label={`Tenho ${c.label}`} />
              Tenho
            </label>
          </div>
          <details>
            <summary className="link inline">Ver indicações e cuidados</summary>
            <p>{c.description}</p>
            {c.rules.length > 0 && (
              <ul className="plain">
                {c.rules.map((r) => (
                  <li key={r.id}>
                    <strong>
                      {EFFECT_NAME[r.effect]}: {r.label}.
                    </strong>{' '}
                    {r.why} <span className="muted small">({EVIDENCE_LABEL[r.evidence]})</span>
                  </li>
                ))}
              </ul>
            )}
            {c.habitsDo.length > 0 && (
              <>
                <h3>Hábitos que ajudam</h3>
                <ul className="plain">{c.habitsDo.map((h) => <li key={h}>{h}</li>)}</ul>
              </>
            )}
            {c.habitsAvoid.length > 0 && (
              <>
                <h3>Evite</h3>
                <ul className="plain">{c.habitsAvoid.map((h) => <li key={h}>{h}</li>)}</ul>
              </>
            )}
            {c.alert && <p className="alert-box">{c.alert}</p>}
            {c.sources.length > 0 && (
              <p className="muted small">
                Fontes:{' '}
                {c.sources.map((s, i) => (
                  <span key={s.label}>
                    {i > 0 && '; '}
                    {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a> : s.label}
                  </span>
                ))}
                .
              </p>
            )}
            <div className="row start">
              <button className="link inline" onClick={() => setEditing(c)}>
                Editar
              </button>
              <button className="link inline danger" onClick={() => confirm(`Apagar “${c.label}” do catálogo?`) && deleteHealthCondition(c.id)}>
                Apagar
              </button>
              {c.origin === 'base' && c.edited && (
                <button className="link inline" onClick={() => confirm('Descartar suas mudanças nesta condição?') && resetHealthCondition(c.id)}>
                  Voltar ao original
                </button>
              )}
            </div>
          </details>
        </article>
      ))}
      <button className="primary block" onClick={() => setEditing('nova')}>
        + Nova condição
      </button>
      {hidden.length > 0 && (
        <section className="card">
          <h2>Apagadas</h2>
          {hidden.map((c) => (
            <div className="row" key={c.id}>
              <span>{cap(c.label)}</span>
              <button className="link" onClick={() => restoreHealthCondition(c.id)}>
                Restaurar
              </button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

const newRule = (): FoodRule => ({ id: uid(), effect: 'evitar', label: '', tags: [], foodTerms: [], alertTerms: [], why: '', advice: '', evidence: 'pessoal' });
const toLines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const toTerms = (s: string) => s.split(/[,;]/).map(normalize).filter(Boolean);

function ConditionForm({ condition: c, onClose }: { condition?: HealthCondition; onClose: () => void }) {
  const [label, setLabel] = useState(c?.label ?? '');
  const [aliases, setAliases] = useState(c?.aliases.filter((a) => a !== c.key).join(', ') ?? '');
  const [kind, setKind] = useState<HealthCondition['kind']>(c?.kind ?? 'crises');
  const [description, setDescription] = useState(c?.description ?? '');
  const [rules, setRules] = useState<FoodRule[]>(c?.rules ?? []);
  const [habitsDo, setDo] = useState(c?.habitsDo.join('\n') ?? '');
  const [habitsAvoid, setAvoid] = useState(c?.habitsAvoid.join('\n') ?? '');
  const [alertText, setAlert] = useState(c?.alert ?? '');
  const [mine, setMineFlag] = useState(c?.mine ?? true);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const empty = rules.find((r) => !r.label.trim() || !(r.tags?.length || r.foodTerms?.length || r.alertTerms?.length || r.nutrient));
    if (empty) return setError('Cada indicação precisa de um nome e de pelo menos um tipo de alimento ou palavra.');
    const saved = await saveHealthCondition({
      id: c?.id,
      label,
      aliases: toTerms(aliases),
      kind,
      description: description.trim(),
      rules,
      habitsDo: toLines(habitsDo),
      habitsAvoid: toLines(habitsAvoid),
      alert: alertText.trim(),
      sources: c?.sources ?? [],
    });
    // Passa por setMine para incluir (ou tirar) do check diário.
    if (mine !== (c?.mine ?? false)) await setMine(saved.id, mine);
    onClose();
  }
  const change = (id: string, patch: Partial<FoodRule>) => setRules(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <form className="card form" onSubmit={submit}>
      <h2>{c ? 'Editar condição' : 'Nova condição'}</h2>
      <label>
        Nome
        <input value={label} onChange={(e) => setLabel(e.target.value)} required placeholder="Ex.: gota" />
      </label>
      <label>
        Outros nomes <span className="muted small">(separados por vírgula, para o app entender quando você falar)</span>
        <input value={aliases} onChange={(e) => setAliases(e.target.value)} />
      </label>
      <label>
        Como ela se comporta
        <select value={kind} onChange={(e) => setKind(e.target.value as HealthCondition['kind'])}>
          <option value="crises">Vai e volta (entra no check diário)</option>
          <option value="continua">Está sempre presente</option>
        </select>
      </label>
      <label>
        Descrição
        <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>

      <h3>Indicações de alimentação</h3>
      {rules.map((r) => (
        <RuleEditor key={r.id} rule={r} onChange={(p) => change(r.id, p)} onRemove={() => setRules(rules.filter((x) => x.id !== r.id))} />
      ))}
      <button type="button" className="link" onClick={() => setRules([...rules, newRule()])}>
        + Adicionar indicação
      </button>

      <label>
        Hábitos que ajudam <span className="muted small">(um por linha)</span>
        <textarea rows={3} value={habitsDo} onChange={(e) => setDo(e.target.value)} />
      </label>
      <label>
        Hábitos a evitar <span className="muted small">(um por linha)</span>
        <textarea rows={3} value={habitsAvoid} onChange={(e) => setAvoid(e.target.value)} />
      </label>
      <label>
        Quando procurar atendimento
        <textarea rows={2} value={alertText} onChange={(e) => setAlert(e.target.value)} />
      </label>
      <label className="switch big">
        <input type="checkbox" checked={mine} onChange={(e) => setMineFlag(e.target.checked)} /> Tenho esta condição
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button type="button" className="link" onClick={onClose}>
          Cancelar
        </button>
        <button className="primary">Salvar</button>
      </div>
    </form>
  );
}

function RuleEditor({ rule: r, onChange, onRemove }: { rule: FoodRule; onChange: (p: Partial<FoodRule>) => void; onRemove: () => void }) {
  const [words, setWords] = useState([...new Set([...(r.foodTerms ?? []), ...(r.alertTerms ?? [])])].join(', '));
  // As palavras valem para achar o alimento no catálogo e para avisar quando aparecem num registro.
  const setTerms = (text: string) => {
    setWords(text);
    onChange({ foodTerms: toTerms(text), alertTerms: r.effect === 'preferir' ? [] : toTerms(text) });
  };
  const toggle = (t: FoodTag) => onChange({ tags: r.tags?.includes(t) ? r.tags.filter((x) => x !== t) : [...(r.tags ?? []), t] });
  return (
    <fieldset className="rule">
      <div className="grid2">
        <label>
          O que fazer
          <select value={r.effect} onChange={(e) => onChange({ effect: e.target.value as RuleEffect, alertTerms: e.target.value === 'preferir' ? [] : r.alertTerms?.length ? r.alertTerms : r.foodTerms })}>
            {(Object.keys(EFFECT_NAME) as RuleEffect[]).map((e) => <option key={e} value={e}>{EFFECT_NAME[e]}</option>)}
          </select>
        </label>
        <label>
          Nome
          <input value={r.label} onChange={(e) => onChange({ label: e.target.value })} placeholder="Ex.: Frutos do mar" />
        </label>
      </div>
      <details>
        <summary className="link inline">Tipos de alimento{r.tags?.length ? `: ${r.tags.map((t) => TAG_LABEL[t]).join(', ')}` : ''}</summary>
        <div className="suggestions">
          {(Object.keys(TAG_LABEL) as FoodTag[]).map((t) => (
            <button type="button" key={t} className={`chip-btn ${r.tags?.includes(t) ? 'on' : ''}`} aria-pressed={r.tags?.includes(t) ?? false} onClick={() => toggle(t)}>
              {TAG_LABEL[t]}
            </button>
          ))}
        </div>
      </details>
      <label>
        Alimentos <span className="muted small">(palavras separadas por vírgula)</span>
        <input value={words} onChange={(e) => setTerms(e.target.value)} placeholder="Ex.: camarão, fígado" />
      </label>
      <label>
        Por quê
        <input value={r.why} onChange={(e) => onChange({ why: e.target.value })} />
      </label>
      <label>
        O que fazer no lugar
        <input value={r.advice} onChange={(e) => onChange({ advice: e.target.value })} />
      </label>
      <label>
        Fonte
        <input value={r.source ?? ''} onChange={(e) => onChange({ source: e.target.value || undefined })} placeholder="Ex.: minha nutricionista" />
      </label>
      <button type="button" className="link inline danger" onClick={onRemove}>
        Remover indicação
      </button>
    </fieldset>
  );
}
