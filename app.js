/* Fritos de la U — página de turnos para los trabajadores.
 * Los precios y productos salen de config.js. Los datos se guardan en Google Sheets
 * a través de Google Apps Script (apps-script/Code.gs). */
(() => {
const C = window.FRITOS;
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const $$ = n => (n < 0 ? '−$' : '$') + nf.format(Math.abs(Math.round(+n || 0)));
const sg = n => `<span class="${n < 0 ? 'neg' : n > 0 ? 'pos' : ''}">${$$(n)}</span>`;
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const DN = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dLabel = s => { const [y, m, d] = String(s).split('-').map(Number); const dt = new Date(y, m - 1, d); return DN[dt.getDay()] + ' ' + d + ' ' + MES[m - 1]; };
const prods = () => C.productos.filter(p => p.activo !== false);
const BILLS = C.billetes || [100000, 50000, 20000, 10000, 5000, 2000];
const COINS = C.monedas || [1000, 500, 200, 100, 50];
const LS = {
  get(k) { try { return JSON.parse(localStorage.getItem('fritos.' + k) || 'null'); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem('fritos.' + k) : localStorage.setItem('fritos.' + k, JSON.stringify(v)); } catch {} },
};

let sess = LS.get('sesion');   // {token, usuario}
let E = null;                  // último "estado" del servidor
let T = null;                  // turno abierto que se está editando
let punto = LS.get('punto') || C.puntos[0];

/* ---------- utilidades ---------- */
function toast(m) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.append(t); setTimeout(() => t.remove(), 3000); }
function modal(html) { $('#ov').innerHTML = `<div class="ov"><div class="card">${html}</div></div>`; }
function cerrarModal() { $('#ov').innerHTML = ''; }
function cargando(msg) { $('#main').innerHTML = `<p class="mut">${esc(msg || 'Cargando…')}</p>`; }

async function api(accion, datos = {}) {
  let r;
  try {
    r = await fetch(C.API_URL, { method: 'POST', body: JSON.stringify({ accion, token: sess?.token, ...datos }) });
  } catch (e) { throw new Error('Sin conexión a internet. Intenta de nuevo.'); }
  let j; try { j = await r.json(); } catch { throw new Error('El servidor no respondió bien. Intenta de nuevo.'); }
  if (!j.ok) {
    if (j.error === 'sesion') { salir(j.msg); throw new Error(j.msg); }
    throw new Error(j.msg || 'Error');
  }
  return j;
}

function salir(msg) {
  sess = null; T = null; E = null; LS.set('sesion', null);
  dibujarQuien(); dibujarLogin(); if (msg) toast(msg);
}

function dibujarQuien() {
  const w = $('#who');
  w.innerHTML = sess ? `<span>${esc(sess.usuario.nombre)}</span><button id="out">Salir</button>` : '';
  if (sess) $('#out').onclick = () => {
    if (T && T.estado === 'abierto') { modal(`<h3>¿Salir?</h3><p>Tu turno sigue abierto. Puedes volver a entrar con tu cédula y continuar donde ibas.</p><div class="row"><button id="s1">Cancelar</button><button class="pri" id="s2">Salir</button></div>`); $('#s1').onclick = cerrarModal; $('#s2').onclick = async () => { cerrarModal(); await enviarYa(); salir(); }; }
    else salir();
  };
}

/* ---------- cálculos (los mismos del Excel) ---------- */
function calc(t) {
  const r = C.tarifas; let ventas = 0, prov = 0, llegoProv = 0; const per = {};
  for (const p of C.productos) {
    const ini = +t.ini?.[p.id] || 0, lle = +t.lle?.[p.id] || 0, qv = t.q?.[p.id];
    const tiene = qv !== null && qv !== undefined && qv !== '';
    const v = tiene ? ini + lle - (+qv) : 0;
    per[p.id] = { ini, lle, q: tiene ? +qv : null, v };
    ventas += v * (+p.precio || 0);
    if (p.proveedor) { prov += lle * (+p.costo || 0); llegoProv += lle; }
  }
  const mo = (+t.horas || 0) * r.hora + (+t.horasC || 0) * r.cierre;
  const otros = (+t.varios || 0) + (+t.extras || 0);
  const base = (+t.baseB || 0) + (+t.baseM || 0);
  const total = ventas + base - mo - otros, qr = +t.qr || 0, efe = total - qr;
  let cb = 0, cm = 0;
  for (const d of BILLS) cb += d * (+t.conteo?.[d] || 0);
  for (const d of COINS) cm += d * (+t.conteo?.[d] || 0);
  return { per, ventas, prov, llegoProv, mo, otros, base, total, qr, efe, cb, cm, cont: cb + cm, dif: cb + cm - efe, res: ventas - mo - otros - prov };
}
const resumen = t => { const k = calc(t); const o = { ...k }; delete o.per; return o; };

/* ---------- guardado automático ---------- */
let timer = null, enviando = null, otraVez = false;
function marca(txt) { const s = $('#sv'); if (s) s.textContent = txt; }
function programar() {
  T.mod = Date.now(); LS.set('borrador', T); marca('Guardando…');
  clearTimeout(timer); timer = setTimeout(enviar, 2000);
}
async function enviar() {
  if (!T || T.estado !== 'abierto') return;
  if (enviando) { otraVez = true; return enviando; }
  enviando = (async () => {
    try { await api('guardar', { turno: T, res: resumen(T) }); marca('Guardado ✓'); }
    catch (e) { marca('Sin conexión: quedó guardado en este celular y se enviará al siguiente cambio'); }
  })();
  await enviando; enviando = null;
  if (otraVez) { otraVez = false; return enviar(); }
}
async function enviarYa() { clearTimeout(timer); if (T && T.estado === 'abierto' && LS.get('borrador')?.id === T.id) await enviar(); }

/* ---------- login ---------- */
function dibujarLogin() {
  $('#main').innerHTML = `<div class="login card"><h2>Ingresa a tu turno</h2>
  <form id="lf"><label>Cédula<input id="lc" inputmode="numeric" autocomplete="username" required></label>
  <label style="margin-top:12px">Contraseña<input id="lp" type="password" autocomplete="current-password" required></label>
  <p id="le" class="neg"></p><button class="pri" style="width:100%">Entrar</button></form>
  <p class="mut" style="font-size:14px">¿No tienes contraseña? Pídesela al administrador.</p></div>`;
  $('#lc').focus();
  $('#lf').onsubmit = async e => {
    e.preventDefault(); const b = e.submitter || $('#lf button'); b.disabled = true; $('#le').textContent = '';
    try {
      const j = await api('login', { cedula: $('#lc').value, clave: $('#lp').value });
      sess = { token: j.token, usuario: j.usuario }; LS.set('sesion', sess); dibujarQuien(); await cargar();
    } catch (err) { $('#le').textContent = err.message; b.disabled = false; }
  };
}

/* ---------- inicio ---------- */
async function cargar() {
  cargando('Buscando tu turno…');
  try { E = await api('estado', { punto }); } catch (e) { if (sess) $('#main').innerHTML = `<div class="card"><p class="neg">${esc(e.message)}</p><button id="rt">Reintentar</button></div>`, $('#rt').onclick = cargar; return; }
  if (E.abierto) {
    const b = LS.get('borrador');
    T = (b && b.id === E.abierto.id && (b.mod || 0) > (E.abierto.mod || 0)) ? b : E.abierto;
    dibujarTurno(); if (T === b) enviar();
  } else { T = null; LS.set('borrador', null); dibujarInicio(); }
}

function dibujarInicio() {
  const n = E.usuario.nombre.split(' ')[0];
  const mio = E.horario.filter(h => h.nombre.toLowerCase() === E.usuario.nombre.toLowerCase());
  const ant = E.anterior;
  const otros = E.abiertos.filter(a => a.punto === punto);
  $('#main').innerHTML = `<h2>Hola, ${esc(n)}</h2>
  <p class="mut">${dLabel(E.hoy)} · ${mio.length ? 'Tu horario hoy: ' + mio.map(h => esc(h.desde + '–' + h.hasta + ' (' + h.punto + ')')).join(', ') : 'Hoy no tienes horario asignado.'}</p>
  <div class="grid"><div class="card"><h3>Iniciar turno</h3>
   <label>Punto de venta<select id="pt">${C.puntos.map(p => `<option ${p === punto ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
   ${otros.length ? `<p class="neg">${otros.map(o => esc(o.nombre)).join(', ')} todavía tiene el turno abierto aquí. Lo ideal es que cierre primero para que te pase el inventario y la caja.</p>` : ''}
   <p>${ant ? `Recibes de <b>${esc(ant.nombre)}</b>, que cerró el ${dLabel(ant.fecha)} a las ${hm(ant.fin)}. Su inventario y su caja quedan cargados como tu punto de partida.` : 'No hay un turno anterior en este punto: empiezas con el inventario en cero.'}</p>
   ${ant ? `<p class="mut" style="font-size:14px">${prods().filter(p => (+ant.q[p.id] || 0) > 0).map(p => esc(p.nombre) + ': ' + ant.q[p.id]).join(' · ') || 'Sin productos'}</p>` : ''}
   <button class="pri" id="go" style="width:100%">Iniciar mi turno</button></div>
  <div class="card"><h3>Horario de hoy</h3>${E.horario.length ? `<table><tbody>${E.horario.map(h => `<tr><td>${esc(h.nombre)}</td><td>${esc(h.punto)}</td><td>${esc(h.desde)}–${esc(h.hasta)}</td></tr>`).join('')}</tbody></table>` : '<p class="mut">Sin horario para hoy.</p>'}</div></div>
  ${E.recientes.length ? `<div class="card"><h3>Mis últimos cierres</h3><table><thead><tr><th>Fecha</th><th>Punto</th><th>Ventas</th><th>Caja</th></tr></thead><tbody>${E.recientes.map(r => `<tr><td>${dLabel(r.fecha)} <small>${hm(r.inicio)}–${hm(r.fin)}</small></td><td>${esc(r.punto)}</td><td>${$$(r.ventas)}</td><td>${sg(r.dif)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  $('#pt').onchange = e => { punto = e.target.value; LS.set('punto', punto); cargar(); };
  $('#go').onclick = async e => {
    e.target.disabled = true;
    try { const j = await api('iniciar', { punto, varios: C.tarifas.varios }); T = j.turno; LS.set('borrador', T); dibujarTurno(); }
    catch (err) { toast(err.message); e.target.disabled = false; }
  };
}

/* ---------- formulario del turno ---------- */
function dibujarTurno() {
  const t = T; t.ini ??= {}; t.lle ??= {}; t.q ??= {}; t.ins ??= {}; t.conteo ??= {};
  const r = C.tarifas;
  const num = (k, v, step = 1) => `<input type="number" inputmode="decimal" min="0" step="${step}" data-k="${k}" value="${v ?? ''}">`;
  const sugH = Math.max(0, Math.round((Date.now() - t.inicio) / 1800000) / 2);
  $('#main').innerHTML = `<div id="sf">
  <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:12px"><div><h2 style="margin:0">Mi turno</h2>
   <p class="mut" style="margin:4px 0 0">${esc(t.punto)} · ${dLabel(t.fecha)} · entrada ${hm(t.inicio)}${t.de ? ' · recibiste de ' + esc(t.de.nombre) : ''}</p></div><span class="sv" id="sv"></span></div>
  <div class="grid"><div>
   <div class="card"><h3>Inventario</h3><p class="mut" style="font-size:14px;margin-top:-6px">“Recibí” viene del turno anterior. Anota lo que llegó del proveedor y, al entregar, lo que queda.</p>
    <div class="scroll"><table class="inv"><thead><tr><th>Producto</th><th>Recibí</th><th>Llegó</th><th>Quedan</th><th>Vend.</th></tr></thead><tbody>
    ${prods().map(p => `<tr><td><b>${esc(p.nombre)}</b><small>${$$(p.precio)}</small></td>${['ini', 'lle', 'q'].map(k => `<td><input type="number" inputmode="numeric" min="0" data-m="${k}" data-p="${esc(p.id)}" value="${t[k][p.id] ?? ''}" aria-label="${esc(p.nombre)} ${k}"></td>`).join('')}<td id="v_${esc(p.id)}"></td></tr>`).join('')}
    </tbody><tfoot><tr class="tot"><td>Total ventas</td><td colspan="4" id="tv"></td></tr></tfoot></table></div></div>
   <div class="card"><h3>Caja y pagos del turno</h3>
    <div class="row"><label>Base en billetes${num('baseB', t.baseB, 50)}</label><label>Base en monedas${num('baseM', t.baseM, 50)}</label></div>
    <div class="row" style="margin-top:10px"><label>Horas trabajadas <small>(${$$(r.hora)}/h)</small>${num('horas', t.horas, 0.5)}</label><label>Horas de cierre <small>(${$$(r.cierre)}/h)</small>${num('horasC', t.horasC, 0.5)}</label></div>
    ${t.horas == null ? `<p class="mut" style="font-size:14px">Llevas unas ${sugH} h. <button class="lnk" id="uh">Usar ${sugH} h</button></p>` : ''}
    <div class="row" style="margin-top:10px"><label>Varios${num('varios', t.varios, 50)}</label><label>Extras${num('extras', t.extras, 50)}</label></div>
    <label style="margin-top:10px">¿En qué fueron los extras?<input data-k="notaExtras" value="${esc(t.notaExtras)}"></label>
    <label style="margin-top:10px">Total recibido por QR${num('qr', t.qr, 50)}</label></div>
  </div><div>
   <div class="big"><small>Debes tener en efectivo (billetes + monedas)</small><div class="n" id="efe"></div><small id="efd"></small></div>
   <div class="card"><h3>Cuenta tu caja</h3><p class="mut" style="font-size:14px;margin-top:-6px">Escribe cuántos billetes y monedas de cada valor tienes.</p>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:12px">
    ${[['Billetes', BILLS], ['Monedas', COINS]].map(([n, L]) => `<div><b>${n}</b><table><tbody>${L.map(d => `<tr><td>${$$(d)}</td><td><input type="number" inputmode="numeric" min="0" data-c="${d}" value="${t.conteo[d] || ''}" aria-label="${n} de ${$$(d)}"></td></tr>`).join('')}</tbody></table></div>`).join('')}</div>
    <table style="margin-top:10px"><tbody><tr><td>Billetes</td><td id="cb"></td></tr><tr><td>Monedas</td><td id="cm"></td></tr><tr><td>Total contado</td><td id="ct"></td></tr><tr class="tot"><td>Diferencia</td><td id="cd"></td></tr></tbody></table>
    <p id="cdm" style="font-size:14px"></p></div>
   ${(C.insumos || []).length ? `<div class="card"><details><summary>Insumos (cuenta lo que queda)</summary><table><tbody>${C.insumos.map(([c, n]) => `<tr><td>${esc(n)} <small>${esc(c)}</small></td><td><input type="number" inputmode="numeric" min="0" data-i="${esc(c)}" value="${t.ins[c] ?? ''}" aria-label="${esc(n)}"></td></tr>`).join('')}</tbody></table></details></div>` : ''}
   <div class="card"><label>Notas para el administrador<textarea data-k="nota" rows="2">${esc(t.nota)}</textarea></label>
    <p style="margin-top:14px"><button class="pri" id="cl" style="width:100%">Cerrar y entregar turno</button></p></div>
  </div></div></div>`;

  const upd = () => {
    const k = calc(t);
    for (const p of prods()) { const x = k.per[p.id]; $('#v_' + CSS.escape(p.id)).innerHTML = x.q === null ? '<span class="mut">—</span>' : (x.v < 0 ? `<span class="neg">${x.v}</span>` : '<b>' + x.v + '</b>'); }
    $('#tv').textContent = $$(k.ventas); $('#efe').textContent = $$(k.efe);
    $('#efd').textContent = `Ventas ${$$(k.ventas)} + base ${$$(k.base)} − pagos ${$$(k.mo + k.otros)} = ${$$(k.total)}; menos QR ${$$(k.qr)}`;
    $('#cb').textContent = $$(k.cb); $('#cm').textContent = $$(k.cm); $('#ct').textContent = $$(k.cont); $('#cd').innerHTML = sg(k.dif);
    $('#cdm').innerHTML = k.cont === 0 ? '<span class="mut">Cuando cuentes, aquí verás si cuadra.</span>' : Math.abs(k.dif) < 1 ? '<span class="pos">La caja cuadra.</span>' : k.dif < 0 ? `<span class="neg">Faltan ${$$(-k.dif)}.</span>` : `<span class="pos">Sobran ${$$(k.dif)}.</span>`;
  };
  $('#sf').addEventListener('input', e => {
    const x = e.target, v = x.value === '' ? null : (x.type === 'number' ? +x.value : x.value);
    if (x.dataset.m) t[x.dataset.m][x.dataset.p] = v;
    else if (x.dataset.k) t[x.dataset.k] = v;
    else if (x.dataset.c) t.conteo[x.dataset.c] = v || 0;
    else if (x.dataset.i) t.ins[x.dataset.i] = v;
    else return;
    upd(); programar();
  });
  upd(); marca(t.mod ? 'Guardado ✓' : '');
  $('#uh') && ($('#uh').onclick = () => { const i = $('[data-k=horas]'); i.value = sugH; i.dispatchEvent(new Event('input', { bubbles: true })); });
  $('#cl').onclick = confirmarCierre;
}

function confirmarCierre() {
  const t = T, k = calc(t);
  const falta = prods().filter(p => (k.per[p.id].ini + k.per[p.id].lle) > 0 && k.per[p.id].q === null);
  const av = [];
  if (falta.length) av.push('Falta anotar cuántos quedan de: ' + falta.map(p => p.nombre).join(', ') + '. Si no lo anotas, se entiende que no vendiste ninguno.');
  if (t.horas == null) av.push('Falta anotar las horas trabajadas.');
  if (t.qr == null) av.push('Falta el valor del QR (pon 0 si no hubo).');
  if (k.cont === 0) av.push('No has contado la caja.');
  modal(`<h3>Cerrar turno</h3>${av.length ? `<p class="neg">${av.map(esc).join('<br>')}</p>` : ''}
  <table><tbody><tr><td>Ventas</td><td>${$$(k.ventas)}</td></tr><tr><td>Pagos de caja</td><td>${$$(k.mo + k.otros)}</td></tr><tr><td>QR</td><td>${$$(k.qr)}</td></tr>
  <tr><td>Efectivo esperado</td><td>${$$(k.efe)}</td></tr><tr><td>Efectivo contado</td><td>${$$(k.cont)}</td></tr><tr class="tot"><td>Diferencia</td><td>${sg(k.dif)}</td></tr></tbody></table>
  <p class="mut" style="font-size:14px">Lo que quedó (productos y caja) pasa al siguiente turno.</p>
  <div class="row"><button id="c1">Seguir editando</button><button class="pri" id="c2">Confirmar cierre</button></div>`);
  $('#c1').onclick = cerrarModal;
  $('#c2').onclick = async e => {
    e.target.disabled = true; e.target.textContent = 'Cerrando…';
    clearTimeout(timer); if (enviando) await enviando;
    for (const p of C.productos) { const x = k.per[p.id]; if ((x.ini + x.lle) > 0 && x.q === null) t.q[p.id] = x.ini + x.lle; }
    const kk = calc(t);
    const lineas = C.productos.filter(p => kk.per[p.id].ini || kk.per[p.id].lle || kk.per[p.id].q).map(p => {
      const x = kk.per[p.id]; return { id: p.id, nombre: p.nombre, ini: x.ini, lle: x.lle, q: x.q ?? 0, v: x.v, precio: +p.precio || 0, costo: +p.costo || 0, prov: !!p.proveedor };
    });
    const insumos = (C.insumos || []).map(([c, n]) => ({ codigo: c, nombre: n, cantidad: t.ins[c] ?? null }));
    try {
      const j = await api('cerrar', { turno: t, res: resumen(t), lineas, insumos, domicilio: C.tarifas.domicilio });
      LS.set('borrador', null); cerrarModal(); T = j.turno; dibujarFin(kk);
    } catch (err) { toast(err.message); e.target.disabled = false; e.target.textContent = 'Confirmar cierre'; }
  };
}

function dibujarFin(k) {
  const t = T;
  $('#main').innerHTML = `<div class="login card"><h2>Turno cerrado ✓</h2><p>${esc(t.punto)} · ${dLabel(t.fecha)} · ${hm(t.inicio)}–${hm(t.fin)}</p>
  <table><tbody><tr><td>Ventas</td><td>${$$(k.ventas)}</td></tr><tr><td>QR</td><td>${$$(k.qr)}</td></tr><tr><td>Efectivo entregado</td><td>${$$(k.cont)}</td></tr><tr class="tot"><td>Diferencia de caja</td><td>${sg(k.dif)}</td></tr></tbody></table>
  <p class="mut">El siguiente turno recibirá tu inventario y tu caja.</p><div class="row"><button id="f1">Volver al inicio</button><button class="pri" id="f2">Salir</button></div></div>`;
  T = null; $('#f1').onclick = cargar; $('#f2').onclick = () => salir();
}

/* ---------- arranque ---------- */
addEventListener('pagehide', () => { if (T) LS.set('borrador', T); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') enviarYa(); });
if (!C || !C.API_URL || C.API_URL.startsWith('PEGA_AQUI')) {
  $('#main').innerHTML = '<div class="card"><h3>Falta configurar</h3><p>Pega la URL de Google Apps Script en <b>config.js</b> (API_URL). Mira el README, paso 3.</p></div>';
} else { dibujarQuien(); sess ? cargar() : dibujarLogin(); }
})();
