import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db/db';
import { setupPWA } from './pwa';
import { useModels } from './useModels';
import { useHandsFree } from './voice/useHandsFree';
import Setup from './screens/Setup';
import Today from './screens/Today';
import History from './screens/History';
import Insights from './screens/Insights';
import Goals from './screens/Goals';
import Guide from './screens/Guide';
import Health, { type HealthSection } from './screens/Health';
import ResourceNotice from './components/ResourceNotice';
import { ensureSeedGuidelines } from './db/guidelines';
import { ensureSeedFoods } from './db/foods';
import { ensureSeedConditions } from './db/conditions';
import { retransformRaw } from './foods/online';
import BottomNav, { type Tab } from './components/BottomNav';
import Footer from './components/Footer';

export default function App() {
  const setupDone = useLiveQuery(async () => (await db.settings.get('setupDone'))?.value === true, [], undefined);
  const [tab, setTab] = useState<Tab>('hoje');
  const [section, setSection] = useState<HealthSection>('para-mim');
  const [update, setUpdate] = useState<null | (() => void)>(null);
  const models = useModels(setupDone === true);
  const hf = useHandsFree(models, setupDone === true);

  useEffect(() => setupPWA((fn) => setUpdate(() => fn)), []);
  // Coloca/atualiza as bases que vêm com o app: referências, alimentos e condições (só grava se a versão mudou).
  useEffect(() => {
    ensureSeedGuidelines();
    ensureSeedConditions();
    ensureSeedFoods().then(retransformRaw, () => {}); // sem espaço ou sem rede na 1ª vez: aparece em Saúde > Recursos
  }, []);

  if (setupDone === undefined) return <div className="splash" aria-busy="true" />;
  if (!setupDone) return <Setup models={models} />;

  return (
    <div className="app">
      {update && (
        <div className="banner" role="status">
          Nova versão disponível. <button onClick={update}>Atualizar</button>
        </div>
      )}
      {tab !== 'hoje' && hf.state === 'ouvindo' && (
        <div className="banner subtle" role="status">
          🎙 Escuta automática ligada. <button onClick={() => hf.setEnabled(false)}>Pausar</button>
        </div>
      )}
      {!navigator.onLine && <div className="banner subtle">Modo offline: tudo continua funcionando.</div>}
      <main className="content">
        {tab === 'hoje' && (
          <ResourceNotice
            onOpen={() => {
              setSection('recursos');
              setTab('saude');
            }}
          />
        )}
        {tab === 'hoje' && <Today models={models} hf={hf} onManageConditions={() => setTab('objetivos')} onOpenGuide={() => setTab('guia')} />}
        {tab === 'historico' && <History />}
        {tab === 'insights' && <Insights />}
        {tab === 'saude' && <Health section={section} onSection={setSection} hf={hf} />}
        {tab === 'objetivos' && <Goals />}
        {tab === 'guia' && <Guide />}
        <Footer />
      </main>
      <BottomNav tab={tab} onChange={setTab} />
    </div>
  );
}
