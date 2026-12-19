import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { randomUUID } from 'node:crypto';
import { createDb } from '../../../sync/db.js';
import { Dashboard } from '../Dashboard.jsx';

function freshDb() {
  return createDb(`test_${randomUUID()}`);
}

describe('Dashboard', () => {
  let db;
  beforeEach(async () => {
    db = freshDb();
    await db.animales.bulkPut([
      { client_id: 'v1', categoria: 'vaca', estado_vida: 'activo', updated_at: 't', deleted_at: null },
      { client_id: 'v2', categoria: 'vaca', estado_vida: 'activo', updated_at: 't', deleted_at: null },
      { client_id: 'v3', categoria: 'vaca', estado_vida: 'muerto', updated_at: 't', deleted_at: null },
      { client_id: 's1', categoria: 'semental', estado_vida: 'activo', updated_at: 't', deleted_at: null },
    ]);
  });
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('el total y "Por categoría" cuentan sólo animales vivos; los muertos salen en "Por estado"', async () => {
    render(<Dashboard db={db} />);

    const total = await screen.findByText('Animales vivos');
    expect(total.previousSibling).toHaveTextContent('3');

    const vacas = screen.getByText('Vaca');
    expect(vacas.previousSibling).toHaveTextContent('2');

    const muertos = screen.getByText('Muerto');
    expect(muertos.previousSibling).toHaveTextContent('1');
  });
});
