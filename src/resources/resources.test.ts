import { describe, expect, it } from 'vitest';
import { changes, evaluateResources, modeOf, type Probes, type Resource, type ResourceId } from './resources';

const good: Probes = { online: true, saveData: false, slowNetwork: false, memoryGB: 8, freeMB: 5000, persisted: true, webgpu: true, micApi: true, micPermission: 'granted', serviceWorker: true, foods: 597 };
const status = (rs: Resource[], id: ResourceId) => rs.find((r) => r.id === id)?.status;

describe('recursos do aparelho', () => {
  it('aparelho bom: tudo ligado, e a internet só se a pessoa quiser', () => {
    const off = evaluateResources(good, { voice: true, onlineFoods: false });
    expect(off.filter((r) => r.status !== 'ativo').map((r) => r.id)).toEqual(['online']);
    expect(modeOf(off)).toBe('offline');
    expect(modeOf(evaluateResources(good, { voice: true, onlineFoods: true }))).toBe('hibrido');
  });

  it('sem internet volta sozinho ao modo offline', () => {
    const rs = evaluateResources({ ...good, online: false }, { voice: true, onlineFoods: true });
    expect(status(rs, 'online')).toBe('desativado');
    expect(modeOf(rs)).toBe('offline');
    expect(status(rs, 'catalogo')).toBe('ativo');
  });

  it('aparelho fraco: voz e fotos limitadas', () => {
    const rs = evaluateResources({ ...good, memoryGB: 2, freeMB: 100 }, { voice: true, onlineFoods: false });
    expect(status(rs, 'voz')).toBe('limitado');
    expect(status(rs, 'fotos')).toBe('limitado');
  });

  it('navegador que não informa memória nem espaço não é tratado como fraco', () => {
    const rs = evaluateResources({ ...good, memoryGB: undefined, freeMB: undefined }, { voice: true, onlineFoods: false });
    expect(status(rs, 'voz')).toBe('ativo');
  });

  it('tudo que não está ligado explica o motivo e como resolver', () => {
    const bad: Probes = { ...good, online: false, memoryGB: 1, freeMB: 50, persisted: false, webgpu: false, micPermission: 'denied', serviceWorker: false, foods: 0 };
    for (const prefs of [{ voice: true, onlineFoods: true }, { voice: false, onlineFoods: false }])
      for (const r of evaluateResources(bad, prefs)) if (r.status !== 'ativo') expect(Boolean(r.why && r.how), r.id).toBe(true);
  });

  it('avisa só o que mudou', () => {
    const rs = evaluateResources(good, { voice: true, onlineFoods: false });
    expect(changes(rs, {}).map((r) => r.id)).toEqual(['online']);
    const seen = Object.fromEntries(rs.map((r) => [r.id, r.status]));
    expect(changes(rs, seen)).toEqual([]);
    const later = evaluateResources({ ...good, freeMB: 100 }, { voice: true, onlineFoods: false });
    expect(changes(later, seen).map((r) => r.id)).toEqual(['voz', 'fotos']);
  });
});
