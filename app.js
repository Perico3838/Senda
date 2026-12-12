/* Senda · app de tareas
   Datos en Supabase a través de funciones protegidas con PIN (ver supabase/esquema.sql).
   Sin configuración en config.js funciona en modo demostración (datos solo en este navegador). */
(function () {
  'use strict';

  var CFG = window.SENDA_CONFIG || {};
  var DEMO = !CFG.url || !CFG.anonKey;
  var CURSOS = ['1º ESO', '2º ESO', '3º ESO', '4º ESO', '1º Bach'];
  var COMISIONES = ['Economía', 'Redes', 'Material', 'Eventos', 'Formaciones y oraciones'];
  var ACTIVIDADES = ['Campamento', 'Convivencia'];
  var INTERVALO = 5000;

  var pin = leer('senda-pin') || '';
  var tareas = [];
  var cargado = false;
  var pendientes = 0;
  var vista = { quien: '', hechas: false, area: '', modo: 'lista', sem: 0 };
  var form = formVacio();
  var borrando = null;
  var firma = '';
  var agenteVisto = null, sinEstados = false, abiertos = {};

  try { var s = JSON.parse(leer('senda-filtros') || '{}'); vista.quien = s.quien || ''; vista.hechas = !!s.hechas; vista.modo = ['semana', 'conv'].indexOf(s.modo) >= 0 ? s.modo : 'lista'; } catch (e) {}

  function $(id) { return document.getElementById(id); }
  function leer(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function escribir(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function hoyISO() { var d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function addDays(iso, n) { var d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  function fFecha(iso) { if (!iso) return '—'; var d = new Date(iso + 'T12:00:00'); if (isNaN(d)) return esc(iso); return DIAS[d.getDay()] + ' ' + d.getDate() + ' ' + MESES[d.getMonth()]; }
  function formVacio() { return { id: null, para: '', tipo: '', cg: false, monitor: '', quien: 'yo', estado: 'pendiente' }; }
  function claseColor(k) {
    var i;
    if (k === 'CG') return ' ccg';
    if ((i = CURSOS.indexOf(k)) >= 0) return ' cc' + i;
    if ((i = COMISIONES.indexOf(k)) >= 0) return ' ccm' + i;
    if ((i = ACTIVIDADES.indexOf(k)) >= 0) return ' cca' + i;
    return '';
  }
  function tipoDe(t) {
    if (t.tipo_asignado) return t.tipo_asignado;
    if (!t.asignado_a) return '';
    if (t.asignado_a === 'CG') return 'cg';
    if (CURSOS.indexOf(t.asignado_a) >= 0) return 'curso';
    if (COMISIONES.indexOf(t.asignado_a) >= 0) return 'comision';
    if (ACTIVIDADES.indexOf(t.asignado_a) >= 0) return 'actividad';
    return 'monitor';
  }
  function monitorDe(t) { return t.monitor || (tipoDe(t) === 'monitor' ? t.asignado_a : '') || ''; }

  /* ================= Datos ================= */
  function apiRemota() {
    // Sirve tanto la clave "anon" antigua (JWT, empieza por eyJ) como la nueva "publishable".
    function cabeceras() {
      var h = { apikey: CFG.anonKey, 'Content-Type': 'application/json' };
      if (/^eyJ/.test(CFG.anonKey)) h.Authorization = 'Bearer ' + CFG.anonKey;
      return h;
    }
    function rpc(fn, args) {
      return fetch(CFG.url.replace(/\/$/, '') + '/rest/v1/rpc/' + fn, {
        method: 'POST',
        headers: cabeceras(),
        body: JSON.stringify(args)
      }).then(function (r) {
        if (!r.ok) throw { code: 'servidor', status: r.status };
        return r.json();
      }, function () { throw { code: 'red' }; });
    }
    return {
      listar: function (p) { return rpc('listar_tareas', { p_pin: p }); },
      guardar: function (t) { return rpc('guardar_tarea', { p_pin: pin, p: t }); },
      borrar: function (id) { return rpc('borrar_tarea', { p_pin: pin, p_id: id }); },
      listarPres: function (p) { return rpc('listar_presupuestos', { p_pin: p }); },
      guardarPres: function (x) { return rpc('guardar_presupuesto', { p_pin: pin, p: x }); },
      borrarPres: function (id) { return rpc('borrar_presupuesto', { p_pin: pin, p_id: id }); }
    };
  }

  function apiDemo() {
    var KEY = 'senda-demo-tareas';
    function uid() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'd' + Date.now() + Math.random().toString(16).slice(2); }
    function cargar() {
      var raw = leer(KEY);
      if (raw) { try { return JSON.parse(raw); } catch (e) {} }
      var h = hoyISO();
      var base = [
        { titulo: 'Escribir al responsable de pastoral', asignado_a: 'CG', tipo_asignado: 'cg', quien_la_hace: 'yo', fecha_limite: addDays(h, 2) },
        { titulo: 'Preparar el juego del viernes', asignado_a: '2º ESO', tipo_asignado: 'curso', quien_la_hace: 'agente', fecha_limite: addDays(h, 3), estado: 'en curso', agente_estado: 'revisar', resultado: 'Juego de ejemplo.\n\nObjetivo: conocerse mejor.\nMaterial: [POR CONFIRMAR]' },
        { titulo: 'Recordar a monitores que suban los tickets', asignado_a: 'Economía', tipo_asignado: 'comision', monitor: 'Monitor de ejemplo', quien_la_hace: 'yo', fecha_limite: addDays(h, -1) },
        { titulo: 'Reservar la casa', asignado_a: 'Convivencia', tipo_asignado: 'actividad', cg: true, quien_la_hace: 'yo', fecha_limite: addDays(h, 11) },
        { titulo: 'Fotos de la noche para Instagram', asignado_a: 'Redes', tipo_asignado: 'comision', quien_la_hace: 'agente', fecha_limite: addDays(h, 6) },
        { titulo: 'Hacer una gymkana en convivencias', notas: 'Pruebas por cursos, mezclando edades', asignado_a: '', quien_la_hace: 'yo', fecha_limite: '' }
      ];
      var l = base.map(function (t) {
        return Object.assign({ id: uid(), notas: '', estado: 'pendiente', origen: 'demo', creada: new Date().toISOString(), sincronizada: false, evento_calendario_id: '', resultado: '', tipo_asignado: '',
          agente_estado: t.quien_la_hace === 'agente' ? 'cola' : '', agente_desde: t.quien_la_hace === 'agente' ? new Date().toISOString() : null }, t);
      });
      escribir(KEY, JSON.stringify(l));
      return l;
    }
    function guardarTodo(l) { escribir(KEY, JSON.stringify(l)); }
    var KEY_PRES = 'senda-demo-presupuestos';
    function cargarPres() { try { return JSON.parse(leer(KEY_PRES) || '[]'); } catch (e) { return []; } }
    return {
      listar: function () { return Promise.resolve({ ok: true, agente_visto: new Date(Date.now() - 3 * 3600000).toISOString(), tareas: cargar() }); },
      guardar: function (t) {
        var l = cargar(), r;
        if (!t.id) {
          r = Object.assign({ notas: '', asignado_a: '', tipo_asignado: '', quien_la_hace: 'yo', fecha_limite: '', estado: 'pendiente', resultado: '' }, t,
            { id: uid(), origen: 'app', creada: new Date().toISOString(), sincronizada: false, evento_calendario_id: '' });
          l.push(r);
        } else {
          r = l.filter(function (x) { return x.id === t.id; })[0];
          if (!r) return Promise.resolve({ ok: false, error: 'no_existe' });
          Object.assign(r, t, { sincronizada: false });
        }
        if (r.quien_la_hace !== 'agente') { r.agente_estado = ''; r.agente_desde = null; }
        else if (!r.agente_estado || t.agente_estado === 'cola') { r.agente_estado = 'cola'; r.agente_desde = new Date().toISOString(); }
        guardarTodo(l);
        return Promise.resolve({ ok: true, tarea: r });
      },
      borrar: function (id) { guardarTodo(cargar().filter(function (x) { return x.id !== id; })); return Promise.resolve({ ok: true }); },
      listarPres: function () { return Promise.resolve({ ok: true, presupuestos: cargarPres() }); },
      guardarPres: function (x) {
        var l = cargarPres(), r;
        var limpio = function (o) { if (o.precio === '') o.precio = null; if (o.buses === '') o.buses = null; return o; };
        var ahora = new Date().toISOString();
        if (!x.id) {
          r = limpio(Object.assign({ id: uid(), actividad: 'Convivencia', precio: null, buses: null, notas: '', elegida: false, creada: ahora, estado_desde: ahora }, x));
          if (!r.estado) r.estado = r.precio == null ? 'esperando' : 'respondido';
          l.push(r);
        } else {
          r = l.filter(function (p) { return p.id === x.id; })[0];
          if (!r) return Promise.resolve({ ok: false, error: 'no_existe' });
          if (x.estado && x.estado !== r.estado) r.estado_desde = ahora;
          limpio(Object.assign(r, x));
        }
        escribir(KEY_PRES, JSON.stringify(l));
        return Promise.resolve({ ok: true, presupuesto: r });
      },
      borrarPres: function (id) { escribir(KEY_PRES, JSON.stringify(cargarPres().filter(function (p) { return p.id !== id; }))); return Promise.resolve({ ok: true }); }
    };
  }

  var api = DEMO ? apiDemo() : apiRemota();

  function textoError(e) {
    if (!e) return 'Algo ha fallado.';
    if (e.code === 'red') return 'Sin conexión. Se reintentará solo.';
    if (e.error === 'bloqueado') return 'Demasiados intentos. Espera 15 minutos.';
    if (e.error === 'pin') return 'PIN incorrecto.';
    return 'No se ha podido guardar. Inténtalo de nuevo.';
  }

  /* ================= Pantallas ================= */
  function mostrarApp() { $('pantalla-pin').hidden = true; $('pantalla-app').hidden = false; $('demo-label').hidden = !DEMO; $('salir').hidden = DEMO; }
  function mostrarPin(msg) {
    $('pantalla-app').hidden = true; $('pantalla-pin').hidden = false;
    $('pin-msg').textContent = msg || ''; $('pin').value = ''; $('pin').focus();
  }

  $('form-pin').addEventListener('submit', function (e) {
    e.preventDefault();
    var p = $('pin').value.trim(); if (!p) return;
    $('entrar').disabled = true; $('pin-msg').textContent = '';
    api.listar(p).then(function (res) {
      $('entrar').disabled = false;
      if (!res.ok) { $('pin-msg').textContent = textoError(res); return; }
      pin = p; escribir('senda-pin', p);
      recibir(res); mostrarApp(); pintarForm();
    }).catch(function (err) { $('entrar').disabled = false; $('pin-msg').textContent = textoError(err); });
  });

  $('salir').addEventListener('click', function () {
    pin = ''; escribir('senda-pin', null); tareas = []; cargado = false; pres = []; presCargado = false; presFirma = ''; mostrarPin();
  });

  /* ================= Sincronización ================= */
  function recibir(res) {
    agenteVisto = res.agente_visto || null;
    sinEstados = !('agente_visto' in res);
    tareas = (res.tareas || []).map(function (t) { var o = Object.assign({}, t); o.fecha_limite = o.fecha_limite || ''; return o; });
    var f = hoyISO() + agenteVisto + sinEstados + JSON.stringify(tareas);
    if (!cargado || f !== firma) { firma = f; cargado = true; render(); }
    cargarPresupuestos(); // también fuera de la vista, para el aviso del botón «Convivencia»
    var d = new Date();
    $('estado-sync').textContent = DEMO ? 'Modo demostración: los datos solo se guardan en este navegador.' :
      'Sincronizado a las ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function refrescar() {
    if ($('pantalla-app').hidden || pendientes > 0) return;
    api.listar(pin).then(function (res) {
      if (pendientes > 0) return;
      if (!res.ok) { if (res.error === 'pin') mostrarPin('El PIN ha cambiado. Vuelve a escribirlo.'); else { $('estado-sync').textContent = textoError(res); if (!cargado) $('lista').innerHTML = '<div class="empty">' + esc(textoError(res)) + '</div>'; } return; }
      recibir(res);
    }).catch(function () { $('estado-sync').textContent = 'Sin conexión. Reintentando…'; });
  }
  setInterval(function () { if (!document.hidden) refrescar(); }, INTERVALO);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refrescar(); });
  window.addEventListener('online', refrescar);
  // Los tiempos y avisos se recalculan aunque no lleguen datos nuevos ni haya arrancado el agente.
  setInterval(function () { if (!document.hidden && !$('pantalla-app').hidden) render(); }, 60000);

  function guardarRemoto(datos, alTerminar) {
    pendientes++;
    return api.guardar(datos).then(function (res) {
      pendientes--;
      if (!res.ok) { if (res.error === 'pin') { mostrarPin('Vuelve a escribir el PIN.'); return null; } throw res; }
      var t = Object.assign({}, res.tarea); t.fecha_limite = t.fecha_limite || '';
      var i = tareas.findIndex(function (x) { return x.id === t.id; });
      if (i >= 0) tareas[i] = t; else tareas.push(t);
      firma = ''; render();
      return t;
    }, function (err) { pendientes--; throw err; });
  }

  /* ================= Formulario ================= */
  function chipPara(nombre, tipo, i) {
    return '<button type="button" class="chip' + claseColor(nombre) + '" id="p-' + tipo + '-' + i + '" data-para="' + esc(nombre) + '" data-tipo="' + tipo + '" aria-pressed="false"><span class="dot"></span>' + esc(nombre) + '</button>';
  }
  $('chips-cursos').innerHTML = CURSOS.map(function (c, i) { return chipPara(c, 'curso', i); }).join('');
  $('chips-comisiones').innerHTML = COMISIONES.map(function (c, i) { return chipPara(c, 'comision', i); }).join('');
  $('chips-actividades').innerHTML = ACTIVIDADES.map(function (c, i) { return chipPara(c, 'actividad', i); }).join('');

  function pintarForm() {
    document.querySelectorAll('[data-para]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.para ? b.dataset.para === form.para : !form.para && !form.cg && !form.monitor));
    });
    $('p-cg').setAttribute('aria-pressed', String(form.cg));
    $('monitor').classList.toggle('on', !!form.monitor);
    document.querySelectorAll('[data-quien-f]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.quienF === form.quien)); });
    document.querySelectorAll('[data-estado-f]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.estadoF === form.estado)); });
    var editando = !!form.id;
    $('capture').classList.toggle('editing', editando);
    $('edit-label').hidden = !editando; $('cancelar').hidden = !editando; $('fila-estado').hidden = !editando;
    $('guardar').textContent = editando ? 'Guardar cambios' : 'Añadir';
    $('guardar').disabled = !$('texto').value.trim();
    var dest = [];
    if (form.cg) dest.push('<b>CG</b>');
    if (form.para) dest.push('<b>' + esc(form.para) + '</b>');
    var para = dest.length ? dest.join(' y ') + (form.monitor ? ' con <b>' + esc(form.monitor) + '</b>' : '')
      : form.monitor ? '<b>' + esc(form.monitor) + '</b>' : '<b>sin decidir</b> (queda como idea)';
    var quien = form.quien === 'agente' ? 'la prepara <b>el agente</b> (la mira cada hora, de 8 a 22 h)' : 'la hace <b>una persona</b>';
    var f = $('fecha').value ? ' · <b>' + fFecha($('fecha').value) + '</b>' : '';
    $('resumen').innerHTML = (editando ? 'Editando · ' : '') + 'Para ' + para + ' · ' + quien + f;
  }

  function limpiarForm() {
    form = formVacio(); $('texto').value = ''; $('fecha').value = ''; $('monitor').value = ''; pintarForm(); render();
  }

  function editar(id) {
    var t = tareas.filter(function (x) { return x.id === id; })[0]; if (!t) return;
    var tipo = tipoDe(t), propio = tipo === 'curso' || tipo === 'comision' || tipo === 'actividad';
    form = { id: t.id, para: propio ? t.asignado_a : '', tipo: propio ? tipo : '', cg: !!t.cg || tipo === 'cg', monitor: monitorDe(t),
      quien: t.quien_la_hace || 'yo', estado: t.estado || 'pendiente', estadoInicial: t.estado || 'pendiente' };
    $('texto').value = t.titulo + (t.notas ? '\n' + t.notas : '');
    $('fecha').value = t.fecha_limite || '';
    $('monitor').value = form.monitor;
    pintarForm(); render();
    $('capture').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('texto').focus({ preventScroll: true });
  }

  $('capture').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-cg')) { form.cg = !form.cg; pintarForm(); }
    else if (b.hasAttribute('data-para')) {
      if (!b.dataset.para) { form.cg = false; form.monitor = ''; $('monitor').value = ''; }
      form.para = b.dataset.para; form.tipo = b.dataset.tipo; pintarForm();
    }
    else if (b.hasAttribute('data-quien-f')) { form.quien = b.dataset.quienF; pintarForm(); }
    else if (b.hasAttribute('data-estado-f')) { form.estado = b.dataset.estadoF; pintarForm(); }
    else if (b.id === 'cancelar') { limpiarForm(); }
  });
  $('monitor').addEventListener('input', function () {
    form.monitor = this.value.trim().slice(0, 80);
    pintarForm();
  });
  $('texto').addEventListener('input', pintarForm);
  $('fecha').addEventListener('input', pintarForm);
  $('texto').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('capture').requestSubmit(); }
    if (e.key === 'Escape' && form.id) limpiarForm();
  });

  $('capture').addEventListener('submit', function (e) {
    e.preventDefault();
    var raw = $('texto').value.trim(); if (!raw) return;
    var lineas = raw.split(/\r?\n/);
    var datos = {
      titulo: lineas.shift().trim().slice(0, 300),
      notas: lineas.join('\n').trim().slice(0, 4000),
      asignado_a: form.para || (form.cg ? 'CG' : '') || form.monitor,
      tipo_asignado: form.para ? form.tipo : form.cg ? 'cg' : form.monitor ? 'monitor' : '',
      cg: form.cg, monitor: form.monitor,
      quien_la_hace: form.quien, fecha_limite: $('fecha').value || ''
    };
    if (form.id) { datos.id = form.id; if (form.estado !== form.estadoInicial) datos.estado = form.estado; }
    var era = !!form.id;
    $('guardar').disabled = true;
    guardarRemoto(datos).then(function (t) {
      if (!t) return;
      limpiarForm();
      var perdido = !('monitor' in t) && ((datos.cg && datos.asignado_a !== 'CG') || (datos.monitor && datos.monitor !== datos.asignado_a));
      if (perdido) mensaje('Guardada, pero sin el CG o el monitor: falta ejecutar actualizacion-1.sql en Supabase.', true);
      else mensaje(era ? 'Guardado' : t.quien_la_hace === 'agente' ? 'Encargada al agente' : 'Añadida');
      if (!era) $('texto').focus();
    }).catch(function (err) { mensaje(textoError(err), true); pintarForm(); });
  });

  function mensajeSemana(t) { var b = $('s-copiar'); if (!b) return; b.textContent = t; setTimeout(function () { var c = $('s-copiar'); if (c) c.textContent = 'Copiar'; }, 2000); }

  var msgTimer;
  function mensaje(t, err) { var m = $('msg'); m.textContent = t; m.classList.toggle('err', !!err); clearTimeout(msgTimer); msgTimer = setTimeout(function () { m.textContent = ''; }, err ? 9000 : 3000); }

  /* ================= Agente ================= */
  var ESTADOS_AGENTE = { cola: 'En cola', preparando: 'Preparando', revisar: 'Para revisar', datos: 'Necesita datos', fallida: 'Fallida' };
  var HORA = 3600000;
  function desdeHace(iso) {
    var ms = Date.now() - new Date(iso).getTime();
    if (isNaN(ms)) return '';
    var min = Math.max(0, Math.floor(ms / 60000));
    if (min < 1) return 'ahora mismo';
    if (min < 60) return 'hace ' + min + ' min';
    if (min < 48 * 60) return 'hace ' + Math.floor(min / 60) + ' h';
    return 'hace ' + Math.floor(min / 1440) + ' días';
  }
  function edad(iso) { var ms = Date.now() - new Date(iso || 0).getTime(); return isNaN(ms) ? Infinity : ms; }
  function delAgente(t) { return t.quien_la_hace === 'agente' && t.estado !== 'hecha'; }

  // Motivo por el que una tarea del agente necesita atención, o '' si va bien.
  function retraso(t) {
    if (!delAgente(t) || t.agente_estado === 'revisar') return '';
    if (!ESTADOS_AGENTE[t.agente_estado]) return 'Estado desconocido';
    if (t.agente_estado === 'fallida') return 'El agente no ha podido hacerla';
    // Recién encargada: el agente pasa cada hora, así que aún no hay retraso.
    if ((t.agente_estado === 'cola' || t.agente_estado === 'preparando') && edad(t.agente_desde) < 1.5 * HORA) return '';
    if (t.fecha_limite && t.fecha_limite < hoyISO()) return 'Vencida y sin preparar';
    if (t.fecha_limite && t.fecha_limite <= addDays(hoyISO(), 2)) return 'Vence ' + (t.fecha_limite === hoyISO() ? 'hoy' : fFecha(t.fecha_limite)) + ' y no está preparada';
    if (t.agente_estado === 'datos') return 'Está esperando tu respuesta';
    if (t.agente_estado === 'preparando' && edad(t.agente_desde) > 2 * HORA) return 'Se quedó a medias';
    if (t.agente_estado === 'cola' && edad(t.agente_desde) > 24 * HORA) return 'Lleva más de 24 h en cola';
    return '';
  }

  function pintarAgente() {
    var mias = tareas.filter(delAgente);
    var mal = mias.filter(retraso);
    var revisar = mias.filter(function (t) { return t.agente_estado === 'revisar'; }).length;
    var esperan = mias.filter(function (t) { return t.agente_estado === 'cola' || t.agente_estado === 'preparando'; }).length;
    var parado = !agenteVisto || edad(agenteVisto) > 26 * HORA;
    var grave = sinEstados || mal.length > 0 || (parado && esperan > 0);
    var l1 = [], l2;
    if (sinEstados) l1.push('Falta ejecutar actualizacion-2.sql en Supabase');
    if (mal.length) l1.push(mal.length === 1 ? '1 tarea del agente necesita atención' : mal.length + ' tareas del agente necesitan atención');
    if (revisar) l1.push(revisar + ' para revisar');
    if (esperan) l1.push(esperan + ' en marcha');
    if (!l1.length) l1.push('Agente: nada pendiente');
    if (agenteVisto) l2 = 'Última revisión del agente: ' + desdeHace(agenteVisto) + (parado ? '. Revisa la tarea programada en claude.ai/code.' : '');
    else l2 = 'El agente todavía no ha hecho ninguna revisión.';
    var b = $('agente-bar');
    b.classList.toggle('mal', grave);
    $('agente-l1').textContent = l1.join(' · ');
    $('agente-l2').textContent = l2;
    $('ver-agente').hidden = !mias.length;
  }

  function pillAgente(t) {
    var e = ESTADOS_AGENTE[t.agente_estado];
    if (t.estado === 'hecha' || !e) return '<span class="pill agente">Agente</span>';
    return '<span class="pill agente a-' + t.agente_estado + '">Agente · ' + e + (t.agente_desde ? ' · ' + desdeHace(t.agente_desde) : '') + '</span>';
  }

  function bloqueResultado(t) {
    if (!t.resultado) return '';
    var r = String(t.resultado);
    if (r.length <= 160 && r.indexOf('\n') < 0) return '<p class="notes">→ ' + esc(r) + '</p>';
    var titulo = t.agente_estado === 'datos' ? 'Ver qué necesita' : t.agente_estado === 'fallida' ? 'Ver por qué' : 'Ver lo preparado';
    return '<details class="res" data-res="' + esc(t.id) + '"' + (abiertos[t.id] ? ' open' : '') + '><summary>' + titulo + '</summary><div>' + esc(r) + '</div></details>';
  }

  /* ================= Lista ================= */
  function grupo(t) {
    var hoy = hoyISO();
    var d = new Date(hoy + 'T12:00:00'); var finSemana = addDays(hoy, (7 - d.getDay()) % 7);
    if (t.estado === 'hecha') return 'hechas';
    if (t.fecha_limite && t.fecha_limite < hoy) return 'vencidas';
    if (!t.asignado_a) return 'ideas';
    if (!t.fecha_limite) return 'sinfecha';
    if (t.fecha_limite <= finSemana) return 'semana';
    return 'proximas';
  }
  var GRUPOS = [['vencidas', 'Vencidas'], ['semana', 'Esta semana'], ['ideas', 'Ideas por clasificar'], ['proximas', 'Más adelante'], ['sinfecha', 'Sin fecha'], ['hechas', 'Hechas']];

  function areasDe(t) {
    var ks = [t.asignado_a || 'Sin decidir'], m = monitorDe(t);
    if (m && ks.indexOf(m) < 0) ks.push(m);
    if (t.cg && ks.indexOf('CG') < 0) ks.push('CG');
    return ks;
  }

  function pasa(t, ignorarArea) {
    if (vista.quien && t.quien_la_hace !== vista.quien) return false;
    if (!ignorarArea && vista.area && areasDe(t).indexOf(vista.area) < 0) return false;
    return true;
  }

  function fila(t, g) {
    var est = t.estado || 'pendiente';
    var estCls = est === 'hecha' ? 'hecha' : (est === 'en curso' ? 'encurso' : '');
    var quien = t.quien_la_hace === 'agente' ? pillAgente(t) : '<span class="pill yo">Persona</span>';
    var sinc = (!t.sincronizada && t.fecha_limite && est !== 'hecha') ? '<span class="pill pend" title="Claude la pasará al calendario la próxima vez">Falta pasar al calendario</span>' : '';
    var conf = borrando === t.id;
    var id = esc(t.id);
    var cc = claseColor(t.asignado_a);
    var mal = retraso(t);
    var otra = delAgente(t) && (t.agente_estado === 'revisar' || t.agente_estado === 'fallida' || t.agente_estado === 'datos');
    return '<div class="task' + (g === 'hechas' ? ' done' : '') + (cc ? ' curso' + cc : '') + (mal ? ' retraso' : '') + (form.id === t.id ? ' editing' : '') + '">' +
      '<input type="checkbox" class="check" id="chk-' + id + '" data-hecha="' + id + '"' + (est === 'hecha' ? ' checked' : '') + ' aria-label="Marcar como hecha">' +
      '<span class="date">' + fFecha(t.fecha_limite) + '</span>' +
      '<button type="button" class="title" id="ed-' + id + '" data-editar="' + id + '" title="Editar">' + esc(t.titulo) + '</button>' +
      '<span class="side"><span class="estado ' + estCls + '">' + esc(est) + '</span>' +
      '<button type="button" class="del" id="edit-' + id + '" data-editar="' + id + '">Editar</button>' +
      '<button type="button" class="del' + (conf ? ' confirm' : '') + '" id="del-' + id + '" data-borrar="' + id + '">' + (conf ? '¿Borrar? Sí' : 'Borrar') + '</button></span>' +
      '<div class="meta"><span class="who">' + (cc ? '<span class="dot"></span>' : '') + esc(t.asignado_a || 'Sin decidir') + '</span>' +
      (t.cg && t.asignado_a !== 'CG' ? '<span class="who">· CG</span>' : '') +
      (t.monitor && t.monitor !== t.asignado_a ? '<span>· ' + esc(t.monitor) + '</span>' : '') + quien + sinc + '</div>' +
      (mal ? '<p class="notes aviso">' + esc(mal) + '</p>' : '') +
      (t.notas ? '<p class="notes">' + esc(t.notas) + '</p>' : '') +
      bloqueResultado(t) +
      (otra ? '<p class="notes"><button type="button" class="chip" id="otra-' + id + '" data-otra="' + id + '">Volver a encargar</button></p>' : '') +
      '</div>';
  }

  /* ================= Mi semana ================= */
  function lunesDe(iso) { var d = new Date(iso + 'T12:00:00'); return addDays(iso, -((d.getDay() + 6) % 7)); }
  function rangoSemana() { var ini = addDays(lunesDe(hoyISO()), 7 * vista.sem); return { ini: ini, fin: addDays(ini, 6) }; }
  function esMia(t) { return (!!t.cg || t.asignado_a === 'CG') && t.quien_la_hace !== 'agente'; }
  function textoArea(t) { var m = monitorDe(t); return (t.asignado_a || 'Sin decidir') + (m && m !== t.asignado_a ? ' · ' + m : ''); }
  function pedidoResumen(r) {
    return tareas.filter(function (t) {
      return t.quien_la_hace === 'agente' && t.estado !== 'hecha' && /^Resumen de la semana/.test(t.titulo || '') && String(t.notas || '').indexOf('Semana: ' + r.ini) >= 0;
    })[0];
  }

  function datosSemana() {
    var hoy = hoyISO(), r = rangoSemana();
    var ab = tareas.filter(function (t) { return t.estado !== 'hecha'; });
    var vencida = function (t) { return t.fecha_limite && t.fecha_limite < hoy; };
    var enSem = function (t) { return t.fecha_limite && t.fecha_limite >= r.ini && t.fecha_limite <= r.fin && !vencida(t); };
    var orden = function (a, b) { return (a.fecha_limite || '9999').localeCompare(b.fecha_limite || '9999') || String(a.titulo).localeCompare(String(b.titulo), 'es'); };
    var aRevisar = function (t) { return t.quien_la_hace === 'agente' && (t.agente_estado === 'revisar' || t.agente_estado === 'datos' || t.agente_estado === 'fallida'); };
    var pedido = pedidoResumen(r);
    return {
      r: r,
      vencidas: vista.sem === 0 ? ab.filter(vencida).sort(orden) : [],
      mias: ab.filter(function (t) { return esMia(t) && enSem(t); }).sort(orden),
      revisar: ab.filter(function (t) { return aRevisar(t) && t !== pedido; }).sort(orden),
      agente: ab.filter(function (t) { return t.quien_la_hace === 'agente' && enSem(t) && !aRevisar(t); }).sort(orden),
      otros: ab.filter(function (t) { return !esMia(t) && t.quien_la_hace !== 'agente' && t.asignado_a && enSem(t); })
        .sort(function (a, b) { return String(a.asignado_a).localeCompare(String(b.asignado_a), 'es') || orden(a, b); }),
      sinFecha: ab.filter(function (t) { return esMia(t) && !t.fecha_limite; }).length,
      ideas: ab.filter(function (t) { return !t.asignado_a; }).length,
      pedido: pedido
    };
  }

  function itemSemana(t, conFecha, extra) {
    var cc = claseColor(t.asignado_a), mal = retraso(t);
    return '<div class="s-item' + (cc ? cc : '') + '">' +
      (conFecha ? '<span class="date">' + fFecha(t.fecha_limite) + '</span>' : '') +
      '<button type="button" class="title" data-editar="' + esc(t.id) + '" title="Editar">' + esc(t.titulo) + '</button>' +
      '<span class="s-who">' + (cc ? '<span class="dot"></span>' : '') + esc(textoArea(t)) + (extra || '') + '</span>' +
      (mal ? '<span class="s-aviso">' + esc(mal) + '</span>' : '') + '</div>';
  }
  function bloqueSemana(cls, titulo, html, n) {
    return '<section class="' + cls + '"><h2>' + titulo + (n != null ? ' <span class="n">' + n + '</span>' : '') + '</h2>' + html + '</section>';
  }

  function htmlSemana() {
    var d = datosSemana(), r = d.r, html = '';
    html += '<div class="s-cab"><div><p class="eyebrow">Mi semana</p><h2 class="s-titulo">' + fFecha(r.ini) + ' – ' + fFecha(r.fin) + '</h2></div>' +
      '<div class="row"><button type="button" class="chip" id="s-esta" data-sem="0" aria-pressed="' + (vista.sem === 0) + '">Esta semana</button>' +
      '<button type="button" class="chip" id="s-prox" data-sem="1" aria-pressed="' + (vista.sem === 1) + '">La próxima</button>' +
      '<button type="button" class="chip" id="s-copiar">Copiar</button></div></div>';

    // Lo que ha pedido al agente para esta semana
    var p = d.pedido;
    html += '<div class="s-agente">';
    if (!p) {
      html += '<p>¿Quieres que el agente te diga qué priorizar y qué se viene después?</p>' +
        '<button type="button" class="chip agentchip" id="s-pedir">Pedir resumen al agente</button>';
    } else {
      html += '<p><b>Resumen del agente</b> ' + pillAgente(p) + '</p>';
      if (p.agente_estado === 'revisar' && p.resultado) html += '<div class="s-res">' + esc(p.resultado) + '</div>';
      else if (p.resultado) html += bloqueResultado(p);
      else html += '<p class="s-nota">Lo preparará en la próxima revisión (cada hora, de 8 a 22 h).</p>';
      html += '<p class="s-nota">Cuando lo hayas leído, márcalo como hecho desde la lista de tareas.</p>';
    }
    html += '</div>';

    if (d.vencidas.length) html += bloqueSemana('vencidas', 'Vencidas', d.vencidas.map(function (t) { return itemSemana(t, true); }).join(''), d.vencidas.length);

    // Lo tuyo, por días, con la reunión del viernes
    var dias = {};
    d.mias.forEach(function (t) { (dias[t.fecha_limite] = dias[t.fecha_limite] || []).push(t); });
    var vie = addDays(r.ini, 4);
    if (!dias[vie]) dias[vie] = [];
    var mias = Object.keys(dias).sort().map(function (k) {
      var fijo = k === vie ? '<div class="s-item s-fijo"><span class="title">Reunión semanal · 14:30–16:00</span><span class="s-who">Todos los cursos</span></div>' : '';
      return '<h3 class="s-dia">' + fFecha(k) + '</h3>' + fijo + dias[k].map(function (t) { return itemSemana(t, false); }).join('');
    }).join('');
    if (d.sinFecha) mias += '<p class="s-nota">Además tienes ' + d.sinFecha + (d.sinFecha === 1 ? ' tarea tuya sin fecha.' : ' tareas tuyas sin fecha.') + '</p>';
    html += bloqueSemana('s-mias', 'Lo tuyo', mias, d.mias.length);

    if (d.revisar.length) html += bloqueSemana('s-revisar', 'Revisa lo del agente', d.revisar.map(function (t) { return itemSemana(t, true, ' · ' + esc(ESTADOS_AGENTE[t.agente_estado])); }).join(''), d.revisar.length);
    if (d.agente.length) html += bloqueSemana('s-agente-sem', 'Lo prepara el agente', d.agente.map(function (t) { return itemSemana(t, true, t.agente_estado ? ' · ' + esc(ESTADOS_AGENTE[t.agente_estado] || '') : ''); }).join(''), d.agente.length);
    if (d.otros.length) html += bloqueSemana('s-otros', 'Para seguir (cursos, comisiones y monitores)', d.otros.map(function (t) { return itemSemana(t, true); }).join(''), d.otros.length);
    if (d.ideas) html += '<p class="s-nota">Tienes ' + d.ideas + (d.ideas === 1 ? ' idea sin clasificar.' : ' ideas sin clasificar.') + '</p>';
    return html;
  }

  function textoSemana() {
    var d = datosSemana(), r = d.r, l = ['Mi semana · ' + fFecha(r.ini) + ' – ' + fFecha(r.fin), ''];
    var linea = function (t, conFecha) { return '• ' + (conFecha ? fFecha(t.fecha_limite) + ' · ' : '') + t.titulo + ' [' + textoArea(t) + ']'; };
    if (d.vencidas.length) { l.push('VENCIDAS'); d.vencidas.forEach(function (t) { l.push(linea(t, true)); }); l.push(''); }
    l.push('LO TUYO');
    d.mias.forEach(function (t) { l.push(linea(t, true)); });
    l.push('• ' + fFecha(addDays(r.ini, 4)) + ' · Reunión semanal 14:30–16:00', '');
    if (d.revisar.length) { l.push('REVISAR LO DEL AGENTE'); d.revisar.forEach(function (t) { l.push(linea(t, true) + ' · ' + ESTADOS_AGENTE[t.agente_estado]); }); l.push(''); }
    if (d.agente.length) { l.push('LO PREPARA EL AGENTE'); d.agente.forEach(function (t) { l.push(linea(t, true)); }); l.push(''); }
    if (d.otros.length) { l.push('PARA SEGUIR'); d.otros.forEach(function (t) { l.push(linea(t, true)); }); }
    return l.join('\n').trim();
  }

  function copiar(texto) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(texto);
    return new Promise(function (ok, ko) {
      var a = document.createElement('textarea'); a.value = texto; a.setAttribute('readonly', ''); a.style.position = 'fixed'; a.style.opacity = '0';
      document.body.appendChild(a); a.select();
      try { document.execCommand('copy') ? ok() : ko(); } catch (e) { ko(e); }
      document.body.removeChild(a);
    });
  }

  function pedirResumen(b) {
    var r = rangoSemana(), hoy = hoyISO();
    if (pedidoResumen(r)) return;
    b.disabled = true;
    guardarRemoto({
      titulo: 'Resumen de la semana del ' + fFecha(r.ini) + ' al ' + fFecha(r.fin),
      notas: 'Hazme un resumen de lo que tengo que hacer esta semana: qué es prioritario, qué puedo delegar y qué se viene en las dos semanas siguientes (calendario del curso y tareas periódicas).\nSemana: ' + r.ini + ' a ' + r.fin,
      asignado_a: 'CG', tipo_asignado: 'cg', cg: true, monitor: '', quien_la_hace: 'agente',
      fecha_limite: r.ini > hoy ? r.ini : hoy
    }).then(function (t) { if (t) mensaje('Pedido al agente'); })
      .catch(function (err) { b.disabled = false; mensaje(textoError(err), true); });
  }

  /* ================= Convivencia: casas y autobuses ================= */
  var ACT = 'Convivencia';
  var pres = [], presCargado = false, presFirma = '', presError = '', presPend = 0, presEdit = { casa: null, bus: null }, borrandoPres = null;
  var EUR0 = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' });
  var EUR2 = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
  function euros(n) {
    if (n == null || n === '' || isNaN(n)) return '—';
    n = Math.round(n * 100) / 100;
    return (n % 1 ? EUR2 : EUR0).format(n);
  }
  // Acepta 2350, 2.350, 2350,50 o 2.350,50 €. Devuelve '' si está vacío y null si no es válido.
  function leerEuros(t) {
    t = String(t || '').replace(/[€\s]/g, '');
    if (!t) return '';
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
    var n = Number(t);
    return n < 1e8 ? n : null;
  }
  // Seguimiento: por contactar → esperando respuesta → ha respondido. A los DIAS_RECLAMAR días sin respuesta, avisa.
  var ESTADOS = ['sin_contactar', 'esperando', 'respondido'], DIAS_RECLAMAR = 4;
  function estadoDe(p) { return ESTADOS.indexOf(p.estado) >= 0 ? p.estado : (p.precio == null ? 'esperando' : 'respondido'); }
  function diasEsperando(p) {
    var d = new Date(p.estado_desde || p.creada || Date.now()); if (isNaN(d)) return 0;
    var a = new Date(); a.setHours(0, 0, 0, 0); d.setHours(0, 0, 0, 0);
    return Math.max(0, Math.round((a - d) / 86400000));
  }
  function porReclamar(p) { return estadoDe(p) === 'esperando' && diasEsperando(p) >= DIAS_RECLAMAR; }
  function chipEstado(p) {
    var e = estadoDe(p), n = diasEsperando(p), txt, cls = e;
    if (e === 'sin_contactar') txt = 'Por contactar';
    else if (e === 'respondido') txt = 'Ha respondido';
    else { txt = 'Esperando respuesta · ' + (n === 0 ? 'hoy' : n === 1 ? '1 día' : n + ' días'); if (n >= DIAS_RECLAMAR) { cls += ' tarde'; txt += ' · reclamar'; } }
    return '<button type="button" class="seg ' + cls + '" id="es-' + esc(p.id) + '" data-pres-estado="' + esc(p.id) + '" title="Toca para cambiar el estado">' + txt + '</button>';
  }
  function presDe(tipo) {
    return pres.filter(function (p) { return p.tipo === tipo && (p.actividad || ACT) === ACT; })
      .sort(function (a, b) { return (a.precio == null) - (b.precio == null) || (a.precio || 0) - (b.precio || 0) || String(a.creada || '').localeCompare(String(b.creada || '')); });
  }

  function campoConv(name, ph, extra) { return '<input type="text" name="' + name + '" placeholder="' + ph + '" aria-label="' + ph + '"' + (extra || '') + '>'; }
  function formConv(tipo) {
    var bus = tipo === 'bus';
    return '<form class="conv-form' + (bus ? ' bus' : '') + '" id="conv-f-' + tipo + '" data-tipo="' + tipo + '" autocomplete="off">' +
      campoConv('nombre', bus ? 'Compañía' : 'Casa', ' maxlength="120" class="c-nombre"') +
      (bus ? campoConv('buses', 'Nº buses', ' inputmode="numeric" maxlength="2" class="c-buses"') : '') +
      campoConv('precio', bus ? 'Total €' : 'Precio €', ' inputmode="decimal" maxlength="14" class="c-precio"') +
      campoConv('notas', 'Nota (opcional)', ' maxlength="1000" class="c-notas"') +
      '<span class="conv-acc"><button type="button" class="ghost" data-conv-cancelar="' + tipo + '" hidden>Cancelar</button>' +
      '<button type="submit" class="primary">Añadir</button></span></form>';
  }
  function htmlConv() {
    return '<div class="conv-panel" id="conv-panel">' +
      '<div class="s-cab"><div><p class="eyebrow">Convivencia · febrero</p><h2 class="s-titulo">Casas y autobuses</h2></div></div>' +
      '<div class="conv-total" id="conv-total"></div>' +
      '<div class="conv-pend" id="conv-pend"></div>' +
      '<p class="msg err conv-error" id="conv-error" role="status"></p>' +
      '<section class="conv-sec"><h2>Casas <span class="n" id="conv-n-casa">0</span></h2>' + formConv('casa') + '<div id="conv-l-casa"></div></section>' +
      '<section class="conv-sec"><h2>Autobuses <span class="n" id="conv-n-bus">0</span></h2>' + formConv('bus') + '<div id="conv-l-bus"></div></section>' +
      '<section class="conv-sec s-otros" id="conv-tareas"></section></div>';
  }

  function filaPres(p, i, n) {
    var bus = p.tipo === 'bus', id = esc(p.id), conf = borrandoPres === p.id;
    var det = bus && p.buses ? p.buses + (p.buses == 1 ? ' bus' : ' buses') + (p.precio != null ? ' · ' + euros(p.precio / p.buses) + ' cada uno' : '') : '';
    var barata = i === 0 && n > 1 && p.precio != null ? ' <span class="pill barata">' + (bus ? 'Más barato' : 'Más barata') + '</span>' : '';
    return '<div class="conv-item' + (p.elegida ? ' elegida' : '') + (presEdit[p.tipo] === p.id ? ' editing' : '') + '">' +
      '<button type="button" class="estrella" id="el-' + id + '" data-pres-elegir="' + id + '" aria-pressed="' + !!p.elegida + '" title="' + (p.elegida ? 'Quitar elección' : 'Elegir') + '">' + (p.elegida ? '★' : '☆') + '</button>' +
      '<span class="conv-nombre">' + esc(p.nombre) + barata + '</span>' +
      '<span class="conv-precio">' + euros(p.precio) + '</span>' +
      (det ? '<span class="conv-det">' + esc(det) + '</span>' : '') +
      (p.notas ? '<p class="conv-nota">' + esc(p.notas) + '</p>' : '') +
      '<span class="conv-botones">' + chipEstado(p) + '<button type="button" class="del" id="pe-' + id + '" data-pres-editar="' + id + '">Editar</button>' +
      '<button type="button" class="del' + (conf ? ' confirm' : '') + '" id="pb-' + id + '" data-pres-borrar="' + id + '">' + (conf ? '¿Borrar? Sí' : 'Borrar') + '</button></span></div>';
  }

  function textoTotal() {
    var c = presDe('casa').filter(function (p) { return p.elegida; })[0], b = presDe('bus').filter(function (p) { return p.elegida; })[0];
    if (!c && !b) return '<span class="s-nota">Marca con ☆ la casa y el autobús que elijas y aquí verás el total.</span>';
    var partes = [];
    if (c) partes.push('Casa: <b>' + esc(c.nombre) + '</b> ' + euros(c.precio));
    if (b) partes.push('Autobús: <b>' + esc(b.nombre) + '</b> ' + euros(b.precio));
    var total = (c && c.precio != null ? +c.precio : 0) + (b && b.precio != null ? +b.precio : 0);
    return '<span>' + partes.join('<span class="sep-mas">+</span>') + '</span><span class="conv-suma">Total ' + euros(total) + '</span>';
  }

  // Solo cambia el contenido si es distinto, para no perder el foco ni los clics a medias.
  function poner(id, html) { var e = $(id); if (e && e.innerHTML !== html && e.dataset.html !== html) { e.innerHTML = html; e.dataset.html = html; } }
  function textoPendientes() {
    var l = pres.filter(function (p) { return (p.actividad || ACT) === ACT; });
    var sin = l.filter(function (p) { return estadoDe(p) === 'sin_contactar'; }).length;
    var esp = l.filter(function (p) { return estadoDe(p) === 'esperando'; }).length;
    var tarde = l.filter(porReclamar).length;
    if (!sin && !esp) return '';
    var partes = [];
    if (sin) partes.push('<b>' + sin + '</b> por contactar');
    if (esp) partes.push('<b>' + esp + '</b> esperando respuesta' + (tarde ? ' <span class="tarde">(' + tarde + ' desde hace ' + DIAS_RECLAMAR + ' días o más: reclama)</span>' : ''));
    return partes.join(' · ');
  }
  // Número en el botón «Convivencia»: lo que hay que hacer (por contactar o por reclamar).
  function pintarAviso() {
    var b = $('conv-badge'); if (!b) return;
    var n = pres.filter(function (p) { return (p.actividad || ACT) === ACT && (estadoDe(p) === 'sin_contactar' || porReclamar(p)); }).length;
    b.textContent = n; b.hidden = !n;
    b.title = n ? n + (n === 1 ? ' presupuesto por contactar o reclamar' : ' presupuestos por contactar o reclamar') : '';
  }
  function pintarConv() {
    pintarAviso();
    if (!$('conv-panel')) return;
    ['casa', 'bus'].forEach(function (tipo) {
      var l = presDe(tipo), f = $('conv-f-' + tipo);
      $('conv-n-' + tipo).textContent = l.length;
      poner('conv-l-' + tipo, !presCargado ? (presError ? '' : '<div class="empty">Cargando…</div>') :
        l.length ? l.map(function (p, i) { return filaPres(p, i, l.length); }).join('') :
        '<div class="empty">' + (tipo === 'casa' ? 'Aún no hay casas. Apunta la primera arriba.' : 'Aún no hay autobuses. Apunta el primero arriba.') + '</div>');
      f.querySelector('[type=submit]').textContent = presEdit[tipo] ? 'Guardar' : 'Añadir';
      f.querySelector('[data-conv-cancelar]').hidden = !presEdit[tipo];
      f.classList.toggle('editing', !!presEdit[tipo]);
    });
    $('conv-error').textContent = presError;
    poner('conv-total', textoTotal());
    poner('conv-pend', textoPendientes());
    var ts = tareas.filter(function (t) { return t.estado !== 'hecha' && areasDe(t).indexOf(ACT) >= 0; })
      .sort(function (a, b) { return (a.fecha_limite || '9999').localeCompare(b.fecha_limite || '9999'); });
    poner('conv-tareas', ts.length ? '<h2>Tareas de la convivencia <span class="n">' + ts.length + '</span></h2>' + ts.map(function (t) { return itemSemana(t, true); }).join('') : '');
  }

  function cargarPresupuestos() {
    if (presPend > 0) return;
    api.listarPres(pin).then(function (res) {
      if (presPend > 0) return;
      var antes = presFirma + presError;
      if (!res.ok) { if (res.error === 'pin') { mostrarPin('Vuelve a escribir el PIN.'); return; } presError = textoError(res); }
      else { presError = ''; presFirma = JSON.stringify(res.presupuestos || []); pres = res.presupuestos || []; presCargado = true; }
      if (antes !== presFirma + presError) pintarConv();
    }).catch(function (e) {
      var msg = e && e.status === 404 ? 'Falta ejecutar actualizacion-3.sql en Supabase.' : textoError(e);
      if (msg !== presError) { presError = msg; pintarConv(); }
    });
  }

  function guardarPres(datos) {
    presPend++;
    return api.guardarPres(datos).then(function (res) {
      presPend--;
      if (!res.ok) { if (res.error === 'pin') { mostrarPin('Vuelve a escribir el PIN.'); return null; } throw res; }
      var p = Object.assign({}, res.presupuesto);
      var i = pres.findIndex(function (x) { return x.id === p.id; });
      if (i >= 0) pres[i] = p; else pres.push(p);
      presFirma = JSON.stringify(pres);
      return p;
    }, function (err) { presPend--; throw err; });
  }
  function errorPres(err) {
    presError = err && err.error === 'dato' ? 'Revisa el precio o el número de buses.' :
      err && err.status === 404 ? 'Falta ejecutar actualizacion-3.sql en Supabase.' : textoError(err);
    pintarConv();
  }

  function editarPres(id) {
    var p = pres.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    var f = $('conv-f-' + p.tipo), el = f.elements;
    presEdit[p.tipo] = id;
    el.nombre.value = p.nombre;
    el.precio.value = p.precio == null ? '' : String(p.precio).replace('.', ',');
    el.notas.value = p.notas || '';
    if (el.buses) el.buses.value = p.buses == null ? '' : p.buses;
    pintarConv();
    f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.nombre.focus({ preventScroll: true });
  }

  function elegirPres(id) {
    var p = pres.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    var nuevo = !p.elegida;
    var cambios = [{ id: id, elegida: nuevo }];
    if (nuevo) presDe(p.tipo).forEach(function (x) { if (x.elegida && x.id !== id) cambios.push({ id: x.id, elegida: false }); });
    presError = '';
    Promise.all(cambios.map(guardarPres)).then(pintarConv, errorPres);
  }

  function cambiarEstado(id) {
    var p = pres.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    var sig = ESTADOS[(ESTADOS.indexOf(estadoDe(p)) + 1) % ESTADOS.length];
    presError = '';
    guardarPres({ id: id, estado: sig }).then(pintarConv, errorPres);
  }

  function borrarPres(id) {
    var p = pres.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    if (borrandoPres !== id) {
      borrandoPres = id; pintarConv();
      setTimeout(function () { if (borrandoPres === id) { borrandoPres = null; pintarConv(); } }, 4000);
      return;
    }
    borrandoPres = null;
    var copia = pres.slice();
    pres = pres.filter(function (x) { return x.id !== id; });
    if (presEdit[p.tipo] === id) { presEdit[p.tipo] = null; $('conv-f-' + p.tipo).reset(); }
    pintarConv();
    presPend++;
    api.borrarPres(id).then(function (res) {
      presPend--;
      if (!res.ok) { pres = copia; errorPres(res); } else presFirma = JSON.stringify(pres);
    }, function (err) { presPend--; pres = copia; errorPres(err); });
  }

  $('lista').addEventListener('submit', function (e) {
    var f = e.target.closest('.conv-form'); if (!f) return;
    e.preventDefault();
    var tipo = f.dataset.tipo, el = f.elements;
    var nombre = el.nombre.value.trim();
    if (!nombre) { el.nombre.focus(); return; }
    var precio = leerEuros(el.precio.value);
    if (precio === null) { presError = 'Precio no válido. Escribe solo el número, por ejemplo 2350 o 2.350,50.'; pintarConv(); el.precio.focus(); return; }
    var datos = { tipo: tipo, actividad: ACT, nombre: nombre.slice(0, 120), precio: precio, notas: el.notas.value.trim().slice(0, 1000) };
    if (tipo === 'bus') {
      var nb = el.buses.value.trim();
      if (nb && !/^\d{1,2}$/.test(nb)) { presError = 'El número de buses tiene que ser un número entero.'; pintarConv(); el.buses.focus(); return; }
      datos.buses = nb ? +nb : '';
    }
    if (presEdit[tipo]) {
      datos.id = presEdit[tipo];
      // Si por fin llega el precio, se da por respondido.
      var antes = pres.filter(function (x) { return x.id === datos.id; })[0];
      if (antes && antes.precio == null && precio !== '' && estadoDe(antes) !== 'respondido') datos.estado = 'respondido';
    }
    var btn = f.querySelector('[type=submit]');
    btn.disabled = true; presError = '';
    guardarPres(datos).then(function (p) {
      btn.disabled = false;
      if (!p) return;
      presEdit[tipo] = null; f.reset(); pintarConv(); el.nombre.focus();
    }).catch(function (err) { btn.disabled = false; errorPres(err); });
  });

  function render() {
    if (!cargado) return;
    var vis = tareas.filter(function (t) { return pasa(t, false); });
    var html = '';
    var semana = vista.modo === 'semana', conv = vista.modo === 'conv';
    $('filtros-lista').hidden = semana || conv;
    pintarAviso();
    document.querySelectorAll('[data-modo]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.modo === vista.modo)); });
    if (conv) {
      // El formulario no se vuelve a pintar para no borrar lo que se está escribiendo.
      if (!$('conv-panel')) $('lista').innerHTML = htmlConv();
      pintarConv();
    } else if (semana) {
      html = '<div class="semana-panel">' + htmlSemana() + '</div>';
    } else if (!tareas.length) {
      html = '<div class="empty"><b>Aún no hay tareas.</b> Escribe la primera arriba, o pídesela a Claude en el ordenador con <b>/tarea</b>.</div>';
    } else {
      GRUPOS.forEach(function (g) {
        if (g[0] === 'hechas' && !vista.hechas) return;
        var l = vis.filter(function (t) { return grupo(t) === g[0]; })
          .sort(function (a, b) { return (a.fecha_limite || '9999').localeCompare(b.fecha_limite || '9999') || String(a.creada || '').localeCompare(String(b.creada || '')); });
        if (g[0] === 'hechas') l.reverse();
        if (!l.length) return;
        html += '<section class="' + g[0] + '"><h2>' + g[1] + ' <span class="n">' + l.length + '</span></h2>' + l.map(function (t) { return fila(t, g[0]); }).join('') + '</section>';
      });
      if (!html) html = '<div class="empty">No hay tareas con estos filtros.</div>';
    }
    if (!conv) $('lista').innerHTML = html;
    pintarAgente();

    var abiertas = tareas.filter(function (t) { return t.estado !== 'hecha'; });
    var c = function (g) { return abiertas.filter(function (t) { return grupo(t) === g; }).length; };
    var venc = c('vencidas');
    $('stats').innerHTML =
      '<div class="stat"><b>' + abiertas.length + '</b><span>abiertas</span></div>' +
      '<div class="stat' + (venc ? ' warn' : '') + '"><b>' + venc + '</b><span>vencidas</span></div>' +
      '<div class="stat"><b>' + c('semana') + '</b><span>esta semana</span></div>';

    var cuenta = {};
    abiertas.forEach(function (t) {
      if (!pasa(t, true)) return;
      areasDe(t).forEach(function (k) { cuenta[k] = cuenta[k] || { n: 0, v: 0 }; cuenta[k].n++; if (grupo(t) === 'vencidas') cuenta[k].v++; });
    });
    function areaBtn(k, id) {
      var x = cuenta[k] || { n: 0, v: 0 };
      var cc = claseColor(k);
      return '<button class="area' + cc + '" id="area-' + id + '" data-area="' + esc(k) + '" aria-pressed="' + (vista.area === k) + '"><span>' + (cc ? '<span class="dot"></span>' : '') + esc(k) + '</span>' +
        '<span class="c' + (x.v ? ' warn' : '') + '">' + x.n + (x.v ? ' · ' + x.v + ' venc.' : '') + '</span></button>';
    }
    $('areas-cg').innerHTML = areaBtn('CG', 'cg');
    $('areas-cursos').innerHTML = CURSOS.map(function (k, i) { return areaBtn(k, 'cu' + i); }).join('');
    $('areas-comisiones').innerHTML = COMISIONES.map(function (k, i) { return areaBtn(k, 'co' + i); }).join('');
    $('areas-actividades').innerHTML = ACTIVIDADES.map(function (k, i) { return areaBtn(k, 'ac' + i); }).join('');
    var monitores = Object.keys(cuenta).filter(function (k) { return k !== 'CG' && k !== 'Sin decidir' && CURSOS.indexOf(k) < 0 && COMISIONES.indexOf(k) < 0 && ACTIVIDADES.indexOf(k) < 0; }).sort(function (a, b) { return a.localeCompare(b, 'es'); });
    $('bloque-monitores').hidden = !monitores.length;
    $('areas-monitores').innerHTML = monitores.map(function (k, i) { return areaBtn(k, 'm' + i); }).join('');

    var nombres = {};
    tareas.forEach(function (t) { var m = monitorDe(t); if (m) nombres[m] = 1; });
    $('lista-monitores').innerHTML = Object.keys(nombres).sort().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('');

    document.querySelectorAll('.filters [data-quien]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.quien === vista.quien)); });
    $('f-hechas').setAttribute('aria-pressed', String(vista.hechas));
  }

  function guardarVista() { escribir('senda-filtros', JSON.stringify({ quien: vista.quien, hechas: vista.hechas, modo: vista.modo })); }

  $('pantalla-app').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.closest('.filters')) {
      if (b.hasAttribute('data-modo')) { vista.modo = b.dataset.modo; guardarVista(); render(); if (vista.modo === 'conv') cargarPresupuestos(); }
      else if (b.hasAttribute('data-quien')) { vista.quien = b.dataset.quien; guardarVista(); render(); }
      else if (b.hasAttribute('data-hechas')) { vista.hechas = !vista.hechas; guardarVista(); render(); }
      return;
    }
    if (b.hasAttribute('data-sem')) { vista.sem = +b.dataset.sem; render(); return; }
    if (b.hasAttribute('data-pres-estado')) { cambiarEstado(b.dataset.presEstado); return; }
    if (b.hasAttribute('data-pres-elegir')) { elegirPres(b.dataset.presElegir); return; }
    if (b.hasAttribute('data-pres-editar')) { editarPres(b.dataset.presEditar); return; }
    if (b.hasAttribute('data-pres-borrar')) { borrarPres(b.dataset.presBorrar); return; }
    if (b.hasAttribute('data-conv-cancelar')) { var tp = b.dataset.convCancelar; presEdit[tp] = null; $('conv-f-' + tp).reset(); presError = ''; pintarConv(); return; }
    if (b.id === 's-pedir') { pedirResumen(b); return; }
    if (b.id === 's-copiar') {
      copiar(textoSemana()).then(function () { mensajeSemana('Copiado'); }, function () { mensajeSemana('No se ha podido copiar'); });
      return;
    }
    if (b.hasAttribute('data-area')) { vista.area = vista.area === b.dataset.area ? '' : b.dataset.area; vista.modo = 'lista'; guardarVista(); render(); return; }
    if (b.id === 'ver-agente') { vista.quien = 'agente'; vista.area = ''; vista.modo = 'lista'; guardarVista(); render(); $('lista').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (b.hasAttribute('data-otra')) {
      b.disabled = true;
      guardarRemoto({ id: b.dataset.otra, agente_estado: 'cola' }).catch(function (err) { b.disabled = false; mensaje(textoError(err), true); });
      return;
    }
    if (b.hasAttribute('data-editar')) { editar(b.dataset.editar); return; }
    if (b.hasAttribute('data-borrar')) {
      var id = b.dataset.borrar;
      if (borrando !== id) { borrando = id; render(); setTimeout(function () { if (borrando === id) { borrando = null; render(); } }, 4000); return; }
      borrando = null;
      var copia = tareas.slice();
      tareas = tareas.filter(function (x) { return x.id !== id; }); render();
      if (form.id === id) limpiarForm();
      pendientes++;
      api.borrar(id).then(function (res) {
        pendientes--;
        if (!res.ok) { tareas = copia; render(); mensaje(textoError(res), true); }
      }, function (err) { pendientes--; tareas = copia; render(); mensaje(textoError(err), true); });
    }
  });

  $('lista').addEventListener('toggle', function (e) {
    var d = e.target; if (!d.dataset || !d.dataset.res || !d.isConnected) return;
    if (d.open) abiertos[d.dataset.res] = true; else delete abiertos[d.dataset.res];
  }, true);

  $('lista').addEventListener('change', function (e) {
    var c = e.target.closest('[data-hecha]'); if (!c) return;
    var id = c.dataset.hecha;
    guardarRemoto({ id: id, estado: c.checked ? 'hecha' : 'pendiente' })
      .catch(function (err) { c.checked = !c.checked; mensaje(textoError(err), true); });
  });

  /* ================= Arranque ================= */
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  pintarForm();
  if (DEMO) { mostrarApp(); refrescar(); }
  else if (pin) { mostrarApp(); $('lista').innerHTML = '<div class="empty">Cargando tareas…</div>'; refrescar(); }
  else { mostrarPin(); }
})();
