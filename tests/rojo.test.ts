import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isLaptop, resetRojo, sendToRojo } from '../src/lib/rojo';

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
  afterEach(() => vi.unstubAllGlobals());

  it('en la laptop manda el resumen a 127.0.0.1, una sola vez mientras no cambie', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0 Safari/537.36' });
    sendToRojo('{"a":1}');
    sendToRojo('{"a":1}');
    sendToRojo('{"a":2}');
    expect(calls).toHaveLength(2);
    expect(calls[0]![0]).toBe('http://127.0.0.1:8765/apps');
    expect((calls[0]![1] as RequestInit).body).toBe('{"a":1}');
    expect((calls[1]![1] as RequestInit).body).toBe('{"a":2}');
  });

  it('en el celular no manda nada', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-A546E) Chrome/142.0 Mobile Safari/537.36' });
    sendToRojo('{"a":1}');
    expect(calls).toHaveLength(0);
  });

  it('reconoce la laptop y el celular', () => {
    expect(isLaptop('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(true);
    expect(isLaptop('Mozilla/5.0 (Linux; Android 14) Mobile')).toBe(false);
    expect(isLaptop('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)')).toBe(false);
  });
});
