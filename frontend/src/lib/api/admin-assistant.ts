// Guía de cuidado del asistente (E-A10, D-058). Solo lectura; 401/403/503 llegan como ApiError y una
// forma inesperada, como ApiError 'invalid_response'.
import { ApiError, type Transport } from './http';

export type CareGuideProblem = 'empty' | 'invalid';
export type CareGuideSection = { key: string; title: string; body: string };
export type CareGuide = {
  available: boolean;
  version: string | null;
  reviewed_by: string | null;
  reviewed_on: string | null; // 'YYYY-MM-DD'
  sections: CareGuideSection[];
  problem: CareGuideProblem | null;
};

const bad = () => new ApiError(0, 'invalid_response', 'Respuesta no válida del servidor.');
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStrOrNull = (v: unknown): boolean => v === null || typeof v === 'string';
// Ejemplo: "2026-11-28" · https://regex101.com/?regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%24
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const isSection = (s: unknown): boolean =>
  isObj(s) && typeof s.key === 'string' && typeof s.title === 'string' && typeof s.body === 'string';

/** GET /admin/assistant/care-guide (solo administradores). */
export async function getCareGuide(t: Transport): Promise<CareGuide> {
  const r = await t<unknown>({ method: 'GET', path: '/admin/assistant/care-guide' });
  const ok =
    isObj(r) &&
    typeof r.available === 'boolean' &&
    isStrOrNull(r.version) &&
    isStrOrNull(r.reviewed_by) &&
    (r.reviewed_on === null || (typeof r.reviewed_on === 'string' && DATE_ONLY.test(r.reviewed_on))) &&
    Array.isArray(r.sections) &&
    r.sections.every(isSection) &&
    (r.problem === null || r.problem === 'empty' || r.problem === 'invalid');
  // Coherencia: vigente ⇔ sin problema.
  if (!ok || (r.available === true) !== (r.problem === null)) throw bad();
  return r as CareGuide;
}
