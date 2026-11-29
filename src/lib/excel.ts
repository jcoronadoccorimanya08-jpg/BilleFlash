/**
 * «Pasar a mi Excel» (1.11, pedido y aprobado por la persona): manda tus gastos, ingresos y pagos, y tus cortes, a tu
 * propio Google Sheets por un Apps Script que tú pegas en tu archivo (apps-script/Codigo.gs). Es la ÚNICA conexión
 * aparte de la sincronización cifrada, y va SIN cifrar (si no, no podrías leerlo en tu hoja), por HTTPS directo a
 * Google. El enlace del script y su clave se guardan solo dentro de tus datos cifrados.
 *
 * Todo se manda completo cada vez que algo cambió (el script no repite filas: usa el id), así no hace falta una cola:
 * si no hay internet, se manda la próxima vez. Funciones puras salvo `postExcel`.
 */
import { categoryInfo, categoryOf, capital, debtLeft, mainOf, round2 } from './engine';
import type { AppState, Currency, ExcelLink } from './types';

export type { ExcelLink } from './types';

const CUR: Record<Currency, string> = { BOB: 'Bs', PEN: 'S/' };

export function isScriptUrl(url: string): boolean {
  return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/.test(url.trim());
}

export function newToken(): string {
  const b = new Uint8Array(18);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export interface ExcelData {
  gastos: { id: string; fecha: string; hora: string; desc: string; categoria: string; monto: number; moneda: string; cuenta: string; olvidado: boolean }[];
  ingresos: { id: string; fecha: string; hora: string; desc: string; tipo: string; monto: number; moneda: string; cuenta: string; ahorro: number }[];
  pagos: { id: string; fecha: string; hora: string; pago: string; monto: number; moneda: string; cuenta: string; meses: number; vence: string; origen: string }[];
}

/** Todo lo que va a tus hojas de Gastos, Ingresos y quincenas y Mensualidades. */
export function excelData(state: AppState): ExcelData {
  const acc = new Map(state.accounts.map((a) => [a.id, a]));
  const curOf = (id?: string): string => CUR[acc.get(id ?? '')?.currency ?? 'BOB'];
  const gastos = state.expenses.map((e) => ({
    id: e.id,
    fecha: e.date,
    hora: e.time,
    desc: e.desc,
    categoria: categoryInfo(categoryOf(e)).label,
    monto: round2(e.amount),
    moneda: curOf(e.accountId),
    cuenta: acc.get(e.accountId)?.name ?? '',
    olvidado: Boolean(e.forgot),
  }));
  const ingresos = state.incomes.map((i) => ({
    id: i.id,
    fecha: i.date,
    hora: i.time,
    desc: i.desc,
    tipo: i.quincena ? 'Quincena' : 'Ingreso',
    monto: round2(i.amount),
    moneda: curOf(i.accountId),
    cuenta: acc.get(i.accountId)?.name ?? '',
    ahorro: round2(i.quincena?.saving ?? i.kept?.saving ?? 0),
  }));
  const pagos: ExcelData['pagos'] = [];
  for (const b of [...state.bills, ...(state.removedBills ?? [])])
    b.paid.forEach((p, k) =>
      pagos.push({
        id: `${b.id}:${p.date}:${p.due}:${k}`,
        fecha: p.date,
        hora: p.time ?? '',
        pago: b.name,
        monto: round2(p.amount),
        moneda: CUR[b.currency],
        cuenta: p.accountId ? (acc.get(p.accountId)?.name ?? '') : '',
        meses: p.months ?? 1,
        vence: p.due,
        origen: b.source === 'depa' ? 'Plata del depa' : 'Mis cuentas',
      }),
    );
  const byTime = <T extends { fecha: string; hora: string }>(a: T, b: T) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora);
  return { gastos: gastos.sort(byTime), ingresos: ingresos.sort(byTime), pagos: pagos.sort(byTime) };
}

/** Firma corta de lo que se manda (si no cambió, no se vuelve a mandar). */
export function dataSig(d: ExcelData): string {
  const s = JSON.stringify(d);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return `${(h >>> 0).toString(36)}-${s.length}`;
}

export interface Corte {
  fecha: string;
  hora: string;
  tc: number;
  usd: number | null;
  cuentas: { nombre: string; saldo: number; moneda: string; tipo: string }[];
  meDeben: { nombre: string; monto: number; moneda: string }[];
  debo: { nombre: string; monto: number; moneda: string }[];
  enManoBs: number;
  meDebenBs: number;
  deboBs: number;
  capitalBs: number;
  capitalPen: number;
  capitalUsd: number | null;
}

const KIND: Record<string, string> = { efectivo: 'Efectivo', banco: 'Banco', billetera: 'Billetera', ahorro: 'Ahorro' };

/** Tu corte de hoy: cuentas, lo que te deben, lo que debes y tu capital (tu misma fórmula), en Bs, soles y dólares. */
export function cortePayload(state: AppState, fecha: string, hora: string): Corte {
  const rate = state.settings.rate;
  const usd = state.settings.usdRate ?? null;
  const c = capital(state);
  const toBsMain = (n: number) => round2(mainOf(state) === 'PEN' ? n * rate : n);
  const capitalBs = toBsMain(c.capital);
  const capitalPen = round2(capitalBs / rate);
  const open = (dir: 'me-deben' | 'debo') =>
    state.debts.filter((d) => d.dir === dir && debtLeft(d) > 0).map((d) => ({ nombre: d.person, monto: debtLeft(d), moneda: CUR[d.currency] }));
  return {
    fecha,
    hora,
    tc: rate,
    usd,
    cuentas: state.accounts.map((a) => ({ nombre: a.name, saldo: round2(a.balance), moneda: CUR[a.currency], tipo: KIND[a.kind] ?? a.kind })),
    meDeben: open('me-deben'),
    debo: open('debo'),
    enManoBs: toBsMain(c.enMano),
    meDebenBs: toBsMain(c.meDeben),
    deboBs: toBsMain(c.debo),
    capitalBs,
    capitalPen,
    capitalUsd: usd ? round2(capitalPen / usd) : null,
  };
}

export type ExcelResult = { ok: true; [k: string]: unknown } | { ok: false; error: string };

/** Lo manda al script (texto simple: así Chrome no pide permiso extra) y lee su respuesta. */
export async function postExcel(link: Pick<ExcelLink, 'url' | 'token'>, body: Record<string, unknown>, timeoutMs = 25_000): Promise<ExcelResult> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(link.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ v: 1, token: link.token, ...body }),
      redirect: 'follow',
      signal: ctrl.signal,
    });
    if (!res.ok) return { ok: false, error: `http-${res.status}` };
    const j = (await res.json()) as ExcelResult;
    return j && typeof j === 'object' ? j : { ok: false, error: 'respuesta' };
  } catch (e) {
    return { ok: false, error: (e as Error)?.name === 'AbortError' ? 'tiempo' : 'red' };
  } finally {
    window.clearTimeout(t);
  }
}

/** En palabras, sin tecnicismos. */
export function excelError(code: string): string {
  if (code === 'red' || code === 'tiempo') return 'No hay internet (o Google tardó). Se manda solo cuando vuelva.';
  if (code === 'otra-clave') return 'Ese script ya está conectado con otro BilleFlash. Crea una implementación nueva y pega su enlace.';
  if (code.startsWith('http-')) return 'Google no aceptó el envío. Revisa que el script esté publicado para «Cualquier persona».';
  return 'No se pudo pasar a tu Excel. Inténtalo de nuevo en un rato.';
}
