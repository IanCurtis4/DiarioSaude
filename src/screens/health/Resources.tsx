import { useState } from 'react';
import { requestPersistentStorage, setSetting } from '../../db/db';
import { modeOf, type Resource } from '../../resources/resources';
import { useResources } from '../../resources/useResources';
import type { HandsFree } from '../../voice/useHandsFree';

const STATUS = { ativo: 'Ligado', limitado: 'Limitado', desativado: 'Desligado' };
const ACTION: Record<NonNullable<Resource['action']>, string> = { 'ligar-online': 'Ligar', 'desligar-online': 'Desligar', 'ligar-voz': 'Ligar', 'desligar-voz': 'Desligar', proteger: 'Proteger' };

/** O que está ligado neste aparelho, por quê, e como mudar. */
export default function Resources({ hf }: { hf: HandsFree }) {
  const { resources, refresh } = useResources();
  const [msg, setMsg] = useState('');
  if (!resources) return <p className="muted">Verificando o aparelho…</p>;
  const hybrid = modeOf(resources) === 'hibrido';

  async function run(action: NonNullable<Resource['action']>) {
    setMsg('');
    if (action === 'ligar-online' || action === 'desligar-online') await setSetting('onlineFoods', action === 'ligar-online');
    else if (action === 'proteger') {
      const ok = await requestPersistentStorage();
      setMsg(ok ? 'Pronto, seus dados estão protegidos.' : 'O navegador recusou por enquanto. Instale o app na tela inicial, use por alguns dias e tente de novo.');
    } else await hf.setEnabled(action === 'ligar-voz');
    refresh();
  }

  return (
    <>
      <section className="card">
        <h2>{hybrid ? 'Modo híbrido' : 'Modo offline'}</h2>
        <p>
          {hybrid
            ? 'O app usa o banco do aparelho e, quando você pede, busca produtos na internet.'
            : 'O app usa só o que está no aparelho. Tudo o que é essencial funciona assim.'}
        </p>
        <p className="muted small">O app mede o aparelho e a conexão sozinho e se ajusta. Seus registros não saem daqui em nenhum dos modos.</p>
      </section>
      {msg && <p role="status" className="alert-box">{msg}</p>}
      {resources.map((r) => (
        <article key={r.id} className="card">
          <div className="row">
            <h2>{r.name}</h2>
            <span className={`state ${r.status}`}>{STATUS[r.status]}</span>
          </div>
          <p>{r.why}</p>
          {r.how && (
            <p>
              <strong>Como resolver: </strong>
              {r.how}
            </p>
          )}
          {r.action && (
            <button className={r.action.startsWith('desligar') ? 'link inline' : 'primary'} onClick={() => run(r.action!)}>
              {ACTION[r.action]}
            </button>
          )}
        </article>
      ))}
    </>
  );
}
