import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { HandsFree } from '../voice/useHandsFree';
import Conditions from './health/Conditions';
import Foods from './health/Foods';
import ForMe from './health/ForMe';
import PlanView from './health/PlanView';
import Resources from './health/Resources';

/** Aba "Saúde": indicações da pessoa, catálogo de alimentos, condições, plano e recursos do aparelho. */
export type HealthSection = 'para-mim' | 'alimentos' | 'condicoes' | 'plano' | 'recursos';

const SECTIONS: { id: HealthSection; label: string }[] = [
  { id: 'para-mim', label: 'Para mim' },
  { id: 'alimentos', label: 'Alimentos' },
  { id: 'condicoes', label: 'Condições' },
  { id: 'plano', label: 'Plano' },
  { id: 'recursos', label: 'Recursos' },
];

export default function Health({ section, onSection, hf }: { section: HealthSection; onSection: (s: HealthSection) => void; hf: HandsFree }) {
  const foods = useLiveQuery(() => db.foods.toArray(), []);
  const conditions = useLiveQuery(() => db.healthConditions.toArray(), []);
  const mine = conditions?.filter((c) => c.mine && !c.hidden) ?? [];

  return (
    <div>
      <header className="page-head">
        <h1>Saúde</h1>
      </header>
      <div className="tabs" role="group" aria-label="Partes da aba Saúde">
        {SECTIONS.map((s) => (
          <button key={s.id} className={section === s.id ? 'on' : ''} aria-pressed={section === s.id} onClick={() => onSection(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      {foods && conditions && (
        <>
          {section === 'para-mim' && <ForMe foods={foods} mine={mine} onSection={onSection} />}
          {section === 'alimentos' && <Foods foods={foods} mine={mine} onSection={onSection} />}
          {section === 'condicoes' && <Conditions conditions={conditions} />}
          {section === 'plano' && <PlanView foods={foods} mine={mine} onSection={onSection} />}
          {section === 'recursos' && <Resources hf={hf} />}
        </>
      )}
    </div>
  );
}
