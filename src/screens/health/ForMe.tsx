import { EFFECT_LABEL, EVIDENCE_LABEL, evaluateFood, ruleMatches } from '../../health/engine';
import type { Food, HealthCondition, RuleEffect } from '../../types';
import type { HealthSection } from '../Health';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const EFFECTS: RuleEffect[] = ['evitar', 'moderar', 'preferir'];

/** Junta as indicações de todas as condições marcadas, com o motivo e a força da evidência. */
export default function ForMe({ foods, mine, onSection }: { foods: Food[]; mine: HealthCondition[]; onSection: (s: HealthSection) => void }) {
  if (!mine.length) {
    return (
      <section className="card">
        <h2>Indicações para você</h2>
        <p>Marque as condições de saúde que você tem. O app passa a mostrar o que preferir, moderar e evitar na alimentação, e os cuidados com o corpo.</p>
        <button className="primary" onClick={() => onSection('condicoes')}>
          Marcar minhas condições
        </button>
      </section>
    );
  }
  // Os que têm medida caseira na pesquisa do IBGE são os mais comuns no prato: aparecem antes como exemplo.
  const ready = foods.filter((f) => !f.hidden && !f.tags.includes('ingrediente')).sort((a, b) => Number(b.measures.length > 0) - Number(a.measures.length > 0));
  // Exemplos: só alimentos cujo resultado final é o mesmo da regra (sem conflito com outra condição), um por tipo.
  const examples = (effect: RuleEffect, rule: HealthCondition['rules'][number]) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const f of ready) {
      // Nome inteiro: cortar "Leite, de vaca, achocolatado" viraria "leite de vaca", que tem outra indicação.
      const name = f.name.replaceAll(',', '').toLowerCase();
      const first = name.split(' ')[0];
      if (seen.has(first) || !ruleMatches(rule, f) || evaluateFood(f, mine).effect !== effect) continue;
      seen.add(first);
      out.push(name);
      if (out.length === 5) break;
    }
    return out.join('; ');
  };

  return (
    <>
      <section className="card">
        <div className="row">
          <h2>Você marcou</h2>
          <button className="link inline" onClick={() => onSection('condicoes')}>
            Mudar
          </button>
        </div>
        <ul className="chips">
          {mine.map((c) => (
            <li key={c.id} className="chip">
              {c.label}
            </li>
          ))}
        </ul>
      </section>

      {EFFECTS.map((effect) => {
        const items = mine.flatMap((c) => c.rules.filter((r) => r.effect === effect).map((r) => ({ c, r })));
        if (!items.length) return null;
        return (
          <section key={effect} className={`card effect-${effect}`}>
            <h2>{effect === 'preferir' ? 'Prefira' : effect === 'moderar' ? 'Modere' : 'Evite'}</h2>
            <ul className="guidelines">
              {items.map(({ c, r }) => {
                const ex = examples(effect, r);
                return (
                  <li key={c.id + r.id}>
                    <strong>{r.label}</strong> <span className="muted small">por causa de {c.label}</span>
                    <p>{r.why}</p>
                    <p>{r.advice}</p>
                    <p className="muted small">
                      {ex && <>Ex.: {ex}. </>}
                      {cap(EVIDENCE_LABEL[r.evidence])}
                      {r.source && <>. Fonte: {r.source}</>}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <section className="card">
        <h2>Hábitos e cuidados com o corpo</h2>
        {mine.map((c) => (
          <div key={c.id} className="habit-block">
            <h3>{cap(c.label)}</h3>
            <ul className="plain">{c.habitsDo.map((h) => <li key={h}>{h}</li>)}</ul>
            {c.habitsAvoid.length > 0 && (
              <>
                <p className="small sub">Evite</p>
                <ul className="plain">{c.habitsAvoid.map((h) => <li key={h}>{h}</li>)}</ul>
              </>
            )}
            {c.alert && (
              <p className="alert-box">
                <strong>Atenção: </strong>
                {c.alert}
              </p>
            )}
          </div>
        ))}
      </section>
      <p className="muted small disclaimer">
        “{EFFECT_LABEL.evitar}” vale mais que “{EFFECT_LABEL.preferir.toLowerCase()}” quando duas condições discordam. Conteúdo educativo: não substitui médico nem nutricionista.
      </p>
    </>
  );
}
