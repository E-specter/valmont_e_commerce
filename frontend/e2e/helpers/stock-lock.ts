// T-207 · exclusión mutua entre las suites que consumen o cambian el stock REAL de la semilla (pedidos de t082, t083, t086, t098, t146, t189 y el checkout
// del asistente) o la configuración global de inventario (el umbral de «stock baja» de t212).
// Por qué: el stock de la semilla es pequeño (de 1 a 8 unidades por reloj, con `DEMO-*` y `VMT-*` juntos) y varias suites asertan deltas exactos
// de `on_hand` y de `reserved`. Dos de ellas sobre el mismo reloj, o el umbral de t212 en 50, dan fallos que solo salen cuando corren a la vez.
// Cómo: un directorio de bloqueo en la carpeta temporal del sistema (`mkdir` es atómico). Una suite lo toma en `beforeAll` y lo suelta al final de su
// `afterAll`; las demás suites y todo el resto de archivos siguen en paralelo. Si el dueño murió (pid ya inexistente) o el bloqueo es muy viejo, se rompe.
// T-207 (2.ª vuelta): también lo toman las suites que listan o crean PROMOCIONES (t214, t216, t208-a11y: se pisaban las «programadas» `QA-*`) y t143 (huella del
// catálogo: el estado de disponibilidad de DEMO-007 cambia mientras t082 y otras compran).
// Uso (el orden importa: los `afterAll` se ejecutan en el orden en que se declaran):
//   holdStock.before(test, HOOK_TIMEOUT);   // ANTES de `test.beforeAll` de la suite
//   …                                       // `test.beforeAll` y `test.afterAll` de la suite
//   holdStock.after(test);                  // DESPUÉS de `test.afterAll` de la suite
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { test as baseTest } from '@playwright/test';

const LOCK_DIR = join(tmpdir(), 'valmont-e2e-stock.lock');
const OWNER_FILE = join(LOCK_DIR, 'owner');
const POLL_MS = 1_000;
const MINUTE_MS = 60_000;
const MAX_WAIT_MINUTES = 40; // el peor caso: las ocho suites una detrás de otra
const STALE_MINUTES = 45;
const MAX_WAIT_MS = MAX_WAIT_MINUTES * MINUTE_MS;
const STALE_MS = STALE_MINUTES * MINUTE_MS;
const DESKTOP = 'desktop';

let held = false;

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** El bloqueo existe pero su dueño ya no (proceso muerto) o lleva demasiado tiempo: se puede romper. */
function stale(): boolean {
  try {
    const owner = Number.parseInt(readFileSync(OWNER_FILE, 'utf8'), 10);
    if (Number.isFinite(owner)) return !alive(owner);
    return Date.now() - statSync(LOCK_DIR).mtimeMs > STALE_MS;
  } catch {
    // sin archivo de dueño (recién creado o a medias): solo es viejo si pasó mucho tiempo
    return Date.now() - (statSync(LOCK_DIR, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()) > STALE_MS;
  }
}

async function acquire(deadline: number): Promise<void> {
  try {
    mkdirSync(LOCK_DIR);
    writeFileSync(OWNER_FILE, String(process.pid));
    held = true;
  } catch {
    if (stale()) {
      rmSync(LOCK_DIR, { recursive: true, force: true });
      return acquire(deadline);
    }
    if (Date.now() > deadline) throw new Error('No se pudo tomar el bloqueo de stock: otra suite lo retiene demasiado tiempo.');
    await new Promise((r) => setTimeout(r, POLL_MS));
    return acquire(deadline);
  }
}

function release(): void {
  if (!held) return;
  held = false;
  rmSync(LOCK_DIR, { recursive: true, force: true });
}

export const holdStock = {
  /** Toma el bloqueo antes del `beforeAll` de la suite y amplía el tiempo del gancho para esperar su turno. */
  before(test: Pick<typeof baseTest, 'beforeAll'>, hookTimeout: number, desktopOnly = true): void {
    test.beforeAll(async ({}, info) => {
      if (desktopOnly && info.project.name !== DESKTOP) return;
      info.setTimeout(hookTimeout + MAX_WAIT_MS);
      await acquire(Date.now() + MAX_WAIT_MS);
    });
  },
  /** Suelta el bloqueo cuando la suite ya terminó su limpieza. */
  after(test: Pick<typeof baseTest, 'afterAll'>): void {
    test.afterAll(() => release());
  },
};
