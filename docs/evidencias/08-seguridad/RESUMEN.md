# Evidencia de seguridad (T-232d)

Mismo entorno y formato de logs que `../07-pruebas/RESUMEN.md` (comando en la primera línea, salida completa, pie con `exit` y duración). Referencia: RNF02 (OWASP ASVS nivel 1), RN-09, RN-10, RN-11, RN-14, RNF10. Ningún secreto en los logs: se buscó `eyJ`, `sk-`, `key=`, `password=`, `service_role`, cadenas hex largas y `Bearer`, y además cada valor de `backend/.env` y las claves del Supabase local; solo hubo coincidencias de nombres de prueba y datos sintéticos (p. ej. `Bearer basura.sin.firma`, `aaaa…`), nada que enmascarar.

## 1. Pruebas de seguridad en general

| Suite | Comando | Resultado | Duración | Log |
|---|---|---|---|---|
| Backend, todo lo que lleva en el nombre seguridad, ataque, aislamiento, IDOR, hostil, inseguro, 403/401, ajeno, escape, redacción, CSRF, origen, 413, límite | `cd backend && uv run pytest -q -m "not llm_eval" -k "<palabras>"` | 1216 passed, 9322 deselected | 119 s | `logs/01-pytest-seguridad-por-nombre.txt` |
| Frontend, pruebas `*security*` de fuentes, BFF, sesión y privacidad del asistente | `cd frontend && npx vitest run <20 archivos>` | 20 archivos, 1089 passed | 8,7 s | `logs/02-vitest-seguridad-fuentes.txt` |
| E2E de seguridad | `npx playwright test e2e/purchase-security.spec.ts e2e/t194-privacidad-asistente.spec.ts e2e/t126-session.spec.ts` | 112 passed | 42 s | `logs/03-e2e-seguridad.txt` |
| Dependencias npm (producción) | `cd frontend && npm audit --omit=dev` | **2 moderadas** (astro ≤7.4.6, @astrojs/node ≤11.1.11) | 4,8 s | `logs/04-npm-audit-omit-dev.txt` |
| Dependencias npm (raíz) | `npm audit --omit=dev` | 0 vulnerabilidades | 3,3 s | `logs/05-npm-audit-raiz.txt` |
| Dependencias Python | `cd backend && uv audit` (comando experimental de uv; `pip-audit` no está instalado y no se instaló) | **2 conocidas**: dnspython 2.9.0 (GHSA-vvf4-9x63-8xvv, corregida en 2.9.2) y opentelemetry-api 1.45.1 (GHSA-mf5v-w3w3-f6cg, corregida en 1.45.2) | 3,6 s | `logs/06-uv-audit.txt` |

Las vulnerabilidades de dependencias **no son nuevas ni las introduce T-232**; actualizarlas es un cambio de dependencias y exige aprobación del líder técnico.

## 2. Pruebas específicas

| Qué demuestra | Archivos | Resultado | Log |
|---|---|---|---|
| **Autorización**: sin token o inválido 401, cliente en rutas de admin 403, claims de rol falsificados, un cliente no ve pedidos ajenos (IDOR, RN-10), la identidad sale del token validado (JWKS), usuario borrado de Auth | `orders/test_my_orders_http, test_security_audit_http`; `reports/test_http_auth`; `audit/test_read_http`; `inventory/test_admin_http`; `identity/test_http, test_unknown_user_http, test_birth_date_isolation`; `shared/test_auth_jwks` | 566 passed | `logs/10-autorizacion-401-403-idor.txt` |
| **Precio y stock siempre desde la BD** (RN-09, RN-14): el cuerpo del carrito o del checkout no trae importes; contrato sin precios; stock en servidor | `cart/test_checkout_db, test_prepare_checkout`; `orders/test_create_order_contract, test_create_order_stock`; `payments/test_pay_order_http_security`; `catalog/test_pricing_db` | 246 passed | `logs/11-precio-y-stock-desde-la-bd.txt` |
| **Inyección y XSS**: texto con caracteres bidi e invisibles rechazado en cada módulo, `LIKE` escapado (incluida la barra) | `*/test_text_unsafe_http` (catalog, identity, inventory, orders, promotions); `identity/test_customers_like_escape_char` | 421 passed | `logs/12-inyeccion-xss-like.txt` |
| **Origen del BFF (CSRF), sesión y XSS en el frontend** | `lib/bff-proxy, session-middleware, t188-assistant-route, t221-source-security`; `pages/t082-checkout-security` | 623 passed (Vitest) | `logs/13-vitest-xss-origen-bff.txt` |
| **Cabeceras y límites**: `Cache-Control: no-store`, `nosniff`, 413 `payload_too_large` (JSON 256 KiB, multipart 6 MiB), límites del OpenAPI = validación | `shared/test_hardening_*, test_openapi_limits`; `orders/test_admin_input_limits, test_openapi_limits_match_validation` | 193 passed | `logs/14-cabeceras-limites-413.txt` |
| **CSRF por `Origin` (E2E)**: `Origin` ajeno o ausente → 4xx | `e2e/t221-password-recovery`, `e2e/purchase-security` (`-g Origin`) | 4 passed (1280 y 375) | `logs/15-e2e-csrf-origin.txt` |
| **Pagos**: sin eco de datos de tarjeta, sin doble cobro, límite de intentos, ataques de la auditoría T-096 | `payments/test_t096_pay_order_safeguard, test_t096_journey_and_attacks, test_pay_order_http_security, test_pay_order_http_idempotency` | 181 passed | `logs/16-pagos-limites-de-intentos.txt` |
| **Barandillas del asistente** (RN-14): herramientas cerradas, `user_id` en argumentos nunca se ejecuta, inyección y evasión, sin importes que no vengan de una herramienta, presupuesto inferido en céntimos (T-233) | `assistant/test_answer_security, test_security_evasion, test_scope_guards, test_t193_audit_findings, test_security_adversarial_db, test_security_robustness_db, test_domain_tools, test_tools_validation, test_t233_budget_units` | 507 passed | `logs/17-asistente-barandillas.txt` |
| **Sin secretos en logs** (RNF09, redacción): `request_id` saneado, sin SQL ni parámetros, errores sin traza, logs del asistente sin contenido | `shared/test_logs, test_errors, test_db_unavailable`; `assistant/test_persistence_cascade_logs` | 150 passed | `logs/18-sin-secretos-en-logs.txt` |
| **Privacidad de la ficha del cliente (D-072, RNF10)** y **auditoría de solo inserción** (el rol de la app no puede `UPDATE`/`DELETE`/`TRUNCATE` el registro) | `identity/test_customers_http, test_customers_application, test_birth_date_http`; `audit/test_persistence, test_http, test_read_migration_0017`; `test_app_role` | 236 passed | `logs/19-privacidad-ficha-y-auditoria-solo-insercion.txt` |
| Ficha del cliente en el frontend (sin fecha de nacimiento) y E2E de Clientes y Auditoría | `t226-api-contract, t226e-cliente-detalle-page, t226-customer-components`; `e2e/t226-clientes-auditoria` | 146 Vitest · 49 E2E passed | `logs/19b-…`, `logs/19c-…` |

## 3. Mutaciones

Una mutación es un cambio deliberado del código que una buena prueba debe detectar. Se hicieron sobre **copias fuera del repo** (el código del repo no se tocó).

| Mutación | Resultado | Log |
|---|---|---|
| **T-233**: código de producción previo al arreglo (`git archive HEAD src`) frente a las pruebas nuevas | detectada: 13 failed (50000 se guardaba como S/ 500) | `logs/20-t233-mutacion-codigo-previo.txt` |
| **T-225f**: el escape de `LIKE` deja de escapar la barra `/` | detectada: 3 failed, 133 passed | `logs/22-mutacion-like-escape-t225f.txt` |
| **T-141**: el contador «pendientes» del panel consulta `PAID` en lugar de `PENDING_PAYMENT` | detectada: 4 failed, 42 passed | `logs/23-mutacion-panel-t141.txt` |
| T-225f (31 mutaciones), T-228 y T-141 (4): no se repitieron todas; los datos salen de `docs/agents/tasks.md` (filas T-225f, T-228 y T-141) | todas detectadas en su momento | `logs/21-mutaciones-registradas.txt` |

## 4. Hallazgos y lo que no se ejecutó

- **IMPORTANTE (dependencias, no bloquea T-232):** `astro` ≤ 7.4.6 / `@astrojs/node` ≤ 11.1.11 (XSS por inyección de atributo en etiquetas dinámicas; lectura de archivos en el endpoint de imágenes con sistemas de archivos sensibles a mayúsculas), `dnspython` 2.9.0 y `opentelemetry-api` 1.45.1. Requieren aprobación para subir versiones.
- No se ejecutó `pytest -m llm_eval` (modelo real, requiere clave y gasta dinero): la prueba de inyección sobre el modelo real (CA-33) queda sin repetir en esta ronda; la resistencia a inyección sí está cubierta con un modelo simulado obediente (`test_answer_security`, `test_security_evasion`).
- No se hizo prueba de penetración dinámica (ZAP u otro) ni análisis estático de seguridad (bandit/semgrep): no están instalados y no se instalaron.
- `pip-audit` no instalado; se usó `uv audit` (experimental, consulta la base OSV por red).
