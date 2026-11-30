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
  var vista = { quien: '', hechas: false, area: '' };
  var form = formVacio();
  var borrando = null;
  var firma = '';

  try { var s = JSON.parse(leer('senda-filtros') || '{}'); vista.quien = s.quien || ''; vista.hechas = !!s.hechas; } catch (e) {}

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
      borrar: function (id) { return rpc('borrar_tarea', { p_pin: pin, p_id: id }); }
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
        { titulo: 'Preparar el juego del viernes', asignado_a: '2º ESO', tipo_asignado: 'curso', quien_la_hace: 'agente', fecha_limite: addDays(h, 3), estado: 'en curso', resultado: 'Propuesta lista para revisar' },
        { titulo: 'Recordar a monitores que suban los tickets', asignado_a: 'Economía', tipo_asignado: 'comision', monitor: 'Monitor de ejemplo', quien_la_hace: 'yo', fecha_limite: addDays(h, -1) },
        { titulo: 'Reservar la casa', asignado_a: 'Convivencia', tipo_asignado: 'actividad', cg: true, quien_la_hace: 'yo', fecha_limite: addDays(h, 11) },
        { titulo: 'Fotos de la noche para Instagram', asignado_a: 'Redes', tipo_asignado: 'comision', quien_la_hace: 'agente', fecha_limite: addDays(h, 6) },
        { titulo: 'Hacer una gymkana en convivencias', notas: 'Pruebas por cursos, mezclando edades', asignado_a: '', quien_la_hace: 'yo', fecha_limite: '' }
      ];
      var l = base.map(function (t) {
        return Object.assign({ id: uid(), notas: '', estado: 'pendiente', origen: 'demo', creada: new Date().toISOString(), sincronizada: false, evento_calendario_id: '', resultado: '', tipo_asignado: '' }, t);
      });
      escribir(KEY, JSON.stringify(l));
      return l;
    }
    function guardarTodo(l) { escribir(KEY, JSON.stringify(l)); }
    return {
      listar: function () { return Promise.resolve({ ok: true, tareas: cargar() }); },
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
        guardarTodo(l);
        return Promise.resolve({ ok: true, tarea: r });
      },
      borrar: function (id) { guardarTodo(cargar().filter(function (x) { return x.id !== id; })); return Promise.resolve({ ok: true }); }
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
      recibir(res.tareas); mostrarApp(); pintarForm();
    }).catch(function (err) { $('entrar').disabled = false; $('pin-msg').textContent = textoError(err); });
  });

  $('salir').addEventListener('click', function () {
    pin = ''; escribir('senda-pin', null); tareas = []; cargado = false; mostrarPin();
  });

  /* ================= Sincronización ================= */
  function recibir(lista) {
    tareas = (lista || []).map(function (t) { var o = Object.assign({}, t); o.fecha_limite = o.fecha_limite || ''; return o; });
    var f = hoyISO() + JSON.stringify(tareas);
    if (!cargado || f !== firma) { firma = f; cargado = true; render(); }
    var d = new Date();
    $('estado-sync').textContent = DEMO ? 'Modo demostración: los datos solo se guardan en este navegador.' :
      'Sincronizado a las ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function refrescar() {
    if ($('pantalla-app').hidden || pendientes > 0) return;
    api.listar(pin).then(function (res) {
      if (pendientes > 0) return;
      if (!res.ok) { if (res.error === 'pin') mostrarPin('El PIN ha cambiado. Vuelve a escribirlo.'); else { $('estado-sync').textContent = textoError(res); if (!cargado) $('lista').innerHTML = '<div class="empty">' + esc(textoError(res)) + '</div>'; } return; }
      recibir(res.tareas);
    }).catch(function () { $('estado-sync').textContent = 'Sin conexión. Reintentando…'; });
  }
  setInterval(function () { if (!document.hidden) refrescar(); }, INTERVALO);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refrescar(); });
  window.addEventListener('online', refrescar);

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
    var quien = form.quien === 'agente' ? 'la prepara <b>el agente</b>' : 'la hace <b>una persona</b>';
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
      quien: t.quien_la_hace || 'yo', estado: t.estado || 'pendiente' };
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
    if (form.id) { datos.id = form.id; datos.estado = form.estado; }
    var era = !!form.id;
    $('guardar').disabled = true;
    guardarRemoto(datos).then(function (t) {
      if (!t) return;
      limpiarForm();
      var perdido = !('monitor' in t) && ((datos.cg && datos.asignado_a !== 'CG') || (datos.monitor && datos.monitor !== datos.asignado_a));
      if (perdido) mensaje('Guardada, pero sin el CG o el monitor: falta ejecutar actualizacion-1.sql en Supabase.', true);
      else mensaje(era ? 'Guardado' : 'Añadida');
      if (!era) $('texto').focus();
    }).catch(function (err) { mensaje(textoError(err), true); pintarForm(); });
  });

  var msgTimer;
  function mensaje(t, err) { var m = $('msg'); m.textContent = t; m.classList.toggle('err', !!err); clearTimeout(msgTimer); msgTimer = setTimeout(function () { m.textContent = ''; }, err ? 9000 : 3000); }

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
    var quien = t.quien_la_hace === 'agente' ? '<span class="pill agente">Agente</span>' : '<span class="pill yo">Persona</span>';
    var sinc = (!t.sincronizada && t.fecha_limite && est !== 'hecha') ? '<span class="pill pend" title="Claude la pasará al calendario la próxima vez">Falta pasar al calendario</span>' : '';
    var conf = borrando === t.id;
    var id = esc(t.id);
    var cc = claseColor(t.asignado_a);
    return '<div class="task' + (g === 'hechas' ? ' done' : '') + (cc ? ' curso' + cc : '') + (form.id === t.id ? ' editing' : '') + '">' +
      '<input type="checkbox" class="check" id="chk-' + id + '" data-hecha="' + id + '"' + (est === 'hecha' ? ' checked' : '') + ' aria-label="Marcar como hecha">' +
      '<span class="date">' + fFecha(t.fecha_limite) + '</span>' +
      '<button type="button" class="title" id="ed-' + id + '" data-editar="' + id + '" title="Editar">' + esc(t.titulo) + '</button>' +
      '<span class="side"><span class="estado ' + estCls + '">' + esc(est) + '</span>' +
      '<button type="button" class="del" id="edit-' + id + '" data-editar="' + id + '">Editar</button>' +
      '<button type="button" class="del' + (conf ? ' confirm' : '') + '" id="del-' + id + '" data-borrar="' + id + '">' + (conf ? '¿Borrar? Sí' : 'Borrar') + '</button></span>' +
      '<div class="meta"><span class="who">' + (cc ? '<span class="dot"></span>' : '') + esc(t.asignado_a || 'Sin decidir') + '</span>' +
      (t.cg && t.asignado_a !== 'CG' ? '<span class="who">· CG</span>' : '') +
      (t.monitor && t.monitor !== t.asignado_a ? '<span>· ' + esc(t.monitor) + '</span>' : '') + quien + sinc + '</div>' +
      (t.notas ? '<p class="notes">' + esc(t.notas) + '</p>' : '') +
      (t.resultado ? '<p class="notes">→ ' + esc(t.resultado) + '</p>' : '') +
      '</div>';
  }

  function render() {
    if (!cargado) return;
    var vis = tareas.filter(function (t) { return pasa(t, false); });
    var html = '';
    if (!tareas.length) {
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
    $('lista').innerHTML = html;

    var abiertas = tareas.filter(function (t) { return t.estado !== 'hecha'; });
    var c = function (g) { return abiertas.filter(function (t) { return grupo(t) === g; }).length; };
    var venc = c('vencidas');
    $('stats').innerHTML =
      '<div class="stat"><b>' + abiertas.length + '</b><span>abiertas</span></div>' +
      '<div class="stat' + (venc ? ' warn' : '') + '"><b>' + venc + '</b><span>vencidas</span></div>' +
      '<div class="stat"><b>' + c('semana') + '</b><span>esta semana</span></div>' +
      '<div class="stat"><b>' + c('ideas') + '</b><span>ideas</span></div>';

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

  function guardarVista() { escribir('senda-filtros', JSON.stringify({ quien: vista.quien, hechas: vista.hechas })); }

  $('pantalla-app').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.closest('.filters')) {
      if (b.hasAttribute('data-quien')) { vista.quien = b.dataset.quien; guardarVista(); render(); }
      else if (b.hasAttribute('data-hechas')) { vista.hechas = !vista.hechas; guardarVista(); render(); }
      return;
    }
    if (b.hasAttribute('data-area')) { vista.area = vista.area === b.dataset.area ? '' : b.dataset.area; render(); return; }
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
