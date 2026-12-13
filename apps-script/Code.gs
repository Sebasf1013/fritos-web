/**
 * Fritos de la U — backend en Google Apps Script.
 * Recibe los turnos desde la página web y los escribe en esta hoja de cálculo.
 *
 * Instalación: ver README.md (pasos 1 a 3).
 * Si cambias este archivo, vuelve a implementar: Implementar > Gestionar implementaciones >
 * lápiz > Versión: Nueva versión > Implementar (la URL no cambia).
 */

const SAL = 'fritos-de-la-u-2026';   // Si la cambias, todas las contraseñas deben volver a escribirse.
const HORAS_SESION = 16;             // Cuánto dura la sesión de un trabajador antes de pedir la clave otra vez.

const HOJAS = {
  'Usuarios': ['Cédula', 'Nombre', 'Rol', 'Activo', 'Contraseña nueva', 'Clave (cifrada)'],
  'Turnos': ['ID', 'Fecha', 'Mes', 'Punto', 'Cédula', 'Nombre', 'Entrada', 'Salida', 'Estado',
    'Base billetes', 'Base monedas', 'Horas', 'Horas cierre', 'Mano de obra', 'Varios', 'Extras', 'Nota extras',
    'Ventas', 'Pago proveedor', 'Dinero total', 'QR', 'Efectivo esperado', 'Billetes contados', 'Monedas contadas',
    'Diferencia caja', 'Resultado', 'Nota', 'Datos (no editar)'],
  'Inventario': ['ID turno', 'Fecha', 'Mes', 'Punto', 'Nombre', 'Producto', 'Recibí', 'Llegó', 'Quedan', 'Vendidos',
    'Precio venta', 'Total venta', 'Precio proveedor', 'Total proveedor'],
  'Insumos': ['ID turno', 'Fecha', 'Punto', 'Nombre', 'Código', 'Insumo', 'Cantidad'],
  'Diario': ['Fecha', 'Mes', 'Punto', 'Turnos', 'Ventas', 'Mano de obra', 'Varios y extras', 'Proveedor', 'Domicilio',
    'Resultado', 'QR', 'Efectivo final', 'Esperado (QR + efectivo)', 'Real en banco', 'Descuadre', 'Dif. caja trabajadores', 'Semana'],
  'Movimientos': ['Fecha', 'Mes', 'Tipo', 'Descripción', 'Monto'],
  'Pagos proveedor': ['Fecha', 'Mes', 'Quién pagó', 'Monto', 'Nota'],
  'Horario': ['Día', 'Nombre', 'Punto', 'Desde', 'Hasta'],
};
const T = {}; HOJAS['Turnos'].forEach((h, i) => T[h] = i);
const COL_DATOS = HOJAS['Turnos'].length; // última columna (JSON del turno)

/* ===================== Web ===================== */

function doGet() {
  return json_({ ok: true, app: 'Fritos de la U', hora: new Date().toISOString() });
}

function doPost(e) {
  let out;
  try {
    const b = JSON.parse(e.postData.contents);
    out = rutear_(b);
  } catch (err) {
    out = { ok: false, error: 'error', msg: String(err && err.message || err) };
  }
  return json_(out);
}

function rutear_(b) {
  if (b.accion === 'login') return login_(b);
  const u = auth_(b.token);
  if (!u) return { ok: false, error: 'sesion', msg: 'Tu sesión terminó. Ingresa de nuevo.' };
  switch (b.accion) {
    case 'estado': return estado_(u, b);
    case 'iniciar': return conLock_(() => iniciar_(u, b));
    case 'guardar': return conLock_(() => guardar_(u, b, false));
    case 'cerrar': return conLock_(() => guardar_(u, b, true));
  }
  return { ok: false, error: 'accion', msg: 'Acción desconocida' };
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function conLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ===================== Usuarios y sesión ===================== */

const ced_ = v => String(v == null ? '' : v).replace(/\D/g, '');
const norm_ = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

function hex_(bytes) { return bytes.map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join(''); }
function cifrar_(cedula, clave) {
  return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, SAL + ':' + ced_(cedula) + ':' + String(clave), Utilities.Charset.UTF_8));
}

function usuarios_() {
  const v = hoja_('Usuarios').getDataRange().getValues();
  const out = [];
  for (let i = 1; i < v.length; i++) {
    const r = v[i];
    if (!ced_(r[0]) && !r[1]) continue;
    out.push({ cedula: ced_(r[0]), nombre: String(r[1] || '').trim(), rol: norm_(r[2]) === 'admin' ? 'admin' : 'trabajador',
      activo: r[3] !== false && norm_(r[3]) !== 'false' && norm_(r[3]) !== 'no', hash: String(r[5] || ''), fila: i + 1 });
  }
  return out;
}

function secreto_() {
  const p = PropertiesService.getScriptProperties();
  let s = p.getProperty('SECRETO');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('SECRETO', s); }
  return s;
}
function firma_(txt) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(txt, secreto_())).replace(/=+$/, '');
}

function login_(b) {
  const c = ced_(b.cedula);
  const u = usuarios_().find(x => x.cedula === c);
  if (!u || !u.activo || !u.hash || u.hash !== cifrar_(c, b.clave || '')) {
    Utilities.sleep(600);
    return { ok: false, error: 'login', msg: 'Cédula o contraseña incorrecta.' };
  }
  const exp = Date.now() + HORAS_SESION * 3600 * 1000;
  const base = c + '.' + exp;
  return { ok: true, token: base + '.' + firma_(base), usuario: { cedula: c, nombre: u.nombre, rol: u.rol } };
}

function auth_(token) {
  const p = String(token || '').split('.');
  if (p.length !== 3) return null;
  const base = p[0] + '.' + p[1];
  if (firma_(base) !== p[2] || +p[1] < Date.now()) return null;
  const u = usuarios_().find(x => x.cedula === p[0]);
  return u && u.activo ? u : null;
}

/** Cifra las contraseñas escritas en "Contraseña nueva" y borra el texto. */
function cifrarPendientes() {
  const sh = hoja_('Usuarios');
  const v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) {
    const clave = String(v[i][4] || '').trim();
    if (!clave) continue;
    if (!ced_(v[i][0])) { sh.getRange(i + 1, 5).setNote('Primero escribe la cédula en la columna A.'); continue; }
    sh.getRange(i + 1, 6).setValue(cifrar_(v[i][0], clave));
    sh.getRange(i + 1, 5).setValue('').setNote('Contraseña guardada el ' + Utilities.formatDate(new Date(), zona_(), 'dd/MM/yyyy HH:mm'));
  }
}

function onEdit(e) {
  try {
    if (e && e.range && e.range.getSheet().getName() === 'Usuarios' && e.range.getColumn() <= 5 && e.range.getLastColumn() >= 5) cifrarPendientes();
  } catch (err) { /* nada */ }
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Fritos')
    .addItem('Preparar / reparar hojas', 'setup')
    .addItem('Cifrar contraseñas nuevas', 'cifrarPendientes')
    .addItem('Recalcular hoja Diario', 'recalcularDiario')
    .addToUi();
}

/* ===================== Turnos ===================== */

function zona_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone() || 'America/Bogota'; }
function hoy_() { return Utilities.formatDate(new Date(), zona_(), 'yyyy-MM-dd'); }
function ymd_(v) { return v instanceof Date ? Utilities.formatDate(v, zona_(), 'yyyy-MM-dd') : String(v || ''); }
function lunes_(f) { const [y, m, d] = f.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d)); dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7)); return dt.toISOString().slice(0, 10); }
const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
function diaSemana_(f) { const [y, m, d] = f.split('-').map(Number); return DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]; }

function hoja_(n) {
  const sh = SpreadsheetApp.getActive().getSheetByName(n);
  if (!sh) throw new Error('Falta la hoja "' + n + '". Abre la hoja de cálculo y usa el menú Fritos > Preparar hojas.');
  return sh;
}

/** Todos los turnos guardados, con la fila donde está cada uno. */
function turnos_() {
  const sh = hoja_('Turnos');
  const n = sh.getLastRow();
  if (n < 2) return [];
  const v = sh.getRange(2, COL_DATOS, n - 1, 1).getValues();
  const out = [];
  for (let i = 0; i < v.length; i++) {
    try { const t = JSON.parse(v[i][0]); t._fila = i + 2; out.push(t); } catch (e) { /* fila sin datos */ }
  }
  return out;
}

function anterior_(lista, punto, excepto) {
  return lista.filter(t => t.punto === punto && t.estado === 'cerrado' && t.id !== excepto)
    .sort((a, b) => (b.fin || 0) - (a.fin || 0))[0] || null;
}

function horarioHoy_() {
  const sh = SpreadsheetApp.getActive().getSheetByName('Horario');
  if (!sh) return [];
  const dia = diaSemana_(hoy_());
  return sh.getDataRange().getValues().slice(1)
    .filter(r => norm_(r[0]) === dia && r[1])
    .map(r => ({ nombre: String(r[1]).trim(), punto: String(r[2] || ''), desde: hora_(r[3]), hasta: hora_(r[4]) }))
    .sort((a, b) => a.desde.localeCompare(b.desde));
}
function hora_(v) { return v instanceof Date ? Utilities.formatDate(v, zona_(), 'HH:mm') : String(v || ''); }

function publico_(t) { if (!t) return null; const c = Object.assign({}, t); delete c._fila; return c; }

function estado_(u, b) {
  const L = turnos_();
  const mio = L.filter(t => t.cedula === u.cedula && t.estado === 'abierto').sort((a, b) => b.inicio - a.inicio)[0];
  const ant = b.punto ? anterior_(L, b.punto) : null;
  const abiertos = L.filter(t => t.estado === 'abierto' && t.cedula !== u.cedula).map(t => ({ nombre: t.nombre, punto: t.punto, inicio: t.inicio }));
  const mios = L.filter(t => t.cedula === u.cedula && t.estado === 'cerrado').sort((a, b) => b.fin - a.fin).slice(0, 5)
    .map(t => ({ fecha: t.fecha, punto: t.punto, inicio: t.inicio, fin: t.fin, ventas: (t.res || {}).ventas || 0, dif: (t.res || {}).dif || 0 }));
  return {
    ok: true, hoy: hoy_(), usuario: { cedula: u.cedula, nombre: u.nombre, rol: u.rol },
    abierto: publico_(mio),
    anterior: ant ? { nombre: ant.nombre, fecha: ant.fecha, fin: ant.fin, q: ant.q || {} } : null,
    abiertos, horario: horarioHoy_(), recientes: mios,
  };
}

function iniciar_(u, b) {
  const L = turnos_();
  const ya = L.find(t => t.cedula === u.cedula && t.estado === 'abierto');
  if (ya) return { ok: true, turno: publico_(ya) };
  const punto = String(b.punto || '').trim();
  if (!punto) return { ok: false, error: 'datos', msg: 'Elige el punto de venta.' };
  const hoy = hoy_();
  const prev = anterior_(L, punto);
  const variosHoy = L.some(t => t.fecha === hoy && t.punto === punto && (+t.varios || 0) > 0);
  const limpio = o => { const r = {}; Object.keys(o || {}).forEach(k => { if (o[k] !== null && o[k] !== '' && o[k] !== undefined) r[k] = +o[k]; }); return r; };
  const t = {
    id: hoy + '_' + punto.replace(/[^A-Za-z0-9]/g, '') + '_' + u.cedula + '_' + Date.now().toString(36),
    fecha: hoy, punto, cedula: u.cedula, nombre: u.nombre, estado: 'abierto', inicio: Date.now(), fin: null,
    de: prev ? { id: prev.id, nombre: prev.nombre } : null,
    ini: prev ? limpio(prev.q) : {}, lle: {}, q: {}, ins: prev ? limpio(prev.ins) : {},
    baseB: prev && prev.res ? +prev.res.cb || 0 : 0, baseM: prev && prev.res ? +prev.res.cm || 0 : 0,
    horas: null, horasC: 0, varios: variosHoy ? 0 : (+b.varios || 0), extras: 0, notaExtras: '', qr: null, conteo: {}, nota: '', mod: Date.now(),
  };
  const fila = filaTurno_(t, {});
  hoja_('Turnos').appendRow(fila);
  return { ok: true, turno: t };
}

const EDITABLES = ['ini', 'lle', 'q', 'ins', 'baseB', 'baseM', 'horas', 'horasC', 'varios', 'extras', 'notaExtras', 'qr', 'conteo', 'nota'];

function guardar_(u, b, cerrar) {
  const nuevo = b.turno || {};
  const L = turnos_();
  const t = L.find(x => x.id === nuevo.id);
  if (!t) return { ok: false, error: 'datos', msg: 'No encontré ese turno.' };
  if (t.cedula !== u.cedula && u.rol !== 'admin') return { ok: false, error: 'permiso', msg: 'Ese turno no es tuyo.' };
  if (t.estado === 'cerrado') return { ok: false, error: 'cerrado', msg: 'Este turno ya está cerrado.' };
  EDITABLES.forEach(k => { if (k in nuevo) t[k] = nuevo[k]; });
  t.mod = Date.now();
  const r = b.res || {};
  t.res = r;
  if (cerrar) { t.estado = 'cerrado'; t.fin = Date.now(); }
  const fila = t._fila; delete t._fila;
  hoja_('Turnos').getRange(fila, 1, 1, COL_DATOS).setValues([filaTurno_(t, r)]);
  if (cerrar) {
    const lineas = (b.lineas || []).map(l => [t.id, t.fecha, t.fecha.slice(0, 7), t.punto, t.nombre, l.nombre, l.ini, l.lle, l.q, l.v, l.precio, l.v * l.precio, l.costo, l.prov ? l.lle * l.costo : 0]);
    if (lineas.length) agregar_('Inventario', lineas);
    const ins = (b.insumos || []).filter(i => i.cantidad !== null && i.cantidad !== '' && i.cantidad !== undefined)
      .map(i => [t.id, t.fecha, t.punto, t.nombre, i.codigo, i.nombre, +i.cantidad]);
    if (ins.length) agregar_('Insumos', ins);
    actualizarDiario_(t.fecha, t.punto, +b.domicilio || 0, L.map(x => x.id === t.id ? t : x));
  }
  return { ok: true, turno: t };
}

function agregar_(nombre, filas) {
  const sh = hoja_(nombre);
  sh.getRange(sh.getLastRow() + 1, 1, filas.length, filas[0].length).setValues(filas);
}

function filaTurno_(t, r) {
  const n = v => (v === null || v === undefined || v === '') ? '' : +v;
  const f = new Array(COL_DATOS).fill('');
  const set = (h, v) => f[T[h]] = v;
  set('ID', t.id); set('Fecha', t.fecha); set('Mes', t.fecha.slice(0, 7)); set('Punto', t.punto); set('Cédula', t.cedula);
  set('Nombre', t.nombre); set('Entrada', new Date(t.inicio)); set('Salida', t.fin ? new Date(t.fin) : ''); set('Estado', t.estado);
  set('Base billetes', n(t.baseB)); set('Base monedas', n(t.baseM)); set('Horas', n(t.horas)); set('Horas cierre', n(t.horasC));
  set('Mano de obra', n(r.mo)); set('Varios', n(t.varios)); set('Extras', n(t.extras)); set('Nota extras', t.notaExtras || '');
  set('Ventas', n(r.ventas)); set('Pago proveedor', n(r.prov)); set('Dinero total', n(r.total)); set('QR', n(t.qr));
  set('Efectivo esperado', n(r.efe)); set('Billetes contados', n(r.cb)); set('Monedas contadas', n(r.cm));
  set('Diferencia caja', t.estado === 'cerrado' ? n(r.dif) : ''); set('Resultado', n(r.res)); set('Nota', t.nota || '');
  const datos = Object.assign({}, t); delete datos._fila;
  f[COL_DATOS - 1] = JSON.stringify(datos);
  return f;
}

/* ===================== Diario ===================== */

function actualizarDiario_(fecha, punto, domicilio, lista) {
  const L = (lista || turnos_()).filter(t => t.fecha === fecha && t.punto === punto && t.estado === 'cerrado');
  const s = k => L.reduce((a, t) => a + (+(t.res || {})[k] || 0), 0);
  const ultimo = L.slice().sort((a, b) => (b.fin || 0) - (a.fin || 0))[0];
  const llego = L.some(t => (+(t.res || {}).llegoProv || 0) > 0);
  const dom = llego ? domicilio : 0;
  const ventas = s('ventas'), mo = s('mo'), otros = s('otros'), prov = s('prov'), qr = s('qr');
  const efe = ultimo ? +(ultimo.res || {}).cont || 0 : 0;
  const valores = [fecha, fecha.slice(0, 7), punto, L.length, ventas, mo, otros, prov, dom, ventas - mo - otros - prov - dom, qr, efe, qr + efe];

  const sh = hoja_('Diario');
  const v = sh.getDataRange().getValues();
  let fila = 0;
  for (let i = 1; i < v.length; i++) if (ymd_(v[i][0]) === fecha && String(v[i][2]) === punto) { fila = i + 1; break; }
  if (!fila) {
    fila = Math.max(sh.getLastRow(), 1) + 1;
    sh.getRange(fila, 15).setFormula('=IF(N' + fila + '="","",N' + fila + '-M' + fila + ')');
  }
  sh.getRange(fila, 1, 1, 13).setValues([valores]);
  sh.getRange(fila, 16, 1, 2).setValues([[s('dif'), lunes_(fecha)]]);
}

/** Menú: vuelve a calcular toda la hoja Diario a partir de los turnos (respeta "Real en banco"). */
function recalcularDiario() {
  const L = turnos_();
  const sh = hoja_('Diario');
  const v = sh.getDataRange().getValues();
  const dom = {};
  for (let i = 1; i < v.length; i++) dom[ymd_(v[i][0]) + '|' + v[i][2]] = +v[i][8] || 0;
  const claves = {};
  L.filter(t => t.estado === 'cerrado').forEach(t => claves[t.fecha + '|' + t.punto] = 1);
  Object.keys(claves).sort().forEach(k => {
    const [f, p] = k.split('|');
    actualizarDiario_(f, p, dom[k] > 0 ? dom[k] : 10000, L);
  });
}

/* ===================== Preparar hojas ===================== */

function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(HOJAS).forEach(n => {
    let sh = ss.getSheetByName(n);
    if (!sh) sh = ss.insertSheet(n);
    const h = HOJAS[n];
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#c2361f').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  });
  const fmtTexto = (n, cols) => cols.forEach(c => hoja_(n).getRange(2, c, 2000, 1).setNumberFormat('@'));
  fmtTexto('Usuarios', [1, 5]); fmtTexto('Turnos', [3, 5]); fmtTexto('Inventario', [3]); fmtTexto('Diario', [2, 17]); fmtTexto('Horario', [4, 5]);
  hoja_('Turnos').getRange(2, 7, 2000, 2).setNumberFormat('dd/MM/yyyy HH:mm');
  ['Turnos', 'Inventario', 'Insumos', 'Diario', 'Movimientos', 'Pagos proveedor'].forEach(n => hoja_(n).getRange(2, n === 'Diario' || n === 'Movimientos' || n === 'Pagos proveedor' ? 1 : 2, 2000, 1).setNumberFormat('dd/MM/yyyy'));
  const pesos = '"$"#,##0;-"$"#,##0';
  hoja_('Turnos').getRange(2, 10, 2000, 17).setNumberFormat(pesos);
  hoja_('Turnos').getRange(2, 12, 2000, 2).setNumberFormat('0.0');
  hoja_('Inventario').getRange(2, 11, 2000, 4).setNumberFormat(pesos);
  hoja_('Diario').getRange(2, 5, 2000, 12).setNumberFormat(pesos);
  hoja_('Movimientos').getRange(2, 5, 2000, 1).setNumberFormat(pesos);
  hoja_('Pagos proveedor').getRange(2, 4, 2000, 1).setNumberFormat(pesos);
  hoja_('Turnos').hideColumns(COL_DATOS);
  hoja_('Diario').getRange(1, 14).setBackground('#f5b62e').setFontColor('#2b1b10').setNote('Escribe aquí lo que de verdad llegó al banco + el efectivo que recibiste ese día. "Descuadre" se calcula solo.');

  // Mes automático en Movimientos y Pagos proveedor
  const mes = '={"Mes";ARRAYFORMULA(IF(A2:A="","",YEAR(A2:A)&"-"&TEXT(MONTH(A2:A),"00")))}';
  hoja_('Movimientos').getRange('B1').setFormula(mes);
  hoja_('Pagos proveedor').getRange('B1').setFormula(mes);
  hoja_('Movimientos').getRange('E1').setNote('Gastos y repartos en negativo (ej: -140000). Ingresos en positivo.');

  const lista = (vals) => SpreadsheetApp.newDataValidation().requireValueInList(vals, true).setAllowInvalid(true).build();
  hoja_('Usuarios').getRange(2, 3, 300, 1).setDataValidation(lista(['trabajador', 'admin']));
  hoja_('Usuarios').getRange(2, 4, 300, 1).setDataValidation(lista(['Sí', 'No']));
  hoja_('Usuarios').getRange(1, 4).setNote('Sí = puede entrar. No = bloqueado (por ejemplo, si ya no trabaja).');
  hoja_('Usuarios').getRange(1, 5).setNote('Escribe aquí la contraseña del trabajador. Se cifra sola y la celda queda vacía.');
  hoja_('Usuarios').hideColumns(6);
  hoja_('Movimientos').getRange(2, 3, 2000, 1).setDataValidation(lista(['Gasto', 'Ingreso', 'Reparto socios', 'Ajuste']));
  hoja_('Pagos proveedor').getRange(2, 3, 2000, 1).setDataValidation(lista(['Harry (efectivo)', 'Yo (efectivo)', 'Consignación']));
  hoja_('Horario').getRange(2, 1, 500, 1).setDataValidation(lista(['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']));

  // Resumen mensual (cuentas globales + proveedor)
  let r = ss.getSheetByName('Resumen mensual') || ss.insertSheet('Resumen mensual');
  r.clear();
  const hr = ['Mes', 'Ventas', 'Resultado de los días', 'Movimientos (gastos, repartos)', 'Descuadres banco', 'Saldo del mes', 'Ahorro acumulado',
    'Compras al proveedor', 'Pagado al proveedor', 'Saldo proveedor del mes', 'Deuda acumulada proveedor'];
  r.getRange(1, 1, 1, hr.length).setValues([hr]).setFontWeight('bold').setBackground('#c2361f').setFontColor('#ffffff');
  r.setFrozenRows(1);
  r.getRange('A2').setFormula('=IFERROR(SORT(UNIQUE(FILTER({Diario!B2:B;Movimientos!B2:B;\'Pagos proveedor\'!B2:B},{Diario!B2:B;Movimientos!B2:B;\'Pagos proveedor\'!B2:B}<>""))),"")');
  const f = [];
  for (let i = 2; i <= 61; i++) {
    const si = (x) => '=IF($A' + i + '="","",' + x + ')';
    f.push([
      si('SUMIFS(Diario!E:E,Diario!B:B,$A' + i + ')'),
      si('SUMIFS(Diario!J:J,Diario!B:B,$A' + i + ')'),
      si('SUMIFS(Movimientos!E:E,Movimientos!B:B,$A' + i + ')'),
      si('SUMIFS(Diario!O:O,Diario!B:B,$A' + i + ')'),
      si('C' + i + '+D' + i + '+E' + i),
      si('SUM($F$2:F' + i + ')'),
      si('SUMIFS(Diario!H:H,Diario!B:B,$A' + i + ')+SUMIFS(Diario!I:I,Diario!B:B,$A' + i + ')'),
      si('SUMIFS(\'Pagos proveedor\'!D:D,\'Pagos proveedor\'!B:B,$A' + i + ')'),
      si('H' + i + '-I' + i),
      si('SUM($J$2:J' + i + ')'),
    ]);
  }
  r.getRange(2, 2, f.length, 10).setFormulas(f).setNumberFormat(pesos);

  // Semanal
  let s = ss.getSheetByName('Semanal') || ss.insertSheet('Semanal');
  s.clear();
  s.getRange('A1').setFormula('=QUERY(Diario!A1:Q,"select Q, count(A), sum(E), sum(F), sum(G), sum(H), sum(I), sum(J), sum(K), sum(L), sum(P) where Q is not null and Q <> \'\' group by Q order by Q desc label Q \'Semana (lunes)\', count(A) \'Días\', sum(E) \'Ventas\', sum(F) \'Mano de obra\', sum(G) \'Varios y extras\', sum(H) \'Proveedor\', sum(I) \'Domicilios\', sum(J) \'Resultado\', sum(K) \'QR\', sum(L) \'Efectivo\', sum(P) \'Dif. caja\'",1)');
  s.getRange(2, 3, 500, 9).setNumberFormat(pesos);

  // Productos por mes
  let p = ss.getSheetByName('Productos por mes') || ss.insertSheet('Productos por mes');
  p.clear();
  p.getRange('A1').setValue('Unidades que llegaron del proveedor (compras)').setFontWeight('bold');
  p.getRange('A2').setFormula('=IFERROR(QUERY(Inventario!A1:N,"select C, sum(H) where C is not null and C <> \'\' group by C pivot F",1),"Sin datos todavía")');
  p.getRange('A30').setValue('Unidades vendidas').setFontWeight('bold');
  p.getRange('A31').setFormula('=IFERROR(QUERY(Inventario!A1:N,"select C, sum(J) where C is not null and C <> \'\' group by C pivot F",1),"Sin datos todavía")');
  p.getRange('A59').setValue('Total pagado al proveedor por producto ($)').setFontWeight('bold');
  p.getRange('A60').setFormula('=IFERROR(QUERY(Inventario!A1:N,"select C, sum(N) where C is not null and C <> \'\' and N > 0 group by C pivot F",1),"Sin datos todavía")');

  // Datos iniciales
  const u = hoja_('Usuarios');
  if (u.getLastRow() < 2) {
    const nombres = ['Yerly', 'Steward', 'Santiago Pareja', 'Marx', 'Juan José', 'Albert', 'JhonS', 'Campuzano', 'Sofía', 'Vale', 'Sara', 'Isa bio', 'Santiago Ramírez', 'Jerónimo'];
    const filas = nombres.map(n => ['', n, 'trabajador', 'Sí', '', '']);
    filas.unshift(['', 'Harry', 'admin', 'Sí', '', '']);
    u.getRange(2, 1, filas.length, 6).setValues(filas);
  }
  const h = hoja_('Horario');
  if (h.getLastRow() < 2) {
    const H = [
      ['Lunes', 'Yerly', '06:30', '10:00'], ['Lunes', 'Marx', '08:00', '14:00'], ['Lunes', 'Santiago Pareja', '09:00', '13:00'], ['Lunes', 'Juan José', '10:00', '17:00'], ['Lunes', 'Albert', '14:00', '16:00'], ['Lunes', 'Marx', '17:00', '20:00'],
      ['Martes', 'Santiago Pareja', '06:30', '13:00'], ['Martes', 'Yerly', '06:30', '09:00'], ['Martes', 'Steward', '06:30', '12:00'], ['Martes', 'JhonS', '10:00', '20:00'], ['Martes', 'Juan José', '12:00', '14:00'], ['Martes', 'Albert', '14:00', '20:00'],
      ['Miércoles', 'Santiago Pareja', '06:30', '09:00'], ['Miércoles', 'Yerly', '06:30', '09:00'], ['Miércoles', 'Campuzano', '09:00', '16:00'], ['Miércoles', 'Juan José', '10:00', '14:00'], ['Miércoles', 'JhonS', '12:00', '19:00'], ['Miércoles', 'Steward', '14:00', '20:00'], ['Miércoles', 'Marx', '16:00', '19:00'],
      ['Jueves', 'Santiago Pareja', '06:30', '13:00'], ['Jueves', 'Yerly', '06:30', '10:00'], ['Jueves', 'Steward', '06:30', '16:00'], ['Jueves', 'JhonS', '10:00', '20:00'], ['Jueves', 'Albert', '15:00', '17:00'], ['Jueves', 'Yerly', '17:00', '20:00'],
      ['Viernes', 'JhonS', '06:30', '17:00'], ['Viernes', 'Yerly', '06:30', '09:00'], ['Viernes', 'Steward', '06:30', '16:00'], ['Viernes', 'Marx', '07:00', '14:00'], ['Viernes', 'Campuzano', '10:00', '14:00'], ['Viernes', 'Juan José', '10:00', '20:00'], ['Viernes', 'Campuzano', '16:00', '20:00'],
    ].map(x => [x[0], x[1], 'Bloque 19', x[2], x[3]]);
    h.getRange(2, 1, H.length, 5).setValues(H);
  }
  const sobra = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1') || ss.getSheetByName('Hoja1');
  if (sobra && sobra.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sobra);
  secreto_();
}
