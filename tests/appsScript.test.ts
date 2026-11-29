import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

// El código que se pega en Apps Script, cargado tal cual (sin Google: solo sus funciones puras).
const ctx: Record<string, any> = {};
runInNewContext(readFileSync(new URL('../apps-script/Codigo.gs', import.meta.url), 'utf8'), ctx);
const { planUpsert, looseDate, mergeHistory, rowGasto, signature } = ctx as Record<string, any>;

describe('Apps Script: filas sin repetir ni borrar', () => {
  const g = (id: string, monto: number) => ({ id, fecha: '2026-11-29', hora: '12:30', desc: 'Almuerzo', categoria: 'comida', monto, moneda: 'Bs', cuenta: 'Efectivo' });

  it('agrega lo nuevo, actualiza lo que cambió y marca «Anulado» lo que ya no está (nunca borra)', () => {
    const same = rowGasto(g('a', 15));
    const existing = {
      a: { row: 2, sig: signature(same), estado: 'OK' },
      b: { row: 3, sig: 'x', estado: 'OK' },
      c: { row: 4, sig: 'y', estado: 'OK' },
      d: { row: 5, sig: 'z', estado: 'Anulado' },
    };
    const plan = planUpsert(existing, [g('a', 15), g('b', 20), g('e', 9)], rowGasto);
    expect(plan.add).toHaveLength(1);
    expect(plan.add[0].slice(-2)).toEqual(['OK', `e|${signature(rowGasto(g('e', 9)))}`]);
    expect(plan.update.map((u: { row: number }) => u.row)).toEqual([3]);
    expect(plan.cancel).toEqual([4]);
    // Los montos van como número (en Sheets en español «12.5» podría quedar como texto).
    expect(typeof plan.add[0][4]).toBe('number');
  });

  it('si algo anulado vuelve a la app, vuelve a «OK»', () => {
    const plan = planUpsert({ a: { row: 2, sig: signature(rowGasto(g('a', 15))), estado: 'Anulado' } }, [g('a', 15)], rowGasto);
    expect(plan.update).toHaveLength(1);
  });
});

describe('Apps Script: tu historial viejo', () => {
  it('lee fechas mal escritas y avisa que las corrigió', () => {
    expect(looseDate('24/102025')).toEqual({ iso: '2025-10-24', fixed: true });
    expect(looseDate('06/10/2025')).toEqual({ iso: '2025-10-06', fixed: false });
    expect(looseDate('nada')).toBeNull();
  });

  it('junta todas las hojas: recupera lo que se perdió al copiar y marca lo que conviene revisar', () => {
    const vieja = [
      { n: 19, fecha: '05/10/2025', hora: '10:00', pen: 100, bs: 340 },
      { n: 20, fecha: '06/10/2025', hora: '10:00', pen: 110, bs: 374 },
      { n: 21, fecha: '24/102025', hora: '10:00', pen: 120, bs: 408 },
    ];
    const nueva = [
      { n: 19, fecha: '05/10/2025', hora: '10:00', pen: 100, bs: 340 },
      { n: 22, fecha: '14/08/2026', hora: '10:00', pen: 130, bs: 442 },
      { n: 23, fecha: '20/09/2026', hora: '10:00', pen: 140, bs: 476 },
      { n: 23, fecha: '20/09/2026', hora: '11:00', pen: 140, bs: 476, nota: 'suposición' },
      { n: 24, fecha: '27/08/2026', hora: '10:00', pen: 150, bs: 510 },
      { n: 25, fecha: '30/09/2026', hora: '10:00', pen: 160, bs: 544 },
    ];
    const out = mergeHistory([vieja, nueva]);
    expect(out.map((r: { n: number }) => r.n)).toEqual([19, 20, 21, 22, 23, 23, 24, 25]);
    expect(out[2].notes.join()).toContain('Fecha corregida');
    expect(out[5].notes.join()).toContain('N.° repetido');
    expect(out[5].notes.join()).toContain('suposición');
    expect(out[6].notes.join()).toContain('fuera de orden');
  });
});
