/** Manda a tu Excel lo que cambió (solo si lo conectaste). Ver excel.ts. */
import { appDay, clockOf } from './dates';
import { cortePayload, dataSig, excelData, postExcel, type ExcelResult } from './excel';
import { actions, getState } from './store';

let busy = false;

/** Tus gastos, ingresos y pagos: se mandan completos si algo cambió desde el último envío que llegó bien. */
export async function autoExcel(force = false): Promise<ExcelResult | null> {
  const st = getState();
  const link = st?.settings.excel;
  if (!st || !link || busy || (typeof navigator !== 'undefined' && navigator.onLine === false)) return null;
  const data = excelData(st);
  const sig = dataSig(data);
  if (!force && sig === link.sentSig) return null;
  busy = true;
  try {
    const r = await postExcel(link, { kind: 'datos', ...data });
    if (r.ok) actions.markExcel({ sentSig: sig, sentAt: new Date().toISOString() });
    return r;
  } finally {
    busy = false;
  }
}

/** «📤 Pasar mi corte»: una hoja nueva con tu corte y una fila en tu Historial (y, de paso, lo pendiente). */
export async function sendCorte(now: Date = new Date()): Promise<ExcelResult> {
  const st = getState();
  const link = st?.settings.excel;
  if (!st || !link) return { ok: false, error: 'sin-conexion' };
  const r = await postExcel(link, { kind: 'corte', corte: cortePayload(st, appDay(now), clockOf(now)) });
  if (r.ok) {
    actions.markExcel({ lastCorte: now.toISOString() });
    void autoExcel();
  }
  return r;
}
