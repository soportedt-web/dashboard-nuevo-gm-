/*
 * APP: ingreso con Google, menú, selector de fechas, filtros cruzados y redibujo.
 * Cambiar de sección no vuelve a leer la planilla; "Actualizar datos" sí.
 */
(function () {
  'use strict';
  const C = window.CONFIG, V = window.Vistas, F = V.F, D = V.fechas;
  const $ = s => document.querySelector(s);
  const ALCANCE = 'https://www.googleapis.com/auth/spreadsheets.readonly';

  const st = { token: null, vence: 0, modelo: null, desde: null, hasta: null, preset: '12m', previo: null,
    unidad: 'cer', seccion: 'economico', leidoA: null, gran: {}, filtros: {}, rfm: '' };
  let clienteToken = null, esperaToken = null, graficos = [];

  // ---------- ingreso ----------
  const configurado = () => C.CLIENT_ID && !/^PEGAR/.test(C.CLIENT_ID) && C.API_KEY && !/^PEGAR/.test(C.API_KEY);

  function mensajeLogin(txt, esError) {
    const el = $('#login-mensaje'); el.textContent = txt || ''; el.classList.toggle('error', !!esError);
  }

  function iniciarGoogle() {
    if (!configurado()) {
      mensajeLogin('Falta cargar el ID de cliente y la clave de API en js/config.js.', true);
      return;
    }
    if (!(window.google && google.accounts && google.accounts.oauth2)) return setTimeout(iniciarGoogle, 150);
    clienteToken = google.accounts.oauth2.initTokenClient({
      client_id: C.CLIENT_ID,
      scope: ALCANCE,
      callback: alRecibirToken,
      error_callback: e => {
        const msg = e && e.type === 'popup_closed' ? 'Se cerró la ventana de Google antes de terminar. Probá de nuevo.'
          : e && e.type === 'popup_failed_to_open' ? 'El navegador bloqueó la ventana de Google. Permití ventanas emergentes para este sitio.'
          : 'No se pudo completar el ingreso con Google.';
        if (esperaToken) { esperaToken.reject(new Error(msg)); esperaToken = null; }
        mensajeLogin(msg, true);
      }
    });
    $('#btn-entrar').disabled = false;
  }

  function alRecibirToken(r) {
    if (r.error) {
      const msg = 'Google no autorizó el ingreso (' + r.error + '). Si tu cuenta no está en la lista de usuarios habilitados, pedí que te agreguen.';
      if (esperaToken) { esperaToken.reject(new Error(msg)); esperaToken = null; }
      return mensajeLogin(msg, true);
    }
    st.token = r.access_token;
    st.vence = Date.now() + ((+r.expires_in || 3600) - 60) * 1000;
    if (esperaToken) { esperaToken.resolve(st.token); esperaToken = null; return; }
    cargar();
  }

  function obtenerToken(forzar) {
    if (st.token && Date.now() < st.vence && !forzar) return Promise.resolve(st.token);
    return new Promise((resolve, reject) => {
      esperaToken = { resolve, reject };
      clienteToken.requestAccessToken({ prompt: '' });
    });
  }

  function salir() {
    if (st.token && google.accounts.oauth2.revoke) google.accounts.oauth2.revoke(st.token, () => {});
    st.token = null; st.modelo = null;
    $('#app').hidden = true; $('#pantalla-login').hidden = false;
    mensajeLogin('Saliste del tablero.');
  }

  // ---------- lectura ----------
  async function cargar() {
    $('#pantalla-login').hidden = true; $('#app').hidden = false;
    $('#contenido').innerHTML = '<div class="cargando"><div class="registro"></div><p>Leyendo las planillas…</p></div>';
    $('#avisos').innerHTML = '';
    try {
      let crudo;
      try { crudo = await Datos.leer(await obtenerToken(), C); }
      catch (e) {
        if (e.status === 401) crudo = await Datos.leer(await obtenerToken(true), C);
        else throw e;
      }
      st.modelo = Datos.procesar(crudo, C);
      st.leidoA = new Date();
      if (!st.modelo.meses.length) throw new Error('Las planillas no tienen registros con fecha.');
      if (st.preset) aplicarPreset(st.preset); else limitar();
      dibujar();
    } catch (e) {
      let txt = e.message || String(e);
      if (e.status === 403) txt = 'Tu cuenta no tiene permiso para leer alguna de las planillas (2.3 GM | DataEntry o 1.1 GM | Egresos). Pedí que te las compartan como Lector. Detalle de Google: ' + e.message;
      if (e.status === 404) txt = 'No se encontró una planilla o una hoja. Revisá los IDs y nombres de hojas en js/config.js. Detalle de Google: ' + e.message;
      $('#contenido').innerHTML = '<div class="error-carga"><h2>No se pudieron leer los datos</h2><p>' +
        txt.replace(/</g, '&lt;') + '</p><button class="boton" id="btn-reintentar">Volver a intentar</button></div>';
      $('#btn-reintentar').onclick = cargar;
    }
  }

  // ---------- fechas ----------
  const hoy = () => D.sinHora(st.modelo ? st.modelo.hoy : new Date());
  const primerDia = () => D.deClave(st.modelo.meses[0]);
  const iso = d => D.claveDia(d);

  function presets() {
    const h = hoy(), l = D.lunes(h), y = h.getFullYear(), m = h.getMonth();
    return {
      hoy: [h, h],
      ayer: [D.masDias(h, -1), D.masDias(h, -1)],
      semana: [l, h],
      semanaPasada: [D.masDias(l, -7), D.masDias(l, -1)],
      mes: [new Date(y, m, 1), h],
      mesPasado: [new Date(y, m - 1, 1), new Date(y, m, 0)],
      '30d': [D.masDias(h, -29), h],
      anio: [new Date(y, 0, 1), h],
      '12m': [new Date(y, m - 12, 1), new Date(y, m, 0)],
      anterior: [new Date(y - 1, 0, 1), new Date(y - 1, 11, 31)],
      todo: [primerDia(), h]
    };
  }
  function limitar() {
    const min = primerDia(), max = hoy();
    if (st.desde < min) st.desde = min;
    if (st.hasta > max) st.hasta = max;
    if (st.desde > st.hasta) st.desde = st.hasta;
  }
  function aplicarPreset(k) {
    const p = presets()[k]; if (!p) return;
    st.desde = p[0]; st.hasta = p[1]; st.preset = k; st.previo = null; st.gran = {};
    limitar();
  }
  function fijarRango(d, h, guardarPrevio) {
    if (guardarPrevio) st.previo = { desde: st.desde, hasta: st.hasta, preset: st.preset };
    st.desde = D.sinHora(d < h ? d : h); st.hasta = D.sinHora(d < h ? h : d);
    st.preset = null; st.gran = {};
    limitar();
  }
  // Flechas: corren el período por su mismo largo (meses enteros se corren de a meses)
  function mover(dir) {
    const d = st.desde, h = st.hasta;
    let nd, nh;
    const mesesEnteros = d.getDate() === 1 && h.getTime() === D.finMes(h).getTime();
    if (mesesEnteros) {
      const k = (h.getFullYear() - d.getFullYear()) * 12 + h.getMonth() - d.getMonth() + 1;
      nd = new Date(d.getFullYear(), d.getMonth() + k * dir, 1);
      nh = D.finMes(new Date(h.getFullYear(), h.getMonth() + k * dir, 1));
    } else {
      const n = D.diasEntre(d, h);
      nd = D.masDias(d, n * dir); nh = D.masDias(h, n * dir);
    }
    if (nd > hoy() || nh < primerDia()) return;
    st.desde = nd; st.hasta = nh; st.preset = null; st.previo = null;
    limitar();
    dibujar(true);
  }

  function sincronizarFechas() {
    const min = iso(primerDia()), max = iso(hoy());
    const de = $('#fecha-desde'), ha = $('#fecha-hasta');
    de.min = ha.min = min; de.max = ha.max = max;
    de.value = iso(st.desde); ha.value = iso(st.hasta);
    const p = presets();
    document.querySelectorAll('[data-preset]').forEach(b => {
      const q = p[b.dataset.preset];
      b.setAttribute('aria-pressed', String(!!q && iso(q[0]) === iso(st.desde) && iso(q[1]) === iso(st.hasta)));
    });
    const n = D.diasEntre(st.desde, st.hasta);
    const pd = D.masAnios(st.desde, -1), ph = D.masAnios(st.hasta, -1);
    $('#periodo-texto').innerHTML = (n === 1 ? '1 día' : n.toLocaleString('es-AR') + ' días') +
      ' · Las variaciones comparan contra el ' + F.fecha(pd) + (n > 1 ? ' al ' + F.fecha(ph) : '') +
      (st.previo ? ' · <button class="enlace" id="btn-volver">Volver al período anterior</button>' : '');
    $('#btn-atras').disabled = st.desde <= primerDia();
    $('#btn-adelante').disabled = st.hasta >= hoy();
  }

  // ---------- filtros ----------
  function alternarFiltro(campos, valor) {
    const ks = campos.split(',');
    const activo = ks.every(k => st.filtros[k] === valor);
    ks.forEach(k => { if (activo) delete st.filtros[k]; else st.filtros[k] = valor; });
    if (!activo && ks.includes('categoria')) delete st.filtros.subcategoria;
    dibujar(true);
  }

  // ---------- dibujo ----------
  function dibujar(mantenerScroll) {
    if (!st.modelo) return;
    const y = window.scrollY, yp = $('#principal').scrollTop;
    const sec = V.SECCIONES.find(s => s.id === st.seccion) || V.SECCIONES[0];
    document.querySelectorAll('#menu a').forEach(a => a.classList.toggle('activo', a.dataset.seccion === sec.id));
    $('#titulo').textContent = sec.nombre;
    $('#descripcion').textContent = sec.desc;
    $('#control-unidad').hidden = !sec.unidad;
    $('#nota-nominal').hidden = sec.unidad;
    document.querySelectorAll('[data-unidad]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.unidad === st.unidad)));
    sincronizarFechas();

    graficos.forEach(g => g.destroy()); graficos = [];
    const r = sec.fn(st.modelo, st);
    $('#contenido').innerHTML = r.html;
    r.graficos.forEach(g => {
      const el = document.getElementById(g.id);
      if (el) graficos.push(new Chart(el, g.cfg));
    });
    if (r.alMontar) r.alMontar($('#contenido'));
    V.aplicarOrdenes($('#contenido')); // cada tabla mantiene el orden elegido al tocar su encabezado
    if (mantenerScroll) { window.scrollTo(0, y); $('#principal').scrollTop = yp; }
    const hora = st.leidoA ? st.leidoA.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    $('#estado-lectura').textContent = 'Datos leídos el ' + hora;
    $('#avisos').innerHTML = st.modelo.avisos.length
      ? '<h2>Para tener en cuenta</h2><ul>' + st.modelo.avisos.map(a => '<li>' + a + '</li>').join('') + '</ul>' : '';
  }

  function irA(id) {
    if (id === 'pagos') id = 'egresos'; // Pagos ahora está dentro de Egresos
    if (!V.SECCIONES.some(s => s.id === id)) id = 'economico';
    st.seccion = id;
    if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
    dibujar();
    $('#principal').scrollTop = 0; window.scrollTo(0, 0);
  }

  // ---------- arranque ----------
  function armarMenu() {
    $('#menu').innerHTML = V.SECCIONES.map(s => '<a href="#' + s.id + '" data-seccion="' + s.id + '">' + s.nombre + '</a>').join('');
    $('#menu').addEventListener('click', e => {
      const a = e.target.closest('a[data-seccion]'); if (!a) return;
      e.preventDefault(); irA(a.dataset.seccion);
    });
  }

  function eventos() {
    $('#btn-entrar').onclick = () => {
      mensajeLogin('Abriendo la ventana de Google…');
      clienteToken.requestAccessToken({ prompt: st.token ? '' : 'select_account' });
    };
    $('#btn-actualizar').onclick = cargar;
    $('#btn-salir').onclick = salir;
    document.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { aplicarPreset(b.dataset.preset); dibujar(true); });
    document.querySelectorAll('[data-unidad]').forEach(b => b.onclick = () => { st.unidad = b.dataset.unidad; dibujar(true); });
    $('#btn-atras').onclick = () => mover(-1);
    $('#btn-adelante').onclick = () => mover(1);
    const alCambiarFecha = () => {
      const d = $('#fecha-desde').value, h = $('#fecha-hasta').value;
      if (!d || !h) return;
      fijarRango(D.deClave(d), D.deClave(h), false); st.previo = null;
      dibujar(true);
    };
    $('#fecha-desde').addEventListener('change', alCambiarFecha);
    $('#fecha-hasta').addEventListener('change', alCambiarFecha);
    $('#periodo-texto').addEventListener('click', e => {
      if (!e.target.closest('#btn-volver') || !st.previo) return;
      const p = st.previo; st.desde = p.desde; st.hasta = p.hasta; st.preset = p.preset; st.previo = null; st.gran = {};
      dibujar(true);
    });
    window.addEventListener('hashchange', () => irA(location.hash.slice(1)));

    // Controles dentro de las secciones
    const contenido = $('#contenido');
    contenido.addEventListener('click', e => {
      // Ordenar una tabla tocando su encabezado (no redibuja)
      const th = e.target.closest('thead th');
      const o = e.target.closest('[data-ord]') || (th && th.querySelector('[data-ord]'));
      if (o) return V.clicOrden(o);
      // Abrir y cerrar categorías (no redibuja)
      const todas = e.target.closest('[data-abrir-todas]');
      if (todas) return V.abrirTodas(todas);
      const grupo = e.target.closest('tr[data-grupo]');
      if (grupo && !e.target.closest('button, a, input')) return V.alternarGrupo(grupo);
      const q = e.target.closest('[data-quitar]');
      if (q) { delete st.filtros[q.dataset.quitar]; return dibujar(true); }
      const b = e.target.closest('[data-control]');
      if (b) {
        const ctl = b.dataset.control, val = b.dataset.valor;
        if (ctl === 'limpiarFiltros') st.filtros = {};
        else if (ctl.startsWith('gran.')) st.gran[ctl.slice(5)] = val;
        else if (ctl === 'rfm') st.rfm = (b.tagName === 'TR' && st.rfm === val) ? '' : val; // tocar de nuevo el segmento vuelve a todos
        else return;
        return dibujar(true);
      }
      const fila = e.target.closest('tr[data-f]');
      if (fila && !e.target.closest('button, a, input')) alternarFiltro(fila.dataset.f, fila.dataset.v);
    });
    contenido.addEventListener('change', e => {
      const f = e.target.closest('[data-filtro]'); if (!f) return;
      const k = f.dataset.filtro;
      if (f.value) st.filtros[k] = f.value; else delete st.filtros[k];
      if (k === 'categoria') delete st.filtros.subcategoria;
      dibujar(true);
    });
    // Clics en gráficos (los arma vistas.js)
    document.addEventListener('gm-accion', e => {
      const a = e.detail || {};
      if (a.filtro) alternarFiltro(a.filtro.campo, a.filtro.valor);
      else if (a.rango) { fijarRango(D.deClave(a.rango[0]), D.deClave(a.rango[1]), true); dibujar(true); }
    });
  }

  function configurarGraficos() {
    Chart.defaults.font.family = "'Archivo', 'Helvetica Neue', Arial, sans-serif";
    Chart.defaults.font.size = 12;
    Chart.defaults.color = '#4A4F55';
    Chart.defaults.plugins.legend.labels.boxWidth = 12;
    Chart.defaults.plugins.legend.labels.boxHeight = 12;
    Chart.defaults.plugins.tooltip.backgroundColor = '#000';
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.tooltip.cornerRadius = 4;
    Chart.defaults.animation.duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 400;
  }

  document.addEventListener('DOMContentLoaded', () => {
    st.seccion = location.hash.slice(1) || 'economico';
    if (st.seccion === 'pagos') st.seccion = 'egresos';
    armarMenu();
    eventos();
    configurarGraficos();
    iniciarGoogle();
  });
})();
