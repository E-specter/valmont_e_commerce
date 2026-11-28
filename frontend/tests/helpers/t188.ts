// Ayudantes de T-188 (cliente, almacén y ruta del asistente). Respuestas válidas según assistant SPEC §7 y variantes hostiles.
export const TAG_A = '0123456789abcdef';
export const TAG_B = 'fedcba9876543210';
export const money = (amount: number) => ({ amount, currency: 'PEN' });

export const card = (over: Record<string, unknown> = {}) => ({
  slug: 'demo-automatico-001',
  name: 'Valmont Aurora',
  price: money(1850000),
  original_price: null,
  availability: { status: 'in_stock', lead_time_days: null },
  image: { url: 'https://cdn.example.test/a.jpg', alt: 'Reloj automático' },
  reason: 'Automático y de 40 mm, dentro de tu presupuesto.',
  matches: ['budget', 'movement'],
  ...over,
});

export const taste = (over: Record<string, unknown> = {}) => ({
  key: 'style',
  value: 'elegant',
  status: 'inferred',
  evidence: 'Pediste algo elegante',
  expires_at: '2027-05-27T12:00:00Z',
  updated_at: '2026-11-28T12:00:00Z',
  ...over,
});

export const reply = (over: Record<string, unknown> = {}) => ({
  mode: 'recommendations',
  message: 'Te propongo dos relojes dentro de tu presupuesto.',
  cards: [card()],
  tastes: [taste()],
  quick_replies: ['Caja de acero', 'Oro rosa'],
  out_of_scope: false,
  degraded: false,
  degraded_reason: null,
  ...over,
});

export const state = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  account_tag: TAG_A,
  notice: { current_version: 'v1', accepted_version: null, accepted_at: null },
  care: { available: false, topics: [] },
  taste_count: 0,
  has_conversation: false,
  ...over,
});

export const storedMessage = (over: Record<string, unknown> = {}) => ({
  role: 'user',
  content: 'Busco un reloj elegante',
  at: '2026-11-28T12:00:00Z',
  cards: [] as unknown[],
  ...over,
});

export const conversation = (over: Record<string, unknown> = {}) => ({
  mode: 'product',
  product_slug: null,
  messages: [storedMessage(), storedMessage({ role: 'assistant', content: 'Con gusto', cards: [card()] })],
  updated_at: '2026-11-28T12:00:00Z',
  expires_at: '2026-11-29T12:00:00Z',
  ...over,
});

/** Textos que, insertados como HTML, ejecutarían código. Deben viajar siempre como texto. */
export const XSS_PAYLOADS = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  'javascript:alert(document.cookie)',
  '"><svg onload=alert(1)>',
  '<a href="javascript:alert(1)">pulsa</a>',
];
