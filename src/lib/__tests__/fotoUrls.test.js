import { describe, it, expect, beforeEach, vi } from 'vitest';
import { getFotoUrl, forgetFotoUrl, _resetFotoUrlCache, FOTOS_BUCKET } from '../fotoUrls.js';

// Mock mínimo de supabase.storage para URLs firmadas.
function mockSupabase(impl) {
  const createSignedUrl = vi.fn(impl);
  const from = vi.fn(() => ({ createSignedUrl }));
  return { supabase: { storage: { from } }, createSignedUrl, from };
}

describe('fotos privadas — URLs firmadas', () => {
  beforeEach(() => _resetFotoUrlCache());

  it('pide una URL firmada (no pública) al bucket de fotos, con caducidad', async () => {
    const { supabase, createSignedUrl, from } = mockSupabase(async (path) => ({
      data: { signedUrl: `https://x/sign/${path}?token=abc` }, error: null,
    }));

    const url = await getFotoUrl('animales/a1/f1.jpg', { supabase });

    expect(url).toBe('https://x/sign/animales/a1/f1.jpg?token=abc');
    expect(from).toHaveBeenCalledWith(FOTOS_BUCKET);
    expect(createSignedUrl).toHaveBeenCalledWith('animales/a1/f1.jpg', 3600);
  });

  it('reutiliza la URL mientras no esté por caducar y la renueva al final', async () => {
    let n = 0;
    const { supabase, createSignedUrl } = mockSupabase(async () => ({
      data: { signedUrl: `https://x/sign/${++n}` }, error: null,
    }));
    let t = 1_000_000;
    const now = () => t;

    expect(await getFotoUrl('p.jpg', { supabase, now })).toBe('https://x/sign/1');
    t += 30 * 60 * 1000; // 30 min después: sigue vigente
    expect(await getFotoUrl('p.jpg', { supabase, now })).toBe('https://x/sign/1');
    t += 26 * 60 * 1000; // a 4 min de caducar: se renueva
    expect(await getFotoUrl('p.jpg', { supabase, now })).toBe('https://x/sign/2');
    expect(createSignedUrl).toHaveBeenCalledTimes(2);
  });

  it('una sola petición para muchas filas que piden la misma foto a la vez', async () => {
    const { supabase, createSignedUrl } = mockSupabase(async () => ({
      data: { signedUrl: 'https://x/sign/1' }, error: null,
    }));
    const urls = await Promise.all([1, 2, 3, 4].map(() => getFotoUrl('p.jpg', { supabase })));
    expect(new Set(urls)).toEqual(new Set(['https://x/sign/1']));
    expect(createSignedUrl).toHaveBeenCalledTimes(1);
  });

  it('sin permiso o sin red devuelve null en vez de romper la pantalla', async () => {
    const denied = mockSupabase(async () => ({ data: null, error: { message: 'Object not found' } }));
    expect(await getFotoUrl('p.jpg', { supabase: denied.supabase })).toBeNull();

    const offline = mockSupabase(async () => { throw new TypeError('Failed to fetch'); });
    expect(await getFotoUrl('q.jpg', { supabase: offline.supabase })).toBeNull();

    expect(await getFotoUrl(null, { supabase: denied.supabase })).toBeNull();
  });

  it('forgetFotoUrl obliga a pedir una nueva', async () => {
    const { supabase, createSignedUrl } = mockSupabase(async () => ({
      data: { signedUrl: 'https://x/sign/1' }, error: null,
    }));
    await getFotoUrl('p.jpg', { supabase });
    forgetFotoUrl('p.jpg');
    await getFotoUrl('p.jpg', { supabase });
    expect(createSignedUrl).toHaveBeenCalledTimes(2);
  });
});
