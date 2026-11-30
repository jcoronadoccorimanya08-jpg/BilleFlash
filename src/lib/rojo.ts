/**
 * Rojo, el asistente de voz de la laptop (pedido de la persona, 30/11/2026).
 *
 * En la computadora, el MISMO resumen que va al widget de Rachas se manda también a Rojo, que corre en esa
 * misma laptop (http://127.0.0.1:8765): no sale a internet. Así Rojo puede contestar «¿cómo va mi racha?».
 * Nunca en el celular ni en la tablet. Mientras la app está abierta se repite cada minuto (por si Rojo se
 * prendió después o se reinició). Si Rojo está apagado, no pasa nada. Chrome pide permiso una vez para que
 * la página hable con «apps de este dispositivo» (la página /rojo.html del sitio ayuda a darlo).
 */
const ROJO = 'http://127.0.0.1:8765/apps';
/** Cada cuánto se repite el último resumen mientras la app está abierta. */
export const AVISO_MS = 60_000;
const ultimo = new Map<string, string>();
const enviado = new Map<string, string>();
let reloj: ReturnType<typeof setInterval> | null = null;

/** Laptop o computadora (no celular ni tablet). */
export function isLaptop(ua: string): boolean {
  return !/Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

function mandar(kind: string, siempre: boolean): void {
  const msg = ultimo.get(kind);
  if (msg === undefined || (!siempre && enviado.get(kind) === msg)) return;
  enviado.set(kind, msg);
  try {
    fetch(ROJO, { method: 'POST', mode: 'no-cors', body: msg, keepalive: true }).catch(() => enviado.delete(kind));
  } catch {
    enviado.delete(kind);
  }
}

/** Manda el mensaje a Rojo (por tipo: «widget», «pagos»…): enseguida si cambió, y otra vez cada minuto. */
export function sendToRojo(msg: string, kind = 'widget'): void {
  if (typeof navigator === 'undefined' || typeof fetch === 'undefined' || !isLaptop(navigator.userAgent)) return;
  ultimo.set(kind, msg);
  mandar(kind, false);
  if (reloj === null && typeof setInterval === 'function') {
    reloj = setInterval(() => {
      for (const k of ultimo.keys()) mandar(k, true);
    }, AVISO_MS);
  }
}

/** Solo para las pruebas. */
export function resetRojo(): void {
  ultimo.clear();
  enviado.clear();
  if (reloj !== null) {
    clearInterval(reloj);
    reloj = null;
  }
}
