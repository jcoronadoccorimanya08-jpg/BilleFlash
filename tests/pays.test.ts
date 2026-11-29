import { describe, expect, it } from 'vitest';
import type { AppState } from '../src/lib/types';
import { paysMessage } from '../src/lib/widget';

function st(discreet = false): AppState {
  return {
    schema: 1,
    settings: { startDate: '2026-11-01', rate: 3.45, quincena: { amount: 800, saving: 100, days: 15 }, carryStart: 0, savingAccountId: 'ahorro', discreet, theme: 'system', autoLockMinutes: 1, createdAt: '' },
    accounts: [],
    expenses: [],
    incomes: [],
    transfers: [],
    days: {},
    debts: [],
    bills: [
      { id: 'net', name: 'Internet', amount: 249, currency: 'BOB', kind: 'mensual', nextDue: '2026-11-30', source: 'mio', paid: [] },
      { id: 'luz', name: 'Luz', amount: 83.6, currency: 'BOB', kind: 'recibo', nextDue: '2026-12-02', source: 'depa', paid: [] },
      { id: 'vieja', name: 'Atrasado', amount: 10, currency: 'BOB', kind: 'mensual', nextDue: '2026-11-20', source: 'mio', paid: [] },
      { id: 'lejos', name: 'Lejos', amount: 10, currency: 'BOB', kind: 'mensual', nextDue: '2027-02-01', source: 'mio', paid: [] },
      { id: 'sin', name: 'Sin recibo', amount: 10, currency: 'BOB', kind: 'recibo', source: 'mio', paid: [] },
    ],
    shots: [],
    goals: [],
    team: [],
  };
}

describe('pagos de mañana para Rachas', () => {
  const now = new Date('2026-11-29T10:00:00-04:00');
  it('manda los pagos de los próximos 31 días, en orden', () => {
    const o = JSON.parse(paysMessage(st(), now));
    expect(o).toMatchObject({ v: 1, app: 'billeflash', kind: 'pagos' });
    expect(o.list.map((x: { n: string }) => x.n)).toEqual(['Internet', 'Luz']);
    expect(o.list[0].d).toBe('2026-11-30');
    expect(o.list[0].a).toMatch(/249/);
  });
  it('en modo discreto, sin montos', () => {
    const o = JSON.parse(paysMessage(st(true), now));
    expect(o.list.every((x: { a: unknown }) => x.a === null)).toBe(true);
  });
});
