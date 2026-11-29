import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as api from '../../src/lib/api/assistant';
import { arrange, all, card, cleanup, ready, reply, send } from '../helpers/t189';

// T-204 · B7 (auditoría T-193): la imagen de una tarjeta solo se carga si la URL es https://, http:// o una ruta propia «/x».
// Una URL relativa al protocolo («//otro-host/x.jpg») saca la petición del origen y se rechaza.
vi.mock('../../src/lib/api/assistant', async (original) => ({
  ...(await original<typeof import('../../src/lib/api/assistant')>()),
  getState: vi.fn(),
  getConversation: vi.fn(),
  sendMessage: vi.fn(),
  acceptNotice: vi.fn(),
  deleteConversation: vi.fn(),
  listTastes: vi.fn(),
}));

const NONE = 0;

const imagesFor = async (url: string): Promise<string[]> => {
  arrange(api, { reply: reply({ cards: [card({ image: { url, alt: 'Reloj' } })] }) });
  await ready();
  await send('hola');
  return all<HTMLImageElement>('img').map((img) => img.getAttribute('src') ?? '');
};

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe('B7 · SAFE_IMAGE de la tarjeta del asistente', () => {
  test.each(['//otro-host.example.test/x.jpg', '//', '///x.jpg', 'javascript:alert(1)', 'data:image/svg+xml,<svg/>', 'ftp://x/y.jpg', 'x.jpg'])(
    'la URL «%s» no produce imagen',
    async (url) => {
      expect(await imagesFor(url)).toHaveLength(NONE);
    },
  );

  test.each(['/media/a.jpg', '/x', 'https://cdn.example.test/a.jpg', 'http://cdn.example.test/a.jpg'])('la URL «%s» sí produce imagen', async (url) => {
    expect(await imagesFor(url)).toEqual([url]);
  });
});
