/** Sincronización de esta app (ver sync.ts). */
import { applyRemoteState, onCommit, realStateForSync, setSyncCode } from './store';
import { createSync } from './sync';
import type { AppState } from './types';

export const sync = createSync<AppState>({
  app: 'billeflash',
  getState: realStateForSync,
  getCode: (s) => s.settings.syncCode,
  // Tu código se queda (si llegó otro estado, igual sigue usando el mismo código).
  // Tu código se queda; y tu Excel también, si llegó de una versión vieja que no lo conoce.
  applyRemote: (s) => {
    const local = realStateForSync()?.settings;
    const excel = s.settings.excel ?? local?.excel;
    applyRemoteState({ ...s, settings: { ...s.settings, syncCode: local?.syncCode ?? s.settings.syncCode, ...(excel ? { excel } : {}) } });
  },
  additive: ['balance', 'saved'],
  hasData: (s) => s.expenses.length + s.incomes.length + s.transfers.length > 0 || s.bills.some((b) => b.paid.length > 0) || s.debts.some((d) => d.payments.length > 0),
  onCommit,
});

/** Primer dispositivo: crea la caja con lo de aquí. */
export function linkSync(code: string) {
  sync.reset();
  setSyncCode(code);
  void sync.syncNow();
}

/** Otro dispositivo: solo se vincula si con ese código ya hay algo (si no, lo escribiste mal). */
export async function joinSync(code: string): Promise<boolean> {
  if (!(await sync.exists(code))) return false;
  linkSync(code);
  return true;
}

export const syncCardProps = {
  onSet: linkSync,
  onJoin: joinSync,
  onOff: () => unlinkSync(),
  onNow: () => void sync.syncNow(),
  onChoose: (pick: 'cloud' | 'mine') => void sync.choose(pick),
  onUndo: () => void sync.undo(),
  onDropUndo: () => sync.dropUndo(),
};

export function unlinkSync() {
  setSyncCode(undefined);
  sync.reset();
}
