import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { randomUUID } from 'node:crypto';
import { createDb } from '../../../sync/db.js';

// La fila debe pedir una URL FIRMADA (bucket privado), nunca una pública.
vi.mock('../../../lib/fotoUrls.js', () => ({
  getFotoUrl: vi.fn(async (path) => `https://x/sign/${path}?token=t`),
  forgetFotoUrl: vi.fn(),
  FOTOS_BUCKET: 'gestion_ganadera_fotos',
}));

const { AnimalRow } = await import('../AnimalRow.jsx');
const { getFotoUrl } = await import('../../../lib/fotoUrls.js');

describe('AnimalRow — miniatura con bucket privado', () => {
  let db;
  const animal = { client_id: 'a1', arete_local: '7', categoria: 'vaca', sexo: 'hembra', estado_vida: 'activo' };
  beforeEach(() => { db = createDb(`test_${randomUUID()}`); getFotoUrl.mockClear(); });
  afterEach(async () => { db.close(); await db.delete(); });

  it('sin copia local: muestra la URL firmada de Storage', async () => {
    await db.fotos.put({ client_id: 'f1', animal_id: 'a1', storage_path: 'animales/a1/f1.jpg', deleted_at: null });

    const { container } = render(<ul><AnimalRow animal={animal} db={db} /></ul>);

    await waitFor(() => {
      expect(container.querySelector('img.animal-row__thumb')?.getAttribute('src'))
        .toBe('https://x/sign/animales/a1/f1.jpg?token=t');
    });
    expect(getFotoUrl).toHaveBeenCalledWith('animales/a1/f1.jpg');
  });

  it('con copia local (tomada en este teléfono): la usa y no pide nada a Storage', async () => {
    await db.fotos.put({ client_id: 'f1', animal_id: 'a1', storage_path: 'animales/a1/f1.jpg', deleted_at: null });
    await db.fotos_data.put({ client_id: 'f1', data_url: 'data:image/jpeg;base64,AAA' });

    const { container } = render(<ul><AnimalRow animal={animal} db={db} /></ul>);

    await waitFor(() => {
      expect(container.querySelector('img.animal-row__thumb')?.getAttribute('src'))
        .toBe('data:image/jpeg;base64,AAA');
    });
    expect(getFotoUrl).not.toHaveBeenCalled();
  });
});
