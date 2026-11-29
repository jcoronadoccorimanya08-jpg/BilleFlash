/**
 * BilleFlash → tu Google Sheets («Pasar a mi Excel», 1.11).
 *
 * Se pega una sola vez en tu archivo (Extensiones → Apps Script) y se publica como «Aplicación web».
 * Qué hace, en TU MISMO archivo:
 *  - «Gastos (BilleFlash)», «Ingresos y quincenas (BilleFlash)» y «Mensualidades (BilleFlash)»: cada cosa que anotas
 *    en BilleFlash, siempre ordenada por fecha y hora. Si la deshaces en la app, aquí queda marcada «Anulado».
 *  - «Corte dd-mm-aa hh.mm»: una hoja nueva cada vez que tocas «Pasar mi corte», con tus cuentas, lo que te deben,
 *    lo que debes y tu capital.
 *  - «Historial (BilleFlash)»: una sola hoja con una fila por corte (y, si lo pides en el menú, tu historial viejo
 *    juntado de todas tus hojas de corte, en orden).
 * NUNCA borra ni cambia tus hojas viejas. No manda nada a ningún lado: solo escribe en este archivo.
 */

var VERSION = 1;
var SHEETS = {
  gastos: 'Gastos (BilleFlash)',
  ingresos: 'Ingresos y quincenas (BilleFlash)',
  pagos: 'Mensualidades (BilleFlash)',
  historial: 'Historial (BilleFlash)',
};
var HEADERS = {
  gastos: ['Fecha', 'Hora', 'Descripción', 'Categoría', 'Monto', 'Moneda', 'Cuenta', 'Olvidado', 'Estado', 'id'],
  ingresos: ['Fecha', 'Hora', 'Descripción', 'Tipo', 'Monto', 'Moneda', 'Cuenta', 'Al ahorro', 'Estado', 'id'],
  pagos: ['Fecha', 'Hora', 'Pago', 'Monto', 'Moneda', 'Cuenta', 'Meses', 'Vencía', 'De dónde', 'Estado', 'id'],
  historial: ['N.°', 'Fecha', 'Hora', 'Capital Bs', 'Capital S/', 'Capital US$', 'Bs por sol', 'Origen', 'Nota'],
};
var BLUE = '#1f4e78';

// ---------------------------------------------------------------- funciones puras (con pruebas)

/** «2026-11-29» + «14:05» → número para ordenar. */
function sortKey(fecha, hora) {
  return String(fecha || '') + ' ' + String(hora || '00:00');
}

/** Firma corta de una fila (para saber si cambió sin depender de cómo Sheets muestra los números). */
function signature(row) {
  var str = JSON.stringify(row);
  var h = 0;
  for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * Qué hacer con una lista que llega de BilleFlash: filas nuevas, filas que cambiaron y filas que ya no están en la app
 * (se marcan «Anulado», no se borran). `existing`: { id: { row, sig, estado } }. La última celda de cada fila es
 * «id|firma» (columna oculta).
 */
function planUpsert(existing, incoming, rowOf) {
  var plan = { add: [], update: [], cancel: [] };
  var seen = {};
  for (var i = 0; i < incoming.length; i++) {
    var item = incoming[i];
    if (!item || !item.id || seen[item.id]) continue;
    seen[item.id] = true;
    var row = rowOf(item);
    var sig = signature(row);
    var full = row.concat(['OK', item.id + '|' + sig]);
    var prev = existing[item.id];
    if (!prev) plan.add.push(full);
    else if (prev.sig !== sig || prev.estado === 'Anulado') plan.update.push({ row: prev.row, values: full });
  }
  for (var id in existing) if (!seen[id] && existing[id].estado !== 'Anulado') plan.cancel.push(existing[id].row);
  return plan;
}

/** «24/102025», «24-10-2025», Date… → «2025-10-24» (o null). Devuelve también si hubo que corregirla. */
function looseDate(v) {
  if (v instanceof Date && !isNaN(v.getTime())) return { iso: isoOf(v), fixed: false };
  if (typeof v !== 'string') return null;
  var d = v.replace(/[^0-9]/g, '');
  var m = v.match(/^\s*(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\s*$/);
  if (m) return { iso: build(m[1], m[2], m[3]), fixed: false };
  if (d.length === 8) return { iso: build(d.slice(0, 2), d.slice(2, 4), d.slice(4)), fixed: true };
  if (d.length === 6) return { iso: build(d.slice(0, 2), d.slice(2, 4), d.slice(4)), fixed: true };
  return null;
}
function build(dd, mm, yy) {
  var y = String(yy).length === 2 ? '20' + yy : String(yy);
  return y + '-' + ('0' + Number(mm)).slice(-2) + '-' + ('0' + Number(dd)).slice(-2);
}
function isoOf(date) {
  return date.getFullYear() + '-' + ('0' + (date.getMonth() + 1)).slice(-2) + '-' + ('0' + date.getDate()).slice(-2);
}
function hhmm(v) {
  if (v instanceof Date && !isNaN(v.getTime())) return ('0' + v.getHours()).slice(-2) + ':' + ('0' + v.getMinutes()).slice(-2);
  if (typeof v === 'number' && v >= 0 && v < 1) {
    var min = Math.round(v * 24 * 60);
    return ('0' + Math.floor(min / 60)).slice(-2) + ':' + ('0' + (min % 60)).slice(-2);
  }
  return typeof v === 'string' ? v.trim() : '';
}

/**
 * Junta las tablas de historial de todas tus hojas de corte (cada una con N.°, hora, fecha, soles, Bs, dólares).
 * `tables`: en el orden de tus hojas (la más nueva al final, que gana si un N.° cambió). Recupera los registros que
 * se perdieron al copiar hojas y marca lo que conviene revisar. Devuelve filas en orden de N.°.
 */
function mergeHistory(tables) {
  var byKey = {};
  var order = [];
  for (var t = 0; t < tables.length; t++) {
    var counts = {};
    for (var i = 0; i < tables[t].length; i++) {
      var r = tables[t][i];
      var n = Number(r.n);
      if (!isFinite(n) || n <= 0) continue;
      counts[n] = (counts[n] || 0) + 1;
      var key = n + '#' + counts[n];
      if (!byKey[key]) order.push(key);
      byKey[key] = r;
    }
  }
  var rows = order.map(function (k) {
    var r = byKey[k];
    var d = looseDate(r.fecha);
    var notes = [];
    if (k.split('#')[1] !== '1') notes.push('N.° repetido: revisa cuál vale');
    if (!d) notes.push('Fecha ilegible');
    else if (d.fixed) notes.push('Fecha corregida (decía «' + r.fecha + '»)');
    if (r.nota) notes.push(String(r.nota));
    return { n: Number(r.n), fecha: d ? d.iso : '', hora: hhmm(r.hora), pen: num(r.pen), bs: num(r.bs), usd: num(r.usd), notes: notes };
  });
  rows.sort(function (a, b) {
    return a.n - b.n;
  });
  for (var j = 1; j < rows.length - 1; j++) {
    var p = rows[j - 1].fecha;
    var c = rows[j].fecha;
    var q = rows[j + 1].fecha;
    if (c && p && q && p <= q && (c < p || c > q)) rows[j].notes.push('Fecha fuera de orden: revísala');
  }
  return rows;
}
function num(v) {
  var n = typeof v === 'number' ? v : parseFloat(String(v || '').replace(',', '.'));
  return isFinite(n) ? Math.round(n * 100) / 100 : '';
}

// ---------------------------------------------------------------- web: lo que manda BilleFlash

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var props = PropertiesService.getScriptProperties();
    var token = props.getProperty('token');
    if (!body.token || String(body.token).length < 16) return out({ ok: false, error: 'sin-clave' });
    // La primera vez que BilleFlash se conecta, su clave queda guardada aquí; después solo esa clave puede escribir.
    if (!token) props.setProperty('token', String(body.token));
    else if (token !== String(body.token)) return out({ ok: false, error: 'otra-clave' });
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (body.kind === 'ping') return out({ ok: true, version: VERSION, file: ss.getName() });
    if (body.kind === 'datos') {
      var res = {};
      res.gastos = upsertSheet(ss, 'gastos', body.gastos || [], rowGasto);
      res.ingresos = upsertSheet(ss, 'ingresos', body.ingresos || [], rowIngreso);
      res.pagos = upsertSheet(ss, 'pagos', body.pagos || [], rowPago);
      return out({ ok: true, res: res });
    }
    if (body.kind === 'corte') return out({ ok: true, sheet: writeCorte(ss, body.corte) });
    return out({ ok: false, error: 'tipo-desconocido' });
  } catch (err) {
    return out({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return out({ ok: true, app: 'billeflash', version: VERSION });
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function money(v) {
  var n = Number(v);
  return isFinite(n) ? Math.round(n * 100) / 100 : '';
}
function rowGasto(g) {
  return [String(g.fecha), String(g.hora || ''), String(g.desc || ''), String(g.categoria || ''), money(g.monto), String(g.moneda || ''), String(g.cuenta || ''), g.olvidado ? 'Sí' : ''];
}
function rowIngreso(i) {
  return [String(i.fecha), String(i.hora || ''), String(i.desc || ''), String(i.tipo || ''), money(i.monto), String(i.moneda || ''), String(i.cuenta || ''), i.ahorro ? money(i.ahorro) : ''];
}
function rowPago(p) {
  return [String(p.fecha), String(p.hora || ''), String(p.pago || ''), money(p.monto), String(p.moneda || ''), String(p.cuenta || ''), Number(p.meses) || 1, String(p.vence || ''), String(p.origen || '')];
}
/** Columnas que van como texto (fechas y horas en «2026-11-29» y «14:05»: así se ordenan bien). */
var TEXT_COLS = { gastos: [1, 2], ingresos: [1, 2], pagos: [1, 2, 8], historial: [2, 3] };
var MONEY_COLS = { gastos: [5], ingresos: [5, 8], pagos: [4], historial: [4, 5, 6] };

function sheetFor(ss, kind) {
  var name = SHEETS[kind];
  var sh = ss.getSheetByName(name);
  if (sh) return sh;
  sh = ss.insertSheet(name);
  var h = HEADERS[kind];
  sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setFontColor('#ffffff').setBackground(BLUE);
  sh.setFrozenRows(1);
  (TEXT_COLS[kind] || []).forEach(function (c) {
    sh.getRange(2, c, sh.getMaxRows() - 1, 1).setNumberFormat('@');
  });
  (MONEY_COLS[kind] || []).forEach(function (c) {
    sh.getRange(2, c, sh.getMaxRows() - 1, 1).setNumberFormat('#,##0.00');
  });
  if (kind !== 'historial') sh.hideColumns(h.length); // «id|firma»: solo para no repetir filas
  return sh;
}

/** Agrega, actualiza o marca «Anulado» y deja todo ordenado por fecha y hora. Nunca borra filas. */
function upsertSheet(ss, kind, items, rowOf) {
  var sh = sheetFor(ss, kind);
  var width = HEADERS[kind].length;
  var last = sh.getLastRow();
  var data = last > 1 ? sh.getRange(2, width - 1, last - 1, 2).getValues() : [];
  var existing = {};
  for (var i = 0; i < data.length; i++) {
    var cell = String(data[i][1] || '');
    if (!cell) continue;
    var cut = cell.lastIndexOf('|');
    var id = cut > 0 ? cell.slice(0, cut) : cell;
    existing[id] = { row: i + 2, sig: cut > 0 ? cell.slice(cut + 1) : '', estado: String(data[i][0] || '') };
  }
  var plan = planUpsert(existing, items, rowOf);
  plan.update.forEach(function (u) {
    sh.getRange(u.row, 1, 1, width).setValues([u.values]).setFontLine('none').setFontColor(null);
  });
  plan.cancel.forEach(function (r) {
    sh.getRange(r, width - 1).setValue('Anulado');
    sh.getRange(r, 1, 1, width - 1).setFontLine('line-through').setFontColor('#9e9e9e');
  });
  if (plan.add.length) sh.getRange(sh.getLastRow() + 1, 1, plan.add.length, width).setValues(plan.add);
  // Siempre en orden: fecha y hora (columnas A y B).
  var n = sh.getLastRow() - 1;
  if (n > 1) sh.getRange(2, 1, n, width).sort([{ column: 1, ascending: true }, { column: 2, ascending: true }]);
  return { nuevas: plan.add.length, cambiadas: plan.update.length, anuladas: plan.cancel.length };
}

/** Hoja nueva con tu corte y una fila en el Historial. */
function writeCorte(ss, c) {
  var fecha = c.fecha.split('-');
  var base = 'Corte ' + fecha[2] + '-' + fecha[1] + '-' + fecha[0].slice(2) + ' ' + c.hora.replace(':', '.');
  var name = base;
  for (var k = 2; ss.getSheetByName(name); k++) name = base + ' (' + k + ')';
  var sh = ss.insertSheet(name);
  sh.setColumnWidth(1, 240);
  sh.setColumnWidths(2, 3, 110);
  var rows = [];
  var styles = [];
  function title(t) {
    rows.push([t, '', '', '']);
    styles.push('title');
  }
  function line(a, b, cc, d) {
    rows.push([a, b === undefined ? '' : b, cc === undefined ? '' : cc, d === undefined ? '' : d]);
    styles.push('');
  }
  function head(a, b, cc, d) {
    rows.push([a, b || '', cc || '', d || '']);
    styles.push('head');
  }
  title('CORTE DEL ' + fecha[2] + '-' + fecha[1] + '-' + fecha[0] + ' · ' + c.hora);
  line('Bs por sol', c.tc, '', '');
  if (c.usd) line('Soles por dólar', c.usd, '', '');
  line('', '', '', '');
  head('CUENTA', 'SALDO', 'MONEDA', 'TIPO');
  (c.cuentas || []).forEach(function (a) {
    line(a.nombre, a.saldo, a.moneda, a.tipo);
  });
  line('', '', '', '');
  head('TE DEBEN', 'FALTA', 'MONEDA', '');
  (c.meDeben || []).forEach(function (d) {
    line(d.nombre, d.monto, d.moneda, '');
  });
  line('', '', '', '');
  head('DEBES', 'FALTA', 'MONEDA', '');
  (c.debo || []).forEach(function (d) {
    line(d.nombre, d.monto, d.moneda, '');
  });
  line('', '', '', '');
  head('TU CAPITAL', '', '', '');
  line('En mano (todas tus cuentas)', c.enManoBs, 'Bs', '');
  line('Te deben', c.meDebenBs, 'Bs', '');
  line('Debes', c.deboBs, 'Bs', '');
  line('CAPITAL en bolivianos', c.capitalBs, 'Bs', '');
  line('CAPITAL en soles', c.capitalPen, 'S/', '');
  if (c.capitalUsd !== null && c.capitalUsd !== undefined) line('CAPITAL en dólares', c.capitalUsd, 'US$', '');
  sh.getRange(1, 1, rows.length, 4).setValues(rows);
  for (var i = 0; i < styles.length; i++) {
    if (styles[i] === 'title') sh.getRange(i + 1, 1).setFontWeight('bold').setFontSize(14).setFontColor(BLUE);
    if (styles[i] === 'head') sh.getRange(i + 1, 1, 1, 4).setFontWeight('bold').setFontColor('#ffffff').setBackground(BLUE);
  }
  sh.getRange(1, 2, rows.length, 1).setNumberFormat('#,##0.00');
  sh.getRange(2, 2).setNumberFormat('0.000');

  var hs = sheetFor(ss, 'historial');
  var last = hs.getLastRow();
  var ns = last > 1 ? hs.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return Number(r[0]) || 0; }) : [];
  var next = ns.length ? Math.max.apply(null, ns) + 1 : 1;
  hs.appendRow([next, c.fecha, c.hora, c.capitalBs, c.capitalPen, c.capitalUsd === null || c.capitalUsd === undefined ? '' : c.capitalUsd, c.tc, 'BilleFlash', '']);
  sortHistorial(hs);
  return name;
}

function sortHistorial(hs) {
  var n = hs.getLastRow() - 1;
  if (n > 1) hs.getRange(2, 1, n, HEADERS.historial.length).sort([{ column: 2, ascending: true }, { column: 3, ascending: true }]);
  hs.getRange(2, 4, Math.max(1, n), 3).setNumberFormat('#,##0.00');
}

// ---------------------------------------------------------------- menú: juntar tu historial viejo (una vez)

function onOpen() {
  SpreadsheetApp.getUi().createMenu('BilleFlash').addItem('Juntar mi historial viejo (no borra nada)', 'juntarHistorialViejo').addToUi();
}

/**
 * Busca la tabla de historial (la que empieza con «N.») en todas tus hojas de corte, junta todas las filas (así vuelven
 * los registros que se perdieron al copiar hojas) y las pone en «Historial (BilleFlash)» en orden, con notas de lo que
 * conviene revisar. Tus hojas no se tocan. Si ya lo hiciste, no repite filas.
 */
function juntarHistorialViejo() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tables = [];
  ss.getSheets().forEach(function (sh) {
    if (!/\d{1,2}-\d{1,2}-\d{2}/.test(sh.getName()) || /^Corte /.test(sh.getName())) return;
    var top = sh.getRange(1, 1, Math.min(6, sh.getMaxRows()), Math.min(40, sh.getMaxColumns())).getValues();
    for (var r = 0; r < top.length; r++) {
      for (var c = 0; c < top[r].length; c++) {
        if (typeof top[r][c] === 'string' && /^\s*N\s*[.°º]?\s*$/i.test(top[r][c])) {
          var rows = sh.getRange(r + 2, c + 1, Math.max(1, sh.getLastRow() - r - 1), 6).getValues();
          var t = [];
          for (var i = 0; i < rows.length; i++) {
            if (rows[i][0] === '' || rows[i][0] === null) break;
            t.push({ n: rows[i][0], hora: rows[i][1], fecha: rows[i][2], pen: rows[i][3], bs: rows[i][4], usd: rows[i][5] });
          }
          tables.push(t);
          return;
        }
      }
    }
  });
  var merged = mergeHistory(tables);
  var hs = sheetFor(ss, 'historial');
  var last = hs.getLastRow();
  var have = {};
  if (last > 1)
    hs.getRange(2, 1, last - 1, 8).getValues().forEach(function (r) {
      if (r[7] === 'Tus cortes') have[r[0] + '|' + r[1]] = true;
    });
  var rows = merged
    .filter(function (m) {
      return !have[m.n + '|' + m.fecha];
    })
    .map(function (m) {
      var tc = m.bs && m.pen ? Math.round((m.bs / m.pen) * 1000) / 1000 : '';
      return [m.n, m.fecha, m.hora, m.bs, m.pen, m.usd, tc, 'Tus cortes', m.notes.join(' · ')];
    });
  if (rows.length) hs.getRange(hs.getLastRow() + 1, 1, rows.length, HEADERS.historial.length).setValues(rows);
  sortHistorial(hs);
  SpreadsheetApp.getUi().alert('Listo: ' + rows.length + ' filas de tu historial viejo, en orden. Lo que dice «revisa» en la columna Nota conviene mirarlo.');
}
