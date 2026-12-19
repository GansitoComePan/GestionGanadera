import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createEngine, isTransientError, repairForeignKeys } from '../engine.js';
import { create, update } from '../writes.js';
import { freshDb, dropDb, createMockSupabase } from './helpers.js';

// Envuelve el mock para simular "sin señal": upsert devuelve el error que da
// supabase-js cuando fetch falla, hasta que se pone online = true.
function withConnectivity(supabase) {
  const state = { online: false, upserts: 0 };
  const realFrom = supabase.from;
  supabase.from = (entity) => {
    const t = realFrom(entity);
    return {
      ...t,
      async upsert(payload, opts) {
        state.upserts++;
        if (!state.online) {
          return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
        }
        return t.upsert(payload, opts);
      },
    };
  };
  return state;
}

describe('Arreglo 1 — operaciones que se atoraban para siempre', () => {
  let db;
  beforeEach(() => { db = freshDb(); });
  afterEach(async () => { await dropDb(db); });

  it('una op que quedó en "syncing" (app cerrada a medio push) se sube al reabrir la app', async () => {
    const supabase = createMockSupabase();
    await create(db, 'potreros', { nombre: 'El Bajío' });
    const [op] = await db.outbox.toArray();
    await db.outbox.update(op.id, { status: 'syncing' }); // simula el cierre del navegador

    const engine = createEngine({ db, supabase }); // "reabrir la app"
    await engine.sync();

    expect(supabase._tables.potreros).toHaveLength(1);
    expect(await db.outbox.count()).toBe(0);
  });

  it('sin señal: no cuenta intentos ni cae en dead-letter, y se sube sola cuando vuelve la señal', async () => {
    const supabase = createMockSupabase();
    const net = withConnectivity(supabase);
    const engine = createEngine({ db, supabase, config: { maxRetries: 5, backoffBaseMs: 0 } });

    await create(db, 'potreros', { nombre: 'Sin señal' });
    for (let i = 0; i < 10; i++) await engine.push(); // mucho más que maxRetries

    const [op] = await db.outbox.toArray();
    expect(op.status).toBe('pending');
    expect(op.attempts).toBe(0);

    net.online = true;
    await engine.push();
    expect(supabase._tables.potreros).toHaveLength(1);
    expect(await db.outbox.count()).toBe(0);
  });

  it('sin señal: corta el drenado en la primera op (no martillea la red con el resto)', async () => {
    const supabase = createMockSupabase();
    const net = withConnectivity(supabase);
    const engine = createEngine({ db, supabase });

    await create(db, 'potreros', { nombre: 'A' });
    await create(db, 'potreros', { nombre: 'B' });
    await create(db, 'potreros', { nombre: 'C' });
    const res = await engine.push();

    expect(net.upserts).toBe(1);
    expect(res.transient).toBe(1);
    expect(await db.outbox.where('status').equals('pending').count()).toBe(3);
  });

  it('revive las ops que el bug anterior dejó en dead-letter por falta de red, pero no los rechazos reales', async () => {
    const supabase = createMockSupabase();
    await create(db, 'potreros', { nombre: 'Atorado por red' });
    await create(db, 'potreros', { nombre: 'Duplicado' });
    const [porRed, porRechazo] = await db.outbox.orderBy('id').toArray();
    await db.outbox.update(porRed.id, { status: 'failed', attempts: 5, last_error: 'TypeError: Failed to fetch' });
    await db.outbox.update(porRechazo.id, {
      status: 'failed', attempts: 5,
      last_error: 'duplicate key value violates unique constraint "uq_potreros_nombre_vivo"',
    });

    const engine = createEngine({ db, supabase, config: { maxRetries: 5, backoffBaseMs: 0 } });
    await engine.sync();

    expect(supabase._tables.potreros.map((p) => p.nombre)).toEqual(['Atorado por red']);
    const restantes = await db.outbox.toArray();
    expect(restantes).toHaveLength(1);
    expect(restantes[0].status).toBe('failed'); // el rechazo real sigue visible para corregirlo
  });

  it('isTransientError distingue red/sesión de rechazos reales del server', () => {
    expect(isTransientError({ message: 'TypeError: Failed to fetch', code: '' })).toBe(true);
    expect(isTransientError({ message: 'NetworkError when attempting to fetch resource.' })).toBe(true);
    expect(isTransientError({ message: 'Load failed' })).toBe(true);
    expect(isTransientError({ message: 'JWT expired', code: 'PGRST301' })).toBe(true);
    expect(isTransientError({ message: 'duplicate key value violates unique constraint', code: '23505' })).toBe(false);
    expect(isTransientError({ message: 'insert or update violates foreign key constraint', code: '23503' })).toBe(false);
  });
});

describe('Arreglo 2 — referencias (madre/padre/potrero) en un teléfono nuevo', () => {
  let db;
  beforeEach(() => { db = freshDb(); });
  afterEach(async () => { await dropDb(db); });

  const remotos = () => ({
    potreros: [
      { id: 'srv-pot', client_id: 'cli-pot', nombre: 'La Loma', updated_at: '2026-01-01T12:00:00Z', deleted_at: null },
    ],
    animales: [
      // La cría llega ANTES que su madre (menor updated_at) y su potrero ya
      // existe; madre y potrero vienen con id del server.
      { id: 'srv-cria', client_id: 'cli-cria', categoria: 'cria', madre_id: 'srv-madre', potrero_actual_id: 'srv-pot', updated_at: '2026-01-01T10:00:00Z', deleted_at: null },
      { id: 'srv-madre', client_id: 'cli-madre', categoria: 'vaca', sexo: 'hembra', updated_at: '2026-01-01T11:00:00Z', deleted_at: null },
    ],
  });

  it('tras el pull, madre_id queda con el client_id de la madre (no con el id del server)', async () => {
    const supabase = createMockSupabase(remotos());
    const engine = createEngine({ db, supabase });

    await engine.sync();

    const cria = await db.animales.get('cli-cria');
    expect(cria.madre_id).toBe('cli-madre');
    expect(cria.potrero_actual_id).toBe('cli-pot');
    expect(cria.updated_at).toBe('2026-01-01T10:00:00Z'); // la reparación no altera el LWW
    expect(await db.outbox.count()).toBe(0); // ni encola nada: el server ya estaba bien
  });

  it('una edición de esa cría se sube (antes quedaba en "esperando referencia" para siempre)', async () => {
    const supabase = createMockSupabase(remotos());
    const engine = createEngine({ db, supabase });
    await engine.pull(); // sólo pull: la FK queda con el id del server (estado de los teléfonos ya afectados)

    await update(db, 'animales', 'cli-cria', { nombre: 'Pinta' });
    const res = await engine.push();

    expect(res.pushed).toBe(1);
    expect(res.waitingRef).toBe(0);
    const remota = supabase._tables.animales.find((r) => r.client_id === 'cli-cria');
    expect(remota.nombre).toBe('Pinta');
    expect(remota.madre_id).toBe('srv-madre'); // el server recibe el id real
  });

  it('repairForeignKeys deja intacto lo que ya está bien y lo que aún no se puede resolver', async () => {
    await db.animales.bulkPut([
      { client_id: 'madre', id: 'srv-madre', categoria: 'vaca', updated_at: 't', deleted_at: null },
      { client_id: 'ok', categoria: 'cria', madre_id: 'madre', updated_at: 't', deleted_at: null },
      { client_id: 'huerfana', categoria: 'cria', madre_id: 'srv-desconocida', updated_at: 't', deleted_at: null },
    ]);

    expect(await repairForeignKeys(db)).toBe(0);
    expect((await db.animales.get('ok')).madre_id).toBe('madre');
    expect((await db.animales.get('huerfana')).madre_id).toBe('srv-desconocida');
  });
});
