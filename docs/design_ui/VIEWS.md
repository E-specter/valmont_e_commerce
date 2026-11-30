# Valmont — Inventario de vistas y matriz de reutilización

> **Estado: PROPUESTO (T-111, D-031).** Fuente: archivo de Figma `xRC4mg5JmdqlZ6mbv97kGO`, páginas `landing`, `auth`, `products`, `orders`, `wishlist` y `pay`, extraídas el 2026-11-26 en la misma pasada que [BRIEF.md](BRIEF.md) (tokens, tipografía y estados de componente viven allí). **No se vuelve a consultar lo que consta aquí** (cuota de Figma). Contratos: SPEC §7 de catalog, cart, wishlist, orders e identity (solo lectura).
> **Convenciones:** `[nodo]` = id de Figma. `●` = dibujado en Figma · `○` = lo exige el contrato o un RF aunque Figma no lo dibuje (lo diseña frontend-dev con BRIEF.md). `H-nn` = hueco entre diseño y contrato (§9). `P-n` = pregunta de negocio o de marca (§10). Rutas, nombres de componente y renderizado son **PROPUESTA** hasta aprobación del Leader. Identificadores en inglés, interfaz en español.

## 1. Alcance y páginas de Figma

| Página de Figma | Nodo | Estado | Vistas |
|---|---|---|---|
| `landing` | `189:303` | capturada | Portada `/home` [1:1283] y "Nosotros" `/about` [1:1284] (desktop, tablet y mobile) |
| `auth` | `189:304` | capturada | Ingreso [32:576] y Registro [34:595] (solo desktop 1440) |
| `products` | `189:306` | capturada | Catálogo [51:323], ficha [55:358], widget de chat [104:348] (solo desktop 1280) |
| `orders` | `189:307` | capturada | Mis pedidos [54:335], detalle de pedido [54:463] (solo desktop 1280) |
| `wishlist` | `189:310` | capturada | Lista de deseos [40:686] (solo desktop 1280) |
| `pay` | `189:305` | capturada | Carrito [43:285], checkout [43:374], confirmación [43:503] (solo desktop 1280) |
| `admin` | `189:309` | **descartada** (D-031/T-111, D-046) | Otro diseño y estructura pobre; no se copia ni se modifica. El backoffice se diseña en la página nueva **`backoffice`** (`193:13`, T-140) desde [BRIEF.md](BRIEF.md) §1, §7 y §14: frames en §12. **Pendiente de aprobación del usuario en Figma.** |
| `others` | `189:311` | **no capturada** | Contacto básico. Nota: la información de contacto ya sale en `/about` (teléfono, correo, redes) y en el pie; no hace falta una vista propia en el MVP. Las rutas "Boutiques/Tiendas" de la navegación no tienen frame (P-1). |
| `guide_design_brand` | `189:308` | base del brief | Ver BRIEF.md |
| `Page 1` | `0:1` | vacía | — |

Solo `landing` trae las tres anchuras (1280 / 800 / 375). El resto está diseñado para desktop; **tablet y mobile se derivan del brief** (BRIEF §6: apilar splits, grid 2 → 1, CTA a ancho completo, línea de tiempo vertical).

## 2. Rutas, renderizado y layouts (PROPUESTA)

Reglas de `docs/modules.md` §5 y D-024 (`output: 'static'` + adaptador Node ya configurado en `frontend/astro.config.mjs`): estático por defecto; `prerender = false` donde hay datos que cambian o son del usuario.

| Vista | Ruta | Render | Layout | RF |
|---|---|---|---|---|
| Portada | `/` | estático | `StoreLayout` | RF02.01 (acceso al catálogo) |
| Nosotros | `/nosotros` | estático | `StoreLayout` | — (contenido institucional) |
| Ingreso | `/ingresar` | estático + isla `AuthForm` | `AuthLayout` | RF01.02 |
| Registro | `/registro` | estático + isla `AuthForm` | `AuthLayout` | RF01.01 |
| Catálogo | `/relojes` (`?category&movement&…&page`) | SSR | `StoreLayout` | RF02.01–04, RF02.08, RF09.02 |
| Ficha | `/relojes/[slug]` | SSR | `StoreLayout` | RF02.05–08, RF03.01, RF09.02, RF10.01 |
| Carrito | `/carrito` | SSR (por usuario) | `StoreLayout` | RF03.01–07, RF09.02 |
| Checkout | `/checkout` | SSR + formulario `POST` (entrega y tarjeta en una pantalla, D-043 P-5; sin isla `CheckoutForm`, D-CP1) | `StoreLayout` (cabecera sin ruido, P-1) | RF04.01, 04.03, 04.05, 04.07, RF05.01–04, RNF01 |
| Pagar un pedido pendiente (**sin frame**, H-27) | `/checkout/pago/[order_id]` | SSR + formulario `POST` | `StoreLayout` | RF05.01–04 |
| Confirmación | `/checkout/confirmacion/[order_id]` | SSR | `StoreLayout` | RF04.01, RF05.02, RF12.01 |
| Mis pedidos | `/cuenta/pedidos` | SSR | `StoreLayout` | RF11.01, RF12.01 |
| Detalle de pedido | `/cuenta/pedidos/[order_id]` | SSR | `StoreLayout` | RF12.01–02, RF04.04, RF04.06 |
| Lista de deseos | `/cuenta/lista-de-deseos` | SSR | `StoreLayout` | RF10.01–04 |

- `BaseLayout`: `lang="es"`, metadatos, fuentes, `tokens.css`. `StoreLayout` = `SiteHeader` + `<main>` + `SiteFooter` + `ChatWidget`. `AuthLayout` = `SiteHeader compact` + split + damero + `SiteFooter`.
- Todas las vistas por usuario exigen sesión **validada en el servidor de Astro** antes de renderizar (H-01). La autorización real sigue en el backend (RF13.02); redirigir a `/ingresar` es solo experiencia.
- Dinero: se pinta lo que devuelve el servidor (`Money`), nunca se calcula (RN-09). Fechas UTC → `Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima' })`.
- **Estados de toda vista con datos** (DESIGN §7, `modules.md` §5.3): cargando (`Skeleton`) · error con reintento (`Notice` + botón) · vacío (`EmptyState`) · éxito · operación pendiente. **Figma no dibuja ninguno** (BRIEF §12): lo diseña frontend-dev con los tokens; cada ficha de §3 indica los que aplican.

## 3. Elementos transversales

| Elemento | Nodos | Contenido | Notas |
|---|---|---|---|
| `SiteHeader` | `1:116` (desktop), `1:709` (tablet), `1:780` (mobile); en cada frame hay una copia: `51:671`, `56:306`, `54:602`, `42:258`, `43:578`, `32:577` (variante compacta de auth: wordmark + Nosotros/Boutiques/Contacto, sin damero) | wordmark + símbolo + descriptor + 3 enlaces + damero `Decorative border` | Sin carrito, cuenta, búsqueda ni lista de deseos (P-1). Enlaces distintos por frame: unificar. En mobile el frame mide 232 de alto (`1:781`); menú móvil no dibujado. |
| `SiteFooter` | `1:235` (instancia en todos los frames) | enlaces (Tiendas/Boutiques, Nuestra historia), teléfono `+51 (1) 625-4500`, `contacto@valmont.pe`, wordmark gigante, "VALMONT© 2026 TODOS LOS DERECHOS RESERVADOS", damero | Es una instancia de componente: un solo `SiteFooter`. En `/about` el teléfono es otro (`+51 987 654 321` [1:426]): contenido a unificar en configuración (H-22). |
| `ChatWidget` | **Diseño unificado de T-187** (2026-11-28, **PENDIENTE de aprobación escrita del usuario**): página `assistant` `221:13` del archivo `xRC4mg5JmdqlZ6mbv97kGO`; URL de un nodo: `https://www.figma.com/design/xRC4mg5JmdqlZ6mbv97kGO/VALMONT?node-id=<id con guion>`. Lanzador `228:1815` · ventana de escritorio 384 × 700 (`d`) / hoja móvil 360 × 740 (`m`): 01 sin sesión `224:37`/`224:68` · 02 comprobando `224:99`/`224:140` · 03 aviso v1 `224:181`/`224:230` · 04 vacío `224:279`/`224:401` · 05 vacío en ficha `225:258`/`225:401` · 06 «Ayúdame a elegir» `225:544`/`225:638` · 07 «Retomaste tu último chat» `225:732`/`225:793` · 08 conversación `225:854`/`225:903` · 09 esperando `225:952`/`225:994` · 10 respuesta con tarjetas y gustos `225:1036`/`225:1148` · 11 comparación (3) `225:1260`/`225:1381` · 12 comparación con deseado no disponible `225:1502`/`225:1601` · 13 más de 3 `225:1700`/`225:1749` · 14 fuera de rol `226:1144`/`226:1193` · 15 cuidado pendiente `226:1242`/`226:1289` · 16 degradado con tarjetas `226:1336`/`226:1437` · 17 degradado con pedidos `226:1538`/`226:1622` · 18 error de red `226:1706`/`226:1796` · 19 límite 429 `226:1886`/`226:1964` · «Mis gustos»: 20 vacío `226:2042`/`226:2066` · 21 con datos `226:2090`/`226:2150` · 22 editar `226:2210`/`226:2246` · 23 confirmar borrado `226:2282`/`226:2356` · 24 exportar `226:2430`/`226:2502`. Fuera de la ventana: bloque «Asistente VALMONT» de Mi cuenta `228:1884` (d) / `228:1913` (m) · botón de la ficha `228:1942` · checkout 360 px `228:1969` · notas WCAG `229:1895`. Antecedente descartado (siete diseños): `104:515`, `104:521`, `104:296`, `104:636`, `104:613`, `104:348`, `104:574`, `104:382`, `104:384`, `104:307`, `104:309`. | Lanzador (píldora «Chat con IA» en escritorio, redondo de 56 px en móvil, 48 px en checkout) + ventana: cabecera (avatar, «Asistente VALMONT», rótulo «Asistente con IA», borrar conversación, cerrar), cuerpo con desplazamiento, pie (campo de 48 px y enviar). **Reutiliza** `Button` (primary/secondary/danger/ghost), `Chip` (respuestas rápidas y acciones de gusto), `Badge` (etiquetas «Coincide» y estado de gusto), `Notice` (neutral/info/warning/danger/success), `EmptyState`, `Skeleton`, `ProductCard` compacta (miniatura 64, `Price`, `Availability`, `reason`, `matches`), `IconButton`, `TextLink`, `Icon`, `ConfirmDialog` (borrar todos). **Internos de `assistant/`:** `ChatWindow`, `MessageBubble` (bot, cliente y rechazo neutro), `QuickAction`, `Launcher`, `TasteRow`. | **Se unifica en uno** (cierra H-20). Todas las páginas de `StoreLayout` lo llevan, también checkout, confirmación y detalle de pedido (D-055.7); **no** `AuthLayout` ni `/admin` (Ingreso y Registro dejan de tenerlo). En checkout (SSR) el lanzador compacto va a `right 16 px` y `bottom = barra de pago + 16 px`: nunca tapa «Pagar». La cabecera dice «Asistente con IA» y no «Disponible 24/7» (con proveedor apagado o degradado sería falso). Las filas de la comparación solo usan `cards` del contrato §7.3; el deseado no disponible y los pedidos del degradado necesitan un campo aditivo (ver STATUS T-187). Texto del aviso: marcador hasta T-194. |

## 4. Fichas de vista

Cada ficha lista: **nodo(s)** · **layout/secciones** · **componentes** (en `ui/` los genéricos; ver §5 y matriz §6) · **datos** · **estados** · **huecos**. Solo se citan los ids de los frames clave; el resto del árbol está en Figma.

### 4.1 Portada `/` — `[1:1283]` (Desktop `1:115`, Tablet `1:658`, Mobile `1:779`)
- **Secciones** (en orden, `Main` `1:186`): `CTA section` `1:187` (foto + bloque menta "Donde la tradición relojera se encuentra con la innovación mecánica." + "Explorar") → `About section` `1:193` (manifiesto "VALMONT es una boutique de alta relojería en el Perú…" + "Conoce nuestra historia") → `Featured product` `1:197` (producto protagonista oscuro, "NEW" + "Tourbillon Clásico") → `Product grid` `1:203` (3 mosaicos: Clásico Moderno, Tourbillon Innovador, Perpetuo Elegante + "Explorar colección") → "Flavors section" `1:226` (nombre de plantilla; son 4 enlaces tipográficos gigantes: Classique, Perpetual, Tourbillon, Tiendas) → "Stocklist section" `1:231` (invitación a las boutiques + foto) → pie.
- **Layout:** desktop 1280, splits 50/50 y grid de 3; tablet 800 y mobile 375 apilados (ya dibujados). Alto desktop 5644.
- **Componentes:** `SiteHeader`, `SiteFooter`, `ChatWidget`, `Button`, `TextLink`, `HeroCta`, `ManifestoBlock`, `CollectionTile`, `CollectionLinks`, `StoreBanner`, `Checkerboard`.
- **Datos:** contenido editorial **estático** (sin endpoint). Los 3 mosaicos y los 4 enlaces enlazan a `/relojes?category=<slug>` usando los slugs de `GET /api/v1/catalog/categories`; las categorías del catálogo son las que tenga la base (la portada habla de "colecciones" Classique/Perpetual/Tourbillon: H-06). Producto protagonista: texto fijo con enlace a su ficha.
- **Estados:** éxito únicamente (estático). Sin carga ni error. Imagen no disponible: color de superficie del token.
- **Huecos:** H-06 (colecciones y "destacado" no existen en el contrato).

### 4.2 Nosotros `/nosotros` — `[1:1284]` (Desktop `1:381`, Tablet `1:436`, Mobile `1:491`)
- **Secciones:** `Hero text` `1:383` ("Nosotros" + párrafo) → `Founder section` `1:388` (lista de **Reconocimientos** por año `1:391` + imagen) → `Contact info` `1:419` (imagen + "Contáctanos": teléfono, correo, redes `@valmontperu` + "Est. 2005").
- **Componentes:** `SiteHeader`, `SiteFooter`, `ChatWidget` (mobile `104:296`), `AwardsList`, `ContactBlock`, `DefinitionList`.
- **Datos:** estático. Los reconocimientos y el "Est. 2005" son contenido de marca provisto en el prototipo; **confirmar su veracidad** antes de publicar (P-9).
- **Estados:** éxito únicamente.

### 4.3 Ingreso `/ingresar` — `[32:576]` (1440 × 1372)
- **Layout:** `AuthLayout`: `Split_Layout` `32:584` 50/50, 760 de alto. Izquierda `32:585`: arte relojero SVG (círculo de movimiento, numerales XII/III/VI/IX, rótulo "INSTRUMENTO RELOJERO DE PRECISIÓN · CALIBRE VALMONT 2026 // 24 RUBÍES"). Derecha `32:621`: `Form_Header` (overline "PORTAL DE AUTENTICACIÓN SEGURA", h "INGRESO", subtítulo) + `Credentials_Form` `32:631` (correo, contraseña con ojo, "Recuérdame", "¿Olvidaste tu contraseña?") + `Action_Group` `32:654` ("Ingresar" + separador + "Crear cuenta Valmont +"). Damero menta `32:665`. Fondo `forest`.
- **Componentes:** `AuthSplit`, `WatchmakerArtwork`, `Field` (con icono y acción), `Checkbox`, `Button` (`mint`/`primary`), `TextLink`, `IconButton` (ojo), `Checkerboard`, `SiteHeader compact`, `SiteFooter` (sin `ChatWidget`: no va en ingreso ni registro, D-055.7).
- **Datos:** Supabase Auth (RF01.02, D-009/D-018); sin endpoint propio de login en el contrato de identity (solo `GET/PATCH /api/v1/identity/me`). **Cómo se guarda la sesión en el servidor de Astro no está definido** (H-01).
- **Estados:** reposo · enviando (botón cargando, campos deshabilitados) · error de credenciales (`Notice` + `aria-live`; mismo mensaje para correo inexistente y contraseña errónea) · error de red/`auth_unavailable` (503) con reintento · éxito (redirección al destino previo).
- **Huecos:** H-18 ("Recuérdame", "¿Olvidaste…?" RF01.04 POSTERIOR), BRIEF §12.2–3 (contraste del botón y campos sin límite).

### 4.4 Registro `/registro` — `[34:595]` (1440 × 1532)
- **Layout:** igual que ingreso con otro arte (barril del resorte, rótulo "…COMPORTAMIENTO MAINSPRING" en inglés: traducir). Formulario `34:658`: nombre completo, correo, contraseña + confirmar (2 columnas), **fecha de nacimiento ("debes tener +18 años")**, casilla "Acepto los términos y condiciones" + "Registrarse" + "Crear cuenta".
- **Componentes:** los de 4.3 + `Field` (fecha).
- **Datos:** Supabase Auth (RF01.01). `full_name` y `accept_privacy_version` van por `PATCH /api/v1/identity/me` tras el alta; **no hay campo de fecha de nacimiento** en `ProfileOut` (H-18, P-8). Privacidad: Ley 29733 (RNF10) — texto y versión de la política, `privacy_version`.
- **Estados:** como 4.3 + errores por campo (`validation_error.details[].loc`, traducidos por `type`, ver identity §7) + correo ya registrado + éxito ("revisa tu correo" si Supabase pide confirmación: INFERIDO).
- **Huecos:** H-18.

### 4.5 Catálogo `/relojes` — `[51:323]` (1280 × 2553)
- **Secciones:** cabecera → `Breadcrumb` `51:336` (Inicio > Colecciones > Todos los relojes) → `TitleSection` `51:342` ("Nuestros Relojes" + "Explora… — 24 modelos disponibles") → `Recommended Banner` `51:345` ("Destacado del mes", precio, "Descubrir") → `FilterAndSortBar` `51:357` (4 desplegables, interruptor "En stock / Por encargo", orden, vista cuadrícula/lista, fila de filtros activos con chips y "Limpiar todo") → `ProductGrid` `51:394` (3 columnas × 3, tarjetas `51:395`) → `PaginationContainer` `51:554` → pie.
- **Tarjeta** [51:395]: imagen + badge (Nuevo / Edición limitada) + botón corazón; nombre (Phudu 22); "Colección …"; ficha corta "40mm · Automático · Oro Amarillo 18K"; divisor; precio + "Ver detalles →".
- **Componentes:** `SiteHeader`, `Breadcrumb`, `PageTitle`, `FeaturedBanner`, `FilterBar` (`Select`, `Toggle`), `ActiveFilters` (`Chip`), `ProductGrid`, `ProductCard` (`Badge`, `IconButton` corazón, `Price`, `Availability` ○, `TextLink`), `Pagination`, `Notice`/`EmptyState`/`Skeleton` ○, `ChatWidget`.
- **Datos:** `GET /api/v1/catalog/products` (`ProductSummary`: `name`, `slug`, `category`, `price` (precio vigente con promoción, RF09.02), `movement`, `case_material`, `case_diameter_mm`, `water_resistance_m`, `main_image`, `availability`) con `q`, `category`, `movement`, `case_material`, `case_diameter_mm_min/max`, `water_resistance_m_min`, `price_min/max`, `available`, `sort`, `page`, `page_size`; opciones de filtro: `GET /categories` y `GET /attributes`; total = `total` ("24 modelos"). Corazón: `POST/DELETE /api/v1/wishlist/items` (RF10.01–02) → isla `WishlistToggle`.
  - Mapeo de la ficha corta: `{case_diameter_mm}mm · {movement.label} · {case_material.label}`; los nulos no se pintan (RF02.07).
  - Filtros → parámetros: Colección = `category`; Precio = `price_min/max` (céntimos); "En stock / Por encargo" = `available=true`, que **excluye solo `out_of_stock`** (incluye `on_request`, así que la etiqueta debe ser "Disponibles"); filtros por material/movimiento = `case_material`/`movement`.
- **Estados:** cargando (rejilla de `Skeleton` de 9) · error (422 de filtro → `Notice`; red → reintento) · **vacío** ("Ningún reloj coincide": acción "Limpiar filtros") · éxito · paginando. `category` desconocida devuelve `items: []` (vacío, no error).
- **Huecos:** H-02 (badges), H-03 (filtro "Complicación"), H-04, H-23 (sin búsqueda por texto), H-24 (orden), H-07/H-06 ("Destacado del mes").

### 4.6 Ficha de producto `/relojes/[slug]` — `[55:358]` (1280 × 4528)
- **Secciones:** `Breadcrumb` `55:371` → `Hero Section` `55:379` (izquierda `Images Container` `55:380`: principal 712 × 593 + 4 miniaturas; derecha `Product Info Stack` `55:387`, 460: colección, nombre, "Ref. TC-2026-A", valoración ★ `55:392`, descripción, `Price Block` `55:397` "S/ 84,500 · IGV incluido / Envío internacional asegurado", `Availability` `55:400`, selector de material `55:403`, `Action Buttons` `55:412` ("Añadir al Carrito" + corazón), "Consultar con un asesor →") → `Specs Section` `55:419` (tabla de 12 filas: Referencia, Movimiento, Reserva de marcha, Frecuencia, Rubíes, Diámetro, Grosor, Material de caja, Cristal, Resistencia al agua, Correa, Esfera) → `About the Movement` `55:458` (foto + texto + 4 cifras 72h/29/286/COSC) → `Craftsmanship Section` `55:478` (3 tarjetas) → `Related Products Section` `55:493` (3 `ProductCard`) → pie.
- **Componentes:** `Breadcrumb`, `ProductGallery`, `BuyBox` (`Price`, `Availability`, `Button`, `IconButton`, `TextLink`), `DefinitionList` (specs), `CaliberSection`, `CraftCard`, `ProductGrid` + `ProductCard` (relacionados), `QuantityStepper` ○, `Notice` ○.
- **Datos:** `GET /api/v1/catalog/products/{slug}` (`ProductDetail`: `description`, `specs[{label,value}]`, `images[]`, `related` 0–4, más lo de `ProductSummary`); 404 → página "No encontrado". "Añadir al carrito": `POST /api/v1/cart/items` (`{product_id, quantity}`; 409 `out_of_stock`/`insufficient_stock`/`quantity_limit`/`cart_full`, con `details.max_quantity`) → isla `AddToCart`. Corazón: `POST/DELETE /api/v1/wishlist/items` → `WishlistToggle`. Disponibilidad: RF02.08 (`in_stock`, `low_stock`, `out_of_stock`, `on_request` + `lead_time_days`); `on_request` → "Bajo pedido, entrega estimada en N días" (RF04.07).
  - Las filas de la tabla salen de `specs[]` (etiqueta y valor del servidor) y de los campos estructurados; Figma las pinta fijas.
- **Estados:** cargando · error · 404 · producto agotado (botón deshabilitado + aviso, sin ocultar el precio) · añadiendo · añadido (confirmación con `aria-live` y enlace al carrito) · error de stock (mensaje del 409 con el máximo) · sin sesión al añadir (redirigir a `/ingresar` conservando el destino).
- **Huecos:** H-04 (material = variantes), H-05 (valoraciones), H-07 (secciones de calibre y artesanía no están en el contrato), H-13 ("IGV incluido" y "Envío internacional asegurado" fijos), "Consultar con un asesor" → abre `ChatWidget` (RF08, H-20).

### 4.7 Carrito `/carrito` — `[43:285]` (1280 × 1589)
- **Secciones:** cabecera → `Breadcrumbs` `43:297` (Carrito > Envío > Pago > Confirmación: es el progreso) → `Cart Items Container` `43:306` ("Tu carrito · 2 modelos excepcionales seleccionados", líneas `43:311`: miniatura 140, nombre, "Colección … • Ref. …", "Retirer", selector de cantidad `-1+`, precio) + "← Seguir comprando" → `Order Summary Sidebar` `43:339` (380: Subtotal, Envío "Offerte", IGV estimado "Incluido", Total, botón "Ir al pago", "Pago 100 % seguro y protegido").
- **Componentes:** `PageTitle`, `Stepper`, `CartLine` (`QuantityStepper`, `Checkbox` ○ de selección, `Price`, `Badge`/`Notice` de estado ○, `TextLink` "Quitar"), `OrderSummary` (`Price`), `Button`, `TextLink`, isla `Cart`.
- **Datos:** `GET /api/v1/cart` → `CartOut` (`items[]` con `name`, `sku`, `slug`, `image`, `quantity`, `selected`, `status` (`ok`/`insufficient_stock`/`out_of_stock`/`unavailable`), `availability`, `max_quantity`, `unit_price`, `original_price`, `discount_amount`, `subtotal`; `item_count`, `selected_count`, `total`, `can_checkout`). Operaciones: `PATCH /cart/items/{product_id}` (`quantity`, `selected`), `DELETE /cart/items/{product_id}`. **Cada operación responde el carrito completo**: la isla lo repinta sin otra consulta. "Ir al pago" solo activo con `can_checkout` (RF03.06). Total = `total` (solo lo seleccionado, RN-05/RN-09).
- **Estados:** cargando · error · **vacío** ("Tu carrito está vacío" + enlace al catálogo) · éxito · actualizando una línea (línea con `aria-busy`) · línea con `status ≠ ok` (aviso por línea, `max_quantity` como tope, retirar/desmarcar siempre posible) · `cart_full` (20 líneas).
- **Huecos:** H-10 (Figma no dibuja la **selección por línea** RN-05, el estado por línea ni los precios con promoción), H-09 ("Colección" no viene en `CartItemOut`; se muestra el `sku`), H-13 (IGV, "Envío Offerte"), H-21 (rótulos en francés).

### 4.8 Checkout `/checkout` — `[43:374]` (1280 × 1748)
- **Secciones:** `Progress Steps Block` `43:386` (Carrito · Envío · **3 Pago** activo · Confirmación) → `Checkout Forms` `43:407` (732: "1. Dirección de entrega" con nombre, apellidos, dirección, ciudad, código postal, país, teléfono; "2. Método de pago" con número de tarjeta, vencimiento, código de seguridad) → `Checkout Summary Sidebar` `43:459` (380: "Tu pedido", líneas con miniatura, Subtotal, Envío, Total, "Confirmar pedido").
- **Componentes:** `Stepper`, `CheckoutForm` (isla; `Field`, `DeliveryFields`, `PaymentFields`), `OrderSummary`, `OrderLineMini`, `Button`, `Notice`.
- **Datos:** resumen desde `GET /api/v1/cart` (solo seleccionados). Crear pedido: `POST /api/v1/orders` con cabecera `Idempotency-Key` (UUID generado en el cliente y reutilizado al reintentar) y `CreateOrderIn.delivery`: `shipping` (`recipient_name`, `phone`, `department`, `province`, `district`, `address_line`, `reference?`) o `pickup` (`recipient_name`, `phone`). Respuesta `OrderDetailOut` (201; 200 si repite la clave). Importes: los del servidor. Errores 409: `empty_selection`, `checkout_blocked` (`details.issues[]`), `insufficient_stock`, `too_many_pending_orders` (máx. 3), `pickup_unavailable`, `idempotency_conflict`. 422 por campo en `details[].loc`.
  - Pago simulado: módulo `payments` **sin contrato** (BACKLOG, RF05): H-12.
- **Estados:** cargando resumen · error · sin selección (redirige al carrito) · validación por campo · enviando (botón cargando, doble clic imposible) · éxito → confirmación · fallo de stock/bloqueo (`Notice` con lista de artículos y enlace al carrito) · pedido pendiente expirado (RF04.06).
- **Huecos:** H-11 (campos del formulario ≠ contrato; falta el selector envío/recojo), H-12 (tarjeta), H-13 (IGV), H-21 (francés y datos de París), paso "Envío" del stepper sin pantalla propia (RNF01: Carrito → Checkout → Confirmación = 3 pantallas; el stepper se simplifica).

### 4.9 Confirmación `/checkout/confirmacion/[order_id]` — `[43:503]` (1280 × 1875)
- **Secciones:** `Success Block` `43:516` (icono ✓, "Pedido confirmado", "Número de pedido: #VM-2026-4521", agradecimiento) → `Summary Details Block` `43:523` (dirección, método de pago, entrega estimada, total pagado) → `Summary Ordered Items` `43:538` (líneas con miniatura 50) → `CTA Row` `43:550` (2 botones, rótulos no capturados; la guía cita "Ver mi pedido") → pie.
- **Componentes:** `Card`, `DefinitionList`, `AddressBlock`, `OrderLineMini`, `Price`, `Button`, `Notice` ○.
- **Datos:** `GET /api/v1/orders/{order_id}` → `OrderDetailOut`: `number` (formato real `VAL-000123`), `delivery`, `estimated_delivery_on`, `total`, `lines[]` (`name`, `quantity`, `line_total`), `status`. "Entrega estimada": `estimated_delivery_on` (puede ser `null`).
- **Estados:** cargando · error · 404 (pedido ajeno o inexistente, mismo mensaje) · **pendiente de pago** (`pendiente_pago` con `expires_in_seconds`: la vista no debe decir "confirmado" si no está pagado) · éxito (`pagado`) · expirado.
- **Huecos:** H-12 (método de pago "tarjeta terminada en 4521" no está en el contrato), H-14 (el título depende del estado), imágenes de línea (H-15), H-17 (número de pedido).

### 4.10 Mis pedidos `/cuenta/pedidos` — `[54:335]` (1280 × 1760)
- **Secciones:** `Breadcrumbs_And_Title` `54:347` (Inicio > Mi Cuenta > Mis Pedidos; "Historial completo de tus compras en VALMONT") → `Filter_Sort_Bar` `54:357` (píldoras Todos / En proceso / Enviado / Entregado / Cancelado + "Ordenar por: Más reciente") → `Orders_List_Section` `54:374` (tarjetas `54:375`: número, fecha, badge de estado, hasta 2 miniaturas, "N artículos", TOTAL, "Ver detalle →") → `Pagination_Section` `54:440` → pie.
- **Componentes:** `Breadcrumb`, `PageTitle`, `Chip` (filtro), `OrderCard` (`Badge` de estado, `Price`, `TextLink`), `Pagination`, `EmptyState`/`Notice`/`Skeleton` ○, `ChatWidget`.
- **Datos:** `GET /api/v1/orders?status&page&page_size` → `OrderPageOut` (`OrderSummaryOut`: `number`, `status`, `total`, `item_count`, `created_at`, `expires_at`, `estimated_delivery_on`). Badge desde `status` con el mapa de H-14.
- **Estados:** cargando · error · **vacío** ("Aún no tienes pedidos" + catálogo) · vacío con filtro · éxito · `pendiente_pago` con cuenta atrás (`expires_at`) y acción "Pagar" ○ · `expirado` ○.
- **Huecos:** H-14 (estados), H-15 (miniaturas, riesgo D-4 de orders), H-16 (sin parámetro de orden), H-26 (formato de fecha).

### 4.11 Detalle de pedido `/cuenta/pedidos/[order_id]` — `[54:463]` (1280 × 1974)
- **Secciones:** `Breadcrumbs_And_Title_Detail` `54:475` ("Pedido #… " + badge) → `Tracking_Timeline_Section` `54:488` (`Timeline_Card`: Confirmado · En preparación · Enviado · Entregado, con fechas, nodo actual pulsante) → `Detail_Columns` `54:514`: izquierda (`Articles_Section` `54:516`: líneas 96 px; `Shipping_Section` `54:533`: courier, nº de seguimiento, entrega estimada, "Rastrear envío →"), derecha 400 (`Summary_Card` `54:547`: Subtotal, Envío, IGV (18 %), Total; `Address_Card` `54:562`; `Payment_Card` `54:570`: "Visa terminada en 4521 · Pago verificado") → `Action_Buttons` `54:577` (2 botones + "Solicitar devolución").
- **Componentes:** `Breadcrumb`, `PageTitle`, `Badge`, `Timeline`, `OrderLineMini` (variante grande), `DefinitionList`, `OrderSummary`, `AddressBlock`, `Card`, `Button`, `TextLink`, isla `CancelOrder` ○.
- **Datos:** `GET /api/v1/orders/{order_id}` → `OrderDetailOut`: `history[]` (`from_status`, `status`, `at`, `actor`) para la línea de tiempo; `lines[]`; `subtotal`, `shipping`, `total`; `delivery` (`recipient_name`, `phone`, dirección o `pickup_store`; `carrier`, `tracking_code`, `shipped_at`); `estimated_delivery_on`; `refund`; `can_cancel`. Cancelar: `POST /api/v1/orders/{order_id}/cancel` (RF04.04, solo `pendiente_pago`; 409 `not_cancellable`) con diálogo de confirmación.
- **Estados:** cargando · error · 404 · éxito · `pendiente_pago` (cuenta atrás, "Pagar", "Cancelar") · cancelando · cancelado (con `refund` si existe) · expirado.
- **Huecos:** H-14 (los pasos de Figma no son los estados del servidor), H-17 (IGV 18 %, método de pago, "Rastrear envío", "Solicitar devolución", factura), H-15.

### 4.12 Lista de deseos `/cuenta/lista-de-deseos` — `[40:686]` (1280 × 2369)
- **Secciones:** `Wishlist Hero` `40:699` (pre-título "Mi cuenta", "Lista de deseos" display, `Counter Badge` "3 relojes guardados") → `Wishlist Grid Section` `40:704` (3 columnas; `Product Card` `40:706`: imagen 380 con corazón, nombre, colección, precio, botón "Descubrir") → `Recommendation Section` `40:753` ("También te gustarán" + 3 tarjetas compactas con corazón apagado y "Ver producto") → pie.
- **Componentes:** `PageTitle` (centrado), `Badge` (contador), `ProductGrid` + `ProductCard` variante `wishlist` y variante `compact` (recomendaciones), `IconButton`, `Button`, `EmptyState`/`Notice`/`Skeleton` ○, `ChatWidget`.
- **Datos:** `GET /api/v1/wishlist` → `WishlistOut` (`items[]`: `name`, `slug`, `sku`, `status` (`available`/`unavailable`), `image`, `availability`, `unit_price`, `original_price`, `discount_amount`, `added_at`; `item_count`, `max_items` 50). Quitar: `DELETE /wishlist/items/{product_id}` → respuesta con la lista completa → isla `WishlistToggle` repinta. "Descubrir" enlaza a `/relojes/{slug}`.
- **Estados:** cargando · error · **vacío** ("Aún no guardas relojes" + catálogo) · éxito · quitando · artículo `unavailable` (tarjeta atenuada, sin precio ni imagen, con "Quitar"; el contrato lo devuelve así) · aviso al llegar a `max_items` (409 `wishlist_full` al añadir en otras vistas).
- **Huecos:** H-09 (colección y recomendaciones sin contrato), H-22 (fotos de cócteles = relleno).

## 5. Componentes (inventario propuesto)

Genéricos → `frontend/src/components/ui/` (24); de área → `components/<área>/` (30). Nombres en inglés; variantes entre paréntesis. Estilos y estados de cada uno: BRIEF §7.

| Ubicación | Componentes |
|---|---|
| `ui/` | `Button` (primary, dark, secondary, mint, link), `IconButton`, `TextLink` (con flecha), `Field` (icono izq./der., error), `Checkbox`, `Toggle`, `Chip` (activo, outline, removible), `Badge` (estado, producto), `Breadcrumb`, `Pagination`, `Select`, `Price` (con original tachado), `Availability`, `Checkerboard`, `Wordmark`, `Icon`, `Card`, `QuantityStepper`, `Stepper`, `Timeline`, `DefinitionList`, `Notice` (info, éxito, error), `EmptyState`, `Skeleton` |
| `layout/` | `SiteHeader` (full, compact), `SiteFooter`, `PageTitle` (a la izquierda, centrado) |
| `catalog/` | `ProductCard` (store, related, wishlist, compact), `ProductGrid`, `FilterBar`, `ActiveFilters`, `FeaturedBanner`, `ProductGallery`, `BuyBox`, `CaliberSection`, `CraftCard` |
| `cart/` | `CartLine`, `OrderSummary` (carrito, checkout, detalle), `OrderLineMini` (50, 60, 96 px) |
| `orders/` | `OrderCard`, `AddressBlock` |
| `checkout/` | `CheckoutForm` (isla), `DeliveryFields`, `PaymentFields` (los dos últimos, partes del formulario; ver P-4) |
| `auth/` | `AuthSplit`, `WatchmakerArtwork` |
| `assistant/` | `ChatWidget` (isla) |
| `home/` | `HeroCta`, `ManifestoBlock`, `CollectionTile`, `CollectionLinks`, `StoreBanner` · `about/`: `AwardsList`, `ContactBlock` |

## 6. Matriz de reutilización componente × vista

Vistas: **L** portada · **N** nosotros · **LI** ingreso · **RG** registro · **CT** catálogo · **FP** ficha · **CR** carrito · **CK** checkout · **CF** confirmación · **MP** mis pedidos · **DP** detalle de pedido · **WL** lista de deseos. `●` dibujado · `○` exigido por contrato/RF sin dibujo. **Total** = vistas donde aparece.

| Componente | L | N | LI | RG | CT | FP | CR | CK | CF | MP | DP | WL | Total |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **ui/ Button** | ● | | ● | ● | ● | ● | ● | ● | ● | | ● | ● | 10 |
| IconButton | | | ● | ● | ● | ● | | | | | | ● | 5 |
| TextLink | ● | | ● | | ● | ● | ● | | | ● | ● | ● | 8 |
| Field | | | ● | ● | | | | ● | | | | | 3 |
| Checkbox | | | ● | ● | | | ○ | | | | | | 3 |
| Toggle | | | | | ● | | | | | | | | 1 |
| Chip | | | | | ● | | | | | ● | | | 2 |
| Badge | | | | | ● | | ○ | | | ● | ● | ● | 5 |
| Breadcrumb | | | | | ● | ● | | | | ● | ● | | 4 |
| Pagination | | | | | ● | | | | | ● | | | 2 |
| Select | | | | | ● | | | | | | | | 1 |
| Price | | | | | ● | ● | ● | ● | ● | ● | ● | ● | 8 |
| Availability | | | | | ○ | ● | ○ | | | | | ○ | 4 |
| Checkerboard | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | 12 |
| Wordmark | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | 12 |
| Icon | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | 12 |
| Card | | | | | ● | ● | ● | ● | ● | ● | ● | ● | 8 |
| QuantityStepper | | | | | | ○ | ● | | | | | | 2 |
| Stepper | | | | | | | ● | ● | | | | | 2 |
| Timeline | | | | | | | | | | | ● | | 1 |
| DefinitionList | | ● | | | | ● | | | ● | | ● | | 4 |
| Notice | | | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | 10 |
| EmptyState | | | | | ○ | | ○ | | | ○ | | ○ | 4 |
| Skeleton | | | | | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | 8 |
| **layout/ SiteHeader** | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | 12 |
| SiteFooter | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | 12 |
| PageTitle | | | | | ● | | ● | | | ● | ● | ● | 5 |
| **catalog/ ProductCard** | | | | | ● | ● | | | | | | ● | 3 |
| ProductGrid | | | | | ● | ● | | | | | | ● | 3 |
| FilterBar, ActiveFilters, FeaturedBanner | | | | | ● | | | | | | | | 1 |
| ProductGallery, BuyBox, CaliberSection, CraftCard | | | | | | ● | | | | | | | 1 |
| **cart/ CartLine** | | | | | | | ● | | | | | | 1 |
| OrderSummary | | | | | | | ● | ● | | | ● | | 3 |
| OrderLineMini | | | | | | | | ● | ● | | ● | | 3 |
| **orders/ OrderCard** | | | | | | | | | | ● | | | 1 |
| AddressBlock | | | | | | | | ○ | ● | | ● | | 3 |
| **checkout/ CheckoutForm** | | | | | | | | ● | | | | | 1 |
| **auth/ AuthSplit, WatchmakerArtwork** | | | ● | ● | | | | | | | | | 2 |
| **assistant/ ChatWidget** | ● | ● | | | ● | ● | ● | ● | ○ | ● | ○ | ● | 10 |
| **home/ + about/** (7 componentes) | ● | ● | | | | | | | | | | | 1–2 |

**Cambios de la matriz (2026-11-28, ui §11):** la lista de deseos usa `WishlistCard` (compuesta con `Card`, `Price`, `Availability`, `Button` e `IconButton`) y **no** la variante `wishlist` de `ProductCard`, porque esa exige `ProductSummary` y el contrato de deseos no trae colección ni atributos (H-09); el progreso del pedido es `OrderProgress` (pasos fijos con «pendiente») y no `Timeline`, que es el registro de eventos del backoffice; `CheckoutForm` se divide en `DeliveryFields` y `PaymentFields` dentro de las páginas `/checkout` y `/checkout/pago/[order_id]`; la ficha añade `BuyActions` (carrito y corazón) en el slot `actions` de `BuyBox`.

**Lectura (evidencia para §7 y §8):**
- 54 componentes propuestos; **32 (59 %) aparecen en 2 o más vistas** (21 de `ui/`, `SiteHeader`, `SiteFooter`, `PageTitle`, `ProductCard`, `ProductGrid`, `OrderSummary`, `OrderLineMini`, `AddressBlock`, `AuthSplit`, `WatchmakerArtwork`, `ChatWidget`). Los 22 restantes son de una sola vista (secciones editoriales, filtros, carrito, checkout).
- El núcleo compartido —`Button`, `Price`, `Card`, `SiteHeader`, `SiteFooter`, `Wordmark`, `Icon`, `Checkerboard`— cubre las 12 vistas y es el **primer lote** de implementación.
- Los tres componentes más caros están en el carrito, el checkout y el asistente: los tres tienen estado de cliente (§8).
- `ProductCard` tiene 4 variantes que comparten datos y estados; es la pieza de mayor retorno de reutilización (catálogo, relacionados, lista de deseos, recomendaciones).

## 7. D-012 — Estilos: recomendación (decide el usuario)

**Recomendación: opción (b), CSS propio con variables CSS (`tokens.css`, BRIEF §13) y estilos con ámbito de Astro**, con `@layer` para ordenar la cascada y *container queries* para el responsive de componentes.

Evidencia:
1. **Figma no trae variables enlazadas** (`get_variable_defs` casi vacío, BRIEF §3): los tokens los definimos nosotros en ambos casos; la pregunta es solo cómo se consumen.
2. **El conjunto de tokens es pequeño y cerrado**: 13 colores (más 1 propuesto), 4 familias, 9 espaciados, 5 radios, sin sombras ni movimiento definidos (BRIEF §2–§5). No hay un sistema grande que justifique una utilidad por token.
3. **La lista de revisión pide "sin colores, tamaños ni fuentes sueltos"** (DESIGN §9). Con `var(--…)` se audita con una búsqueda de `#` y `px` en `src/`; con utilidades de Tailwind el código generado por Figma trae valores arbitrarios (`bg-[#b3efb2]`, `text-[20px]`) que esquivan los tokens salvo que se bloquee el tema.
4. **Sin dependencias nuevas** (AGENTS.md): Tailwind v4 añade `tailwindcss` y `@tailwindcss/vite` más configuración; la opción (b) no añade nada.
5. **El responsive es de recomposición** ("reorganiza, no comprimas", BRIEF §6): `grid-template-areas` y *container queries* dentro de un componente con ámbito son más directos que variantes de utilidad por breakpoint.
6. **54 componentes, 32 reutilizados** (§6): el estilo vive en el componente una vez; el beneficio de las utilidades (estilar sin salir del marcado) pesa menos cuando un componente se escribe una sola vez.

Contrapartida honesta: (a) Tailwind v4 acelera a `frontend-dev` porque la salida de referencia de Figma ya es Tailwind (traducción casi directa), y es lo que mejor conocen los modelos. Si se prioriza velocidad sobre cero dependencias, (a) es viable **solo con el tema cerrado a los tokens** (desactivar los valores por defecto y prohibir valores arbitrarios).

## 8. D-014 — Islas: recomendación (decide el usuario)

Islas necesarias según las vistas (§4):

| Isla | Vistas | Estado de cliente | Complejidad |
|---|---|---|---|
| `Cart` (líneas, cantidad, selección, quitar, resumen) | CR | lista que se repinta con el `CartOut` completo tras cada operación; actualización optimista con retroceso | **alta** |
| `CheckoutForm` (envío/recojo, validación por campo, `Idempotency-Key`, pago simulado) | CK | formulario con ramas, errores del servidor por campo, estado de envío | **alta** |
| `ChatWidget` (asistente) | 10 vistas de esta matriz + Mi cuenta (D-055.7) | historial, escritura, respuestas rápidas, carga, modo degradado | **alta** |
| `WishlistToggle` / `AddToCart` | CT, FP, WL | un botón con estado pendiente/hecho/error | baja |
| `AuthForm` (Supabase, mostrar contraseña) | LI, RG | campos, errores, envío | media |
| `CancelOrder` (diálogo + POST) | DP | confirmar y enviar | baja |
| Filtros del catálogo | CT | **no necesita isla**: `<form method="get">` con SSR y chips como enlaces | — |
| Galería, menú móvil, ojo de contraseña | FP, todas, LI/RG | `<details>`, `popover`, un `<script>` | — |

**Recomendación: Preact, cargado solo en las tres islas de complejidad alta (`Cart`, `CheckoutForm`, `ChatWidget`)**; el resto, TypeScript sin framework (`<script>` de Astro o elementos personalizados), y los filtros, menú y galería sin JavaScript.

Evidencia:
1. Las tres islas de complejidad alta **repintan listas desde una respuesta del servidor** (el contrato devuelve siempre el carrito, la lista de deseos o el pedido completos) y tienen estado con ramas (optimista, error por línea, cuenta atrás de `expires_at`). Hacerlo con DOM manual duplica la lógica de repintado y los errores de accesibilidad (`aria-live`, foco) en cada una.
2. El chat aparece en 12 vistas: debe cargarse con `client:idle` y no bloquear el LCP (RNF03).
3. Las islas simples (botones, diálogo, formulario de auth) caben en unas decenas de líneas de TypeScript cada una; no justifican framework.
4. Coste: `preact` + `@astrojs/preact` (2 dependencias; el tamaño de Preact es del orden de unos pocos KB comprimidos: medir al integrar). **Requiere aprobación del usuario y de frontend-lead** (AGENTS.md: sin dependencias nuevas).

> **Actualización 2026-11-28 (frontend-lead, `docs/modules/ui/STATUS.md` §11.3, D-CP1):** la compra se implementa por SSR con formularios `POST` y redirección 303 (como el backoffice, AB-1), así que **no hay isla `Cart` ni `CheckoutForm`**: las islas que quedan son mejoras de ~80 líneas o menos (cuenta atrás, validación de tarjeta, diálogo, indicador de envío). Con ello D-014 se resuelve en «TypeScript sin framework» (sin Preact) y la tabla de arriba queda como la alternativa B. La tarjeta no pasa por `/bff`: sus campos no llevan `name` y el servidor de Astro solo recibe `card_last4`.

Alternativa: TypeScript sin framework en todas las islas. Viable si se acepta escribir a mano el repintado de lista y de formulario en `Cart` y `CheckoutForm`; recomiendo decidirlo con la primera isla real (carrito, T-060), como pide D-014, y fijar un criterio: si `Cart` supera ~200 líneas de manipulación de DOM, adoptar Preact.

## 9. Huecos entre diseño, contrato y requisitos

No se inventa nada: cada hueco es un campo o endpoint que la vista pide y el contrato no ofrece, o un elemento del contrato que Figma no dibuja. **Acción propuesta** por defecto: omitir lo no contractual y abrir revisión de contrato (`api-contract-review`) solo si el usuario lo prioriza.

| ID | Vista | Hueco | Acción propuesta |
|---|---|---|---|
| H-01 | todas con sesión | El servidor de Astro necesita la sesión para renderizar por usuario (SSR); el contrato solo define `Authorization` hacia FastAPI. No hay definición de cookie `httpOnly` frente a token en memoria. | Decisión técnica entre backend-lead y frontend-lead antes de T-060; hasta entonces las vistas por usuario no se pueden implementar. |
| H-02 | CT | Badges "Nuevo" / "Edición limitada" sin campo en `ProductSummary`. | Omitir; si se quiere, campo `badges` aditivo en catalog. (`Nuevo` podría derivarse de `published_at`, que el público no expone.) |
| H-03 | CT | Filtro "Complicación" (dos veces) sin atributo en el catálogo (hay movimiento, material, diámetro, resistencia, precio, disponibilidad, categoría). | Usar movimiento y material (P-2). |
| H-04 | FP | "Material de la caja" como píldoras = variantes del mismo modelo; el contrato modela cada reloj como un producto. | Omitir; mostrar `case_material` como dato. |
| H-05 | FP | Valoración ★ 4,9 (12 reseñas): no hay módulo de reseñas. | Omitir. |
| H-06 | L, CT | "Destacado del mes", colecciones y portada editorial sin endpoint. | Contenido estático; enlazar a categorías existentes (P-2). |
| H-07 | FP | Secciones "El Calibre", "Artesanía y Acabados" y cifras (72h, 29, 286, COSC): solo `description` y `specs[]` existen. | Estático para el modelo de la demo o diferir; las cifras pueden salir de `specs[]` si el catálogo las trae. |
| H-09 | WL, CR | `WishlistItemOut` y `CartItemOut` no traen colección/categoría; la wishlist no tiene recomendaciones. | Mostrar `sku`; omitir el bloque de recomendaciones o alimentarlo con `related` del catálogo (decisión de producto). |
| H-10 | CR | Figma no dibuja la **selección por línea** (RN-05), los estados `status`, `max_quantity`, ni `original_price`/descuento. | Diseñarlos (○) con el brief. |
| H-11 | CK | Figma: nombre, apellidos, dirección, ciudad, código postal, país, teléfono. Contrato: `recipient_name`, `phone`, `department`, `province`, `district`, `address_line`, `reference?` y `delivery_method` (`shipping`/`pickup`). | Seguir el contrato; diseñar selector envío/recojo y campos de ubigeo (○). |
| H-12 | CK, CF, DP | Pago: número de tarjeta, vencimiento y CVV; `payments` sin SPEC (BACKLOG). RN-11/RF05.04: no almacenar datos sensibles. | **No enviar nunca PAN/CVV al backend**; definir con backend-lead la pasarela simulada (P-4). |
| H-13 | CR, CK, DP | "IGV estimado/(18 %) Incluido", "Envío Offerte", "Envío internacional asegurado": el servidor devuelve `subtotal`, `shipping`, `total`, sin desglose de IGV. | Texto fijo "IGV incluido" (precios finales); no calcular; `shipping` según el servidor. |
| H-14 | MP, DP, CF | Estados de Figma (En proceso, En tránsito, En preparación, Enviado, Entregado, Cancelado, Confirmado) frente a los 8 del servidor: `pendiente_pago`, `pagado`, `en_preparacion`, `enviado`, `listo_para_recojo`, `entregado`, `cancelado`, `expirado`. Faltan `pendiente_pago`, `listo_para_recojo` y `expirado`; "En proceso" agrupa varios y el filtro `status` admite **un** valor. | Mapa de etiquetas y color en un solo módulo (`OrderStatusBadge`); filtros por estado real; "En proceso" requiere cambio de contrato (lista de estados, compatible). Pasos pendientes de la línea de tiempo: constante de presentación validada con backend-lead (RN-07). |
| H-15 | MP, DP, CF | Miniaturas de línea: `OrderLineOut` no trae imagen ni `slug` (riesgo D-4 de orders). | Decisión de backend-lead: ampliar con `image` (aditivo) o lector compartido de catalog (P-7). |
| H-16 | MP | "Ordenar por": el listado del cliente no tiene parámetro de orden. | Omitir el selector (orden fijo, más reciente primero). |
| H-17 | DP | IGV, método de pago ("Visa 4521 / Pago verificado"), URL de seguimiento, "Solicitar devolución" y factura: no existen en `OrderDetailOut`. El número de Figma `#VM-2026-4521` ≠ `VAL-000123`. | Omitir; usar `number` del servidor y `carrier`/`tracking_code` como texto. |
| H-18 | LI, RG | "Recuérdame" (sesión persistente), "¿Olvidaste tu contraseña?" (RF01.04, POSTERIOR), fecha de nacimiento (no existe en `ProfileOut`). | Omitir lo no contractual; ver P-8. |
| H-20 | todas | ~~RF08 (asistente): sin contrato de chat en este paquete; 7 diseños de widget.~~ **RESUELTA en diseño (T-187, 2026-11-28; pendiente de aprobación escrita del usuario)** | Un solo `ChatWidget` con el contrato de `docs/modules/assistant/SPEC.md` §7 (frames en §3). Quedan dos huecos de campo anotados en el STATUS de T-187 (deseado no disponible y pedidos del degradado). |
| H-21 | CR, CK | Rótulos en francés (`Retirer`, `Sous-total`, `Offerte`, `Ville`) y datos de París. | Traducir; el contenido de ejemplo no se copia. |
| H-22 | WL, CK, N | Fotos de cócteles como imagen de producto; teléfonos de contacto distintos entre `/about` y el pie. | Imágenes dinámicas del contrato; contacto en una configuración única. |
| H-23 | CT | Sin buscador por texto (RF02.02, parámetro `q`). | Diseñarlo (○) en la cabecera o la barra de filtros (P-1). |
| H-24 | CT | Orden: solo "Relevancia"; RF02.04 pide precio, novedad y relevancia. | Mostrar las opciones que acepte `sort` (verificar el OpenAPI al implementar). |
| H-26 | MP, DP | Formato de fecha "15 de agosto de 2026". | `Intl` `es-PE`, zona `America/Lima`. |

**Huecos de la compra del cliente (H-27…H-33, 2026-11-28):** pantalla de «Pagar un pedido pendiente» sin frame, miniaturas del listado de pedidos, rótulos de la fila final de la confirmación, dirección de la boutique antes de crear el pedido, y lo que Figma dibuja sin contrato (IGV, «Rastrear envío», devolución, factura, marca de la tarjeta): detalle y tratamiento en `docs/modules/ui/STATUS.md` §11.6. Ninguno bloquea.

## 10. Preguntas de negocio y marca (respuesta del usuario o del Leader)

| ID | Pregunta | Opciones | Recomendada |
|---|---|---|---|
| P-1 | **Navegación global.** El diseño no tiene carrito, cuenta, lista de deseos ni búsqueda en la cabecera, y los enlaces cambian por frame ("Boutiques/Tiendas" sin pantalla). | (A) Añadir esos accesos en la cabecera con los iconos del brief (`shopping-bag`, `heart`, `search`, usuario) y enlaces fijos (Relojes, Nosotros, Contacto); (B) no tocar: no hay forma de llegar al carrito (inviable, RF03); (C) pedirle al diseñador un frame nuevo. | **A — DECIDIDA por el usuario (2026-11-26)**: el brief ya incluye esos iconos y es una extensión, no un cambio de marca. **Ampliación T-187 (D-055.7):** el `ChatWidget` va también en checkout, confirmación y detalle de pedido (el diseño original lo omitía) y no va en ingreso, registro ni `/admin`; en checkout el lanzador compacto se sitúa sobre la barra de pago (frame `228:1969`). |
| P-2 | **Filtros, badges, material y "destacado".** Lo que no tiene contrato (H-02…H-07). | (A) Mostrar solo lo que el catálogo ofrece (movimiento, material, precio, categoría, disponibilidad) y dejar el resto estático o fuera; (B) ampliar catalog (badges, destacados, variantes) con `api-contract-review`. | **A** para el MVP; B solo si lo prioriza el usuario. |
| P-3 | **Formato de precio.** Figma: `S/ 84,500`; el servidor da céntimos (D-015). | (A) `Intl es-PE` sin ".00" cuando el importe es entero y con decimales si no; (B) siempre 2 decimales. | **A**: conserva el diseño y es exacto. |
| P-4 | **Pago simulado y datos de tarjeta** (H-12). | (A) Formulario de tarjeta solo cliente, sin enviar PAN/CVV; resultado aprobado/rechazado simulado por el servidor; (B) quitar los campos y dejar un botón "Simular pago". | **A** si se quiere la experiencia del diseño; decide con backend-lead al planificar `payments`. |
| P-5 | **Sesión en el servidor de Astro** (H-01). | (A) Cookie `httpOnly` emitida tras Supabase Auth y reenviada al backend; (B) token en memoria del navegador (sin SSR por usuario). | **A**, decisión técnica Leader + backend-lead; bloquea T-060. |
| P-6 | **Estados de pedido para el cliente** (H-14). | (A) Pills por estado real (Pendiente de pago, Pagado, En preparación, Enviado, Listo para recojo, Entregado, Cancelado, Expirado); (B) agrupar ("En proceso") ampliando el filtro `status` a lista. | **B** (cambio compatible) para conservar el diseño; **A** si se quiere cero cambios de contrato. |
| P-7 | **Miniaturas en "mis pedidos"** (H-15). | (A) Añadir `image` a `OrderLineOut`; (B) leerla del catálogo con el lector compartido. | **B**: no toca el esquema ni la instantánea del pedido (decide backend-lead). |
| P-8 | **Registro: fecha de nacimiento y "+18"** (H-18). | (A) Omitir y quedarse con el consentimiento de términos y privacidad; (B) añadir `birth_date` a identity (dato personal, RNF10). | **A**; B solo si hay un requisito legal. |
| P-9 | **Contenido de marca de "Nosotros"** (reconocimientos 2022–2025, "Est. 2005", redes `@valmontperu`, teléfonos). | (A) Usarlo tal cual como contenido de la demo; (B) retirarlo hasta confirmar su veracidad. | **B** para producción; **A** en la demo marcada como contenido de ejemplo. |

**Decididas por el usuario (2026-11-26, D-041):** P-1 A · P-2 A, con los elementos sin contrato estáticos y no interactivos · P-3 A, con D-037 para las fracciones · P-4 A, con payments preparado para una pasarela real · P-5 A · P-6 B, agrupación solo de presentación · P-7 B · P-8 B (fecha de nacimiento y +18, dato personal protegido) · P-9: contenido redactado para la demo y retirado antes de producción.

## 11. Tareas propuestas (sin ID; las numera el Leader)

1. `tokens.css`, fuentes alojadas y `BaseLayout`/`StoreLayout`/`AuthLayout` (depende de D-012).
2. Lote 1 de `ui/`: `Button`, `IconButton`, `TextLink`, `Field`, `Checkbox`, `Chip`, `Badge`, `Icon`, `Wordmark`, `Checkerboard`, `Card`, `Price`, `Availability`, `Notice`, `EmptyState`, `Skeleton`.
3. `SiteHeader`, `SiteFooter`, `PageTitle` (depende de P-1).
4. Portada y Nosotros (estáticas).
5. Ingreso y Registro (`AuthForm`, depende de P-5, H-18).
6. Catálogo y ficha: `ProductCard`, filtros, galería, `BuyBox` (`api/catalog.ts`).
7. Lote 2 de `ui/` + islas: `QuantityStepper`, `Stepper`, `Timeline`, `Breadcrumb`, `Pagination`, `WishlistToggle`.
8. Existentes que esta tarea desbloquea: **T-054** (promociones en `Price`), **T-060** (carrito), **T-069** (wishlist), **T-081…T-084** (pantallas de orders: checkout, confirmación, mis pedidos, detalle). **Planificados el 2026-11-28 en `docs/modules/ui/STATUS.md` §11** (T-060, T-061, T-062, T-069, T-081…T-083, T-086, T-087, T-097, T-098 y T-151…T-155).
9. `ChatWidget` (cuando exista el contrato de assistant).
10. Backoffice: diseñado en Figma por T-140 (D-046); ver §12. Su implementación depende de la aprobación de los frames.

**Plan numerado (T-116, 2026-11-26):** los puntos 1–6 son los paquetes T-116…T-131 de [`docs/modules/ui/STATUS.md`](../modules/ui/STATUS.md). Aclaraciones respecto a §2: la portada, el ingreso y el registro se sirven **bajo demanda** (la portada lee las categorías reales; ingreso y registro son un `POST` de la propia página que fija la cookie de sesión); `Breadcrumb` y `Pagination` (lote 2) se adelantan a T-123 porque catálogo y ficha los necesitan. Los puntos 7–10 se reparten entre T-060, T-069, T-081…T-084 y los IDs libres T-132…T-139.

## 12. Backoffice (T-140, D-046)

> **Estado: PROPUESTO, pendiente de aprobación del usuario en Figma (D-046).** Diseñado el 2026-11-27 por frontend-lead en el archivo `xRC4mg5JmdqlZ6mbv97kGO`, página nueva **`backoffice`** (`193:13`). No se tocó ninguna página ni frame existente (la página `admin` y su frame `189:309` siguen como estaban, descartados). Todos los frames son de escritorio, **1440 px**, con el contexto backoffice de [BRIEF.md](BRIEF.md) §1, §7 y §14. Los datos de las capturas (nombres, importes, SKU) son **ejemplos**; los campos y las rutas salen del código backend (`backend/src/valmont/modules/*/adapters/*admin*.py`). **No se vuelve a consultar lo que consta aquí** (cuota de Figma).
> `●` dibujado · `○` lo exige el contrato aunque no esté dibujado · `H-Bn` hueco de contrato · `D-Bn` decisión abierta (§12.6).
> **T-165 (2026-11-28):** se añadió la pantalla **Reportes** (frames `bo/06…`, §12.8), la variante del KPI «Ventas del período» (`bo/02b-panel-ventas`) y la librería de gráficos elegida (D-053 D-R4 = C). H-B1 queda **resuelta**. Pendiente de aprobación del usuario en Figma (D-R8). **D-064 (2026-11-29):** se añadieron **Inventario** y **Promociones** (frames `bo/07…` a `bo/10…`, §12.9); H-B7 queda **resuelta** en lo que toca a ellas, pendiente de aprobación escrita del usuario en Figma.

### 12.1 Frames (nodos de Figma)

| Frame | Nodo | Ruta propuesta | Qué muestra |
|---|---|---|---|
| `bo/01-layout` | `194:35` | (plantilla de `AdminLayout`) | Sidebar fija de 260 px con los 8 módulos y damero, barra superior de 72 px (migas, «Ver tienda», usuario), cabecera de página y zona de contenido de 1116 px |
| `bo/02-panel` | `194:206` | `/admin` | 4 KPI, tabla «Pedidos por preparar», alertas, mini tabla «Stock bajo» |
| `bo/03-pedidos` | `197:200` | `/admin/pedidos` | Filtros (texto, desde, hasta, estado), tabla con los 8 estados, paginación |
| `bo/03b-pedidos-vacio` | `197:554` | idem | Estado vacío con «Limpiar filtros» |
| `bo/03c-pedidos-cargando` | `197:778` | idem | Esqueleto de 7 filas y «Cargando pedidos…» |
| `bo/03d-pedidos-error` | `197:1058` | idem | Alerta de error con «Reintentar» |
| `bo/04-pedido-detalle` | `199:542` | `/admin/pedidos/[order_id]` | Líneas, totales, historial, acciones de transición, entrega (pedido en preparación, envío a domicilio) |
| `bo/04b-cancelar-dialogo` | `200:639` | idem (diálogo modal) | «Cancelar y reembolsar» con motivo obligatorio (estado de error) |
| `bo/05-producto-formulario` | `201:748` | `/admin/productos/nuevo` y `/admin/productos/[product_id]` | Datos, precio y venta, atributos, especificaciones, imágenes, publicación; errores 409/413/422 |
| `bo/02b-panel-ventas` | `211:3784` | `/admin` | Copia de `bo/02-panel` con el KPI «Ventas del período» en `data` (`211:3853`): `S/ 141,700.00` y «Netas · últimos 30 días» (T-165, D-R5). `bo/02-panel` no se tocó |
| `bo/06-reportes` | `211:1107` | `/admin/reportes` | Reportes con datos (1440): filtros, 4 KPI, gráfico, tabla de ventas con totales, relojes más vendidos y pedidos por estado. Menú con «Reportes» activo (`211:1119`) |
| `bo/06b-reportes-vacio` | `211:1712` | idem | Sin ventas: «Sin ventas en el período», top vacío y 8 estados en 0 |
| `bo/06c-reportes-cargando` | `211:2155` | idem | Esqueletos por bloque y «Cargando reportes…» |
| `bo/06d-reportes-error` | `211:2608` | idem | Error parcial: el bloque «Relojes más vendidos» (`211:3068`) con `Alert` y «Reintentar»; el resto con datos |
| `bo/06e-reportes-fechas` | `211:3167` | idem | 422 de fechas: «Hasta» en error (`211:3445`) y aviso; sin datos en los bloques |
| `bo/06f-reportes-sin-permiso` | `211:3494` | idem | 403: «Sin permiso» (`211:3771`) |
| `bo/06m-reportes` · `bo/06mb-reportes-vacio` · `bo/06mc-reportes-cargando` · `bo/06md-reportes-error` · `bo/06me-reportes-fechas` · `bo/06mf-reportes-sin-permiso` | `213:1707` · `213:2028` · `213:2208` · `213:2355` · `213:2627` · `213:2692` | idem (375) | Los mismos seis estados en móvil (375 × variable) |
| `bo/06m-menu` | `213:2720` | (menú móvil) | Menú abierto con «Reportes» activo (`213:2734`), sin «Pronto»; refleja el `popover` que ya existe en `AdminLayout` |
| `bo/componentes` | `193:21` | — | Biblioteca local: 24 iconos (`icon/*`) y los sets `Button` `193:146`, `StatusPill` `193:171`, `NavItem` `193:189`, `KpiCard` `193:198`, `Alert` `193:229`, `Field` `193:250`, `Chip` `193:255` |

**Reutilización en Figma.** El archivo **no tiene ningún componente** (ni local ni publicado; las bibliotecas añadidas son kits de Apple y Material, ajenos a la marca). Por eso la biblioteca local de la página `backoffice` es nueva y todos los frames usan **instancias** de ella. Sí se reutilizaron las **variables** que existen en el archivo (colecciones `Primitives`, `Semantic` en modo **Dark** y `Spacing`; ver BRIEF §14), enlazadas en rellenos, trazos, radios y espaciados. Las pocas que faltaban están en la colección nueva `Backoffice`.

### 12.2 Vistas: componentes, datos, estados

Las rutas de API son las implementadas (todas con `require_admin`; la autorización real es del backend, el frontend solo oculta navegación).

| Vista | Componentes (existe en `ui/` · nuevo) | Datos y endpoints | Estados |
|---|---|---|---|
| **Layout** `194:35` | existen: `Wordmark`, `Checkerboard`, `Icon`, `Button`, `Breadcrumb` · nuevos: `layouts/AdminLayout` (SSR, nav y migas), `admin/NavItem` (default, activo, `aria-current="page"`), `admin/UserMenu` | Usuario: `GET /api/v1/identity/me` (`full_name`, `role`); «Ver tienda» enlaza a `/`. Salir: lo que defina identity | nav: reposo, hover, foco, activo, deshabilitado ○ (módulos sin contrato, D-B1); sesión caducada ○ → ingreso |
| **Panel** `194:206` | existen: `Card`, `Badge`, `Notice`, `Skeleton`, `TextLink` · nuevos: `admin/KpiCard` (data, pending), `ui/DataTable` | KPI «Por preparar» = `total` de `GET /orders/admin?status=pagado&page_size=1`; «Pendientes de pago» = ídem `status=pendiente_pago`; «Stock bajo» = `total` de `GET /inventory/admin/stock?status=low_stock&page_size=1`; tabla = `GET /orders/admin?status=pagado&page_size=5`; alertas de stock bajo y agotado = `status=low_stock` y `out_of_stock`; mini tabla = `GET /inventory/admin/stock?status=low_stock&page_size=4` (`name`, `available`). **KPI «Ventas del período»** = `totals.net` de `GET /reports/sales` sin parámetros (últimos 30 días; D-053 D-R5; variante `bo/02b-panel-ventas` `211:3853`); alerta «pedidos vencen pronto»: H-B2 | cargando ○ (Skeleton por tarjeta), error ○ (Notice con reintento), vacío ○ («Nada por preparar»), KPI `pending` ● (borde discontinuo; el estado real ya no existe en el panel) · KPI «Ventas del período» `data` ● (`bo/02b-panel-ventas`); ○ si `GET /reports/sales` falla, solo esa tarjeta degrada a `pending` con «No disponible» |
| **Pedidos, listado** `197:200` `197:554` `197:778` `197:1058` | existen: `Field`, `Chip`, `Button`, `Badge`, `Pagination`, `EmptyState`, `Skeleton`, `Icon` · nuevos: `ui/DataTable` (cabecera forest-deep, filas de 56 px, celda estado/acción), `admin/OrderFilters` (isla) | `GET /api/v1/orders/admin?status&q&created_from&created_to&page&page_size` (`page_size` ≤ 50, fechas entre 2000 y 2100). Fila: `number` (VAL-000123), `recipient_name`, `district` (nulo en recojo → «Recojo en tienda», INFERIDO de `pickup`), `item_count`, `status`, `total` (céntimos + `PEN`), `created_at`, `expires_at` solo en `pendiente_pago`. Paginación `{items,total,page,page_size}` | ● vacío, cargando, error; ○ filtros activos en la URL (`?status=`), foco al volver del detalle, 422 de `q` (control o NUL) con mensaje junto al campo |
| **Pedido, detalle** `199:542` `200:639` | existen: `Card`, `Badge`, `Button`, `DefinitionList`, `Field`, `Notice`, `Price` · nuevos: `ui/DataTable` (líneas), `ui/Timeline` (ya previsto en el lote 2), `admin/OrderActions` (isla), `ui/ConfirmDialog` | `GET /orders/admin/{id}` → `AdminOrderDetailOut`: `lines[]` (`name`, `sku`, `quantity`, `list_price`, `unit_price`, `discount_amount` por unidad, `line_total`, `fulfillment`, `lead_time_days`, `image`), `subtotal`, `shipping`, `total`, `delivery` (`delivery_method`, `recipient_name`, `phone`, dirección, `pickup_store`, `carrier`, `tracking_code`, `shipped_at`), `refund {amount, at}`, `history[]` (`from_status`, `status`, `at`, `actor`, `actor_id`, `note`), `user_id`, **`can_transition_to`**. Acciones: `POST /orders/admin/{id}/transitions {to, note?, carrier?, tracking_code?}` con `to` ∈ `en_preparacion`, `enviado`, `listo_para_recojo`, `entregado`, `cancelado` | ● transición válida solo si está en `can_transition_to` (se pintan solo esas); ● cancelar con nota obligatoria (1–500) y error de campo; ○ enviando (botón cargando y deshabilitado), ○ 409 `invalid_transition` (`details.from/to/allowed`: refrescar el detalle y avisar), ○ 404, ○ pedido terminal (sin acciones), ○ `refund` visible en `cancelado` (monto y fecha), ○ sin imagen de línea |
| **Producto, formulario** `201:748` | existen: `Field`, `Button`, `Notice`, `Badge`, `Icon`, `Card`, `Checkbox` · nuevos: `ui/Select`, `ui/Textarea` (o `Field` multilínea), `ui/RadioGroup`, `admin/SpecsEditor`, `admin/ImageManager` (isla: subida, alt, orden, borrado), `ui/FileDropzone`, `admin/PublishPanel` | Crear `POST /catalog/admin/products`; leer `GET …/products/{id}`; editar `PATCH …/products/{id}` (solo los campos cambiados; `null` borra los opcionales); `POST …/products/{id}/publish` y `/unpublish`; listas: `GET …/categories`, `GET …/attributes` (`movements`, `case_materials`). Campos: `sku` (≤ 40), `slug` (opcional), `name` (≤ 120), `description` (≤ 5000), `category_id`, `price {amount, currency}`, `order_policy` (`stock`, `made_to_order`, `backorder`), `lead_time_days`, `movement_code`, `case_material_code`, `case_diameter_mm` (1 decimal), `water_resistance_m`, `specs[]` (`label`, `value`, máximo 40). Imágenes: `POST …/products/{id}/images` (multipart `file` + `alt` ≤ 150, JPEG/PNG/WebP, ≤ 5 MiB), `PATCH …/images/{image_id}` (alt), `PUT …/images/order`, `DELETE …/images/{image_id}` | ● error 409 `sku_taken`/`slug_taken`; ● 422 por campo (plazo obligatorio si la política no es `stock`); ● 413 `file_too_large`; ○ 415 `unsupported_media_type`, 503 `storage_unavailable`, 409 `slug_locked` y `last_image`; ● 409 `publish_requirements_unmet` con `details.missing` ∈ `description`, `category`, `price`, `image`, `lead_time_days`; ○ guardando, ○ guardado, ○ modo «crear» (sin imágenes hasta el primer guardado: el POST de imagen exige `product_id`), ○ cambios sin guardar al salir |
| **Reportes** `211:1107` y variantes (§12.8) | existen: `Card`, `ui/DataTable`, `Field`, `Select`, `Button`, `StatusPill` (`label` + `tone`), `Notice`, `EmptyState`, `Skeleton`, `Icon`, `TextLink`, `admin/KpiCard` · nuevos: `admin/ReportFilters`, `admin/SalesReportTable`, `admin/SalesChart` (isla, Chart.js), `admin/TopProductsTable`, `admin/OrdersByStatusTable` | `GET /api/v1/reports/sales?from&to&group` (`totals`, `series[]`: `period`, `orders`, `gross`, `refunded`, `net`), `GET …/top-products?from&to&limit&sort` (`rank`, `product_id`, `sku`, `name`, `status`, `units`, `revenue`), `GET …/orders-by-status?from&to` (8 × `status` + `count`, `total`). Las tres en paralelo; importes y fechas tal como llegan (`formatMoney`, `dd/mm/aaaa`); ningún importe se calcula en el cliente. Filtros por URL (`from`, `to`, `group`, `sort`) | ● carga, vacío, error por bloque con «Reintentar», 422 de fechas, 403 «Sin permiso»; ○ 401 → ingreso; ○ 503 → error del bloque; ○ gráfico sin JavaScript (se oculta y la tabla sigue visible) |

### 12.3 Componentes: Figma → código (matriz de reutilización)

| Componente en Figma | `ui/` existente | Cambio propuesto |
|---|---|---|
| `Button` (primary, secondary, danger, ghost) | `Button` (primary, dark, secondary, mint, link) | Añadir **`danger`** (contorno rojo) y **`ghost`**; altura 40 px en backoffice |
| `StatusPill` (8 estados de pedido, `draft`, `published`) | `Badge` (estado) | Mapa estado → color en §12.4; punto + texto (nunca solo color) |
| `Alert` (warning, danger, info) | `Notice` | Variantes y acción opcional dentro del cuerpo |
| `Field` (default, focus, error, disabled, multiline) | `Field` | Estado `multiline` (textarea), `Select` aparte |
| `Chip` (default, activo) | `Chip` | Activo en amarillo con texto ink |
| `Pagination`, `EmptyState`, `Skeleton`, `DefinitionList`, `Card`, `Icon`, `Wordmark`, `Checkerboard` | los mismos | Solo tema oscuro de backoffice (BRIEF §14) |
| `NavItem`, `KpiCard` | — | **Nuevos** en `components/admin/` (únicos del backoffice) |
| Tabla (cabecera + filas) | — | **Nuevo** `ui/DataTable` (genérico: columnas, alineación, celdas con componentes, slots vacío/cargando) |
| Diálogo de confirmación | — | **Nuevo** `ui/ConfirmDialog` sobre `<dialog>` (foco atrapado, `Esc` cierra, `aria-labelledby`) |
| Timeline del historial | `Timeline` previsto (lote 2) | Reutilizar; nodo actual en amarillo, sin pulso |
| Etiqueta «No disponible» (reloj despublicado en el top, D-R7) | `StatusPill` (`label` + `tone`) | **Sin componente nuevo:** `<StatusPill label="No disponible" tone="neutral" />` (contorno de control, texto secundario, como `expirado`); en Figma, instancia de `StatusPill/expirado` con el texto cambiado (`211:1606`) |
| Gráfico de barras apiladas | — | **Nuevo** `admin/SalesChart` (isla, Chart.js 4.6.1; §12.8). Solo existe en Reportes: no va en `ui/` |
| Selector «Agrupar por» y «Ordenar el top por» | `Select` | Ya existe en `ui/Select.astro`; en Figma, `Field` con `icon/chevdown` |
| `RadioGroup`, `Select`, `FileDropzone` | — | **Nuevos** genéricos en `ui/` |
| Iconos (24) | `Icon` + `icons.ts` | Añadir los que falten: `dashboard`, `orders`, `watch`, `inventory`, `tag`, `chart`, `users`, `shield`, `external`, `chevron`, `search`, `plus`, `calendar`, `alert`, `user`, `x`, `upload`, `trash`, `back`, `chevdown`, `image`, `drag`, `info`, `check` |

### 12.4 Estados de pedido y producto (color + texto + forma)

| Estado | Texto | Estilo (sobre verde) |
|---|---|---|
| `pendiente_pago` | Pendiente de pago | contorno amarillo, texto amarillo |
| `pagado` | Pagado | relleno menta, texto ink |
| `en_preparacion` | En preparación | relleno amarillo, texto ink |
| `enviado` · `listo_para_recojo` | Enviado · Listo para recojo | relleno `surface/raised`, contorno y texto menta |
| `entregado` | Entregado | relleno marfil, texto ink |
| `cancelado` | Cancelado | relleno ciruela, texto marfil |
| `expirado` | Expirado | contorno de control, texto secundario |
| producto `draft` · `published` | Borrador · Publicado | como `expirado` · como `pagado` |

Transiciones que ofrece la interfaz (las calcula el servidor en `can_transition_to`; el frontend no las deduce): `pendiente_pago` → cancelar · `pagado` → preparar, cancelar · `en_preparacion` → enviar (envío) o marcar listo para recojo (recojo), cancelar · `enviado` o `listo_para_recojo` → entregar · terminales: ninguna. Cancelar un pedido **pagado** reembolsa el total de forma simulada y no repone el stock; cancelar uno **pendiente de pago** libera las reservas y no reembolsa (el texto del diálogo cambia según el estado).

### 12.5 Huecos de contrato y vistas sin diseñar

| ID | Hueco | Efecto | Propuesta |
|---|---|---|---|
| H-B1 | ~~**Reportes** (RF07): sin endpoint ni SPEC aprobada~~ **RESUELTA (D-053, T-165, 2026-11-28)** | La SPEC de `reports` define las tres rutas (§7); el KPI usa `GET /reports/sales` (T-168), la pantalla es `bo/06…` (T-167) y el menú pierde «Pronto» (D-B1) | Cerrada: ver §12.8. Queda pendiente la aprobación del usuario en Figma (D-R8) |
| H-B2 | **Resumen del panel**: no hay endpoint agregado; «vencen pronto» no tiene filtro por `expires_at` | KPI y alertas se derivan de los listados (`total` con `page_size=1`); la alerta de vencimiento se calcula con la primera página o se omite | MVP: derivar y omitir la alerta de vencimiento; si el panel se vuelve lento, `GET /orders/admin/summary` (cambio compatible) |
| H-B3 | ~~**Clientes** (RF13.04) y **Auditoría** (lectura de RF14): no hay endpoints~~ **RESUELTA (D-069, D-070, T-225/T-226, 2026-11-29, §12.10)** | Contrato en identity SPEC §15 y audit SPEC §13; el menú pierde «Pronto» al implementar T-226d y T-226f | Cerrada: ver §12.10 |
| H-B4 | El detalle de pedido no trae correo ni nombre de la cuenta, solo `user_id` y los datos de entrega | La tarjeta «Entrega» muestra la cuenta como identificador abreviado | Aceptado para el MVP; **parcialmente resuelto en T-226c:** «Cuenta del cliente» enlaza a `/admin/clientes/{user_id}` (§12.10, H-C1) |
| H-B5 | La semántica de `q` en pedidos (número y destinatario) no consta en el código leído | Placeholder «Número de pedido o destinatario» provisional | Verificar contra `ListAdminOrders` al implementar |
| H-B6 | Importe de entrada: el servidor espera céntimos | El campo «Precio (S/)» recibe soles | Convertir texto → entero en un helper tipado de `lib/` sin aritmética de coma flotante; el servidor valida (D-015, D-037) |
| H-B7 | ~~Sin diseño en T-140: listado de productos, categorías y atributos, inventario y promociones~~ **RESUELTA en lo que toca a inventario y promociones (D-064, 2026-11-29, §12.9):** lista, detalle con movimientos `entrada`/`ajuste_inventario`/`merma`/`devolucion`, umbral de stock bajo; promociones (lista, formulario, activar/desactivar). El listado de productos se hizo sin frame (T-149, patrón de pedidos); categorías y atributos siguen sin pantalla (fuera del alcance del MVP, D-064) | Pendiente de aprobación escrita del usuario en Figma | Implementar con T-211…T-216 (`docs/modules/ui/STATUS.md` §12) |

### 12.6 Decisiones de diseño abiertas (proponer, no imponer)

> **Reportes (D-053, 2026-11-28):** D-R4 = C (librería de gráficos; elegida en §12.8: Chart.js 4.6.1) · D-R7 «No disponible» · D-R2 ordenar el top · D-R3 filtros y agrupación · D-R5 KPI de 30 días · D-R8 = A (el usuario aprueba los frames antes de T-167).
> **Resueltas en D-049 (2026-11-27):** D-B1 A · D-B2 A · D-B3 A en el MVP y endpoint de resumen después (T-141) · D-B4 A · D-B5 A · **D-B6 B** (importes como la tienda, P-3) · D-B7 A.

| ID | Pregunta | Opciones | Recomendada |
|---|---|---|---|
| D-B1 | Módulos del menú sin contrato (Reportes, Clientes, Auditoría) | (A) visibles, deshabilitados, con etiqueta «Pronto»; (B) ocultos hasta tener contrato | **A**: la estructura del menú no cambia después; el enlace muerto se evita con `aria-disabled` y sin `href` |
| D-B2 | Cómo implementar el tema oscuro del backoffice | (A) alcance por contexto (`[data-context="backoffice"]` en `AdminLayout`) que reasigna los roles semánticos; (B) un archivo de tokens aparte | **A**: reutiliza los mismos componentes `ui/` (coincide con el modo `Dark` de la colección `Semantic` de Figma) |
| D-B3 | KPI y alertas del panel | (A) derivarlos de los listados existentes; (B) pedir un endpoint de resumen ya | **A** para el MVP (H-B2) |
| D-B4 | Acciones de transición | (A) pintar solo las de `can_transition_to`; (B) pintar todas y deshabilitar las no válidas | **A**: menos ruido y sin lógica de estados en el cliente |
| D-B5 | Formato de fecha y hora en tablas | (A) `dd/mm/aaaa hh:mm` en `America/Lima` (24 h); (B) relativa («hace 2 h») | **A**: auditable y coherente con RF07.04 |
| D-B6 | Importes en backoffice | (A) siempre con 2 decimales (`S/ 84,500.00`); (B) como la tienda (P-3) | **A**: densidad y alineación de columnas; es una desviación consciente de P-3 que solo afecta al backoffice |
| D-B7 | Reordenar imágenes | (A) arrastrar y soltar con alternativa de botones «Subir/Bajar» (teclado); (B) solo botones | **A**, con la alternativa por teclado obligatoria (WCAG 2.5.7) |

### 12.7 Accesibilidad (medida el 2026-11-27 con los hex del archivo)

Texto sobre verde (WCAG 2.x, mínimo 4,5 para texto): marfil/`surface` 14,87 · marfil/fondo 16,35 · menta/fondo 12,73 · menta/`surface` 11,58 · menta/cabecera de tabla (forest-deep) 13,80 · gris dorado `text/secondary`/`surface` 10,40 · amarillo/`surface` 11,05 · ink/amarillo 13,85 · ink/menta 14,52 · ink/marfil 18,64 · marfil/ciruela (pill Cancelado) 6,05 · menta/`surface/raised` 9,31 · amarillo/`surface/raised` 8,88 · **rojo `#FF4D4D`/`surface` 4,67** (mínimo del diseño: texto de error en 13 px; no usar sobre `raised`, no medido) · rojo/fondo 5,14.
No texto (≥ 3): **borde de control menta al 50 % = 4,00 a 4,30** sobre `surface`, fondo y forest-deep (cumple 1.4.11). El menta al 33 % (2,50) y al 20 % (1,72) **solo** para bordes de tarjeta y divisores decorativos. Foco: anillo amarillo de 2 px con desplazamiento ≥ 2 (BRIEF §7), 12,15 sobre el fondo. Tamaños: texto ≥ 14 px; metadatos y cabeceras de tabla de 12 px en mayúsculas (menta, 13,80); sin color como único canal (cada estado lleva texto y punto). Objetivos: botones de 40 px y controles de 44 px de alto (mínimo 24 × 24 de WCAG 2.2; 44 para táctil en tableta).

### 12.8 Reportes (T-165, D-053) — PROPUESTO, pendiente de aprobación del usuario en Figma (D-R8)

> Diseñado el 2026-11-28 en el archivo `xRC4mg5JmdqlZ6mbv97kGO`, página `backoffice` (`193:13`), debajo de `bo/05`. Cada frame es un clon del armazón de `bo/03-pedidos` (barra lateral, barra superior, migas) con el contenido nuevo; los componentes son **instancias** de `bo/componentes` y todos los colores, radios y trazos enlazan a las variables existentes (`Semantic` en `Dark` y `Backoffice`). **No se crearon variables ni componentes nuevos en Figma.** Los datos (importes, SKU, nombres) son ejemplos coherentes entre sí: 12 pedidos pagados, bruto `S/ 163,500.00`, reembolsado `S/ 21,800.00`, neto `S/ 141,700.00`, 40 pedidos creados. Los nodos de §12.1 no se vuelven a consultar (cuota de Figma).

**Anatomía (frame `bo/06-reportes` `211:1107`, 1440; contenido 1116 con huecos de 24):**

| Orden | Bloque | Nodo | Componentes | Datos (SPEC §7) |
|---|---|---|---|---|
| 1 | Cabecera: `h1` «Reportes» y subtítulo | — | texto (Phudu 32 / Geist 14, como `bo/03`) | — |
| 2 | Filtros (`GET` en la URL) | `211:1384` | `Field` (Desde, Hasta; `type="date"`, se muestra `dd/mm/aaaa`), `Select` (Agrupar por: Día, Semana, Mes; Ordenar el top por: Unidades vendidas, Ingresos), `Button` Aplicar y Limpiar | `from`, `to`, `group`, `sort`; por defecto, los últimos 30 días |
| 3 | 4 KPI de totales | `211:1420` | `KpiCard` `data` ×4 | `totals.orders` (+ `refunded_orders`), `totals.gross`, `totals.refunded`, `totals.net` |
| 4 | Ventas por período (gráfico) | `211:1437` (gráfico `211:1451`, tooltip `211:1483`) | `Card`, leyenda HTML, canvas de Chart.js | `series[]` → neto y reembolsado por período |
| 5 | Detalle por período (tabla equivalente) | `211:1495` (totales `211:1566`) | `ui/DataTable`: Período, Pedidos, Bruto, Reembolsado, Neto, fila de totales | `series[]` y `totals` |
| 6 | Relojes más vendidos (712 px) | `211:1567` (etiqueta `211:1606`) | `ui/DataTable`: #, Reloj (enlace a `/admin/productos/{product_id}`, SKU, etiqueta), Unidades, Ingresos | `items[]` en el orden recibido |
| 7 | Pedidos por estado (380 px) | `211:1629` | `StatusPill` ×8 + cifra + chevron; cada fila enlaza a `/admin/pedidos?status=<estado>&created_from=<from>&created_to=<to>` | `items[]` (siempre 8), `total` |

**Reglas de diseño (el frontend no deduce nada):**
- Las tablas son la fuente de lectura: `caption`, `scope="col"`, cifras alineadas a la derecha, importes con 2 decimales (D-B6). Las filas con cero van en texto secundario, no se ocultan (la serie viene sin huecos). La fila «… N períodos más» de los frames es una **nota de diseño**: la pantalla real lista todos los períodos (de 1 a 366 filas; en móvil, región con desplazamiento horizontal).
- El pie «El gráfico es un apoyo visual…» es texto visible de la tarjeta y se mantiene.
- «Pedidos por estado» cuenta pedidos **creados** en el período; las ventas cuentan pedidos **pagados**. Los subtítulos de las tarjetas lo dicen para no confundirlos.
- Un reloj `draft` conserva su enlace y lleva la etiqueta «No disponible» (D-R7); un reloj borrado definitivamente no aparece (hoy imposible).
- 422: mensaje del servidor junto a «Hasta» (rojo `#FF4D4D`, 4,67 sobre `surface`) y los bloques no pintan datos (`bo/06e`, `211:3167`). El rango mayor de 366 días usa el mismo patrón con «El rango máximo es de 366 días.».
- 403: «Sin permiso» dentro del layout, sin datos; la autorización real es del backend. 401 redirige al ingreso (sin frame).
- Móvil (375): filtros en una columna (fechas en dos), KPI apilados, el gráfico a 311 px con 6 etiquetas de eje, tablas de ventas y top dentro de una región con `overflow-x` y `tabindex="0"` (con la pista «Desliza hacia los lados…»), y los estados sin desplazamiento. El menú es el `popover` existente de `AdminLayout` (`bo/06m-menu`).

**Gráfico «Ventas por período» (barras apiladas).** Un grupo por período (día, semana o mes, el que devuelve el servidor); la altura total es el **bruto** y se compone de **neto** (relleno menta, abajo) y **reembolsado** (contorno amarillo de 2 px, sin relleno, encima). Distinguir por **forma** (relleno frente a contorno) y no solo por tono: menta y amarillo entre sí miden 1,05:1, así que el color no es el único canal. Medidas (§12.7): menta/`surface` 11,58 · amarillo/`surface` 11,05 · texto de ejes (`text/secondary`)/`surface` 10,40; barras y trazos ≥ 3. Rejilla en `stroke/soft` (decorativa); línea base en `stroke/control` (4,00). Etiquetas del eje X cada 3 períodos en escritorio y cada 6 en móvil; eje Y en soles redondos («S/ 30,000»). La leyenda va en HTML, no en el canvas. El tooltip (`surface/raised`, borde de control, 12 px) aparece con el ratón o el toque y repite fecha, pedidos, bruto, reembolsado y neto; **no es la única vía**: toda la información está en la tabla.

**Librería de gráficos elegida (D-053 D-R4 = C): Chart.js `4.6.1`** (MIT, versión exacta, sin `^`). Comparación medida el 2026-11-28 con `esbuild --bundle --minify` y solo lo que usa el gráfico:

| Criterio | **Chart.js 4.6.1** | uPlot 1.6.32 | Frappe Charts 2.3.0 | ECharts 6.1.0 |
|---|---|---|---|---|
| Licencia | MIT | MIT | MIT | Apache-2.0 |
| Peso (minificado / gzip) | 152 KB / **53 KB** (barras + tooltip; 174 / 61 KB con líneas y leyenda) | 53 KB / 23 KB | 104 KB / 29 KB | 590 KB / 205 KB (a la carta) |
| Barras apiladas | nativo (`stacked`) | requiere un constructor de trazos propio | nativo, con menos opciones | nativo |
| Accesibilidad | canvas sin semántica: `role="img"` + `aria-label` + tabla visible (D-R4) | igual | SVG (mejor árbol), pero sin guía de accesibilidad | módulo `aria` con descripción generada |
| Mantenimiento | 4.6.1 (2026-10-22); 4.6.2 (2026-11-23); uso muy extendido | última versión 2025-03 | 2.3.0 (2026-11-21); comunidad menor | 6.1.0 (2026-05) |
| Isla TypeScript en una sola página, sin CDN | sí: `import('chart.js')` dinámico, empaquetado por Vite, con tipos propios | sí | sí | sí, pero pesado |
| Temas con los tokens | opciones de color y fuente leídas de las variables CSS con `getComputedStyle` | igual | CSS en SVG (cómodo) | tema propio |
| `prefers-reduced-motion` | `animation: false` y `transitions` desactivadas (se lee con `matchMedia`) | no anima por defecto | `animate: 0` | `animation: false` |

Decisión: **Chart.js**, por el equilibrio entre peso razonable, barras apiladas nativas, tipos en TypeScript, mantenimiento activo y documentación suficiente para el tema y el movimiento. Se fija **4.6.1** y no 4.6.2 porque esta última tiene 5 días (la 4.6.1, más de un mes); la dependencia transitiva `@kurkle/color` queda en el `package-lock.json`. uPlot es más ligero pero obligaría a escribir el apilado, el tooltip y la leyenda; Frappe es cómodo de tematizar pero tiene menos funciones y comunidad; ECharts pesa casi cuatro veces más para un solo gráfico. Se registran solo `BarController`, `BarElement`, `CategoryScale`, `LinearScale` y `Tooltip` (sin `Legend`: la leyenda es HTML).

**Isla del gráfico (para T-167).** `SalesChart.astro` renderiza un `<figure>` con la leyenda HTML, un `<canvas role="img" aria-label="…">` y el pie accesible; está oculto (`hidden`) hasta que la isla se inicializa. El `<script>` de Astro de ese componente carga `src/islands/sales-chart.ts` con `IntersectionObserver` (equivalente a `client:visible`) y esta hace `await import('chart.js')`: la librería solo viaja en `/admin/reportes` y nunca bloquea el primer pintado. Sin JavaScript o con un fallo de carga el gráfico no aparece y la tabla de ventas sigue siendo la lectura completa. Los datos llegan del servidor en `data-series` (JSON de `series[]`, ya tipado); `lib/admin/report-chart.ts` los convierte en etiquetas y conjuntos de datos **sin sumar ni restar importes** (neto = `net.amount`, reembolsado = `refunded.amount`).

**Revisión (DESIGN.md §9):** tema oscuro del backoffice y tokens del archivo; contraste medido arriba; foco heredado de los componentes (anillo amarillo de 2 px); objetivos de 40–44 px; sin color como único canal (estados con punto y texto; barras con forma); texto ≥ 12 px (cabeceras en mayúsculas) y 14 px en tablas; sin sombras. **Pendiente de dibujar:** hover y pulsado de los componentes (ya listado en BRIEF §14) y la tableta (768–1024: el armazón actual pasa a barra, no dibujado).

### 12.9 Inventario y Promociones (T-211…T-216, D-064) — PROPUESTO, pendiente de aprobación escrita del usuario en Figma

> Diseñado el 2026-11-29 por frontend-lead en el archivo `xRC4mg5JmdqlZ6mbv97kGO`, página `backoffice` (`193:13`), en una **sección nueva `backoffice-inv-promo` (`235:2039`)** debajo de lo existente (en vez de una página aparte: así los frames usan como **instancias** los componentes locales de `bo/componentes`, que viven en esa página). URL: `https://www.figma.com/design/xRC4mg5JmdqlZ6mbv97kGO/?node-id=235-2039`. Ningún frame ni componente existente se tocó. Cada frame de escritorio (1440) es un clon del armazón de `bo/03-pedidos` (barra lateral, barra superior, migas) con el contenido nuevo; los móviles (375) clonan `bo/06mc`. Todos los colores enlazan a las variables `Semantic` (Dark) y `Backoffice`. Los datos (relojes, SKU, importes, fechas) son **ejemplos coherentes entre sí**; los campos salen de los OpenAPI de `/api/v1/inventory/admin/*` y `/api/v1/promotions/admin/*` (leídos el 2026-11-29). **No se vuelve a consultar lo que consta aquí** (cuota de Figma).

**Componentes de Figma.** Se reutilizan instancias de `Button` (primary, secondary, danger, ghost), `Chip`, `Field` (default, error, multiline), `StatusPill`, `Alert`, `KpiCard` (data), `NavItem` e iconos `icon/*`. **Nuevo en Figma:** el componente local `ConfirmDialog` (`237:4530`, junto a la columna móvil), que corresponde al `ui/ConfirmDialog` ya implementado (T-143). Lo que no es componente (opciones de radio, casillas, `select` y la lista de relojes) se dibujó con marcos y variables y corresponde a `ui/RadioGroup`, `ui/Select` y `ui/Checkbox` del código. El `Field` multilínea del archivo no enlaza sus textos a propiedades de componente (se editan en las capas `label`, `value` y `help`): hueco menor de Figma, sin efecto en el código.

#### Frames (nodos)

| Frame | Nodo | Ruta | Qué muestra |
|---|---|---|---|
| `bo/07-inventario` | `236:2062` | `/admin/inventario` | Umbral de stock bajo («2 unidades disponibles o menos» + «Cambiar»), búsqueda por nombre o SKU, chips de disponibilidad (Todos, Disponible, Stock bajo, Agotado, Bajo pedido), tabla (reloj con SKU y «Borrador», en almacén, reservado, disponible, disponibilidad con punto y texto, chevron) y paginación |
| `bo/07b-inventario-vacio` | `236:2608` | idem | Filtros activos sin resultados: «Sin resultados» y «Limpiar filtros» |
| `bo/07c-inventario-cargando` | `236:2980` | idem | Esqueleto de 7 filas y «Cargando inventario…» (**no se implementa en SSR**, AB-5; es referencia para un botón `loading`) |
| `bo/07d-inventario-error` | `236:3387` | idem | `Alert` de error con «Reintentar»; los filtros se conservan |
| `bo/07e-inventario-umbral-error` | `236:3759` | idem (formulario del umbral) | El umbral en edición con 422: «Escribe un entero de 1 o más.» |
| `bo/08-inventario-detalle` | `237:2489` | `/admin/inventario/[product_id]` | Volver, nombre, SKU y estado de publicación, «Editar producto» (enlace a `/admin/productos/{id}`), aviso de éxito «Movimiento registrado», 4 cifras (`KpiCard`: en almacén, reservado, disponible, disponibilidad), formulario «Registrar movimiento» (tipo con 4 opciones y su ayuda, cantidad, nota) y tabla de movimientos (fecha, motivo, cambio con signo, stock final, nota, registrado por) |
| `bo/08b-inventario-validacion` | `237:3004` | idem | 422 por campo: cantidad 0 y nota obligatoria en la merma |
| `bo/08c-inventario-conflicto-409` | `237:3509` | idem | 409 `stock_reserved`: aviso con `on_hand` y `reserved` del servidor, formulario conservado |
| `bo/08d-inventario-merma-confirmar` | `237:4024` | idem (diálogo modal) | Confirmación de una **merma** con el texto de pérdida irreversible; botón `danger` |
| `bo/08e-inventario-sin-movimientos` | `237:4546` | idem | Reloj bajo pedido sin stock: estado vacío «Sin movimientos todavía» |
| `bo/08f-inventario-detalle-error` | `237:4967` | idem | Error de carga con «Reintentar» (el 404 usa `/404`, RT-B8) |
| `bo/09-promociones` | `239:3021` | `/admin/promociones` | «Nueva promoción», chips de estado (Todas, Activas, Programadas, Vencidas, Desactivadas) y de alcance (Todos, Productos, Categoría, Catálogo), tabla (nombre, descuento, alcance, vigencia en dos líneas, estado, chevron) y paginación |
| `bo/09b-promociones-vacio` | `239:3494` | idem | Sin resultados con el filtro «Vencidas»: «Limpiar filtros» y «Nueva promoción» |
| `bo/09c-promociones-cargando` | `239:3862` | idem | Esqueleto de 5 filas (no se implementa en SSR) |
| `bo/09d-promociones-error` | `239:4250` | idem | `Alert` con «Reintentar» |
| `bo/10-promocion-nueva` | `239:4615` | `/admin/promociones/nueva` | Alta: nombre, tipo (porcentaje o monto fijo), valor, alcance (productos concretos, una categoría, todo el catálogo) con `Select` de categoría, vigencia (comienza, termina) y la nota «Cómo se aplica» (gana el precio menor; nunca se suman) |
| `bo/10b-promocion-editar` | `239:5041` | `/admin/promociones/[promotion_id]` | Edición de una promoción **activa**: aviso `warning` de que los cambios se aplican ya, lista de relojes con casillas, y columna lateral con «Estado» («Desactivar») y «Precios hoy» (lista y vigente, **calculados por el servidor**) |
| `bo/10c-promocion-validacion` | `239:5541` | idem (alta) | 422 por campo: nombre vacío, porcentaje 95, fin anterior al inicio y ningún reloj elegido; resumen «Revisa los campos marcados» |
| `bo/10d-promocion-desactivar` | `239:6013` | idem (diálogo modal) | «Desactivar promoción» con botón primario (es reversible) |
| `bo/07m-inventario` · `bo/08m-inventario-detalle` · `bo/09m-promociones` · `bo/10m-promocion-nueva` | `240:3688` · `240:3938` · `240:4196` · `240:4423` | idem (375) | Móvil: una columna; tablas dentro de una región con desplazamiento horizontal y la pista «Desliza hacia los lados…»; chips con salto de línea; botones a todo el ancho |

#### Vistas: componentes, datos, estados

| Vista | Componentes (existe · nuevo) | Datos y endpoints | Estados |
|---|---|---|---|
| **Inventario, lista** `236:2062` y variantes | existen: `Field`, `Chip`, `Button`, `Pagination`, `EmptyState`, `Notice`, `StatusPill`, `ui/DataTable`, `Icon` · nuevos: `admin/InventoryFilters`, `admin/InventoryTable`, `admin/ThresholdForm` (formulario `POST` de la página) | `GET /inventory/admin/stock?q&status&page&page_size` (`status` ∈ `in_stock`, `low_stock`, `out_of_stock`, `on_request`; `page_size` ≤ 48; orden por SKU) y `GET /inventory/admin/settings` (`low_stock_threshold`), en paralelo; `PATCH /inventory/admin/settings {low_stock_threshold}` (entero ≥ 1). Fila: `name`, `sku`, `product_status`, `on_hand`, `reserved`, `available`, `status` | ● con datos, vacío, cargando (referencia), error, 422 del umbral; ○ filtros en la URL (`?status=&q=`), 403/401 por `adminErrorResponse` |
| **Inventario, detalle** `237:2489` y variantes | existen: `KpiCard`, `RadioGroup`, `Field`, `Textarea`, `Button`, `Notice`, `StatusPill`, `ui/DataTable`, `ui/ConfirmDialog` · nuevos: `admin/StockSummary`, `admin/MovementForm`, `admin/MovementsTable` | `GET /inventory/admin/stock/{product_id}` → `StockItemDetailOut` (cifras + `movements[]`, de 0 a 50, el más reciente primero) y `POST /inventory/admin/stock/{product_id}/movements {kind, quantity, note?}` con `kind` ∈ `entrada`, `ajuste_inventario`, `merma`, `devolucion` (`venta` → 422; solo la registra el sistema). `quantity`: en `ajuste_inventario` es la **cantidad contada** (0 o más; el servidor calcula la diferencia); en los demás, unidades (1 o más). `note`: 1–500 caracteres, obligatoria en `ajuste_inventario` y `merma`. Errores: 422 `validation_error` (`loc` = `["body", campo]`), 422 `no_change` (el ajuste coincide con `on_hand`), 409 `insufficient_stock` o `stock_reserved` (`details.on_hand`, `details.reserved`), 404 | ● con datos, validación, 409, confirmación de merma, sin movimientos, error; ○ éxito (303 con aviso), 422 `no_change` («La cantidad contada coincide con el stock actual; no hay nada que registrar.»), 404 |
| **Promociones, lista** `239:3021` y variantes | existen: `Chip`, `Button`, `Pagination`, `EmptyState`, `Notice`, `StatusPill`, `ui/DataTable` · nuevos: `admin/PromotionFilters`, `admin/PromotionsTable` | `GET /promotions/admin/promotions?status&scope&page&page_size` (`status` ∈ `inactive`, `scheduled`, `active`, `expired`; `scope` ∈ `products`, `category`, `catalog`; `page_size` ≤ 48, 24 por defecto; orden `starts_at` descendente). Fila: `name`, `kind`, `percent_off`, `amount_off` (Money), `scope`, `category {id, slug, name}`, `product_count` (solo `products`), `starts_at`, `ends_at`, `is_active`, `status` (**calculado por el servidor**) | ● con datos, vacío, cargando (referencia), error |
| **Promociones, formulario** `239:4615` y variantes | existen: `Field`, `Select`, `RadioGroup`, `Checkbox`, `Notice`, `Button`, `StatusPill`, `ui/ConfirmDialog` · nuevos: `admin/PromotionForm`, `admin/PromotionProductPicker`, `admin/PromotionStatusPanel` | Crear `POST /promotions/admin/promotions`; leer `GET …/{id}` → `PromotionDetailOut` (`products[]` con `sku`, `name`, `list_price` y `price`; vacío si el alcance no es `products`); editar `PATCH …/{id}`; `POST …/{id}/activate` y `POST …/{id}/deactivate`; apoyos: `GET /catalog/admin/products?page_size=48` (relojes) y `GET /catalog/admin/categories`. Campos: `name` (1–120), `kind` (`percent`, `fixed_amount`), `percent_off` (entero 1–90), `amount_off` (`Money` en céntimos, 1 o más), `scope`, `product_ids` (1–100 distintos, solo `products`), `category_id` (solo `category`), `starts_at` y `ends_at` (UTC; `ends_at` > `starts_at`; al crear, `ends_at` futuro). Errores: 422 `validation_error` por `loc`; 404 | ● alta, edición, validación, desactivar; ○ activar (promoción desactivada), vencida (nota: se edita `ends_at`, R8), 404, 403 |

**Reglas de diseño (el frontend no deduce nada):**
- **Estado de la promoción y disponibilidad vienen del servidor** (`status`, `is_active`, `available`, `status` del stock). El cliente no los calcula. «Activar» se pinta si `is_active` es falso y «Desactivar» si es verdadero; una promoción `expired` con `is_active` verdadero lleva la nota «Para volver a usarla, edita la fecha de fin» (PROMOTIONS-R8).
- **Importes:** `formatMoney` (D-B6 B); el monto fijo se escribe en soles y viaja en céntimos con `parseSoles` (`lib/admin/money.ts`); ningún importe se calcula en el cliente. «Precios hoy» (lista y vigente) son los de `products[]`. Los frames dibujan `S/ 12,500.00` por legibilidad de ejemplo; en la interfaz rige D-B6 B.
- **Fechas:** se muestran `dd/mm/aaaa hh:mm` en `America/Lima` (D-B5). Los campos son `datetime-local` en hora de Lima; un helper tipado los convierte a UTC (+5 h; Lima no tiene horario de verano) sin aritmética de coma flotante.
- **Mapa de estados (color + texto + forma, §12.4), sin variantes nuevas de `StatusPill`:**

| Valor del servidor | Texto | Tono (`PillTone`) | Estilo |
|---|---|---|---|
| `in_stock` | Disponible | `paid` | relleno menta |
| `low_stock` | Stock bajo | `active` | relleno amarillo |
| `out_of_stock` | Agotado | `cancelled` | relleno ciruela |
| `on_request` | Bajo pedido | `transit` | contorno menta sobre `raised` |
| promoción `active` | Activa | `paid` | relleno menta |
| promoción `scheduled` | Programada | `pending` | contorno amarillo |
| promoción `expired` | Vencida | `neutral` | contorno de control, texto secundario |
| promoción `inactive` | Desactivada | `cancelled` | relleno ciruela |

- **Movimientos:** `entrada` «Entrada», `ajuste_inventario` «Ajuste de inventario», `merma` «Merma», `devolucion` «Devolución», `venta` «Venta» (solo lectura). `quantity_delta` con signo (`+4`, `−2`, con el signo menos tipográfico) y `on_hand_after` como «Stock final». `actor_id` se muestra abreviado (8 primeros, como `user_id` en pedidos, H-B4); en `venta`, `order_id` enlaza a `/admin/pedidos/{order_id}` con «Pedido · ver». `note` se pinta como texto (puede llevar saltos de línea).
- **Merma:** el diálogo `bo/08d` confirma con «Se descontarán N unidades de «…» del stock. La merma queda en el historial con tu nota y no se puede deshacer; para corregirla, registra una entrada.» (N es lo que escribió el usuario, no un cálculo). Es el único movimiento con confirmación (D-IP3); sin JavaScript, el formulario se envía directo y el servidor valida.
- **Desactivar una promoción** usa `ConfirmDialog` con tono primario (es reversible); el texto aclara que los pedidos ya creados no cambian (PROMOTIONS-R11).
- **H-B12 (cerrada en el diseño):** el diálogo «Cancelar y reembolsar» de un pedido **pagado** añade el enlace «Registrar la devolución en Inventario» a `/admin/inventario` (lo implementa T-215). Cancelar un pedido pagado sigue sin reponer stock (R15 de orders).

**Accesibilidad (WCAG 2.2 AA).** Heredada de §12.7 (texto menta, marfil y amarillo sobre `surface` ≥ 10; rojo `#FF4D4D`/`surface` 4,67 para el texto de error de 13 px, no usarlo sobre `raised`). Específico de estas pantallas:
- Objetivos: botones de 40 px, controles y chips de 44 px; casillas y radios de 20 px **dentro de una fila de 44 px o más** que es toda la zona pulsable (`<label>`); filas de tabla de 56–64 px con el enlace como único foco.
- Un `h1` por página; tablas con `caption` (visible o `sr-only`), `th scope="col"`, cifras a la derecha y signo explícito en los cambios de stock (`+`/`−`); estado con punto y texto, nunca solo color.
- Formularios: `label` asociado, `aria-describedby` a la ayuda y al error, `aria-invalid`, resumen «Revisa los campos marcados» con `role="alert"` y foco; el 409 en un `Notice` con `role="alert"`; el aviso de éxito con `role="status"`.
- `RadioGroup` dentro de `fieldset` con `legend`; la lista de relojes es un `fieldset` con `legend` y `<input type="checkbox">`; el recuento de seleccionados es `aria-live="polite"`.
- `ConfirmDialog` sobre `<dialog>` (foco atrapado, `Esc` cierra, `aria-labelledby` y `aria-describedby`); el foco vuelve al botón que lo abrió.
- Tablas móviles: región con `overflow-x`, `tabindex="0"` y `aria-label`, con la pista visible (como Reportes, §12.8). `prefers-reduced-motion` sin animaciones propias.
- Sin JavaScript todo funciona (PRG, AB-3); el filtro del selector de relojes es la única mejora progresiva (isla opcional, T-216).

#### Matriz de reutilización (resumen)

| Componente | Estado | Cambio |
|---|---|---|
| `Button`, `Chip`, `Field`, `Select`, `RadioGroup`, `Textarea`, `Checkbox`, `Notice`, `EmptyState`, `Pagination`, `StatusPill`, `DataTable`, `ConfirmDialog`, `KpiCard`, `Icon` | existen | ninguno (el mapa de tonos usa los 7 que hay) |
| `admin/InventoryFilters`, `InventoryTable`, `ThresholdForm`, `StockSummary`, `MovementForm`, `MovementsTable` | nuevos (T-212, T-215) | únicos del backoffice |
| `admin/PromotionFilters`, `PromotionsTable`, `PromotionForm`, `PromotionProductPicker`, `PromotionStatusPanel` | nuevos (T-214, T-216) | únicos del backoffice |

#### Huecos de contrato (no se implementan; propuestas para backend-lead)

| ID | Hueco | Efecto | Tratamiento |
|---|---|---|---|
| H-I1 | El detalle devuelve como máximo los **50** últimos movimientos; no hay ruta paginada ni consulta global | La tabla no pagina; no hay informe de movimientos entre relojes | MVP: «Los últimos 50». Propuesta compatible: `GET /inventory/admin/stock/{id}/movements?page&page_size` |
| H-I2 | `actor_id` sin nombre | «Admin · a1b2c3d4» (8 primeros) | Aceptado para el MVP (como H-B4); ampliar con `actor {id, full_name}` vía un puerto de identity |
| H-I3 | El movimiento `venta` trae `order_id` pero no el número `VAL-…` | El enlace dice «Pedido · ver» | Aceptado; ampliar con `order_number` (compatible) si se quiere |
| H-I4 | `GET /stock` no incluye el umbral | La página hace una segunda llamada a `/settings` en paralelo | Sin cambio |
| H-I5 | El listado de stock no admite `sort` (orden fijo por SKU) | No hay «stock bajo primero»; se usa el filtro | Propuesta compatible: parámetro `sort` |
| H-I6 | No hay vista previa de la diferencia de un `ajuste_inventario` | El texto dice «el servidor calcula la diferencia»; se ve en el historial tras guardar | Aceptado |
| H-P1 | El selector de relojes usa `GET /catalog/admin/products` (≤ 48 por página; `q` de texto completo, no por prefijo, N-12) | Con más de 48 relojes la lista no los alcanza todos | MVP: los primeros 48 con un filtro local (el catálogo semilla tiene 12). Decisión D-IP1 |
| H-P2 | `product_count` es 0 para `category` y `catalog` | La lista dice «Categoría: Clásicos» o «Todo el catálogo» en vez de un recuento | Aceptado (SPEC de promotions: «posterior») |
| H-P3 | No hay vista previa de precios de una promoción nueva | «Precios hoy» solo existe al editar una promoción con alcance `products` (`products[]`) | Aceptado; propuesta: ruta de vista previa (compatible) |
| H-P4 | El `PATCH` valida el resultado completo (R14): cambiar de tipo o de alcance exige enviar el valor nuevo y `null` en el que sobra | El formulario envía el conjunto coherente completo, con `null` explícito | T-213 lo verifica contra el OpenAPI; si el servidor lo rechaza, se escala |
| H-P5 | No hay conflicto entre promociones: gana la de menor precio (R5) y nunca se suman | El «conflicto» del diseño es de **validación** (422) y un aviso de edición en una promoción activa | Sin endpoint nuevo |

**Revisión (DESIGN.md §9):** tema oscuro y tokens del archivo; contraste de §12.7; foco heredado (anillo amarillo de 2 px); objetivos de 40–44 px; sin color como único canal; textos ≥ 12 px; sin sombras. **Pendiente de dibujar:** hover y pulsado (BRIEF §14), la tableta (768–1024) y «Cargando» en móvil (como Reportes).

**Decisiones propuestas (las toma el usuario):** D-IP1 selector de relojes · D-IP2 detalle como ruta y no como panel · D-IP3 confirmación solo en la merma · D-IP4 alcance «Todo el catálogo» · D-IP5 mapa de tonos · D-IP6 campos `datetime-local` en hora de Lima. Ver `docs/modules/ui/STATUS.md` §12.7.

### 12.10 Clientes y Auditoría (T-226, D-069, D-070) — PROPUESTO, sin frames nuevos

> Planificado el 2026-11-29 por frontend-lead. **D-069.4: no se dibuja nada en Figma** y **no se consultó Figma** (cuota): las cuatro vistas reutilizan los patrones aprobados de `bo/03-pedidos` (`197:200`, listado con filtros y `DataTable`) y `bo/04-pedido-detalle` (`199:542`, detalle con `Card`), con el tema `[data-context="backoffice"]` (D-B2). Referencias para la captura de Playwright (1440 y 375): listado ↔ `197:200`/`197:554`/`197:1058` y `213:2208` (móvil); detalle ↔ `199:542`; 403 ↔ `211:3494`. La aprobación visual es la revisión manual del usuario sobre lo implementado. Contratos: identity SPEC §15.6, audit SPEC §13.6 y orders SPEC (ORDERS-R22). Plan y paquetes: `docs/modules/ui/STATUS.md` §13.
> **H-B3 queda resuelta** (el menú pierde «Pronto» en Clientes y Auditoría, D-B1) y **H-B4 se resuelve en parte** (el pedido enlaza al cliente; sigue sin nombre en el pedido).

#### Vistas: componentes, datos, estados

| Vista | Componentes (existe · nuevo) | Datos y endpoints | Estados |
|---|---|---|---|
| **Clientes, lista** `/admin/clientes` (patrón `197:200`) | existen: `Field` (`type="search"`), `Chip`, `Button`, `ui/DataTable`, `StatusPill`, `Pagination`, `EmptyState`, `Notice` · nuevos: `admin/CustomerFilters`, `admin/CustomersTable` | `GET /identity/admin/customers?q&role&page&page_size` (`q` ≤ 100; `role` ∈ `customer`, `admin`; `page_size` 20). Fila: `full_name` (nulo → «Sin nombre»), `email` (nulo → «Sin correo»), `role` (`StatusPill`: Cliente `neutral`, Administrador `transit`), `order_count` (columna «Pedidos», a la derecha), `created_at` (`dd/mm/aaaa hh:mm`, Lima). El nombre es el enlace al detalle (único foco de la fila) | ● con datos; ● vacío sin filtros («Aún no hay clientes»); ● vacío con filtros («No hay clientes con estos filtros» + «Limpiar filtros»); ● página fuera de rango (`items: []` con `total > 0` → «Esta página no existe» + «Ir a la página 1»); ● error 5xx o red → 503 con `Notice` y «Reintentar»; ● 422 de `q` junto al campo; ○ 403 «Sin permiso»; ○ 401 → ingreso; ○ cargando: no se pinta en SSR (AIP-8; referencia `197:778`) |
| **Cliente, detalle** `/admin/clientes/[user_id]` (patrón `199:542`) | existen: `Card`, `DefinitionList` (`columns=2`, `variant="rows"`), `StatusPill`, `TextLink`, `Notice`, `EmptyState`, `Button`, `admin/OrdersTable` (reutilizada tal cual, 5 filas), `Icon` · nuevo: `admin/CustomerProfile` (tarjeta de perfil con los dos enlaces de auditoría) | `GET /identity/admin/customers/{user_id}` → `CustomerDetailOut` (`full_name`, `email`, `phone`, `role`, `birth_date` `YYYY-MM-DD`, `privacy_version`, `privacy_accepted_at`, `marketing_opt_in`, `created_at`) **y, en paralelo**, `GET /orders/admin?user_id=…&page_size=5` (ORDERS-R22). Enlaces: «Ver todos los pedidos» → `/admin/pedidos?user_id=…` (la paginación vive allí: paginar en esta ruta registraría una apertura más cada vez, IDENTITY-R18) · «Ver su actividad» → `/admin/auditoria?actor_id=…` · «Ver quién consultó este perfil» → `/admin/auditoria?entity_type=profile&entity_id=…` · cada pedido → `/admin/pedidos/{order_id}` | ● perfil con datos; ○ campos nulos con texto («No registrado», «Sin correo»); ● pedidos con datos / ● sin pedidos («Este cliente aún no tiene pedidos»); ● error de **solo el bloque de pedidos** (el perfil se muestra y el bloque lleva `Notice` y «Reintentar»); ● 404 (UUID inexistente o que no es UUID → `/404`, sin llamar a la API cuando no es UUID); ● perfil 5xx o red → 503 con `Notice` y «Reintentar»; ○ 403; ○ 401 |
| **Auditoría, lista** `/admin/auditoria` (patrón `197:200`) | existen: `Field` (`date`, `search`, `text`), `Select`, `Chip` (con `removeHref`), `Button`, `ui/DataTable`, `Pagination`, `EmptyState`, `Notice` · nuevos: `admin/AuditFilters`, `admin/AuditTable` | `GET /audit/log?occurred_from&occurred_to&action&entity_type&entity_id&actor_id&actor_q&page&page_size` y `GET /audit/filters` (`actions[]`, `entity_types[]`), **en paralelo**. Fila: `occurred_at` (`dd/mm/aaaa hh:mm`), `action` (etiqueta en español + código), `entity_type` + `entity_id` (enlace a la entidad si es conocida y UUID), `actor` (`name`, `email`; `null` → «Sistema»; perfil sin datos → «Cuenta no disponible» + id abreviado) y `actor_role` (rol al registrar). La acción es el enlace al detalle (único foco de la fila). El listado **no** trae `before` ni `after` | ● con datos; ● vacío sin filtros («El registro está vacío»); ● vacío con filtros («No hay entradas con estos filtros»); ● página fuera de rango; ● error 5xx o red → 503; ● 422 por campo (fechas fuera de 2000–2100, `action` con forma inválida, `entity_id` sin `entity_type`, `actor_q` con caracteres de control o con más de 50 coincidencias) junto a su campo; ○ `GET /audit/filters` falla → la lista sigue y «Acción» y «Entidad» pasan a texto libre; ○ 403; ○ 401; ○ filtro `actor_id` activo → `Chip` «Actor: 3f1c9a2e…» con quitar |
| **Auditoría, detalle** `/admin/auditoria/[entry_id]` (patrón `199:542`) | existen: `Card`, `DefinitionList`, `ui/DataTable`, `TextLink`, `Notice`, `EmptyState`, `Button`, `Icon` · nuevos: `admin/AuditEntryCard`, `admin/AuditChanges` (tabla Campo · Antes · Después) | `GET /audit/log/{entry_id}` → `AuditDetailOut` (lista + `request_id`, `before`, `after`). Un identificador que no es un entero positivo hasta 2⁶³−1 no llega a la API (→ `/404`). Tabla: una fila por clave de la unión de `before` y `after`, orden alfabético; la clave en `<code>`; clave ausente en ese lado → «—» (texto oculto «No existía»); `null` → «Vacío»; booleano → «Sí»/«No»; objeto o lista → JSON con sangría en bloque `<code>`; todo como **texto** (nunca `set:html`) | ● con cambios; ● solo `after` (creación: «Antes» en «—»); ● solo `before`; ● sin cambios guardados (ambos `null`: «Esta entrada no guarda valores»); ● 404 (`/404`); ● 503; ○ 403; ○ 401; ○ valores largos o anidados: desplazamiento horizontal dentro de la región de la tabla |

#### Mapas de texto (solo presentación; lo desconocido se muestra tal cual, nunca se oculta)

| Dato | Texto |
|---|---|
| `role` de cliente | `customer` «Cliente» (`neutral`) · `admin` «Administrador» (`transit`) |
| `actor_role` | `admin` «Administrador» · `customer` «Cliente» · `system` «Sistema» · otro: el valor |
| `action` (en la lista va la etiqueta y debajo el código en `<code>`; el desplegable usa «Etiqueta (código)») | `orders.created` «Pedido creado» · `orders.status_changed` «Cambio de estado del pedido» · `payments.attempt_recorded` «Intento de pago registrado» · `catalog.product_created` «Producto creado» · `catalog.product_published` «Producto publicado» · `catalog.product_unpublished` «Producto despublicado» · `catalog.price_changed` «Precio cambiado» · `catalog.order_policy_changed` «Política de pedido cambiada» · `inventory.stock_adjusted` «Stock ajustado» · `inventory.threshold_changed` «Umbral de stock bajo cambiado» · `promotions.promotion_created` «Promoción creada» · `promotions.promotion_updated` «Promoción modificada» · `promotions.promotion_activated` «Promoción activada» · `promotions.promotion_deactivated` «Promoción desactivada» · `identity.customer_viewed` «Perfil de cliente consultado» · otro: el código |
| `entity_type` (enlace si `entity_id` es UUID) | `order` «Pedido» → `/admin/pedidos/{id}` · `profile` «Perfil» → `/admin/clientes/{id}` · `product` «Producto» → `/admin/productos/{id}` · `promotion` «Promoción» → `/admin/promociones/{id}` · `payment_attempt` «Intento de pago» · `inventory_settings` «Ajustes de inventario» (sin enlace) · otro: el valor |
| Privacidad aceptada | «Versión 2026-11, aceptada el 26/10/2026 15:00» · sin datos: «No registrada» |
| Marketing | `true` «Acepta comunicaciones» · `false` «No acepta comunicaciones» |
| Fecha de nacimiento | `formatDateOnly` («17 de mayo de 1990»): exacta, sin desplazamiento de zona; nula: «No registrada». No se calcula la edad |

#### Privacidad en pantalla (PV-1…PV-9; Ley 29733, RNF10; los comprueba QA)

- **PV-1 Sin caché:** las cuatro páginas, y sus respuestas 403, 404, 422 y 503 (incluidos los `rewrite`), llevan `Cache-Control: private, no-store`. Teléfono, fecha de nacimiento, correo y nombres no pasan por ninguna caché ni por la bfcache del navegador.
- **PV-2 Nada oculto:** sin islas ni JavaScript de cliente en estas vistas (todo es SSR y formularios `GET`). El HTML no contiene un dato personal que no se vea: nada en `data-*`, `hidden`, `<script type="application/json">`, `<meta>`, `title` o `aria-label`; la fecha de nacimiento aparece una sola vez y formateada (el ISO `1990-05-17` no está en el HTML); `preferences` no se pide ni existe. El teléfono es texto, no un enlace `tel:`.
- **PV-3 URL:** solo viajan UUID, enteros de entrada, códigos de acción/entidad, fechas de filtro y páginas. **Los términos `q` y `actor_q` son lo único que puede ser personal** y solo viven en la URL de la propia lista que los escribe (D-CL1); nunca se copian al detalle: `?volver=` se reconstruye con una lista blanca **sin `q` ni `actor_q`**.
- **PV-4 `<title>` y migas:** el detalle de cliente usa «Cliente» como `h1` y `title`, sin nombre ni correo; los datos personales solo están en el cuerpo, dentro de la tarjeta de perfil.
- **PV-5 Una apertura, una lectura:** el detalle llama a `GET …/customers/{id}` una sola vez por solicitud y sin reintentos automáticos; los enlaces a ese detalle llevan `data-astro-prefetch="false"` (hoy `prefetch` no está activo en `astro.config`; si se activa, un prefetch registraría una apertura que nadie hizo). Recargar o «Reintentar» abre de nuevo y queda registrado (IDENTITY-R18): por eso el aviso de la pantalla.
- **PV-6 Aviso (D-CL2):** bajo el `h1` del detalle: «Abrir este perfil queda registrado en la auditoría.»
- **PV-7 Texto, nunca HTML:** nombres, correos, notas y todo `before`/`after` se pintan escapados; los mensajes de `ApiError` no se muestran (RT-IP2, RT-B9).
- **PV-8 Sin registros:** nada de esto va a `console` ni a logs (RT-B7); los errores se traducen por `code`, `type` y `loc`.
- **PV-9 Autorización:** el rol real lo decide el backend; `requireAdmin` y `adminErrorResponse` son comodidad (D-050). El `user_id` de la ruta nunca es la identidad del solicitante.

#### Accesibilidad (WCAG 2.2 AA; hereda §12.7 y §12.9)

Un `h1` por página («Clientes», «Cliente», «Auditoría», «Entrada de auditoría»); tablas con `caption`, `th scope="col"` y cifras a la derecha; el enlace de la fila es el único foco; filtros en un `<form role="search">` con `label` asociado, error por campo con `aria-describedby` y `aria-invalid`; chips de rol como enlaces con `aria-current`; el rol y el actor nunca solo con color; en el detalle de auditoría la tabla de cambios lleva `caption` «Campos modificados» y los valores largos van en una región con `tabindex="0"` y `aria-label`; objetivos de 40–44 px; sin animaciones propias. Se verifican con axe a 1280 y 375, y a 320 sin desbordar.

#### Matriz de reutilización (resumen)

| Componente | Estado | Cambio |
|---|---|---|
| `Field`, `Select`, `Chip` (+`removeHref`), `Button`, `ui/DataTable`, `StatusPill`, `Pagination`, `EmptyState`, `Notice`, `Card`, `DefinitionList`, `TextLink`, `Icon`, `admin/OrdersTable` | existen | ninguno (los 7 tonos de `StatusPill` bastan: sin variantes nuevas) |
| `admin/CustomerFilters`, `CustomersTable`, `CustomerProfile` (T-226d, T-226e) | nuevos | únicos de Clientes: no hay otro listado de personas |
| `admin/AuditFilters`, `AuditTable`, `AuditEntryCard`, `AuditChanges` (T-226f, T-226g) | nuevos | únicos de Auditoría |
| `admin/OrderFilters`, `OrderDelivery`, `pages/admin/pedidos/index` (T-226c) | existen | cambio **aditivo**: filtro `user_id` con `Chip` «Cliente» removible; enlace «Ver cliente» en «Cuenta del cliente» |
| Genéricos nuevos en `ui/` | ninguno | la tabla de antes y después es `DataTable` con celdas propias; si otra vista pidiera lo mismo, se extrae entonces |

#### Huecos y riesgos

| ID | Hueco | Tratamiento |
|---|---|---|
| H-C1 | El listado de pedidos y su detalle siguen sin nombre ni correo de la cuenta (H-B4) | Aceptado: enlace «Ver cliente» al detalle; propuesta compatible para backend-lead: `customer {full_name}` en el resumen del pedido |
| H-C2 | Abrir el detalle es una lectura **con efecto** (una fila de auditoría por `GET`, IDENTITY-R18): recarga, «Reintentar», cerrar y volver o un prefetch la repiten | Mitigado en la interfaz (PV-5, PV-6, paginación de pedidos fuera del detalle); aceptado por D-069.3 |
| H-C3 | El listado de clientes no ordena ni busca por teléfono; `page` ≤ 1000 | MVP: orden fijo (más reciente primero) y búsqueda por nombre o correo |
| H-C4 | `entry_id` es un entero de hasta 2⁶³−1 y JavaScript solo representa con exactitud hasta 2⁵³−1 | El identificador de la ruta es texto y se reenvía tal cual a la API; el `id` del JSON se usa solo como número de fila hasta 2⁵³ (el registro no llegará a ese tamaño) |
| H-C5 | Leer el registro no deja rastro (R-T225-2) | Backend; fuera del frontend |
| H-C6 | `before` y `after` son JSON libre (puede traer importes en céntimos o fechas UTC) | Se muestran tal como se guardaron, sin interpretar; formatearlos exigiría un contrato por acción |
| H-C7 | Búsqueda de actor con más de 50 coincidencias → 422 `too_many_matches` | Mensaje junto al campo «Actor»: «Hay demasiadas coincidencias. Escribe más del nombre o el correo.» |

**Decisiones propuestas (las toma el usuario):** D-CL1 dónde viaja el término de búsqueda · D-CL2 aviso en pantalla de que abrir un perfil queda registrado. Ver `docs/modules/ui/STATUS.md` §13.7.
