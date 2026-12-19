import { describe, it, expect } from 'vitest';
import { localDateIso } from '../dates.js';

describe('Arreglo 3 — fechas en hora local', () => {
  it('a las 7:30 pm sigue siendo el mismo día (toISOString daba el día siguiente en México)', () => {
    const tarde = new Date(2026, 11, 19, 19, 30); // 19 dic 2026, 7:30 pm hora local
    expect(localDateIso(tarde)).toBe('2026-12-19');
  });

  it('justo antes de medianoche y en la madrugada', () => {
    expect(localDateIso(new Date(2026, 0, 31, 23, 59))).toBe('2026-01-31');
    expect(localDateIso(new Date(2026, 1, 1, 0, 1))).toBe('2026-02-01');
  });

  it('rellena mes y día con cero', () => {
    expect(localDateIso(new Date(2026, 2, 5, 12, 0))).toBe('2026-03-05');
  });
});
