/**
 * «📤 Pasar a mi Excel» (1.11): conectar tu Google Sheets una sola vez, y después pasar tu corte con un toque.
 * Tus gastos, ingresos y pagos llegan solos, ordenados por fecha y hora, en hojas nuevas (tus hojas viejas no se tocan).
 */
import { useState } from 'react';
import scriptCode from '../../apps-script/Codigo.gs?raw';
import { formatShort, localDateOf } from '../lib/dates';
import { excelError, isScriptUrl, newToken, postExcel } from '../lib/excel';
import { autoExcel, sendCorte } from '../lib/excelSync';
import { haptic, toast } from '../lib/feedback';
import { actions } from '../lib/store';
import type { ExcelLink } from '../lib/types';
import { Icon } from './Icon';

const when = (iso?: string) => (iso ? `${formatShort(localDateOf(iso))}, ${new Date(iso).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/La_Paz' })}` : 'todavía no');

export function ExcelCard({ link }: { link?: ExcelLink }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);

  if (!link)
    return (
      <section className="card stack excel-card">
        <p>
          Tus gastos, quincenas y mensualidades llegan <b>solos</b> a tu Google Sheets, siempre ordenados por fecha y hora, y con un toque pasas tu <b>corte</b> (cuentas, deudas y capital) a una hoja nueva con su fila en tu Historial.
        </p>
        <p className="fine">Va directo de tu celular a tu Drive (HTTPS), sin cifrar para que lo puedas leer en la hoja: lo ve quien tenga acceso a tu archivo. Tus hojas viejas no se tocan y el script nunca borra nada.</p>
        <details className="excel-steps">
          <summary>Cómo se conecta (una sola vez, 5 minutos, mejor en la laptop)</summary>
          <ol>
            <li>En Drive abre tu Excel → <b>Archivo → Guardar como Hojas de cálculo de Google</b>. Desde ahora usas ese archivo.</li>
            <li>
              En ese archivo: <b>Extensiones → Apps Script</b>. Borra lo que hay, pega el código (botón de abajo) y guarda (💾).
            </li>
            <li>
              <b>Implementar → Nueva implementación →</b> tipo <b>Aplicación web</b>. «Ejecutar como»: <b>Yo</b>. «Quién tiene acceso»: <b>Cualquier persona</b>. Implementar y dale permiso con tu cuenta (si dice «no verificada»: Configuración avanzada → Ir).
            </li>
            <li>Copia la «URL de la aplicación web» (termina en /exec) y pégala aquí abajo.</li>
            <li>Opcional: en tu archivo sale el menú <b>BilleFlash → Juntar mi historial viejo</b>: junta el historial de todos tus cortes en orden y recupera lo que se perdió al copiar hojas.</li>
          </ol>
          <button
            type="button"
            className="btn block"
            onClick={() =>
              void navigator.clipboard.writeText(scriptCode).then(
                () => toast('Código copiado. Pégalo en Apps Script.', 'success'),
                () => toast('No se pudo copiar. Inténtalo de nuevo.', 'error'),
              )
            }
          >
            <Icon name="copy" size={18} /> Copiar el código del script
          </button>
        </details>
        <label className="lbl-field">
          Enlace de tu script
          <input className="field" value={url} inputMode="url" placeholder="https://script.google.com/macros/s/…/exec" onChange={(e) => setUrl(e.target.value.trim())} />
        </label>
        <button
          type="button"
          className="btn primary block"
          disabled={!isScriptUrl(url) || busy}
          onClick={async () => {
            setBusy(true);
            const next: ExcelLink = { url, token: newToken() };
            const r = await postExcel(next, { kind: 'ping' });
            setBusy(false);
            if (!r.ok) return toast(excelError(r.error), 'error');
            actions.setExcel(next);
            haptic([20, 40, 20]);
            toast(`Conectado a «${String((r as { file?: string }).file ?? 'tu archivo')}». Pasando tus datos…`, 'success');
            void autoExcel(true).then((x) => x && !x.ok && toast(excelError(x.error), 'error'));
          }}
        >
          {busy ? 'Conectando…' : 'Conectar'}
        </button>
        {url && !isScriptUrl(url) && <p className="fine">El enlace tiene que ser el de la aplicación web: empieza con https://script.google.com/macros/s/ y termina en /exec.</p>}
      </section>
    );

  return (
    <section className="card stack excel-card">
      <p>
        <b>✅ Conectado a tu Google Sheets.</b> <span className="muted">Último envío: {when(link.sentAt)} · último corte: {when(link.lastCorte)}.</span>
      </p>
      <button
        type="button"
        className="btn primary block"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const r = await sendCorte();
          setBusy(false);
          if (!r.ok) return toast(excelError(r.error), 'error');
          haptic([20, 40, 20]);
          toast(`Listo: hoja «${String((r as { sheet?: string }).sheet ?? 'Corte')}» y una fila más en tu Historial.`, 'success');
        }}
      >
        📤 {busy ? 'Pasando…' : 'Pasar mi corte a mi Excel'}
      </button>
      <div className="btn-row">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await autoExcel(true);
            setBusy(false);
            if (r && !r.ok) toast(excelError(r.error), 'error');
            else toast('Gastos, ingresos y pagos al día en tu Excel.', 'success');
          }}
        >
          Enviar todo otra vez
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            actions.setExcel(null);
            toast('Desconectado. Tu archivo queda como está.');
          }}
        >
          Desconectar
        </button>
      </div>
    </section>
  );
}
