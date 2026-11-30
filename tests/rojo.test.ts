import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AVISO_MS, isLaptop, resetRojo, sendToRojo } from '../src/lib/rojo';

const LAPTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0 Safari/537.36';
const CELULAR = 'Mozilla/5.0 (Linux; Android 14; SM-A546E) Chrome/142.0 Mobile Safari/537.36';

describe('Rojo, el asistente de la laptop', () => {
  const calls: unknown[][] = [];
  beforeEach(() => {
    resetRojo();
    calls.length = 0;
    vi.stubGlobal('fetch', (...a: unknown[]) => {
      calls.push(a);
      return Promise.resolve(new Response(null));
    });
  });
  afterEach(() => {
    resetRojo();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('en la laptop manda el resumen a 127.0.0.1, una sola vez mientras no cambie', () => {
    vi.stubGlobal('navigator', { userAgent: LAPTOP });
    sendToRojo('{"a":1}');
    sendToRojo('{"a":1}');
    sendToRojo('{"a":2}');
    expect(calls).toHaveLength(2);
    expect(calls[0]![0]).toBe('http://127.0.0.1:8765/apps');
    expect((calls[0]![1] as RequestInit).body).toBe('{"a":1}');
    expect((calls[1]![1] as RequestInit).body).toBe('{"a":2}');
  });

  it('mientras la app está abierta, repite lo último cada minuto (por si Rojo se prendió después)', () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { userAgent: LAPTOP });
    sendToRojo('{"a":1}');
    sendToRojo('{"p":1}', 'pagos');
    expect(calls).toHaveLength(2);
    vi.advanceTimersByTime(AVISO_MS);
    expect(calls).toHaveLength(4);
    vi.advanceTimersByTime(AVISO_MS);
    expect(calls.slice(4).map((c) => (c[1] as RequestInit).body)).toEqual(['{"a":1}', '{"p":1}']);
  });

  it('en el celular no manda nada, ni ahora ni después', () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { userAgent: CELULAR });
    sendToRojo('{"a":1}');
    vi.advanceTimersByTime(AVISO_MS * 3);
    expect(calls).toHaveLength(0);
  });

  it('reconoce la laptop y el celular', () => {
    expect(isLaptop('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(true);
    expect(isLaptop('Mozilla/5.0 (Linux; Android 14) Mobile')).toBe(false);
    expect(isLaptop('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)')).toBe(false);
  });
});
