# Evidencia de pruebas de software (T-232d)

Base: `main` 99bf8a4 + índice de la rama `wip/t232` (arreglo de accesibilidad de `/ingresar` y T-233, unidad del presupuesto inferido del asistente). Cada log guarda en la primera línea el comando (`$ …`), debajo la salida completa y al final `# exit=… duración=…`. Rutas relativas al repo, sin colores. Entorno: Supabase local de desarrollo; las variables de `backend/.env` del repo principal se cargaron **en memoria** (no se copió ningún `.env`).

## 1. Suites generales

| Suite | Comando | Resultado | Duración | Log |
|---|---|---|---|---|
| Formato | `cd backend && uv run ruff format --check .` | 478 files already formatted | 2,7 s | `logs/01-ruff-format.txt` |
| Lint | `cd backend && uv run ruff check .` | All checks passed! | 2,3 s | `logs/02-ruff-check.txt` |
| pytest unitario | `cd backend && uv run pytest -q` | 6087 passed, 4451 deselected | 261 s | `logs/03-pytest-unitario.txt` |
| pytest integración (BD) | `cd backend && uv run pytest -m integration -q` | 4385 passed, 6153 deselected | 547 s | `logs/04-pytest-integracion.txt` |
| Tipos Astro | `cd frontend && npm run check` | 0 errors, 0 warnings, 18 hints | 28 s | `logs/05-npm-check.txt` |
| Build | `cd frontend && npm run build` | Complete! | 7,7 s | `logs/06-npm-build.txt` |
| Vitest (un renglón por archivo) | `cd frontend && npx vitest run --reporter=default --reporter.summary=false` | 275 archivos, 14400 pruebas pasan | 72 s | `logs/07-vitest.txt` |
| Playwright E2E, **suite completa** (1280 y 375 px) | `cd frontend && E2E_PORT=4322 npx playwright test` | 3814 pruebas: 2659 pasan, 1120 omitidas (por proyecto), 29 sin correr, **6 fallan** (ver §3) | 15,6 min | `logs/08-e2e-playwright-completa.txt` |
| Reejecución de esos fallos | `npx playwright test e2e/assistant-degraded.spec.ts e2e/assistant-flow.spec.ts e2e/t216-admin-promotion-form.spec.ts e2e/t143-store-regression.spec.ts` | 107 pasan, 92 omitidas, **1 falla** (t143 «catálogo», móvil; ver §3) | 87 s | `logs/09-e2e-reejecucion-fallos.txt` |
| E2E accesibilidad (axe, WCAG 2.2 AA) y rendimiento, build de producción | `cd frontend && npx playwright test -c e2e/t208.config.ts` | 71 pasan (a11y de todo el mapa del sitio a 1280 y 360; LCP/CLS/INP; latencia de API) | 6,8 min | `logs/10-e2e-t208-a11y-rendimiento.txt` |

Notas del entorno:
- `pytest` unitario se ejecutó sin `LOG_LEVEL`, `STORAGE_PUBLIC_URL` ni `SUPABASE_URL` en el proceso: cuatro pruebas de configuración exigen que no estén definidas y fallan si el `.env` se carga entero como variables de entorno (con el archivo `.env` dentro de `backend/`, que aquí no se copió, no ocurre). La integración sí corrió con el entorno completo.
- Los E2E que leen el registro de acceso del backend (`assistant-*`) exigen nivel `INFO`.

## 2. Pruebas específicas (nombres visibles con `-v` o `--reporter=verbose`)

| Qué cubre | Archivos | Resultado | Log |
|---|---|---|---|
| **Stock y reservas** (RN-06 stock nunca negativo, reserva atómica, RN-16 bajo pedido sin reserva; RF06) | `tests/inventory/test_domain, test_reservations, test_application, test_concurrency` | 116 passed | `logs/11-inventario-stock-reservas.txt` |
| **Pedidos**: creación con snapshot (RN-04, RN-05), transiciones (RN-07, RN-08), cancelación, confirmación de pago, recorrido (RF04, RF12) | `tests/orders/test_domain_transitions, test_create_order, test_create_order_stock, test_cancel_order_usecases, test_confirm_payment_usecases, test_journey` | 385 passed | `logs/12-pedidos-creacion-transiciones.txt` |
| **Pago simulado e idempotencia** (RF05, D-043, RN-11): pasarela simulada, `Idempotency-Key`, carreras y doble cobro | `tests/payments/test_simulated_gateway, test_pay_order_usecases, test_pay_order_http_idempotency, test_pay_order_idempotency_uuid, test_pay_order_concurrency, test_t096_races` | 211 passed | `logs/13-pagos-simulado-idempotencia.txt` |
| **Precios y promociones vigentes** (RF09, RN-09, RN-15 céntimos) | `tests/promotions/test_effective_price, test_domain`; `tests/catalog/test_pricing_db`; `tests/cart/test_prepare_checkout, test_checkout_db` | 179 passed | `logs/14-precios-promociones-vigentes.txt` |
| **Reportes** (RF07: ventas por período, top productos, pedidos por estado; coherencia cruzada) | `tests/reports/test_domain, test_application, test_http_db, test_cross_consistency, test_persistence_sales` | 217 passed | `logs/15-reportes.txt` |
| **Resumen del panel T-141** (D-049, D-073: una sola llamada, mismas cifras que los listados) | backend `tests/reports/test_dashboard_*`; frontend `t141-api-contract`, `t141-get-dashboard`, `t145-dashboard` | 64 passed · 121 Vitest | `logs/16-…-backend.txt`, `logs/17-…-frontend.txt` |
| **E2E de flujos críticos del panel y reportes** | `e2e/t141-admin-dashboard, t167-reports, t169-reports` | 62 passed | `logs/18-e2e-flujos-criticos-panel-reportes.txt` |
| **T-233, unidad del presupuesto inferido** (soles enteros ×100; tope tras multiplicar; no entero se descarta; `PUT` sigue en céntimos) | `tests/assistant/test_t233_budget_units.py`, `test_t233_budget_units_db.py`, `test_domain_tastes`, `test_http_tastes_db` | 184 passed | `logs/19-asistente-t233-unidad-presupuesto.txt` |
| **Accesibilidad de `/ingresar`** (enlace «¿Olvidaste tu contraseña?» sin `inline`, objetivo mínimo 24 px, WCAG 2.5.8) | `e2e/t208-a11y -g ingreso` · `t127-login`, `t221-password-recovery` (1280 y 375) | 1 passed (a 1280 y 360) · 80 passed | `logs/20-a11y-ingreso-fix.txt`, `logs/21-a11y-login-recovery.txt` |

Los flujos críticos E2E (catálogo, carrito, checkout, pago, cuenta, admin de productos, inventario, pedidos, reportes, clientes, auditoría, accesibilidad t208 y rendimiento) están dentro de la suite completa (`08`) y de `10`.

## 3. Fallos de la pasada completa y su resolución

| Prueba | Causa | Resolución |
|---|---|---|
| `assistant-degraded:211` y `assistant-flow:237` | El ayudante `e2e/helpers/assistant.ts` leía el registro de acceso de uvicorn, que T-224 silenció: la aplicación registra cada solicitud ella misma. Los contadores salían vacíos. Fallo **preexistente** de la prueba, no del producto. | Corregida la expresión regular del ayudante (acepta ambos formatos). Las dos pasan (`09`). |
| `t143-store-regression` «ingreso» (1280 y móvil) | La línea base `before-t143/ingreso-*.json` era anterior al enlace de recuperación de contraseña (T-221): ya fallaba contra `main` (25 → 27 elementos en el formulario). | Recapturadas las dos líneas base (`T143_CAPTURE=1`); solo cambia la región `form` (diff revisado). Pasan (`09`). |
| `t216-admin-promotion-form:514` | Inestable bajo carga de 8 workers (el contador de desactivaciones llegó tarde). | Pasa aislada y en la reejecución (`09`). |
| `t143-store-regression` «catálogo» (solo móvil) | Diferencia de 0,016 px en `margin-left` de un `svg` del resumen del filtro (188,047 → 188,031 px); pasa contra el servidor de `main` (:4321) y falla contra el del worktree. No toca la pantalla de ingreso ni ningún archivo del cambio. | **Sin resolver**: abierto como MENOR (sospecha de métrica de fuente por servidor). |

## 4. No se ejecutó

- `alembic downgrade base && upgrade head` y `alembic check`: no hay migraciones nuevas en el índice (la suite `tests/test_migrations.py` sí corrió dentro de la integración).
- `pytest -m llm_eval` (modelo real de OpenRouter, T-192): exige clave y gasta dinero; fuera de alcance.
- Mutaciones de T-225f, T-228 y T-141: ver `../08-seguridad/RESUMEN.md`.
