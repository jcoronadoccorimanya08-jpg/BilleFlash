import { describe, expect, it } from 'vitest';
import { cortePayload, dataSig, excelData, isScriptUrl } from '../src/lib/excel';
import { sanitizeState } from '../src/lib/sanitize';
import type { AppState } from '../src/lib/types';

function st(): AppState {
  return {
    schema: 1,
    settings: { startDate: '2026-11-01', rate: 3.45, usdRate: 3.4, quincena: { amount: 800, saving: 100, days: 15 }, carryStart: 0, discreet: false, theme: 'system', autoLockMinutes: 1, createdAt: '' },
    accounts: [
      { id: 'ef', name: 'Efectivo', currency: 'BOB', kind: 'efectivo', balance: 100 },
      { id: 'pe', name: 'Banco soles', currency: 'PEN', kind: 'banco', balance: 50 },
    ],
    expenses: [
      { id: 'e2', date: '2026-11-29', time: '13:10', desc: 'Pasaje', amount: 2, accountId: 'ef' },
      { id: 'e1', date: '2026-11-29', time: '12:30', desc: 'Almuerzo', amount: 15.5, accountId: 'ef', forgot: true },
    ],
    incomes: [{ id: 'q1', date: '2026-11-15', time: '09:00', desc: 'Quincena', amount: 800, accountId: 'ef', quincena: { saving: 100 } }],
    transfers: [],
    days: {},
    debts: [
      { id: 'd1', dir: 'me-deben', person: 'Amigo', currency: 'PEN', amount: 20, payments: [{ date: '2026-11-20', amount: 5 }] },
      { id: 'd2', dir: 'debo', person: 'Tienda', currency: 'BOB', amount: 10, payments: [{ date: '2026-11-20', amount: 10 }] },
    ],
    bills: [{ id: 'net', name: 'Internet', amount: 249, currency: 'BOB', kind: 'mensual', nextDue: '2026-12-30', source: 'mio', paid: [{ date: '2026-11-29', due: '2026-11-30', amount: 249, accountId: 'ef', time: '10:00' }] }],
    shots: [],
    goals: [],
    team: [],
  };
}

describe('Pasar a mi Excel', () => {
  it('gastos, ingresos y pagos van completos y en orden de fecha y hora, con nombres que se leen', () => {
    const d = excelData(st());
    expect(d.gastos.map((g) => g.id)).toEqual(['e1', 'e2']);
    expect(d.gastos[0]).toMatchObject({ desc: 'Almuerzo', categoria: 'Comida', monto: 15.5, moneda: 'Bs', cuenta: 'Efectivo', olvidado: true });
    expect(d.ingresos[0]).toMatchObject({ tipo: 'Quincena', ahorro: 100 });
    expect(d.pagos[0]).toMatchObject({ id: 'net:2026-11-29:2026-11-30:0', pago: 'Internet', vence: '2026-11-30', origen: 'Mis cuentas', meses: 1 });
  });

  it('la firma cambia solo si cambió algo', () => {
    const a = st();
    const s1 = dataSig(excelData(a));
    expect(dataSig(excelData(st()))).toBe(s1);
    a.expenses[0]!.amount = 3;
    expect(dataSig(excelData(a))).not.toBe(s1);
  });

  it('el corte usa tu misma fórmula: en mano + te deben − debes, en Bs, soles y dólares', () => {
    const c = cortePayload(st(), '2026-11-29', '14:05');
    // En mano: 100 + 50 × 3,45 = 272,50 Bs. Te deben: 15 S/ = 51,75 Bs. Debes: 0 (ya pagado).
    expect(c.enManoBs).toBe(272.5);
    expect(c.meDebenBs).toBe(51.75);
    expect(c.debo).toEqual([]);
    expect(c.capitalBs).toBe(324.25);
    expect(c.capitalPen).toBe(93.99);
    expect(c.capitalUsd).toBe(27.64);
    expect(c.meDeben).toEqual([{ nombre: 'Amigo', monto: 15, moneda: 'S/' }]);
  });

  it('solo acepta un enlace de Apps Script y se guarda dentro de tus datos', () => {
    const url = 'https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec';
    expect(isScriptUrl(url)).toBe(true);
    expect(isScriptUrl('https://evil.example.com/exec')).toBe(false);
    const raw = st();
    raw.settings.excel = { url, token: 'a'.repeat(36), sentAt: '2026-11-29T14:05:00.000Z' };
    expect(sanitizeState(JSON.parse(JSON.stringify(raw)))!.settings.excel).toEqual(raw.settings.excel);
    raw.settings.excel = { url: 'https://evil.example.com/exec', token: 'a'.repeat(36) };
    expect(sanitizeState(JSON.parse(JSON.stringify(raw)))!.settings.excel).toBeUndefined();
  });
});
