import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getSetting } from '../db/db';
import { changes, markSeen, type ResourceId, type Status } from '../resources/resources';
import { useResources } from '../resources/useResources';

const WORD: Record<Status, string> = { ativo: 'ligado', limitado: 'limitado', desativado: 'desligado' };

/** Avisa na tela Hoje quando algum recurso foi ligado, limitado ou desligado neste aparelho. */
export default function ResourceNotice({ onOpen }: { onOpen: () => void }) {
  const { resources } = useResources();
  const seen = useLiveQuery(() => getSetting<Partial<Record<ResourceId, Status>>>('recursosVistos', {}), []);
  // Espera um pouco: na primeira abertura o banco e o modo offline ainda estão sendo preparados.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), 4000);
    return () => clearTimeout(t);
  }, []);
  if (!resources || !seen || !settled) return null;
  const list = changes(resources, seen);
  if (!list.length) return null;
  return (
    <section className="card nudge" role="status">
      <h2>Recursos neste aparelho</h2>
      <ul className="plain">
        {list.map((r) => (
          <li key={r.id}>
            {r.name}: <strong>{WORD[r.status]}</strong>
          </li>
        ))}
      </ul>
      <div className="row">
        <button
          className="link"
          onClick={() => {
            markSeen(resources);
            onOpen();
          }}
        >
          Entender e mudar
        </button>
        <button className="link" onClick={() => markSeen(resources)}>
          Entendi
        </button>
      </div>
    </section>
  );
}
