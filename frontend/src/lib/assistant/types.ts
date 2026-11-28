// Tipos 1:1 con el contrato del asistente (assistant SPEC §7). Los importes son los del servidor (RN-09).
import type { Money } from '../api/http';

export type AssistantMode = 'product' | 'order' | 'recommendations';
export type QuickAction = 'catalog' | 'my_orders' | 'product_info' | 'care';
export type TasteKey =
  | 'budget_min'
  | 'budget_max'
  | 'style'
  | 'usage'
  | 'materials'
  | 'movements'
  | 'case_diameter_mm_min'
  | 'case_diameter_mm_max';
export type TasteStatus = 'confirmed' | 'inferred' | 'rejected';
export type MatchCode = 'budget' | 'material' | 'movement' | 'diameter';

export type Taste = {
  key: TasteKey;
  value: number | string | string[] | null;
  status: TasteStatus;
  evidence: string | null;
  expires_at: string | null;
  updated_at: string;
};

export type ProductCard = {
  slug: string;
  name: string;
  price: Money;
  original_price: Money | null;
  availability: { status: string; lead_time_days: number | null };
  image: { url: string; alt: string } | null;
  reason: string;
  matches: MatchCode[];
};

export type AssistantReply = {
  mode: AssistantMode;
  message: string;
  cards: ProductCard[];
  tastes: Taste[];
  quick_replies: string[];
  out_of_scope: boolean;
  degraded: boolean;
  degraded_reason: string | null;
};

export type AssistantState = {
  enabled: boolean;
  account_tag: string;
  notice: { current_version: string; accepted_version: string | null; accepted_at: string | null };
  care: { available: boolean; topics: { key: string; title: string }[] };
  taste_count: number;
  has_conversation: boolean;
};

export type StoredMessage = { role: 'user' | 'assistant'; content: string; at: string; cards: ProductCard[] };

export type ConversationView = {
  mode: AssistantMode;
  product_slug: string | null;
  messages: StoredMessage[];
  updated_at: string;
  expires_at: string;
};
