/*
 * APP: ingreso con Google, menú, selector de período y redibujo.
 * Cambiar de sección no vuelve a leer la planilla; "Actualizar datos" sí.
 */
(function () {
  'use strict';
  const C = window.CONFIG, V = window.Vistas, F = V.F;
  const $ = s => document.querySelector(s);
  const ALCANCE = 'https://www.googleapis.com/auth/spreadsheets.readonly';

  const st = { token: null, vence: 0, modelo: null, desde: 0, hasta: 0, unidad: 'cer', seccion: 'economico', leidoA: null,
    gran: {}, filtros: {}, diaCaja: null };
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
    const mesesPrevios = st.modelo ? [st.modelo.meses[st.desde], st.modelo.meses[st.hasta]] : null;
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
      if (mesesPrevios) {
        const m = st.modelo.meses;
        st.desde = Math.max(0, m.indexOf(mesesPrevios[0]));
        st.hasta = m.indexOf(mesesPrevios[1]) >= 0 ? m.indexOf(mesesPrevios[1]) : m.length - 1;
      } else aplicarPreset('12m');
      armarSlider();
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

  // ---------- período ----------
  function ultimoCerrado() {
    const m = st.modelo.meses;
    for (let i = m.length - 1; i >= 0; i--) if (m[i] < st.modelo.mesHoy) return i;
    return m.length - 1;
  }
  function rango(a, b) {
    const m = st.modelo.meses;
    const i = m.findIndex(x => x >= a);
    let j = -1; for (let k = m.length - 1; k >= 0; k--) if (m[k] <= b) { j = k; break; }
    return (i >= 0 && j >= i) ? [i, j] : null;
  }
  function presets() {
    const m = st.modelo.meses, fin = ultimoCerrado(), anio = st.modelo.mesHoy.slice(0, 4);
    return {
      anio: rango(anio + '-01', m[fin]) || rango(anio + '-01', anio + '-12'),
      '12m': [Math.max(0, fin - 11), fin],
      anterior: rango((anio - 1) + '-01', (anio - 1) + '-12'),
      todo: [0, m.length - 1]
    };
  }
  function aplicarPreset(k) {
    const p = presets()[k]; if (!p) return;
    st.desde = p[0]; st.hasta = p[1];
  }
  function armarSlider() {
    const n = st.modelo.meses.length - 1;
    ['#rango-desde', '#rango-hasta'].forEach(s => { $(s).min = 0; $(s).max = n; });
    const p = presets();
    $('#btn-anterior').disabled = !p.anterior;
    $('#btn-anio').disabled = !p.anio;
    sincronizarSlider();
  }
  function sincronizarSlider() {
    const m = st.modelo.meses, n = Math.max(1, m.length - 1);
    $('#rango-desde').value = st.desde; $('#rango-hasta').value = st.hasta;
    $('#rango-relleno').style.left = (st.desde / n * 100) + '%';
    $('#rango-relleno').style.right = (100 - st.hasta / n * 100) + '%';
    const cant = st.hasta - st.desde + 1;
    $('#periodo-texto').textContent = F.mesLargo(m[st.desde]) + (st.desde === st.hasta ? '' : ' a ' + F.mesLargo(m[st.hasta])) +
      ' (' + cant + (cant === 1 ? ' mes' : ' meses') + ')';
    const p = presets();
    document.querySelectorAll('[data-preset]').forEach(b => {
      const q = p[b.dataset.preset];
      b.setAttribute('aria-pressed', String(!!q && q[0] === st.desde && q[1] === st.hasta));
    });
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
    $('#nota-nominal').hidden = sec.unidad || !sec.periodo;
    document.querySelector('.controles').hidden = !sec.periodo;
    document.querySelectorAll('[data-unidad]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.unidad === st.unidad)));
    sincronizarSlider();

    graficos.forEach(g => g.destroy()); graficos = [];
    const r = sec.fn(st.modelo, st);
    $('#contenido').innerHTML = r.html;
    r.graficos.forEach(g => {
      const el = document.getElementById(g.id);
      if (el) graficos.push(new Chart(el, g.cfg));
    });
    if (r.alMontar) r.alMontar($('#contenido'));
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
    document.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { aplicarPreset(b.dataset.preset); st.diaCaja = null; dibujar(true); });
    document.querySelectorAll('[data-unidad]').forEach(b => b.onclick = () => { st.unidad = b.dataset.unidad; dibujar(true); });
    const mover = (cual, redibujar) => {
      let a = +$('#rango-desde').value, b = +$('#rango-hasta').value;
      if (a > b) { if (cual === 'desde') a = b; else b = a; }
      st.desde = a; st.hasta = b;
      if (redibujar) { st.diaCaja = null; dibujar(true); } else sincronizarSlider();
    };
    $('#rango-desde').addEventListener('input', () => mover('desde', false));
    $('#rango-hasta').addEventListener('input', () => mover('hasta', false));
    $('#rango-desde').addEventListener('change', () => mover('desde', true));
    $('#rango-hasta').addEventListener('change', () => mover('hasta', true));
    window.addEventListener('hashchange', () => irA(location.hash.slice(1)));

    // Controles dentro de las secciones (escala de gráficos, filtros, día de caja)
    const contenido = $('#contenido');
    contenido.addEventListener('click', e => {
      const b = e.target.closest('[data-control]'); if (!b) return;
      const ctl = b.dataset.control, val = b.dataset.valor;
      if (ctl === 'limpiarFiltros') st.filtros = {};
      else if (ctl.startsWith('gran.')) st.gran[ctl.slice(5)] = val;
      else if (ctl === 'diaCaja') st.diaCaja = val;
      else return;
      dibujar(true);
    });
    contenido.addEventListener('change', e => {
      const f = e.target.closest('[data-filtro]');
      if (f) {
        const k = f.dataset.filtro;
        if (f.value) st.filtros[k] = f.value; else delete st.filtros[k];
        if (k === 'cat') delete st.filtros.sub;
        return dibujar(true);
      }
      const d = e.target.closest('[data-control-input="diaCaja"]');
      if (d) { st.diaCaja = d.value || 'todo'; dibujar(true); }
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
    armarMenu();
    eventos();
    configurarGraficos();
    iniciarGoogle();
  });
})();
