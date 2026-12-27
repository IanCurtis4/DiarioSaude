import { hasWebGPU, STT_MODEL } from '../ai/models';
import { db, getSetting, setSetting, storageEstimate } from '../db/db';
import { LOW_SPACE_MB, VOICE_SPACE_MB } from './limits';

/**
 * Modo adaptável: mede o que o aparelho oferece e decide o que fica ligado.
 * O básico (diário, alimentos, condições e plano) funciona sempre, sem internet.
 */

export interface Probes {
  online: boolean;
  saveData: boolean;
  slowNetwork: boolean;
  /** GB de memória; ausente em Safari e Firefox, que não informam. */
  memoryGB?: number;
  /** Espaço livre para o app, em MB; ausente quando o navegador não informa. */
  freeMB?: number;
  persisted: boolean;
  webgpu: boolean;
  micApi: boolean;
  micPermission?: 'granted' | 'denied' | 'prompt';
  serviceWorker: boolean;
  foods: number;
}
export interface Prefs {
  voice: boolean;
  onlineFoods: boolean;
}

export type ResourceId = 'catalogo' | 'offline' | 'online' | 'voz' | 'aceleracao' | 'fotos' | 'protecao';
export type Status = 'ativo' | 'limitado' | 'desativado';

export interface Resource {
  id: ResourceId;
  name: string;
  status: Status;
  /** O que muda para a pessoa e por que está assim. */
  why: string;
  /** Como ligar ou melhorar (vazio quando já está ativo). */
  how?: string;
  /** Botão disponível no painel. */
  action?: 'ligar-online' | 'desligar-online' | 'ligar-voz' | 'desligar-voz' | 'proteger';
}

/** Aparelho com pouca memória ou espaço para o modelo de voz. */
export const weakForVoice = (p: Pick<Probes, 'memoryGB' | 'freeMB'>) => (p.memoryGB !== undefined && p.memoryGB <= 2) || (p.freeMB !== undefined && p.freeMB < VOICE_SPACE_MB);

export function evaluateResources(p: Probes, prefs: Prefs): Resource[] {
  const out: Resource[] = [];

  out.push(
    p.foods > 0
      ? { id: 'catalogo', name: 'Banco de alimentos no aparelho', status: 'ativo', why: `${p.foods} alimentos guardados aqui, com busca, indicações e plano sem internet.` }
      : { id: 'catalogo', name: 'Banco de alimentos no aparelho', status: 'desativado', why: 'O banco ainda não foi gravado neste aparelho.', how: 'Abra o app com internet uma vez e confira se há espaço livre.' },
  );

  out.push(
    p.serviceWorker
      ? { id: 'offline', name: 'Abrir sem internet', status: 'ativo', why: 'O app está guardado no aparelho e abre mesmo sem sinal.' }
      : { id: 'offline', name: 'Abrir sem internet', status: 'desativado', why: 'O app ainda não terminou de se guardar neste navegador.', how: 'Feche e abra o app uma vez com internet. Em aba anônima isso não funciona.' },
  );

  const online: Resource = { id: 'online', name: 'Consulta de produtos na internet', status: 'desativado', why: '' };
  if (!prefs.onlineFoods) {
    online.why = 'Vem desligada para nada sair do aparelho. Ligada, busca produtos industrializados pelo código de barras no Open Food Facts, que recebe só esse número.';
    online.how = 'Toque em Ligar. Cada produto consultado fica salvo e passa a funcionar sem internet.';
    online.action = 'ligar-online';
  } else {
    online.action = 'desligar-online';
    if (!p.online) {
      online.why = 'Você ligou, mas o aparelho está sem internet agora. O app segue com o banco local.';
      online.how = 'Conecte ao Wi-Fi ou aos dados móveis. O recurso volta sozinho.';
    } else if (p.saveData || p.slowNetwork) {
      online.status = 'limitado';
      online.why = p.saveData ? 'A economia de dados do aparelho está ligada: consulto a internet só quando você tocar em Buscar.' : 'A conexão está lenta: a busca pode demorar ou falhar.';
      online.how = p.saveData ? 'Desligue a economia de dados do navegador ou do celular, se quiser.' : 'Tente no Wi-Fi.';
    } else {
      online.status = 'ativo';
      online.why = 'Você pode buscar produtos pelo código de barras. O Open Food Facts recebe só esse número.';
    }
  }
  out.push(online);

  const voice: Resource = { id: 'voz', name: 'Anotar por voz', status: 'desativado', why: '' };
  if (!p.micApi) {
    voice.why = 'Este navegador não permite usar o microfone. Você pode escrever normalmente.';
    voice.how = 'Abra o app no Chrome, Edge ou Safari atualizado.';
  } else if (!prefs.voice) {
    voice.action = 'ligar-voz';
    voice.why = weakForVoice(p)
      ? 'O aparelho tem pouca memória ou pouco espaço, e a voz pode travar. A digitação faz tudo o que a voz faz.'
      : 'Está desligada por escolha sua. A digitação faz tudo o que a voz faz.';
    voice.how = `Toque em Ligar. Na primeira vez baixa ~${STT_MODEL.sizeMB} MB, de preferência no Wi-Fi${weakForVoice(p) ? '. Antes, feche outros apps e libere pelo menos 300 MB' : ''}.`;
  } else if (p.micPermission === 'denied') {
    voice.why = 'O microfone está bloqueado para este site.';
    voice.how = 'Toque no cadeado ao lado do endereço, ou em Configurações do app, e permita o microfone.';
    voice.action = 'desligar-voz';
  } else {
    voice.status = weakForVoice(p) ? 'limitado' : 'ativo';
    voice.why = weakForVoice(p) ? 'Funciona, mas pode ficar lenta: o aparelho tem pouca memória ou pouco espaço.' : 'A fala é transcrita no próprio aparelho.';
    if (weakForVoice(p)) voice.how = 'Feche outros apps, libere espaço ou desligue a voz e use a digitação.';
    voice.action = 'desligar-voz';
  }
  out.push(voice);

  if (p.micApi && prefs.voice) {
    out.push(
      p.webgpu
        ? { id: 'aceleracao', name: 'Voz acelerada', status: 'ativo', why: 'A placa de vídeo ajuda a transcrever mais rápido.' }
        : { id: 'aceleracao', name: 'Voz acelerada', status: 'desativado', why: 'Este navegador não libera a placa de vídeo (WebGPU). A voz funciona do mesmo jeito, só mais devagar.', how: 'Atualize o navegador e o sistema. Em aparelhos antigos pode não haver suporte.' },
    );
  }

  const low = p.freeMB !== undefined && p.freeMB < LOW_SPACE_MB;
  out.push(
    low
      ? { id: 'fotos', name: 'Fotos nos registros', status: 'limitado', why: `Restam ${Math.round(p.freeMB!)} MB para o app: as fotos estão sendo salvas em tamanho menor.`, how: 'Libere espaço no celular ou apague registros com fotos antigas.' }
      : { id: 'fotos', name: 'Fotos nos registros', status: 'ativo', why: 'Há espaço para guardar fotos em boa qualidade.' },
  );

  out.push(
    p.persisted
      ? { id: 'protecao', name: 'Proteção contra limpeza automática', status: 'ativo', why: 'O navegador não vai apagar seus dados para liberar espaço.' }
      : { id: 'protecao', name: 'Proteção contra limpeza automática', status: 'desativado', why: 'Se o aparelho ficar sem espaço, o navegador pode apagar os dados do app.', how: 'Toque em Proteger. Se o navegador recusar, instale o app na tela inicial e tente de novo. Faça backup na aba Histórico.', action: 'proteger' },
  );
  return out;
}

export type Mode = 'hibrido' | 'offline';
export const modeOf = (rs: Resource[]): Mode => (rs.some((r) => r.id === 'online' && r.status !== 'desativado') ? 'hibrido' : 'offline');

/** O que mudou desde a última vez que a pessoa viu o aviso. */
export function changes(rs: Resource[], seen: Partial<Record<ResourceId, Status>>): Resource[] {
  return rs.filter((r) => (seen[r.id] === undefined ? r.status !== 'ativo' : seen[r.id] !== r.status));
}

type NetworkInfo = { saveData?: boolean; effectiveType?: string };

export async function probe(): Promise<Probes> {
  const nav = navigator as Navigator & { connection?: NetworkInfo; deviceMemory?: number };
  const [webgpu, est, persisted, foods, mic, sw] = await Promise.all([
    hasWebGPU(),
    storageEstimate().catch(() => ({ usage: 0, quota: 0 })),
    nav.storage?.persisted?.().catch(() => false) ?? false,
    db.foods.count(),
    // Safari antigo e Firefox não sabem consultar "microphone": fica sem resposta, e tudo bem.
    nav.permissions?.query({ name: 'microphone' as PermissionName }).then((s) => s.state, () => undefined) ?? undefined,
    // Basta estar instalado: na próxima abertura ele já atende sem internet.
    nav.serviceWorker?.getRegistration().catch(() => undefined),
  ]);
  return {
    online: nav.onLine,
    saveData: nav.connection?.saveData ?? false,
    slowNetwork: /2g/.test(nav.connection?.effectiveType ?? ''),
    memoryGB: nav.deviceMemory,
    freeMB: est.quota ? (est.quota - est.usage) / 1024 / 1024 : undefined,
    persisted,
    webgpu,
    micApi: Boolean(nav.mediaDevices?.getUserMedia),
    micPermission: mic,
    serviceWorker: Boolean(sw?.active),
    foods,
  };
}

export async function readPrefs(): Promise<Prefs> {
  return { voice: await getSetting('voiceEnabled', true), onlineFoods: await getSetting('onlineFoods', false) };
}

export const markSeen = (rs: Resource[]) => setSetting('recursosVistos', Object.fromEntries(rs.map((r) => [r.id, r.status])));
