/**
 * Rojo, el asistente de voz de la laptop (pedido de la persona, 30/11/2026).
 *
 * En la computadora, el MISMO resumen que va al widget de Rachas se manda también a Rojo, que corre en esa
 * misma laptop (http://127.0.0.1:8765): no sale a internet. Así Rojo puede contestar «¿cómo va mi racha?».
 * Nunca en el celular ni en la tablet. Si Rojo está apagado, no pasa nada. Chrome pide permiso una vez para
 * que la página hable con «apps de este dispositivo».
 */
const ROJO = 'http://127.0.0.1:8765/apps';
const sent = new Map<string, string>();

/** Laptop o computadora (no celular ni tablet). */
export function isLaptop(ua: string): boolean {
  return !/Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

/** Manda el mensaje a Rojo, una sola vez mientras no cambie (por tipo: «widget», «pagos»…). */
export function sendToRojo(msg: string, kind = 'widget'): void {
  if (typeof navigator === 'undefined' || typeof fetch === 'undefined' || !isLaptop(navigator.userAgent)) return;
  if (sent.get(kind) === msg) return;
  sent.set(kind, msg);
  try {
    fetch(ROJO, { method: 'POST', mode: 'no-cors', body: msg, keepalive: true }).catch(() => sent.delete(kind));
  } catch {
    sent.delete(kind);
  }
}

/** Solo para las pruebas. */
export function resetRojo(): void {
  sent.clear();
}
