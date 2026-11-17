/*
 * VISTAS: cálculos de cada sección y su HTML + gráficos.
 * Cada vista devuelve { html, graficos: [{ id, cfg }], alMontar?: fn(raiz) }.
 *
 * Período: st.desde / st.hasta (fechas, día por día). Las variaciones comparan
 * contra las mismas fechas del año anterior.
 * Filtros cruzados: st.filtros = { campo: valor }. Valen para todas las
 * secciones donde ese campo existe. Filas y barras con data-f / data-v (o un
 * clic en un gráfico) prenden y apagan filtros; app.js los maneja.
 */
(function (global) {
  'use strict';

  const COL = {
    tinta: '#17191C', cian: '#0096D2', magenta: '#E4007B', amarillo: '#E8D800', amarilloOscuro: '#D9C400',
    borde: '#C4CAD0', gris: '#8A8F96', cianClaro: '#7FCBE9', magentaClaro: '#F27FBD',
    cianOscuro: '#005C82', magentaOscuro: '#8C004B', amarilloClaro: '#F5EC80', grisClaro: '#DADDE0'
  };
  const SERIE = [COL.cian, COL.magenta, COL.tinta, COL.amarillo, COL.cianClaro, COL.magentaClaro,
    COL.gris, COL.cianOscuro, COL.magentaOscuro, COL.amarilloClaro, COL.grisClaro, COL.borde];

  // ---------- formatos ----------
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const MESES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const F = {
    pesos: n => (n < 0 ? '−$ ' : '$ ') + Math.round(Math.abs(n)).toLocaleString('es-AR'),
    corto(n) {
      const a = Math.abs(n), s = n < 0 ? '−$ ' : '$ ';
      const f = (x, d) => x.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
      if (a >= 1e9) return s + f(a / 1e9, 2) + ' mil M';
      if (a >= 1e6) return s + f(a / 1e6, a >= 1e8 ? 0 : 1) + ' M';
      if (a >= 1e4) return s + f(a / 1e3, 0) + ' mil';
      return s + Math.round(a).toLocaleString('es-AR');
    },
    pct: (n, d = 1) => isFinite(n) ? (n * 100).toLocaleString('es-AR', { maximumFractionDigits: d, minimumFractionDigits: d }) + ' %' : 's/d',
    entero: n => Math.round(n).toLocaleString('es-AR'),
    mes: m => MESES[+m.slice(5) - 1] + ' ' + m.slice(2, 4),
    mesLargo: m => MESES_LARGO[+m.slice(5) - 1] + ' ' + m.slice(0, 4),
    fecha: d => d ? String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear() : '',
    fechaCorta: d => d.getDate() + ' ' + MESES[d.getMonth()] + ' ' + String(d.getFullYear()).slice(2),
    delta(a, p) {
      if (p === undefined || p === null) return '–';
      if (!p) return a ? 'nuevo' : '–';
      const d = (a - p) / Math.abs(p);
      return (d > 0.0005 ? '+' : d < -0.0005 ? '−' : '') + F.pct(Math.abs(d));
    }
  };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const esCF = n => /consumidor final/i.test(n) || n === 'Sin cliente';

  // ---------- fechas ----------
  const DIA = 86400000;
  const sinHora = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const claveDia = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const claveMes = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  const deClave = k => k.length === 7 ? new Date(+k.slice(0, 4), +k.slice(5) - 1, 1) : new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8));
  const masDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const masAnios = (d, n) => new Date(d.getFullYear() + n, d.getMonth(), d.getDate());
  const iniMes = d => new Date(d.getFullYear(), d.getMonth(), 1);
  const finMes = d => new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const diasEntre = (a, b) => Math.round((sinHora(b) - sinHora(a)) / DIA) + 1;
  const lunes = d => { const x = sinHora(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  function semanaISO(d) {
    const x = sinHora(d); x.setDate(x.getDate() + 3 - ((x.getDay() + 6) % 7));
    const e = new Date(x.getFullYear(), 0, 4);
    return 1 + Math.round(((x - e) / DIA - 3 + ((e.getDay() + 6) % 7)) / 7);
  }
  const mayor = (a, b) => a > b ? a : b, menor = (a, b) => a < b ? a : b;

  // ---------- cálculos ----------
  const sum = (a, f) => a.reduce((t, x) => t + (f(x) || 0), 0);
  function agrupar(a, kf, vf) {
    const m = new Map();
    a.forEach(x => { const k = kf(x); m.set(k, (m.get(k) || 0) + vf(x)); });
    return m;
  }
  const ordenar = m => [...m.entries()].sort((a, b) => b[1] - a[1]);

  // ---------- filtros cruzados ----------
  const CAMPOS_F = {
    tipoCliente: { t: 'Tipo de cliente', ds: { ventas: x => x.tipoCliente } },
    categoria: { t: 'Categoría', ds: { ventas: x => x.categoria } },
    subcategoria: { t: 'Subcategoría', ds: { ventas: x => x.subcategoria } },
    concepto: { t: 'Producto', ds: { ventas: x => x.concepto } },
    cliente: { t: 'Cliente', ds: { ventas: x => x.cliente, cobros: x => x.cliente, cxc: x => x.cliente } },
    medioCobro: { t: 'Medio de cobro', ds: { cobros: x => x.medio } },
    tipoEgreso: { t: 'Tipo de egreso', ds: { egresos: x => x.tipo } },
    subconcepto: { t: 'Subconcepto', ds: { egresos: x => x.sub } },
    proveedor: { t: 'Proveedor', ds: { egresos: x => x.proveedor, cxp: x => x.proveedor } },
    medioPago: { t: 'Medio de pago', ds: { egresos: x => x.medio } },
    clasificacion: { t: 'Fijo / variable', ds: { egresos: x => x.clas } }
  };
  let ACTIVOS = {}; // filtros vigentes mientras se arma una sección (para marcar filas)
  function filtrador(filtros, ds, excepto) {
    const act = Object.entries(filtros || {}).filter(([k]) => k !== excepto && CAMPOS_F[k] && CAMPOS_F[k].ds[ds]);
    return x => act.every(([k, v]) => CAMPOS_F[k].ds[ds](x) === v);
  }
  const aplica = (k, dss) => CAMPOS_F[k] && dss.some(d => CAMPOS_F[k].ds[d]);

  // Barra de filtros: desplegables de la sección + chips de los filtros activos
  function barraFiltros(st, modelo, c, dss, selects) {
    const fl = st.filtros || {};
    const sels = (selects || []).map(([campo, ds]) => {
      const fx = filtrador(fl, ds, campo);
      const base = (ds === 'cxc' ? modelo.cxc.filter(x => !x.fv || (x.fv >= c.desde && x.fv <= c.hasta)) : modelo[ds].filter(c.en)).filter(fx);
      const ops = [...new Set(base.map(CAMPOS_F[campo].ds[ds]))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));
      if (fl[campo] && !ops.includes(fl[campo])) ops.unshift(fl[campo]);
      return '<label class="filtro"><span>' + CAMPOS_F[campo].t + '</span><select data-filtro="' + campo + '"><option value="">Todos</option>' +
        ops.map(o => '<option' + (o === fl[campo] ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select></label>';
    }).join('');
    const activos = Object.keys(fl).filter(k => CAMPOS_F[k]);
    const chips = activos.map(k => {
      const ok = aplica(k, dss);
      return '<span class="chip-filtro' + (ok ? '' : ' no-aplica') + '"' + (ok ? '' : ' title="Este filtro no afecta a esta sección"') + '>' +
        CAMPOS_F[k].t + ': <b>' + esc(fl[k]) + '</b><button data-quitar="' + k + '" aria-label="Quitar filtro">×</button></span>';
    }).join('');
    if (!sels && !chips) return '<p class="ayuda-filtros">Tocá una barra, un color o una fila para filtrar todo el tablero.</p>';
    return '<div class="filtros">' + sels +
      (chips ? '<div class="chips">' + chips + (activos.length > 1 ? '<button class="boton boton-chico" data-control="limpiarFiltros" data-valor="1">Quitar todos</button>' : '') + '</div>'
        : '<p class="ayuda-filtros">Tocá una barra, un color o una fila para filtrar todo el tablero.</p>') + '</div>';
  }

  // ---------- período y comparación ----------
  function inicios(modelo) {
    if (modelo._ini) return modelo._ini;
    const minF = a => a.reduce((m, x) => (!m || x.f < m) ? x.f : m, null);
    const im = d => d ? iniMes(d) : null;
    const det = modelo.ventas.filter(x => x.concepto !== 'Histórico sin detalle');
    const eq = global.CONFIG.EQUILIBRIO_DESDE || '2000-01';
    modelo._ini = {
      vDatos: im(minF(modelo.ventas)), vDet: im(minF(det)),
      eDatos: im(minF(modelo.egresos)), eDet: mayor(im(minF(modelo.egresos)) || deClave(eq), deClave(eq)),
      cDatos: im(minF(modelo.cobros))
    };
    return modelo._ini;
  }

  function contexto(modelo, st) {
    const desde = sinHora(st.desde), hasta = sinHora(st.hasta);
    const ini = inicios(modelo);
    const prev = { desde: masAnios(desde, -1), hasta: masAnios(hasta, -1) };
    const completos = desde.getDate() === 1 && hasta.getTime() === finMes(hasta).getTime();
    // Hay comparación si el año anterior tiene datos y, cuando son totales mensuales sin detalle, se eligieron meses enteros
    const ok = (datos, detalle) => !!datos && prev.desde >= datos && (prev.desde >= detalle || completos);
    const fl = st.filtros || {};
    const ventasFiltradas = Object.keys(fl).some(k => aplica(k, ['ventas']));
    const en = x => x.f >= desde && x.f <= hasta, enP = x => x.f >= prev.desde && x.f <= prev.hasta;
    const sel = [];
    for (let d = iniMes(desde); d <= hasta; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) sel.push(claveMes(d));
    const all = {
      ventas: modelo.ventas.filter(filtrador(fl, 'ventas')),
      cobros: modelo.cobros.filter(filtrador(fl, 'cobros')),
      egresos: modelo.egresos.filter(filtrador(fl, 'egresos'))
    };
    ACTIVOS = fl;
    return {
      desde, hasta, prev, en, enP, sel, labels: sel.map(F.mes), dias: diasEntre(desde, hasta), completos, ini,
      v: x => st.unidad === 'cer' ? x.cer : x.nom,
      all, ventas: all.ventas.filter(en), cobros: all.cobros.filter(en), egresos: all.egresos.filter(en),
      comp: {
        ventas: ventasFiltradas ? ok(ini.vDet, ini.vDet) : ok(ini.vDatos, ini.vDet),
        ventasDet: ok(ini.vDet, ini.vDet), cobros: ok(ini.cDatos, ini.cDatos), egresos: ok(ini.eDatos, ini.eDet)
      },
      unidadTxt: st.unidad === 'cer' ? 'en pesos de hoy (CER)' : 'en pesos nominales'
    };
  }
  function comparar(c, arr, vf, ds) {
    if (!c.comp[ds]) return null;
    return { act: sum(arr.filter(c.en), vf), ant: sum(arr.filter(c.enP), vf) };
  }
  function compararCuenta(c, arr, kf, ds) {
    if (!c.comp[ds]) return null;
    const n = f => new Set(arr.filter(f).map(kf)).size;
    return { act: n(c.en), ant: n(c.enP), cuenta: true };
  }
  function deltas(c, arr, kf, vf, ds) {
    if (!c.comp[ds]) return null;
    return { a: agrupar(arr.filter(c.en), kf, vf), p: agrupar(arr.filter(c.enP), kf, vf) };
  }
  const celDelta = (d, k) => d ? F.delta(d.a.get(k) || 0, d.p.has(k) ? d.p.get(k) : 0) : '';
  // Variación en tarjetas: solo flecha y porcentaje; el detalle queda en el tooltip
  function textoComp(cp, subirEsBueno = true, fmt) {
    if (!cp) return null; // sin datos comparables: la tarjeta no muestra variación
    const fx = fmt || (cp.cuenta ? F.entero : F.pesos);
    if (!cp.ant) return null;
    const d = (cp.act - cp.ant) / Math.abs(cp.ant);
    const flecha = d > 0.0005 ? '▲' : d < -0.0005 ? '▼' : '=';
    const bueno = Math.abs(d) <= 0.0005 ? null : (d > 0) === subirEsBueno;
    return { txt: flecha + ' ' + F.pct(Math.abs(d)), cls: bueno === null ? 'neutro' : bueno ? 'bien' : 'mal', title: 'Año anterior: ' + fx(cp.ant) };
  }

  // ---------- piezas de HTML ----------
  function kpi(o) {
    return '<div class="kpi' + (o.destacado ? ' kpi-destacado' : '') + '">' +
      '<div class="kpi-titulo"' + (o.ayuda ? ' title="' + esc(o.ayuda) + '"' : '') + '>' + o.titulo + (o.ayuda ? ' <span class="i" aria-hidden="true">i</span>' : '') + '</div>' +
      '<div class="kpi-valor"' + (o.completo ? ' title="' + esc(o.completo) + '"' : '') + '>' + o.valor + '</div>' +
      (o.comp ? '<div class="kpi-comp ' + o.comp.cls + '"' + (o.comp.title ? ' title="' + esc(o.comp.title) + '"' : '') + '>' + o.comp.txt + '</div>' : '') +
      (o.detalle ? '<div class="kpi-detalle">' + o.detalle + '</div>' : '') + '</div>';
  }
  const hoja = kpis => { kpis = kpis.filter(Boolean); return '<div class="corte"><div class="hoja" style="--n:' + kpis.length + '">' + kpis.map(kpi).join('') + '</div></div>'; };
  const miniKpis = kpis => { kpis = kpis.filter(Boolean); return '<div class="mini-kpis" style="--n:' + kpis.length + '">' + kpis.map(kpi).join('') + '</div>'; };
  function panel(titulo, cuerpo, nota, clase, acciones) {
    const cab = acciones ? '<div class="panel-cabecera"><h2>' + titulo + '</h2>' + acciones + '</div>' : '<h2>' + titulo + '</h2>';
    return '<section class="panel ' + (clase || '') + '">' + cab + cuerpo +
      (nota ? '<p class="nota">' + nota + '</p>' : '') + '</section>';
  }
  const bloque = (titulo, cuerpo) => '<div class="bloque">' + (titulo ? '<h3>' + titulo + '</h3>' : '') + cuerpo + '</div>';
  const lienzo = (id, alto) => '<div class="grafico" style="height:' + (alto || 300) + 'px"><canvas id="' + id + '"></canvas></div>';
  // Tablas. Opciones: total, alto, vacio, desplegable (filas _grupo / _padre que abren y cierran), abiertos (grupos a abrir sí o sí).
  // Filas: _f/_v filtran el tablero; _ctl = { control, valor, activo } dispara un control de la sección; _grupo / _padre arman grupos.
  // Todas se ordenan tocando el encabezado (ver ordenarTabla más abajo).
  function tablaHTML(cols, filas, opciones) {
    opciones = opciones || {};
    cols = cols.filter(Boolean);
    const clave = claveTabla(cols);
    const desp = !!opciones.desplegable, forzados = new Set(opciones.abiertos || []);
    const abierto = g => forzados.has(g) || ABIERTOS.has(clave + '|' + g);
    const th = cols.map(c => '<th' + (c.num ? ' class="num"' : '') + '><button class="th-orden" data-ord="1" title="Ordenar por ' + esc(c.t.replace(/<[^>]+>/g, '')) + '">' +
      c.t + '<span class="ord-flecha" aria-hidden="true"></span></button></th>').join('');
    const tr = filas.map(f => {
      let attr = '', cls = f._cls || '';
      if (desp && f._grupo !== undefined) {
        const ab = abierto(f._grupo);
        attr = ' data-grupo="' + esc(f._grupo) + '" aria-expanded="' + ab + '" title="' + (ab ? 'Cerrar' : 'Ver') + ' el detalle de ' + esc(f._grupo) + '"';
        cls += ' desplegable';
      } else if (f._ctl) {
        attr = ' data-control="' + f._ctl.control + '" data-valor="' + esc(f._ctl.valor) + '" title="' + esc(f._ctl.titulo || '') + '"';
        cls += ' clic' + (f._ctl.activo ? ' activo' : '');
      } else if (f._f && f._v !== undefined && f._v !== '') {
        attr = ' data-f="' + f._f + '" data-v="' + esc(f._v) + '" title="Filtrar por ' + esc(f._v) + '"';
        cls += ' clic' + (f._f.split(',').every(k => ACTIVOS[k] === f._v) ? ' activo' : '');
      }
      if (desp && f._padre !== undefined) {
        attr += ' data-padre="' + esc(f._padre) + '"';
        cls += ' hijo' + (abierto(f._padre) ? '' : ' oculto');
      }
      return '<tr' + (cls ? ' class="' + cls.trim() + '"' : '') + attr + '>' +
        cols.map((c, i) => '<td' + (c.num ? ' class="num"' : '') + '>' +
          (desp && i === 0 && f._grupo !== undefined ? '<span class="despliegue" aria-hidden="true"></span>' : '') +
          (f[c.k] === undefined ? '' : f[c.k]) + '</td>').join('') + '</tr>';
    }).join('');
    const pie = opciones.total ? '<tfoot><tr>' + cols.map(c => '<td' + (c.num ? ' class="num"' : '') + '>' +
      (opciones.total[c.k] === undefined ? '' : opciones.total[c.k]) + '</td>').join('') + '</tr></tfoot>' : '';
    return '<div class="tabla-envoltorio' + (opciones.alto ? ' tabla-alta' : '') + '"><table data-tabla="' + esc(clave) + '"' + (desp ? ' data-desplegable="1"' : '') + '><thead><tr>' + th +
      '</tr></thead><tbody>' + (tr || '<tr class="fila-vacia"><td colspan="' + cols.length + '" class="vacio">' + (opciones.vacio || 'No hay datos en este período.') + '</td></tr>') +
      '</tbody>' + pie + '</table></div>';
  }
  // Botones "Abrir todas / Cerrar todas" para la cabecera de un panel con tabla desplegable
  const botonesDespliegue = () => '<div class="unidad botonera" role="group"><button class="segmento" data-abrir-todas="1">Abrir todas</button>' +
    '<button class="segmento" data-abrir-todas="0">Cerrar todas</button></div>';

  // ---------- grupos que abren y cierran ----------
  // Se recuerdan mientras la página esté abierta, aunque se cambie de período o de sección.
  const ABIERTOS = new Set();
  const claveTabla = cols => cols.map(c => String(c.t).replace(/<[^>]+>/g, '')).join('|');
  function alternarGrupo(fila, abrir) {
    const tabla = fila.closest('table'); if (!tabla) return;
    const g = fila.dataset.grupo, k = tabla.dataset.tabla + '|' + g;
    const ab = abrir === undefined ? fila.getAttribute('aria-expanded') !== 'true' : abrir;
    if (ab) ABIERTOS.add(k); else ABIERTOS.delete(k);
    fila.setAttribute('aria-expanded', String(ab));
    fila.title = (ab ? 'Cerrar' : 'Ver') + ' el detalle de ' + g;
    tabla.querySelectorAll('tbody tr[data-padre]').forEach(tr => { if (tr.dataset.padre === g) tr.classList.toggle('oculto', !ab); });
  }
  function abrirTodas(boton) {
    const panelEl = boton.closest('.panel'); if (!panelEl) return;
    const abrir = boton.dataset.abrirTodas === '1';
    panelEl.querySelectorAll('table[data-desplegable] tbody tr[data-grupo]').forEach(tr => alternarGrupo(tr, abrir));
  }

  // ---------- ordenar tocando el encabezado ----------
  // Números: primer toque de mayor a menor. Texto: A→Z. Fechas (dd/mm/aaaa): de la más nueva a la más vieja.
  // Las filas de grupo se ordenan entre sí y arrastran sus filas hijas, que se ordenan dentro del grupo.
  const ORDEN = new Map(); // clave de tabla → { col, dir }
  const RX_FECHA = /^(\d{2})\/(\d{2})\/(\d{4})$/;
  function valorCelda(tr, col, tipo) {
    const td = tr.cells[col]; if (!td) return null;
    const t = td.textContent.replace(/\s+/g, ' ').trim();
    if (tipo === 'fecha') { const m = t.match(RX_FECHA); return m ? +(m[3] + m[2] + m[1]) : null; }
    if (tipo === 'num') {
      if (!t || t === '–' || t === 's/d') return null;
      if (/^nuevo$/i.test(t)) return Infinity;
      if (/^\d-\d-\d$/.test(t)) return +t.replace(/-/g, '');
      const neg = /^[^\d]*[−-]/.test(t); // "−$ 1.234", "−3,1 %"
      const s = t.replace(/[^\d,]/g, '').replace(',', '.');
      if (!s) return null;
      const n = parseFloat(s);
      return isNaN(n) ? null : (neg ? -n : n);
    }
    return t || null;
  }
  function tipoColumna(tabla, col) {
    const th = tabla.tHead && tabla.tHead.rows[0].cells[col];
    if (th && th.classList.contains('num')) return 'num';
    const vals = [...tabla.tBodies[0].rows].map(tr => tr.cells[col] ? tr.cells[col].textContent.trim() : '').filter(Boolean);
    return vals.length && vals.every(v => RX_FECHA.test(v)) ? 'fecha' : 'texto';
  }
  function ordenarTabla(tabla, col, dir) {
    const tb = tabla.tBodies[0]; if (!tb) return;
    const filas = [...tb.rows];
    if (!filas.length || filas[0].classList.contains('fila-vacia')) return;
    const tipo = tipoColumna(tabla, col);
    // Bloques: una fila de grupo con sus hijas, o una fila suelta
    const bloques = []; let actual = null;
    filas.forEach(tr => {
      const esGrupo = tr.classList.contains('grupo');
      const esHija = tr.hasAttribute('data-padre') || (!esGrupo && actual && actual.grupo && tr.querySelector('.sangria'));
      if (esHija && actual) actual.hijas.push(tr);
      else { actual = { cab: tr, hijas: [], grupo: esGrupo }; bloques.push(actual); }
    });
    const comparar = (a, b) => {
      const va = valorCelda(a, col, tipo), vb = valorCelda(b, col, tipo);
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      const r = tipo === 'texto' ? String(va).localeCompare(String(vb), 'es', { numeric: true, sensitivity: 'base' }) : (va < vb ? -1 : va > vb ? 1 : 0);
      return dir === 'asc' ? r : -r;
    };
    // Estable: ante empate queda el orden original
    const estable = (arr, f) => arr.map((x, i) => [x, i]).sort((p, q) => f(p[0], q[0]) || p[1] - q[1]).map(p => p[0]);
    const ordenados = estable(bloques, (a, b) => comparar(a.cab, b.cab));
    const frag = document.createDocumentFragment();
    ordenados.forEach(bq => { frag.appendChild(bq.cab); estable(bq.hijas, comparar).forEach(h => frag.appendChild(h)); });
    tb.appendChild(frag);
    [...tabla.tHead.rows[0].cells].forEach((th, i) => {
      th.setAttribute('aria-sort', i === col ? (dir === 'asc' ? 'ascending' : 'descending') : 'none');
      const fl = th.querySelector('.ord-flecha'); if (fl) fl.textContent = i === col ? (dir === 'asc' ? ' ▲' : ' ▼') : '';
    });
  }
  function clicOrden(boton) {
    const th = boton.closest('th'), tabla = boton.closest('table'); if (!th || !tabla) return;
    const col = th.cellIndex, k = tabla.dataset.tabla, prev = ORDEN.get(k);
    const dir = prev && prev.col === col ? (prev.dir === 'asc' ? 'desc' : 'asc') : (tipoColumna(tabla, col) === 'texto' ? 'asc' : 'desc');
    ORDEN.set(k, { col, dir });
    ordenarTabla(tabla, col, dir);
  }
  // Después de redibujar, cada tabla vuelve al orden que se le había elegido
  function aplicarOrdenes(raiz) {
    (raiz || document).querySelectorAll('table[data-tabla]').forEach(t => {
      const o = ORDEN.get(t.dataset.tabla);
      if (o && o.col < t.tHead.rows[0].cells.length) ordenarTabla(t, o.col, o.dir);
    });
  }
  function botonera(control, actual, opciones) {
    return '<div class="unidad botonera" role="group">' + opciones.map(([v, t]) =>
      '<button class="segmento" data-control="' + control + '" data-valor="' + v + '" aria-pressed="' + (v === actual) + '">' + t + '</button>').join('') + '</div>';
  }
  const ESCALAS = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['acum', 'Acumulado']];
  const ESCALAS_SIN_ACUM = ESCALAS.slice(0, 3);

  // ---------- gráficos ----------
  const tickPesos = v => F.corto(v).replace('$ ', '');
  function valorTooltip(c) {
    const v = c.chart.config.options.indexAxis === 'y' ? c.parsed.x : c.parsed.y;
    if (v === null || v === undefined) return null;
    const f = c.dataset._fmt;
    return ' ' + c.dataset.label + ': ' + (f === 'pct' ? F.pct(v) : f === 'n' ? F.entero(v) : F.pesos(v));
  }
  function ejes(apilado) {
    return {
      x: { stacked: !!apilado, grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 12 } },
      y: { stacked: !!apilado, grid: { color: '#E4E7E6' }, border: { display: false }, ticks: { callback: tickPesos } }
    };
  }
  // Leyenda: si una serie tiene un color por barra (meses resaltados), el cuadradito usa el color pleno
  function etiquetasLeyenda(chart) {
    const base = global.Chart.defaults.plugins.legend.labels.generateLabels(chart);
    base.forEach(l => {
      const d = chart.data.datasets[l.datasetIndex];
      if (d && Array.isArray(d.backgroundColor)) { l.fillStyle = d.borderColor; l.strokeStyle = d.borderColor; }
    });
    return base;
  }
  function barras(labels, datasets, apilado, extra) {
    return {
      type: 'bar', data: { labels, datasets },
      options: Object.assign({
        responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        scales: ejes(apilado),
        plugins: { legend: { position: 'bottom', align: 'start', labels: { sort: (a, b) => a.datasetIndex - b.datasetIndex, generateLabels: etiquetasLeyenda } },
          tooltip: { callbacks: { label: valorTooltip } } }
      }, extra || {})
    };
  }
  function barrasH(pares, color, campo) {
    const cfg = {
      type: 'bar',
      data: { labels: pares.map(p => p[0]), datasets: [{ label: 'Monto', data: pares.map(p => p[1]),
        backgroundColor: pares.map(p => campo && ACTIVOS[campo] && ACTIVOS[campo] !== p[0] ? COL.grisClaro : (color || COL.cian)), borderRadius: 2 }] },
      options: {
        indexAxis: 'y', responsive: true, maintainAspectRatio: false,
        scales: { x: { grid: { color: '#E4E7E6' }, border: { display: false }, ticks: { callback: tickPesos } }, y: { grid: { display: false } } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ' ' + F.pesos(c.parsed.x) } } }
      }
    };
    if (campo) alClic(cfg, (di, i) => ({ filtro: { campo, valor: pares[i][0] } }));
    return cfg;
  }
  const ds = (label, data, color, extra) => Object.assign({ label, data, backgroundColor: color, borderColor: color, borderRadius: 2 }, extra || {});
  const linea = (label, data, color, extra) => Object.assign({
    type: 'line', label, data, borderColor: color, backgroundColor: color, borderWidth: 2,
    pointRadius: 2, pointHoverRadius: 4, tension: 0.25, order: -1
  }, extra || {});

  // Clic en un gráfico: fn(datasetIndex, index) devuelve { filtro } o { rango } y app.js lo aplica
  function alClic(cfg, fn) {
    const elegido = (evt, chart) => chart.getElementsAtEventForMode(evt, 'nearest', { intersect: true }, true)[0];
    cfg.options.onClick = (evt, els, chart) => {
      const e = elegido(evt, chart); if (!e) return;
      const r = fn(e.datasetIndex, e.index, chart);
      if (r) setTimeout(() => document.dispatchEvent(new CustomEvent('gm-accion', { detail: r })), 0); // después de que Chart.js termine el clic
    };
    cfg.options.onHover = (evt, els, chart) => {
      const e = elegido(evt, chart);
      chart.canvas.style.cursor = e && fn(e.datasetIndex, e.index, chart) ? 'pointer' : 'default';
    };
    return cfg;
  }

  // Escalas de tiempo dentro del período elegido
  function tramos(c, gran) {
    const claves = [], labels = [];
    if (gran === 'mes') {
      return { claves: c.sel, labels: c.labels, deX: x => x.mes,
        rango: k => [mayor(deClave(k), c.desde), menor(finMes(deClave(k)), c.hasta)] };
    }
    if (gran === 'semana') {
      const variosAnios = c.desde.getFullYear() !== c.hasta.getFullYear();
      for (let d = lunes(c.desde); d <= c.hasta; d = masDias(d, 7)) {
        claves.push(claveDia(d));
        labels.push('Sem ' + semanaISO(d) + (variosAnios ? " '" + String(d.getFullYear()).slice(2) : ''));
      }
      return { claves, labels, deX: x => claveDia(lunes(x.f)),
        rango: k => [mayor(deClave(k), c.desde), menor(masDias(deClave(k), 6), c.hasta)] };
    }
    for (let d = new Date(c.desde); d <= c.hasta; d = masDias(d, 1)) {
      claves.push(claveDia(d)); labels.push(d.getDate() + '/' + (d.getMonth() + 1));
    }
    return { claves, labels, deX: x => claveDia(x.f), rango: k => [deClave(k), deClave(k)] };
  }
  const corrido = x => { const f = masAnios(x.f, 1); return { f, mes: claveMes(f) }; }; // fecha del año anterior llevada a este año
  const rangoTxt = r => ({ rango: [claveDia(r[0]), claveDia(r[1])] });
  function autoGran(c) { return c.dias <= 31 ? 'dia' : c.dias <= 120 ? 'semana' : 'mes'; }
  const granDe = (st, k, c) => (st.gran && st.gran[k]) || autoGran(c);

  // Ventana fija de 12 meses que termina en el mes de la fecha "hasta", sin importar el largo del período.
  // Los meses que caen dentro del período elegido se marcan (en los gráficos van en color pleno).
  function doceMeses(c, hoy) {
    const fin = iniMes(c.hasta), sel = new Set(c.sel), h = sinHora(hoy);
    const claves = [];
    for (let i = 11; i >= 0; i--) claves.push(claveMes(new Date(fin.getFullYear(), fin.getMonth() - i, 1)));
    const completo = k => finMes(deClave(k)) < h;
    return {
      claves, set: new Set(claves), enPeriodo: claves.map(k => sel.has(k)), completo,
      labels: claves.map(k => F.mes(k) + (completo(k) ? '' : ' *')),
      rango: k => [deClave(k), menor(finMes(deClave(k)), h)],
      desde: F.mes(claves[0]), hasta: F.mes(claves[11])
    };
  }
  // Color pleno para los meses del período elegido; tenue para el resto
  const colores = (marcas, fuerte, suave) => marcas.map(m => m ? fuerte : suave);

  // Gráfico de evolución. Tocar una barra acota el período a ese día/semana/mes;
  // en los apilados, tocar un color filtra por esa serie.
  function evolucion(o) {
    const { c, gran, arrAll, vf, nombre } = o;
    const arrSel = arrAll.filter(c.en), conAnt = c.comp[o.ds];
    if (gran === 'acum') {
      const t = tramos(c, c.dias <= 92 ? 'dia' : 'mes');
      const mA = agrupar(arrSel, t.deX, vf), mP = conAnt ? agrupar(arrAll.filter(c.enP), x => t.deX(corrido(x)), vf) : null;
      let a = 0, p = 0;
      const act = [], ant = [];
      t.claves.forEach((k, i) => {
        if (i > 0 && k.slice(0, 4) !== t.claves[i - 1].slice(0, 4)) { a = 0; p = 0; }
        a += mA.get(k) || 0; act.push(a);
        if (mP) { p += mP.get(k) || 0; ant.push(p); }
      });
      const dsets = [ds(nombre + ' acumuladas', act, o.color || COL.cian)];
      if (mP) dsets.push(linea('Año anterior', ant, COL.gris, { borderDash: [5, 4], pointRadius: 0 }));
      return barras(t.labels, dsets, false);
    }
    const t = tramos(c, gran);
    let datasets;
    if (o.apilarPor) datasets = apilado(arrSel, t.claves, t.deX, o.apilarPor, vf, o.maxSeries || 8, o.campo);
    else { const m = agrupar(arrSel, t.deX, vf); datasets = [ds(nombre, t.claves.map(k => m.get(k) || 0), o.color || COL.cian)]; }
    if (conAnt) {
      const mP = agrupar(arrAll.filter(c.enP), x => t.deX(corrido(x)), vf);
      datasets.push(linea('Año anterior' + (o.apilarPor ? ' (total)' : ''), t.claves.map(k => mP.get(k) || 0), COL.gris, { borderDash: [5, 4], pointRadius: 0, stack: 'ant' }));
    }
    const cfg = barras(t.labels, datasets, !!o.apilarPor);
    return alClic(cfg, (di, i) => {
      const d = datasets[di];
      if (o.apilarPor && o.campo && d && d._valor) return { filtro: { campo: o.campo, valor: d._valor } };
      if (o.apilarPor && o.campo) return null;
      return d && d.type !== 'line' ? rangoTxt(t.rango(t.claves[i])) : null;
    });
  }
  function apilado(arr, claves, deX, kf, vf, maxSeries, campo) {
    const tot = ordenar(agrupar(arr, kf, vf));
    let nombres = tot.map(t => t[0]);
    const otros = nombres.length > maxSeries ? new Set(nombres.slice(maxSeries - 1)) : new Set();
    if (otros.size) nombres = nombres.slice(0, maxSeries - 1).concat(['Otros']);
    const porB = new Map(claves.map(k => [k, new Map()]));
    arr.forEach(x => {
      const k = otros.has(kf(x)) ? 'Otros' : kf(x);
      const mm = porB.get(deX(x)); if (!mm) return;
      mm.set(k, (mm.get(k) || 0) + vf(x));
    });
    return nombres.map((k, i) => ds(k, claves.map(b => porB.get(b).get(k) || 0), SERIE[i % SERIE.length], { _valor: k === 'Otros' ? null : k }));
  }
  const notaGraf = (apil, extra) => (extra ? extra + ' ' : '') + (apil
    ? 'Tocá un color para filtrar todo el tablero por esa serie.'
    : 'Tocá una barra para ver solo ese día, semana o mes.') + ' La línea punteada es el mismo período del año anterior.';

  // =====================================================================
  // SECCIONES
  // =====================================================================

  // ---- Análisis económico ----
  function economico(modelo, st) {
    const c = contexto(modelo, st);
    const ventas = sum(c.ventas, c.v), egresos = sum(c.egresos, c.v), res = ventas - egresos;
    const cV = comparar(c, c.all.ventas, c.v, 'ventas');
    const cE = comparar(c, c.all.egresos, c.v, 'egresos');
    let cR = null, cMg = null;
    if (cV && cE) {
      cR = { act: cV.act - cE.act, ant: cV.ant - cE.ant };
      if (cV.act && cV.ant) {
        const pp = (cR.act / cV.act - cR.ant / cV.ant) * 100;
        cMg = { txt: (pp > 0.05 ? '▲ ' : pp < -0.05 ? '▼ ' : '= ') + Math.abs(pp).toLocaleString('es-AR', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' pts',
          cls: Math.abs(pp) <= 0.05 ? 'neutro' : pp > 0 ? 'bien' : 'mal', title: 'Año anterior: ' + F.pct(cR.ant / cV.ant) };
      }
    }
    // Gráfico: siempre los 12 meses que terminan en el mes elegido (no depende del largo del período)
    const t = doceMeses(c, modelo.hoy);
    const enVentana = x => t.set.has(x.mes);
    const vM = agrupar(c.all.ventas.filter(enVentana), x => x.mes, c.v), eM = agrupar(c.all.egresos.filter(enVentana), x => x.mes, c.v);
    const serieV = t.claves.map(k => vM.get(k) || 0), serieE = t.claves.map(k => eM.get(k) || 0);
    const serieR = serieV.map((x, i) => x - serieE[i]);
    const serieMg = serieV.map((x, i) => x ? serieR[i] / x : null);

    // Punto de equilibrio: los mismos 12 meses; el promedio usa solo los meses completos con egresos clasificados
    const valePE = k => { const d = deClave(k); return d >= c.ini.eDet && (!c.ini.vDatos || d >= c.ini.vDatos); };
    const mesesPE = t.claves.filter(k => valePE(k) && t.completo(k));
    const sPE = new Set(mesesPE);
    const egPE = c.all.egresos.filter(x => sPE.has(x.mes));
    const fijos = sum(egPE.filter(x => x.clas === 'Fijo'), c.v), variables = sum(egPE.filter(x => x.clas === 'Variable'), c.v);
    const sinClas = sum(egPE.filter(x => x.clas === 'Sin clasificar'), c.v);
    const ventasPE = sum(c.all.ventas.filter(x => sPE.has(x.mes)), c.v);
    const n = mesesPE.length;
    const fijoMes = n ? fijos / n : 0, ventaMes = n ? ventasPE / n : 0;
    const ratioVar = ventasPE ? variables / ventasPE : NaN;
    const pe = (n && ratioVar < 1) ? fijoMes / (1 - ratioVar) : NaN;
    const margenSeg = isFinite(pe) && ventaMes ? (ventaMes - pe) / ventaMes : NaN;
    const egBarras = c.all.egresos.filter(x => t.set.has(x.mes) && valePE(x.mes));
    const clasM = k => { const m = agrupar(egBarras.filter(x => x.clas === k), x => x.mes, c.v); return t.claves.map(mm => valePE(mm) ? (m.get(mm) || 0) : null); };

    const bloquePE = !n
      ? '<p class="vacio">El punto de equilibrio se calcula con meses completos desde ' + F.mesLargo(global.CONFIG.EQUILIBRIO_DESDE) +
        '. Entre ' + t.desde + ' y ' + t.hasta + ' no hay ningún mes completo con egresos clasificados.</p>'
      : miniKpis([
        { titulo: 'Costos fijos por mes', valor: F.corto(fijoMes), completo: F.pesos(fijoMes) },
        { titulo: 'Variables sobre ventas', valor: F.pct(ratioVar) },
        { titulo: 'Punto de equilibrio mensual', valor: isFinite(pe) ? F.corto(pe) : 'No se alcanza', completo: isFinite(pe) ? F.pesos(pe) : '', destacado: true,
          ayuda: 'Costos fijos por mes ÷ (1 − variables ÷ ventas)' },
        { titulo: 'Ventas promedio por mes', valor: F.corto(ventaMes), completo: F.pesos(ventaMes) },
        { titulo: 'Margen de seguridad', valor: F.pct(margenSeg), ayuda: 'Cuánto pueden caer las ventas antes de perder plata' }
      ]) + lienzo('g-fv', 300);
    const parcial = t.claves.some(k => !t.completo(k));
    const notaPE = n ? 'Los indicadores son el promedio de ' + n + (n === 1 ? ' mes completo' : ' meses completos') + ' del gráfico (' + F.mes(mesesPE[0]) + ' a ' + F.mes(mesesPE[n - 1]) + '), no del período elegido arriba.' +
      (parcial ? ' El mes marcado con * todavía no terminó: se muestra pero no entra en el promedio.' : '') +
      (sinClas ? ' Hay ' + F.pesos(sinClas) + ' sin clasificar que no entran en el cálculo.' : '') + ' Tocá Fijos o Variables para filtrar los egresos.' : '';
    const notaVentana = 'Siempre los 12 meses que terminan en ' + t.hasta + ' (el mes de la fecha "hasta"); en color pleno, los meses del período elegido.' +
      (parcial ? ' * mes en curso.' : '');

    const html = barraFiltros(st, modelo, c, ['ventas', 'egresos'], []) + hoja([
      { titulo: 'Ventas', valor: F.corto(ventas), completo: F.pesos(ventas), comp: textoComp(cV, true) },
      { titulo: 'Egresos', valor: F.corto(egresos), completo: F.pesos(egresos), comp: textoComp(cE, false) },
      { titulo: 'Resultado', valor: F.corto(res), completo: F.pesos(res), comp: textoComp(cR, true), destacado: true },
      { titulo: 'Rentabilidad', valor: F.pct(ventas ? res / ventas : NaN), comp: cMg || textoComp(null), ayuda: 'Resultado ÷ ventas' }
    ]) +
      panel('Ventas, egresos, resultado y rentabilidad · últimos 12 meses', lienzo('g-ve', 340),
        'Montos ' + c.unidadTxt + '; la rentabilidad se lee en el eje derecho. ' + notaVentana + ' Tocá una barra para ver solo ese mes.') +
      panel('Costos fijos, variables y punto de equilibrio · últimos 12 meses', bloquePE, notaPE);

    const cfgVE = barras(t.labels, [
      ds('Ventas', serieV, COL.cian, { backgroundColor: colores(t.enPeriodo, COL.cian, COL.cianClaro) }),
      ds('Egresos', serieE, COL.magenta, { backgroundColor: colores(t.enPeriodo, COL.magenta, COL.magentaClaro) }),
      linea('Resultado', serieR, COL.tinta),
      linea('Rentabilidad', serieMg, COL.amarilloOscuro, { yAxisID: 'y1', borderDash: [6, 3], _fmt: 'pct' })
    ]);
    cfgVE.options.scales.y1 = { position: 'right', grid: { display: false }, border: { display: false }, ticks: { callback: v => Math.round(v * 100) + ' %' } };
    alClic(cfgVE, (di, i) => di < 2 ? rangoTxt(t.rango(t.claves[i])) : null);
    const graficos = [{ id: 'g-ve', cfg: cfgVE }];
    if (n) {
      const clases = ['Fijo', 'Variable', 'Sin clasificar'];
      const cfg = barras(t.labels, [
        ds('Fijos', clasM('Fijo'), COL.tinta, { stack: 'e' }),
        ds('Variables', clasM('Variable'), COL.magenta, { stack: 'e' }),
        ds('Sin clasificar', clasM('Sin clasificar'), COL.borde, { stack: 'e' }),
        linea('Ventas', serieV, COL.cian, { stack: 'v' }),
        linea('Punto de equilibrio', t.claves.map(() => isFinite(pe) ? pe : null), COL.amarilloOscuro, { stack: 'pe', borderDash: [7, 4], pointRadius: 0, tension: 0, borderWidth: 3 })
      ], true);
      graficos.push({ id: 'g-fv', cfg: alClic(cfg, di => di < 3 ? { filtro: { campo: 'clasificacion', valor: clases[di] } } : null) });
    }
    return { html, graficos };
  }

  // ---- Análisis financiero ----
  function financiero(modelo, st) {
    const c = contexto(modelo, st);
    const cob = sum(c.cobros, x => x.monto), pag = sum(c.egresos, x => x.nom), neto = cob - pag;
    const ventasNom = sum(c.ventas, x => x.nom);
    const cC = comparar(c, c.all.cobros, x => x.monto, 'cobros');
    const cP = comparar(c, c.all.egresos, x => x.nom, 'egresos');
    const cN = cC && cP ? { act: cC.act - cP.act, ant: cC.ant - cP.ant } : null;
    const t = doceMeses(c, modelo.hoy);
    const cM = agrupar(c.all.cobros.filter(x => t.set.has(x.mes)), x => x.mes, x => x.monto), pM = agrupar(c.all.egresos.filter(x => t.set.has(x.mes)), x => x.mes, x => x.nom);
    const sC = t.claves.map(k => cM.get(k) || 0), sP = t.claves.map(k => pM.get(k) || 0);
    let acu = 0; const sA = sC.map((x, i) => (acu += x - sP[i]));

    const medC = agrupar(c.cobros, x => x.medio, x => x.monto), medP = agrupar(c.egresos, x => x.medio, x => x.nom);
    const medios = [...new Set([...medC.keys(), ...medP.keys()])]
      .map(m => [m, medC.get(m) || 0, medP.get(m) || 0]).sort((a, b) => (b[1] + b[2]) - (a[1] + a[2]));
    const filas = medios.map(([m, a, b]) => ({ m: esc(m), c: F.pesos(a), p: F.pesos(b), n: F.pesos(a - b), _cls: a - b < 0 ? 'negativo' : '', _f: 'medioCobro,medioPago', _v: m }));

    const html = barraFiltros(st, modelo, c, ['cobros', 'egresos'], []) + hoja([
      { titulo: 'Cobros', valor: F.corto(cob), completo: F.pesos(cob), comp: textoComp(cC, true) },
      { titulo: 'Pagos', valor: F.corto(pag), completo: F.pesos(pag), comp: textoComp(cP, false) },
      { titulo: 'Flujo neto', valor: F.corto(neto), completo: F.pesos(neto), destacado: true, comp: textoComp(cN, true), ayuda: 'Cobros − pagos' },
      { titulo: 'Cobros sobre ventas', valor: F.pct(ventasNom ? cob / ventasNom : NaN), ayuda: 'Cobrado ÷ vendido en el período, en pesos nominales' }
    ]) +
      panel('Cobros y pagos · últimos 12 meses', lienzo('g-cp', 320), 'Por fecha de cobro y de pago, en pesos nominales. Siempre los 12 meses que terminan en ' + t.hasta +
        ' (el mes de la fecha "hasta"); en color pleno, los meses del período elegido. La línea es el saldo acumulado desde ' + t.desde + '.' +
        (t.claves.some(k => !t.completo(k)) ? ' * mes en curso.' : '') + ' Tocá una barra para ver solo ese mes.') +
      panel('Entradas y salidas por medio', tablaHTML(
        [{ k: 'm', t: 'Medio' }, { k: 'c', t: 'Cobros', num: true }, { k: 'p', t: 'Pagos', num: true }, { k: 'n', t: 'Neto', num: true }],
        filas, { total: { m: 'Total', c: F.pesos(cob), p: F.pesos(pag), n: F.pesos(neto) } }),
      'Un neto negativo indica que por ese medio se pagó más de lo que se cobró. Tocá una fila para filtrar cobros y pagos por ese medio.');
    const cfg = barras(t.labels, [ds('Cobros', sC, COL.cian, { backgroundColor: colores(t.enPeriodo, COL.cian, COL.cianClaro) }),
      ds('Pagos', sP, COL.magenta, { backgroundColor: colores(t.enPeriodo, COL.magenta, COL.magentaClaro) }), linea('Saldo acumulado', sA, COL.tinta)]);
    return { html, graficos: [{ id: 'g-cp', cfg: alClic(cfg, (di, i) => di < 2 ? rangoTxt(t.rango(t.claves[i])) : null) }] };
  }

  // ---- Ventas ----
  const SEGMENTOS = [
    { n: 'Campeones', cond: (r, f) => r >= 4 && f >= 4, accion: 'Cuidarlos: atención prioritaria y pedirles que recomienden.' },
    { n: 'Leales', cond: (r, f) => r >= 3 && f >= 3, accion: 'Ofrecerles productos de otras categorías.' },
    { n: 'Nuevos o recientes', cond: (r, f) => r >= 4 && f <= 2, accion: 'Seguimiento para que vuelvan a comprar.' },
    { n: 'En riesgo', cond: (r, f) => r <= 2 && f >= 3, accion: 'Contactar ya: compraban seguido y dejaron de venir.' },
    { n: 'Dormidos', cond: (r, f) => r <= 2 && f <= 2, accion: 'Campaña de reactivación, o dejarlos ir.' },
    { n: 'A desarrollar', cond: () => true, accion: 'Recordatorio con una propuesta concreta.' }
  ];
  function puntaje(valores, v, mayorEsMejor) {
    const n = valores.length; if (n < 2) return 3;
    let menos = 0, igual = 0;
    valores.forEach(x => { if (x === v) igual++; else if (mayorEsMejor ? x < v : x > v) menos++; });
    return Math.min(5, Math.max(1, 1 + Math.floor(5 * (menos + (igual - 1) / 2) / n)));
  }
  const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '-');
  const esDet = x => x.concepto !== 'Histórico sin detalle';

  function ventasVista(modelo, st) {
    const c = contexto(modelo, st);
    const todas = c.all.ventas, vs = c.ventas;
    const detTodas = todas.filter(esDet), det = vs.filter(esDet);
    const desc = st.unidad === 'cer' ? (x => x.descCer) : (x => x.descNom);

    // --- indicadores ---
    const netas = sum(vs, c.v), descT = sum(vs, desc), brutas = netas + descT;
    const nVentas = new Set(det.map(x => x.nro)).size;
    const ticket = nVentas ? sum(det, c.v) / nVentas : NaN;
    const dias = new Set(det.map(x => claveDia(x.f))).size;
    const cliKey = x => x.cliente.toLowerCase();
    const clientes = new Set(det.filter(x => !esCF(x.cliente)).map(cliKey)).size;
    const cV = comparar(c, todas, c.v, 'ventas');
    const cB = modelo.hayDescuento ? comparar(c, todas, x => c.v(x) + desc(x), 'ventas') : null;
    const cDias = compararCuenta(c, detTodas, x => claveDia(x.f), 'ventasDet');
    const cCli = compararCuenta(c, detTodas.filter(x => !esCF(x.cliente)), cliKey, 'ventasDet');
    const cN = compararCuenta(c, detTodas, x => x.nro, 'ventasDet');
    let cT = null;
    if (cN) {
      const tk = f => { const a = detTodas.filter(f); const n = new Set(a.map(x => x.nro)).size; return n ? sum(a, c.v) / n : 0; };
      cT = { act: tk(c.en), ant: tk(c.enP) };
    }
    const hayHist = det.length < vs.length;

    const kpis = hoja([
      { titulo: 'Ventas netas', valor: F.corto(netas), completo: F.pesos(netas), comp: textoComp(cV, true), destacado: true },
      modelo.hayDescuento ? { titulo: 'Ventas brutas', valor: F.corto(brutas), completo: F.pesos(brutas), comp: textoComp(cB, true), ayuda: 'Antes de descuentos' } : null,
      { titulo: 'Días operativos', valor: F.entero(dias), comp: textoComp(cDias, true), detalle: dias ? F.corto(sum(det, c.v) / dias) + ' por día' : '', ayuda: 'Días con al menos una venta' },
      { titulo: 'Clientes', valor: F.entero(clientes), comp: textoComp(cCli, true), ayuda: 'Clientes identificados, sin contar consumidor final' },
      { titulo: 'Ticket promedio', valor: isFinite(ticket) ? F.corto(ticket) : 's/d', completo: isFinite(ticket) ? F.pesos(ticket) : '', comp: textoComp(cT, true) },
      { titulo: 'Cantidad de ventas', valor: F.entero(nVentas), comp: textoComp(cN, true), ayuda: hayHist ? 'Sin contar los totales mensuales históricos' : '' }
    ]);

    // --- evolución ---
    const gV = granDe(st, 'ventas', c);
    const pEvol = panel('Facturación en el tiempo', lienzo('g-vm', 300),
      notaGraf(false, 'Montos ' + c.unidadTxt + '.'), '', botonera('gran.ventas', gV, ESCALAS));

    // --- objetivo del año (siempre en pesos de hoy) ---
    const anio = c.hasta.getFullYear();
    const crec = global.CONFIG.OBJETIVO_CRECIMIENTO !== undefined ? global.CONFIG.OBJETIVO_CRECIMIENTO : 0.2;
    const mesesAnio = Array.from({ length: 12 }, (_, i) => anio + '-' + String(i + 1).padStart(2, '0'));
    const cerM = agrupar(todas, x => x.mes, x => x.cer);
    const hoyMes = claveMes(modelo.hoy);
    const tieneMes = m => deClave(m) >= (c.ini.vDatos || deClave(m));
    const serieVA = mesesAnio.map(m => m <= hoyMes && tieneMes(m) ? (cerM.get(m) || 0) : null);
    const piso = mesesAnio.map(m => c.ini.vDatos && deClave(mesAnt(m)) >= c.ini.vDatos ? (cerM.get(mesAnt(m)) || 0) : null);
    const obj = piso.map(p => p === null ? null : p * (1 + crec));
    // acumulado del 1 de enero al "hasta"; el último mes del piso se toma proporcional a los días
    const mH = c.hasta.getMonth(), propH = c.hasta.getDate() / finMes(c.hasta).getDate();
    const vAcu = sum(todas.filter(x => x.f >= new Date(anio, 0, 1) && x.f <= c.hasta), x => x.cer);
    const hayPiso = piso.slice(0, mH + 1).every(p => p !== null);
    const pAcu = hayPiso ? sum(piso.slice(0, mH), p => p) + piso[mH] * propH : 0, oAcu = pAcu * (1 + crec);
    const pObj = panel('Objetivo ' + anio, hayPiso ? miniKpis([
      { titulo: 'Ventas al ' + F.fechaCorta(c.hasta), valor: F.corto(vAcu), completo: F.pesos(vAcu), ayuda: 'Desde el 1 de enero' },
      { titulo: 'Piso', valor: F.corto(pAcu), completo: F.pesos(pAcu), ayuda: 'Ventas del mismo tramo de ' + (anio - 1) + ' actualizadas a pesos de hoy' },
      { titulo: 'Objetivo', valor: F.corto(oAcu), completo: F.pesos(oAcu), ayuda: 'Piso + ' + F.pct(crec, 0) },
      { titulo: 'Cumplimiento del piso', valor: F.pct(pAcu ? vAcu / pAcu : NaN, 0), destacado: vAcu >= pAcu },
      { titulo: 'Cumplimiento del objetivo', valor: F.pct(oAcu ? vAcu / oAcu : NaN, 0), destacado: vAcu >= oAcu }
    ]) + lienzo('g-obj', 280) : '<p class="vacio">No hay ventas de ' + (anio - 1) + ' para armar el piso de ' + anio + '.</p>',
    'Siempre en pesos de hoy (CER). El acumulado va del 1 de enero a la fecha "hasta" elegida; del último mes del piso se toma la parte proporcional de días.' +
      (Object.keys(st.filtros || {}).some(k => aplica(k, ['ventas'])) ? ' Respeta los filtros elegidos.' : ''));

    // --- categoría / subcategoría y tipo de cliente ---
    const totDet = sum(det, c.v);
    const dCat = deltas(c, detTodas, x => x.categoria, c.v, 'ventasDet'), dSub = deltas(c, detTodas, x => x.categoria + '|' + x.subcategoria, c.v, 'ventasDet');
    const colD = c.comp.ventasDet ? { k: 'd', t: '%Δ', num: true } : null;
    // Categorías cerradas; cada una se abre para ver sus subcategorías. Se abren solas si están filtradas.
    const filasCat = [], catAbiertas = [];
    const flt = st.filtros || {};
    ordenar(agrupar(det, x => x.categoria, c.v)).forEach(([k, m]) => {
      const subs = ordenar(agrupar(det.filter(x => x.categoria === k), x => x.subcategoria, c.v));
      if (flt.categoria === k || subs.some(([s]) => flt.subcategoria === s)) catAbiertas.push(k);
      filasCat.push({ c: esc(k) + ' <span class="cuenta-hijos">' + subs.length + '</span>', m: F.pesos(m), d: celDelta(dCat, k), p: F.pct(totDet ? m / totDet : NaN), _cls: 'grupo', _grupo: k });
      subs.forEach(([s, ms]) =>
        filasCat.push({ c: '<span class="sangria">' + esc(s) + '</span>', m: F.pesos(ms), d: celDelta(dSub, k + '|' + s), p: F.pct(totDet ? ms / totDet : NaN), _f: 'subcategoria', _v: s, _padre: k }));
    });
    const dTipo = deltas(c, detTodas, x => x.tipoCliente, c.v, 'ventasDet');
    const tipos = ordenar(agrupar(det, x => x.tipoCliente, c.v));
    const totDelta = cp => cp && cp.ant ? F.delta(cp.act, cp.ant) : '';
    const cDetTot = comparar(c, detTodas, c.v, 'ventasDet');
    const pCat = '<div class="dos-columnas dos-columnas-ancha">' +
      panel('Categorías y subcategorías', tablaHTML([{ k: 'c', t: 'Categoría / subcategoría' }, { k: 'm', t: 'Ventas', num: true }, colD, { k: 'p', t: '%', num: true }],
        filasCat, { alto: true, desplegable: true, abiertos: catAbiertas, total: { c: 'Total', m: F.pesos(totDet), d: totDelta(cDetTot), p: F.pct(1) } }),
      'Tocá una categoría para ver sus subcategorías; tocá una subcategoría para filtrar todo el tablero. Para filtrar por categoría, usá el desplegable "Categoría" de arriba. ' +
        'Según Padrones de la planilla 2.3. %Δ contra las mismas fechas del año anterior.', '', botonesDespliegue()) +
      panel('Tipo de cliente', lienzo('g-tipo', 180) + '<div class="separa"></div>' + tablaHTML([{ k: 't', t: 'Tipo' }, { k: 'm', t: 'Ventas', num: true }, colD, { k: 'p', t: '%', num: true }],
        tipos.map(([t, m]) => ({ t: esc(t), m: F.pesos(m), d: celDelta(dTipo, t), p: F.pct(totDet ? m / totDet : NaN), _f: 'tipoCliente', _v: t }))),
      'Según la columna "Tipo de cliente" de Padrones.') + '</div>';

    // --- productos con Pareto ---
    const dProd = deltas(c, detTodas, x => x.concepto, c.v, 'ventasDet');
    const cantM = agrupar(det, x => x.concepto, x => x.cantidad);
    const catDe = new Map(det.map(x => [x.concepto, x.categoria]));
    const prods = ordenar(agrupar(det, x => x.concepto, c.v));
    let acu = 0, n80 = 0;
    const filasProd = prods.map(([k, m]) => {
      const antes = acu; acu += m; const en80 = totDet && antes / totDet < 0.8; if (en80) n80++;
      return { c: esc(k), cat: esc(catDe.get(k) || ''), q: F.entero(cantM.get(k) || 0), m: F.pesos(m), d: celDelta(dProd, k),
        p: F.pct(totDet ? m / totDet : NaN), a: F.pct(totDet ? acu / totDet : NaN), _cls: en80 ? 'pareto' : '', _f: 'concepto', _v: k };
    });
    const pProd = panel('Productos: qué se vende y de cuáles dependemos', tablaHTML(
      [{ k: 'c', t: 'Producto' }, { k: 'cat', t: 'Categoría' }, { k: 'q', t: 'Cantidad', num: true }, { k: 'm', t: 'Ventas', num: true }, colD, { k: 'p', t: '%', num: true }, { k: 'a', t: '% acum.', num: true }],
      filasProd, { alto: true }),
    prods.length ? 'Resaltados: los ' + n80 + ' productos (de ' + prods.length + ') que juntos hacen el 80 % de la facturación.' : '');

    const pRFM = bloqueClientes(modelo, st, c, det, detTodas, totDet, gV);

    // --- descuentos ---
    let pDesc = '';
    if (modelo.hayDescuento) {
      const conD = det.filter(x => desc(x) > 0);
      const porVenta = agrupar(conD, x => x.nro, desc);
      const nD = porVenta.size, maxD = nD ? Math.max(...porVenta.values()) : 0;
      const cD = comparar(c, todas, desc, 'ventas');
      const fil = (kf, campo) => {
        const ks = new Set(conD.map(kf));
        return [...ks].map(k => { const a = det.filter(x => kf(x) === k); const d = sum(a, desc), nt = sum(a, c.v); return [k, d, nt + d]; })
          .sort((a, b) => b[1] - a[1]).map(([k, d, br]) => ({ c: esc(k), d: F.pesos(d), p: F.pct(br ? d / br : NaN), _f: campo, _v: k }));
      };
      const resumen = [];
      [['Tipo de cliente', x => x.tipoCliente, 'tipoCliente'], ['Categoría', x => x.categoria, 'categoria']].forEach(([t, kf, campo]) => {
        const fs = fil(kf, campo); if (!fs.length) return;
        resumen.push({ c: t, _cls: 'grupo' });
        fs.forEach(f => { f.c = '<span class="sangria">' + f.c + '</span>'; resumen.push(f); });
      });
      const colsD = [{ k: 'd', t: 'Descuento', num: true }, { k: 'p', t: '% desc.', num: true }];
      const vacio = { alto: true, vacio: 'Sin descuentos en el período.' };
      pDesc = panel('Descuentos', miniKpis([
        { titulo: 'Descuento otorgado', valor: F.corto(descT), completo: F.pesos(descT), comp: textoComp(cD, false), destacado: true },
        { titulo: 'Ventas con descuento', valor: F.entero(nD), detalle: F.pct(nVentas ? nD / nVentas : NaN) + ' de las ventas' },
        { titulo: 'Descuento máximo', valor: F.corto(maxD), completo: F.pesos(maxD), ayuda: 'El mayor descuento en una sola venta' },
        { titulo: 'Descuento promedio', valor: nD ? F.corto(descT / nD) : 's/d', ayuda: 'Por venta con descuento' },
        { titulo: 'Sobre ventas brutas', valor: F.pct(brutas ? descT / brutas : NaN) }
      ]) + '<div class="tres-columnas">' +
        bloque('Por cliente', tablaHTML([{ k: 'c', t: 'Cliente' }].concat(colsD), fil(x => x.cliente, 'cliente'), vacio)) +
        bloque('Por producto', tablaHTML([{ k: 'c', t: 'Producto' }].concat(colsD), fil(x => x.concepto, 'concepto'), vacio)) +
        bloque('Por tipo de cliente y categoría', tablaHTML([{ k: 'c', t: 'Grupo' }].concat(colsD), resumen, vacio)) +
        '</div>', '% desc. = descuento ÷ venta bruta (venta neta + descuento) de ese cliente, producto o grupo, en el período.');
    }

    const html = barraFiltros(st, modelo, c, ['ventas'], [['tipoCliente', 'ventas'], ['categoria', 'ventas'], ['subcategoria', 'ventas'], ['cliente', 'ventas']]) +
      kpis + pEvol + pObj + pCat + pProd + pRFM.html + pDesc;
    const graficos = [{ id: 'g-vm', cfg: evolucion({ c, gran: gV, arrAll: todas, vf: c.v, ds: 'ventas', nombre: 'Ventas' }) }];
    if (hayPiso) graficos.push({ id: 'g-obj', cfg: barras(mesesAnio.map(F.mes), [
      ds('Ventas', serieVA, COL.cian), linea('Piso', piso, COL.gris, { borderDash: [5, 4], pointRadius: 0 }),
      linea('Objetivo', obj, COL.magenta, { pointRadius: 0 })]) });
    graficos.push({ id: 'g-tipo', cfg: barrasH(tipos, COL.cian, 'tipoCliente') });
    return { html, graficos: graficos.concat(pRFM.graficos) };
  }
  const mesAnt = m => (+m.slice(0, 4) - 1) + m.slice(4);

  function bloqueClientes(modelo, st, c, det, detTodas, totDet, gV) {
    const cliKey = x => x.cliente.toLowerCase();
    const primera = new Map();
    modelo.ventas.forEach(x => { if (!esDet(x) || esCF(x.cliente)) return; const k = cliKey(x); if (!primera.has(k) || x.f < primera.get(k)) primera.set(k, x.f); });

    const porCli = new Map();
    det.filter(x => !esCF(x.cliente)).forEach(x => {
      const k = cliKey(x);
      const o = porCli.get(k) || { nombre: x.cliente, tipo: x.tipoCliente, monto: 0, compras: new Set(), ultima: x.f };
      o.monto += c.v(x); o.compras.add(x.nro); if (x.f > o.ultima) o.ultima = x.f; porCli.set(k, o);
    });
    const lista = [...porCli.entries()].map(([k, o]) => ({ k, nombre: o.nombre, tipo: o.tipo, monto: o.monto, f: o.compras.size,
      r: Math.max(0, diasEntre(o.ultima, c.hasta) - 1), nuevo: primera.get(k) >= c.desde }));
    const R = lista.map(x => x.r), Fq = lista.map(x => x.f), M = lista.map(x => x.monto);
    lista.forEach(x => {
      x.sr = puntaje(R, x.r, false); x.sf = puntaje(Fq, x.f, true); x.sm = puntaje(M, x.monto, true);
      x.seg = SEGMENTOS.find(s => s.cond(x.sr, x.sf)).n;
    });
    lista.sort((a, b) => b.monto - a.monto);

    const nCli = lista.length, nuevos = lista.filter(x => x.nuevo).length, repiten = lista.filter(x => x.f >= 2).length;
    const montoVuelven = sum(lista.filter(x => !x.nuevo), x => x.monto), montoIdent = sum(lista, x => x.monto);
    // Retención: clientes del tramo anterior de igual largo que volvieron a comprar
    const pDesde = masDias(c.desde, -c.dias), pHasta = masDias(c.desde, -1);
    const cliPrev = new Set(detTodas.filter(x => x.f >= pDesde && x.f <= pHasta && !esCF(x.cliente)).map(cliKey));
    const volvieron = [...cliPrev].filter(k => porCli.has(k)).length;
    const hayPrev = c.ini.vDet && pDesde >= c.ini.vDet;

    const t = tramos(c, gV === 'acum' ? autoGran(c) : gV);
    const nuevosB = new Map(), vuelvenB = new Map(), vistos = new Map();
    det.filter(x => !esCF(x.cliente)).forEach(x => {
      const b = t.deX(x), k = cliKey(x), id = b + '|' + k; if (vistos.has(id)) return; vistos.set(id, 1);
      const p = primera.get(k);
      const m = p && t.deX({ f: p, mes: claveMes(p) }) === b ? nuevosB : vuelvenB;
      m.set(b, (m.get(b) || 0) + 1);
    });

    // Segmento elegido (st.rfm): desde la botonera o tocando una fila de la tabla de segmentos
    const segSel = SEGMENTOS.some(s => s.n === st.rfm) ? st.rfm : '';
    const filasSeg = SEGMENTOS.map(s => {
      const a = lista.filter(x => x.seg === s.n); if (!a.length) return null;
      const m = sum(a, x => x.monto);
      return { s: '<span class="seg seg-' + slug(s.n) + '">' + s.n + '</span>', a: s.accion, n: F.entero(a.length), pn: F.pct(nCli ? a.length / nCli : NaN, 0),
        m: F.pesos(m), pm: F.pct(montoIdent ? m / montoIdent : NaN, 0), r: F.entero(sum(a, x => x.r) / a.length), f: (sum(a, x => x.f) / a.length).toLocaleString('es-AR', { maximumFractionDigits: 1 }),
        _ctl: { control: 'rfm', valor: s.n, activo: segSel === s.n, titulo: segSel === s.n ? 'Volver a ver todos los clientes' : 'Ver los clientes de ' + s.n } };
    }).filter(Boolean);
    const cuentaSeg = n => lista.filter(x => x.seg === n).length;
    const segmentador = '<div class="segmentador"><span class="segmentador-titulo">Segmento</span>' + botonera('rfm', segSel,
      [['', 'Todos (' + F.entero(nCli) + ')']].concat(SEGMENTOS.filter(s => cuentaSeg(s.n)).map(s => [s.n, s.n + ' (' + F.entero(cuentaSeg(s.n)) + ')'])).concat(
        segSel && !cuentaSeg(segSel) ? [[segSel, segSel + ' (0)']] : [])) + '</div>';
    const listaVer = segSel ? lista.filter(x => x.seg === segSel) : lista;
    const segInfo = segSel ? SEGMENTOS.find(s => s.n === segSel) : null;
    const montoSeg = sum(listaVer, x => x.monto);
    const cabSeg = segInfo
      ? '<div class="seg-elegido"><span class="seg seg-' + slug(segSel) + '">' + segSel + '</span> <b>' + F.entero(listaVer.length) + (listaVer.length === 1 ? ' cliente' : ' clientes') + '</b> · ' +
        F.pesos(montoSeg) + ' (' + F.pct(montoIdent ? montoSeg / montoIdent : NaN, 0) + ' de las ventas identificadas) · <i>' + segInfo.accion + '</i> ' +
        '<button class="enlace" data-control="rfm" data-valor="">Ver todos los segmentos</button></div>'
      : '';
    const dCli = deltas(c, detTodas.filter(x => !esCF(x.cliente)), x => x.cliente, c.v, 'ventasDet');
    const colD = c.comp.ventasDet ? { k: 'd', t: '%Δ', num: true } : null;
    const filasCli = listaVer.map(x => ({ c: esc(x.nombre), t: esc(x.tipo), s: '<span class="seg seg-' + slug(x.seg) + '">' + x.seg + '</span>',
      m: F.pesos(x.monto), d: celDelta(dCli, x.nombre), p: F.pct(totDet ? x.monto / totDet : NaN), f: F.entero(x.f), tk: F.pesos(x.monto / x.f),
      r: F.entero(x.r), rfm: x.sr + '-' + x.sf + '-' + x.sm, _cls: x.seg === 'En riesgo' ? 'alerta' : '', _f: 'cliente', _v: x.nombre }));
    const cfMonto = sum(det.filter(x => esCF(x.cliente)), c.v);

    const html = panel('Clientes: recurrencia y segmentos (RFM)', miniKpis([
      { titulo: 'Clientes identificados', valor: F.entero(nCli), ayuda: 'Compraron en el período, sin contar consumidor final' },
      { titulo: 'Clientes nuevos', valor: F.entero(nuevos), detalle: F.pct(nCli ? nuevos / nCli : NaN, 0) + ' del total', ayuda: 'Su primera compra registrada cae dentro del período' },
      { titulo: 'Compraron más de una vez', valor: F.pct(nCli ? repiten / nCli : NaN, 0), detalle: F.entero(repiten) + ' clientes', destacado: true },
      { titulo: 'Ventas de clientes que vuelven', valor: F.pct(montoIdent ? montoVuelven / montoIdent : NaN, 0), ayuda: 'Clientes que ya habían comprado antes del período' },
      { titulo: 'Retención', valor: hayPrev && cliPrev.size ? F.pct(volvieron / cliPrev.size, 0) : 's/d',
        detalle: hayPrev && cliPrev.size ? volvieron + ' de ' + cliPrev.size : '',
        ayuda: 'Clientes del tramo anterior de igual largo (' + F.fecha(pDesde) + ' a ' + F.fecha(pHasta) + ') que volvieron a comprar' }
    ]) +
      bloque('Segmentos', tablaHTML([{ k: 's', t: 'Segmento' }, { k: 'a', t: 'Qué hacer' }, { k: 'n', t: 'Clientes', num: true }, { k: 'pn', t: '%', num: true },
        { k: 'm', t: 'Ventas', num: true }, { k: 'pm', t: '%', num: true }, { k: 'r', t: 'Días sin comprar', num: true }, { k: 'f', t: 'Compras', num: true }],
      filasSeg, { vacio: 'No hay clientes identificados en el período.' }) + '<p class="nota">Tocá un segmento para ver sus clientes abajo; tocalo de nuevo para volver a todos.</p>') +
      bloque('Clientes nuevos y que vuelven', lienzo('g-rec', 220)) +
      bloque(segInfo ? 'Clientes del segmento ' + segSel : 'Detalle por cliente', segmentador + cabSeg + tablaHTML([{ k: 'c', t: 'Cliente' }, { k: 't', t: 'Tipo' }, { k: 's', t: 'Segmento' }, { k: 'm', t: 'Ventas', num: true }, colD,
        { k: 'p', t: '% ventas', num: true }, { k: 'f', t: 'Compras', num: true }, { k: 'tk', t: 'Ticket', num: true }, { k: 'r', t: 'Días sin comprar', num: true }, { k: 'rfm', t: 'R-F-M', num: true }],
      filasCli, { alto: true, vacio: segSel ? 'Ningún cliente cae en "' + segSel + '" en este período.' : 'No hay clientes identificados en el período.' })),
    'RFM: R = días desde la última compra hasta el ' + F.fecha(c.hasta) + ', F = cantidad de compras en el período, M = monto. Cada uno va de 1 a 5 comparando ' +
      'con el resto de los clientes del período (5 = mejor); funciona mejor con 6 o 12 meses. Días sin comprar y compras de la tabla de segmentos son promedios. ' +
      'Tocá un cliente para filtrar todo el tablero (también Cobros y Cuentas por cobrar). Consumidor final no entra: ' + F.pesos(cfMonto) + ' (' + F.pct(totDet ? cfMonto / totDet : NaN) + ' de las ventas).');

    const cfg = barras(t.labels, [ds('Nuevos', t.claves.map(k => nuevosB.get(k) || 0), COL.magenta, { _fmt: 'n' }),
      ds('Vuelven', t.claves.map(k => vuelvenB.get(k) || 0), COL.cian, { _fmt: 'n' })], true);
    cfg.options.scales.y.ticks = { precision: 0 };
    return { html, graficos: [{ id: 'g-rec', cfg: alClic(cfg, (di, i) => rangoTxt(t.rango(t.claves[i]))) }] };
  }

  // ---- Cobros ----
  function cobrosVista(modelo, st) {
    const c = contexto(modelo, st);
    const total = sum(c.cobros, x => x.monto), cant = c.cobros.length;
    const cC = comparar(c, c.all.cobros, x => x.monto, 'cobros');
    const cCant = c.comp.cobros ? { act: cant, ant: c.all.cobros.filter(c.enP).length, cuenta: true } : null;
    const med = ordenar(agrupar(c.cobros, x => x.medio, x => x.monto)), cantMed = agrupar(c.cobros, x => x.medio, () => 1);
    const dMed = deltas(c, c.all.cobros, x => x.medio, x => x.monto, 'cobros');
    const gC = granDe(st, 'cobros', c);
    let acu = 0;
    const filasMed = med.map(([k, v]) => { acu += v; return { m: esc(k), n: F.entero(cantMed.get(k)), v: F.pesos(v), d: celDelta(dMed, k), p: F.pct(total ? v / total : NaN), a: F.pct(total ? acu / total : NaN), _f: 'medioCobro', _v: k }; });
    const lista = c.cobros.slice().sort((a, b) => b.f - a.f || (+b.nroCobro || 0) - (+a.nroCobro || 0));
    const LIM = 500;
    const filasLista = lista.slice(0, LIM).map(x => ({ f: F.fecha(x.f), n: esc(x.nroCobro || ''), v: esc(x.nro || ''), c: esc(x.cliente), m: esc(x.medio), $: F.pesos(x.monto), _f: 'cliente', _v: x.cliente }));
    const colD = c.comp.cobros ? { k: 'd', t: '%Δ', num: true } : null;
    const titDet = c.dias === 1 ? 'Cierre de caja del ' + F.fecha(c.desde) : 'Detalle de cobros';

    const html = barraFiltros(st, modelo, c, ['cobros'], [['medioCobro', 'cobros'], ['cliente', 'cobros']]) + hoja([
      { titulo: 'Total cobrado', valor: F.corto(total), completo: F.pesos(total), comp: textoComp(cC, true), destacado: true },
      { titulo: 'Cobros registrados', valor: F.entero(cant), comp: textoComp(cCant, true) },
      { titulo: 'Cobro promedio', valor: cant ? F.corto(total / cant) : 's/d', completo: cant ? F.pesos(total / cant) : '' },
      { titulo: 'Medio más usado', valor: med.length ? esc(med[0][0]) : 's/d', detalle: med.length ? F.pct(total ? med[0][1] / total : NaN) + ' de lo cobrado' : '' }
    ]) +
      panel('Cobros en el tiempo, por medio', lienzo('g-cm', 320), notaGraf(gC !== 'acum', 'Por fecha de cobro, en pesos nominales.'), '', botonera('gran.cobros', gC, ESCALAS)) +
      panel(titDet, '<div class="dos-columnas dos-columnas-inversa">' +
        bloque('Por medio de cobro', tablaHTML([{ k: 'm', t: 'Medio' }, { k: 'n', t: 'Cobros', num: true }, { k: 'v', t: 'Monto', num: true }, colD, { k: 'p', t: '%', num: true }, { k: 'a', t: '% acum.', num: true }],
          filasMed, { total: { m: 'Total', n: F.entero(cant), v: F.pesos(total), d: cC && cC.ant ? F.delta(cC.act, cC.ant) : '', p: F.pct(total ? 1 : NaN) } })) +
        bloque('Cobro por cobro', tablaHTML([{ k: 'f', t: 'Fecha' }, { k: 'n', t: 'Nro cobro' }, { k: 'v', t: 'Nro venta' }, { k: 'c', t: 'Cliente' }, { k: 'm', t: 'Medio' }, { k: '$', t: 'Monto', num: true }],
          filasLista, { alto: true })) + '</div>',
      'Para el cierre de caja, elegí un solo día arriba (acceso rápido "Hoy" o las flechas para moverte día a día).' +
        (lista.length > LIM ? ' Se muestran los ' + LIM + ' cobros más recientes de ' + lista.length + '.' : '') + ' El cliente sale de la venta asociada al cobro.');

    const cfg = evolucion({ c, gran: gC, arrAll: c.all.cobros, vf: x => x.monto, ds: 'cobros', nombre: 'Cobros',
      apilarPor: gC === 'acum' ? null : x => x.medio, maxSeries: 8, campo: 'medioCobro' });
    return { html, graficos: [{ id: 'g-cm', cfg }] };
  }

  // ---- Egresos y pagos ----
  function egresosVista(modelo, st) {
    const c = contexto(modelo, st);
    const total = sum(c.egresos, c.v), ventas = sum(c.ventas, c.v);
    const esMerc = x => /^mercader/i.test(x.tipo.normalize('NFD').replace(/[̀-ͯ]/g, ''));
    const merc = sum(c.egresos.filter(esMerc), c.v);
    const porClas = k => sum(c.egresos.filter(x => x.clas === k), c.v);
    const cE = comparar(c, c.all.egresos, c.v, 'egresos');
    const cM = comparar(c, c.all.egresos.filter(esMerc), c.v, 'egresos');
    const cO = comparar(c, c.all.egresos.filter(x => !esMerc(x)), c.v, 'egresos');
    const cProv = compararCuenta(c, c.all.egresos, x => x.proveedor.toLowerCase(), 'egresos');
    const nProv = new Set(c.egresos.map(x => x.proveedor.toLowerCase())).size;
    const fijo = porClas('Fijo'), vari = porClas('Variable'), sinc = porClas('Sin clasificar');
    const colD = c.comp.egresos ? { k: 'd', t: '%Δ', num: true } : null;

    const dT = deltas(c, c.all.egresos, x => x.tipo, c.v, 'egresos'), dS = deltas(c, c.all.egresos, x => x.tipo + '|' + x.sub, c.v, 'egresos');
    // Tipos cerrados; cada uno se abre para ver sus subconceptos. Se abren solos si están filtrados.
    const filas = [], tiposAbiertos = [];
    const flt = st.filtros || {};
    ordenar(agrupar(c.egresos, x => x.tipo, c.v)).forEach(([t, m]) => {
      const subs = c.egresos.filter(x => x.tipo === t);
      const clasSub = new Map(subs.map(x => [x.sub, x.clas]));
      const subsOrd = ordenar(agrupar(subs, x => x.sub, c.v));
      const clases = [...new Set(subs.map(x => x.clas))];
      if (flt.tipoEgreso === t || subsOrd.some(([s]) => flt.subconcepto === s)) tiposAbiertos.push(t);
      filas.push({ c: esc(t) + ' <span class="cuenta-hijos">' + subsOrd.length + '</span>', cl: clases.length === 1 ? clases[0] : 'Mixta', m: F.pesos(m), d: celDelta(dT, t),
        p: F.pct(total ? m / total : NaN), pv: F.pct(ventas ? m / ventas : NaN), _cls: 'grupo', _grupo: t });
      subsOrd.forEach(([s, ms]) =>
        filas.push({ c: '<span class="sangria">' + esc(s) + '</span>', cl: clasSub.get(s), m: F.pesos(ms), d: celDelta(dS, t + '|' + s), p: F.pct(total ? ms / total : NaN), pv: F.pct(ventas ? ms / ventas : NaN), _f: 'subconcepto', _v: s, _padre: t }));
    });
    const dP = deltas(c, c.all.egresos, x => x.proveedor, c.v, 'egresos');
    let acu = 0;
    const filasProv = ordenar(agrupar(c.egresos, x => x.proveedor, c.v)).map(([k, m]) => {
      acu += m; return { c: esc(k), m: F.pesos(m), d: celDelta(dP, k), p: F.pct(total ? m / total : NaN), a: F.pct(total ? acu / total : NaN), _f: 'proveedor', _v: k };
    });
    const dMed = deltas(c, c.all.egresos, x => x.medio, c.v, 'egresos');
    const cantMed = agrupar(c.egresos, x => x.medio, () => 1);
    const filasMed = ordenar(agrupar(c.egresos, x => x.medio, c.v)).map(([k, v]) => ({ m: esc(k), n: F.entero(cantMed.get(k)), v: F.pesos(v), d: celDelta(dMed, k),
      p: F.pct(total ? v / total : NaN), _cls: k === 'Sin medio registrado' ? 'alerta' : '', _f: 'medioPago', _v: k }));

    const gE = granDe(st, 'egresos', c);
    const html = barraFiltros(st, modelo, c, ['egresos', 'cxp'], [['tipoEgreso', 'egresos'], ['proveedor', 'egresos'], ['medioPago', 'egresos'], ['clasificacion', 'egresos']]) + hoja([
      { titulo: 'Egresos', valor: F.corto(total), completo: F.pesos(total), comp: textoComp(cE, false), destacado: true, detalle: F.pct(ventas ? total / ventas : NaN) + ' de las ventas' },
      { titulo: 'Mercadería', valor: F.corto(merc), completo: F.pesos(merc), comp: textoComp(cM, false) },
      { titulo: 'Otros gastos', valor: F.corto(total - merc), completo: F.pesos(total - merc), comp: textoComp(cO, false) },
      { titulo: 'Fijos / variables', valor: F.pct(total ? fijo / total : NaN, 0) + ' / ' + F.pct(total ? vari / total : NaN, 0),
        detalle: sinc ? F.corto(sinc) + ' sin clasificar' : '' },
      { titulo: 'Proveedores', valor: F.entero(nProv), comp: textoComp(cProv, false), detalle: F.entero(c.egresos.length) + ' movimientos' }
    ]) +
      panel('Egresos en el tiempo, por tipo', lienzo('g-em', 320), notaGraf(gE !== 'acum', 'Por fecha del egreso, ' + c.unidadTxt + '. Incluye retiros de Joaco (Sueldos).'), '', botonera('gran.egresos', gE, ESCALAS)) +
      panel('Detalle por tipo y subconcepto', tablaHTML([{ k: 'c', t: 'Concepto' }, { k: 'cl', t: 'Clasificación' }, { k: 'm', t: 'Monto', num: true }, colD,
        { k: 'p', t: '% egresos', num: true }, { k: 'pv', t: '% ventas', num: true }],
      filas, { alto: true, desplegable: true, abiertos: tiposAbiertos, total: { c: 'Total', m: F.pesos(total), d: cE && cE.ant ? F.delta(cE.act, cE.ant) : '', p: F.pct(1), pv: F.pct(ventas ? total / ventas : NaN) } }),
      'Tocá un tipo de egreso para ver sus subconceptos; tocá un subconcepto para filtrar todo el tablero. Para filtrar por tipo, usá el desplegable "Tipo de egreso" de arriba o un color del gráfico. ' +
        'La clasificación fija/variable sale de Padrones de la planilla 1.1 ("Mixta" si el tipo tiene subconceptos de las dos). "% ventas" es cuánto de lo vendido se lleva cada concepto.', '', botonesDespliegue()) +
      '<div class="dos-columnas">' +
      panel('Proveedores', tablaHTML([{ k: 'c', t: 'Proveedor' }, { k: 'm', t: 'Monto', num: true }, colD, { k: 'p', t: '%', num: true }, { k: 'a', t: '% acum.', num: true }], filasProv, { alto: true })) +
      panel('Medios de pago', tablaHTML([{ k: 'm', t: 'Medio de pago' }, { k: 'n', t: 'Pagos', num: true }, { k: 'v', t: 'Monto', num: true }, colD, { k: 'p', t: '%', num: true }],
        filasMed, { total: { m: 'Total', n: F.entero(c.egresos.length), v: F.pesos(total), p: F.pct(1) } }),
      'Cada egreso de la planilla 1.1 es un pago con su fecha y medio. En magenta, pagos sin medio cargado.') +
      '</div>' + bloqueCxP(modelo, st);

    const cfg = evolucion({ c, gran: gE, arrAll: c.all.egresos, vf: c.v, ds: 'egresos', nombre: 'Egresos', color: COL.magenta,
      apilarPor: gE === 'acum' ? null : x => x.tipo, maxSeries: 9, campo: 'tipoEgreso' });
    return { html, graficos: [{ id: 'g-em', cfg }] };
  }

  function bloqueCxP(modelo, st) {
    if (!modelo.cxp) {
      return panel('Cuentas por pagar', '<p class="vacio">Para ver las facturas de proveedores pendientes, indicá en js/config.js el nombre de la hoja ' +
        '(dentro de HOJAS_EGRESOS agregá <code>cxp: \'Nombre de la hoja\'</code>).</p>');
    }
    const a = modelo.cxp.filter(filtrador(st.filtros, 'cxp')).sort((x, y) => (x.dias === null ? 1e9 : x.dias) - (y.dias === null ? 1e9 : y.dias));
    const total = sum(a, x => x.total);
    const prov = ordenar(agrupar(a, x => x.proveedor, x => x.total));
    const proximo = a.filter(x => x.dias !== null && x.dias >= 0)[0];
    const vencido = sum(a.filter(x => x.dias !== null && x.dias < 0), x => x.total);
    const estadoTxt = x => x.dias === null ? 'Sin fecha' : x.dias < 0 ? 'Vencida hace ' + (-x.dias) + (x.dias === -1 ? ' día' : ' días') : x.dias === 0 ? 'Vence hoy' : 'En ' + x.dias + (x.dias === 1 ? ' día' : ' días');
    return panel('Cuentas por pagar', miniKpis([
      { titulo: 'Deuda total', valor: F.corto(total), completo: F.pesos(total), destacado: true },
      { titulo: 'Vencida', valor: F.corto(vencido), completo: F.pesos(vencido), detalle: F.pct(total ? vencido / total : NaN, 0) + ' de la deuda' },
      { titulo: 'Proveedores con saldo', valor: F.entero(prov.length) },
      { titulo: 'Facturas pendientes', valor: F.entero(a.length) },
      { titulo: 'Próximo vencimiento', valor: proximo ? (proximo.dias === 0 ? 'Hoy' : proximo.dias + ' días') : 's/d', detalle: proximo ? esc(proximo.proveedor) + ' · ' + F.pesos(proximo.total) : '' }
    ]) + '<div class="dos-columnas dos-columnas-ancha">' +
      bloque('Facturas pendientes', tablaHTML([{ k: 'i', t: 'Factura' }, { k: 'p', t: 'Proveedor' }, { k: 'e', t: 'Emisión' }, { k: 'v', t: 'Vencimiento' }, { k: 's', t: 'Subconcepto' }, { k: 'x', t: 'Estado' }, { k: 't', t: 'Total', num: true }],
        a.map(x => ({ i: esc(x.id), p: esc(x.proveedor), e: F.fecha(x.emision), v: F.fecha(x.vence), s: esc(x.sub), x: estadoTxt(x), t: F.pesos(x.total),
          _cls: x.dias !== null && x.dias < 0 ? 'alerta-fila' : '', _f: 'proveedor', _v: x.proveedor })),
        { alto: true, total: { i: 'Total', t: F.pesos(total) }, vacio: 'No hay facturas pendientes.' })) +
      bloque('Por proveedor', tablaHTML([{ k: 'p', t: 'Proveedor' }, { k: 't', t: 'Pendiente', num: true }, { k: 'r', t: '%', num: true }],
        prov.map(([k, v]) => ({ p: esc(k), t: F.pesos(v), r: F.pct(total ? v / total : NaN), _f: 'proveedor', _v: k })))) + '</div>',
    'Toda la deuda pendiente a hoy, sin importar las fechas elegidas. Montos nominales.');
  }

  // ---- Cuentas por cobrar ----
  function cxcVista(modelo, st) {
    const c = contexto(modelo, st);
    const fx = filtrador(st.filtros, 'cxc');
    const base = modelo.cxc.filter(x => (!x.fv || (x.fv >= c.desde && x.fv <= c.hasta)) && fx(x));
    const deudas = base.filter(x => x.saldo > 0.5);
    const total = sum(deudas, x => x.saldo);
    const fac = sum(base, x => x.fac), cob = sum(base, x => x.cob);
    const t = global.CONFIG.TRAMOS_DEUDA || [30, 60, 90];
    const tramosD = [['Hasta ' + t[0] + ' días', 0, t[0]], [(t[0] + 1) + ' a ' + t[1] + ' días', t[0] + 1, t[1]],
      [(t[1] + 1) + ' a ' + t[2] + ' días', t[1] + 1, t[2]], ['Más de ' + t[2] + ' días', t[2] + 1, Infinity]];
    const porTramo = tramosD.map(([n, a, b]) => [n, sum(deudas.filter(x => x.dias !== null && x.dias >= a && x.dias <= b), x => x.saldo)]);
    const viejo = porTramo[3][1];
    const porCli = new Map();
    deudas.forEach(x => {
      const k = x.cliente; const o = porCli.get(k) || { n: 0, s: 0, d: 0 };
      o.n++; o.s += x.saldo; o.d = Math.max(o.d, x.dias || 0); porCli.set(k, o);
    });
    let acu = 0;
    const filas = [...porCli.entries()].sort((a, b) => b[1].s - a[1].s)
      .map(([k, o]) => { acu += o.s; return { c: esc(k), n: F.entero(o.n), s: F.pesos(o.s), p: F.pct(total ? o.s / total : NaN), a: F.pct(total ? acu / total : NaN), d: F.entero(o.d), _cls: o.d > t[2] ? 'alerta' : '', _f: 'cliente', _v: k }; });
    const html = barraFiltros(st, modelo, c, ['cxc'], [['cliente', 'cxc']]) + hoja([
      { titulo: 'Saldo a cobrar', valor: F.corto(total), completo: F.pesos(total), destacado: true, detalle: F.pct(fac ? total / fac : NaN) + ' de lo facturado' },
      { titulo: 'Total facturado', valor: F.corto(fac), completo: F.pesos(fac) },
      { titulo: 'Total cobrado', valor: F.corto(cob), completo: F.pesos(cob) },
      { titulo: 'Clientes con deuda', valor: F.entero(porCli.size), detalle: F.entero(deudas.length) + ' ventas con saldo' },
      { titulo: 'Con más de ' + t[2] + ' días', valor: F.corto(viejo), completo: F.pesos(viejo), detalle: F.pct(total ? viejo / total : NaN) + ' del saldo' }
    ]) +
      '<div class="dos-columnas dos-columnas-ancha">' +
      panel('Deuda por cliente', tablaHTML([{ k: 'c', t: 'Cliente' }, { k: 'n', t: 'Ventas', num: true }, { k: 's', t: 'Saldo', num: true }, { k: 'p', t: '%', num: true }, { k: 'a', t: '% acum.', num: true }, { k: 'd', t: 'Días de la más vieja', num: true }],
        filas, { alto: true, total: { c: 'Total', n: F.entero(deudas.length), s: F.pesos(total), p: F.pct(1) } }),
      'En magenta, clientes con alguna venta impaga de más de ' + t[2] + ' días. Tocá un cliente para ver su cuenta corriente abajo.') +
      panel('Antigüedad del saldo', lienzo('g-ant', 200) + '<div class="separa"></div>' + tablaHTML([{ k: 't', t: 'Tramo' }, { k: 's', t: 'Saldo', num: true }, { k: 'p', t: '%', num: true }],
        porTramo.map(([n, s]) => ({ t: n, s: F.pesos(s), p: F.pct(total ? s / total : NaN) }))), 'Días desde la fecha de venta hasta hoy.') +
      '</div>' +
      panel('Cuenta corriente y detalle de ventas',
        '<div class="buscador"><input type="search" id="buscar-cxc" placeholder="Buscá un cliente o un número de venta" autocomplete="off">' +
        '<label><input type="checkbox" id="solo-saldo" checked> Solo ventas con saldo</label></div><div id="resultado-cxc"></div>',
      'Escribí parte del nombre de un cliente, o el número exacto de una venta para ver qué se vendió y cómo se cobró.');
    return { html, graficos: [{ id: 'g-ant', cfg: barrasH(porTramo, COL.magenta) }], alMontar: raiz => montarBuscador(raiz, modelo, base) };
  }

  function montarBuscador(raiz, modelo, base) {
    const inp = raiz.querySelector('#buscar-cxc'), solo = raiz.querySelector('#solo-saldo'), out = raiz.querySelector('#resultado-cxc');
    if (!inp) return;
    const normal = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const limite = (global.CONFIG.TRAMOS_DEUDA || [30, 60, 90])[2];
    const pintar = () => {
      const q = normal(inp.value.trim()), nro = inp.value.trim();
      let a = base.filter(x => !solo.checked || x.saldo > 0.5);
      if (q) a = a.filter(x => normal(x.cliente).includes(q) || x.nro === nro);
      a = a.slice().sort((x, y) => (y.dias || 0) - (x.dias || 0));
      const LIM = 300;
      let h = tablaHTML([{ k: 'f', t: 'Fecha de venta' }, { k: 'n', t: 'Nro venta' }, { k: 'c', t: 'Cliente' }, { k: 'd', t: 'Días', num: true },
        { k: 'fa', t: 'Facturado', num: true }, { k: 'co', t: 'Cobrado', num: true }, { k: 's', t: 'Saldo', num: true }],
      a.slice(0, LIM).map(x => ({ f: F.fecha(x.fv), n: '<button class="enlace" data-nro="' + esc(x.nro) + '">' + esc(x.nro) + '</button>', c: esc(x.cliente), d: x.dias === null ? '' : F.entero(x.dias),
        fa: F.pesos(x.fac), co: F.pesos(x.cob), s: F.pesos(x.saldo), _cls: x.saldo > 0.5 && x.dias > limite ? 'alerta-fila' : '' })),
      { alto: true, total: { f: 'Total (' + a.length + ')', fa: F.pesos(sum(a, x => x.fac)), co: F.pesos(sum(a, x => x.cob)), s: F.pesos(sum(a, x => x.saldo)) }, vacio: 'No hay ventas que coincidan.' });
      if (a.length > LIM) h += '<p class="nota">Se muestran ' + LIM + ' de ' + a.length + '. Escribí algo para achicar la lista.</p>';
      if (nro && modelo.ventas.some(x => x.nro === nro)) h += detalleVenta(modelo, nro);
      out.innerHTML = h;
      aplicarOrdenes(out);
    };
    let espera;
    inp.addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(pintar, 150); });
    solo.addEventListener('change', pintar);
    out.addEventListener('click', e => {
      const b = e.target.closest('[data-nro]'); if (!b) return;
      e.stopPropagation(); inp.value = b.dataset.nro; pintar();
    });
    pintar();
  }

  function detalleVenta(modelo, nro) {
    const items = modelo.ventas.filter(x => x.nro === nro);
    const cob = modelo.cobros.filter(x => x.nro === nro).sort((a, b) => a.f - b.f);
    const fac = sum(items, x => x.nom), desc = sum(items, x => x.descNom), cobrado = sum(cob, x => x.monto);
    const v = items[0];
    return '<div class="detalle-venta"><h3>Venta ' + esc(nro) + ' · ' + esc(v.cliente) + ' · ' + F.fecha(v.f) + '</h3>' +
      miniKpis([
        { titulo: 'Total facturado', valor: F.pesos(fac) },
        { titulo: 'Descuento', valor: F.pesos(desc) },
        { titulo: 'Total cobrado', valor: F.pesos(cobrado) },
        { titulo: 'Saldo', valor: F.pesos(fac - cobrado), destacado: fac - cobrado > 0.5 }
      ]) + '<div class="dos-columnas dos-columnas-ancha">' +
      bloque('Qué se vendió', tablaHTML([{ k: 'c', t: 'Concepto' }, { k: 'q', t: 'Cantidad', num: true }, { k: 'u', t: 'Precio unitario', num: true }, { k: 'd', t: 'Descuento', num: true }, { k: 's', t: 'Subtotal', num: true }],
        items.map(x => ({ c: esc(x.concepto), q: F.entero(x.cantidad), u: x.cantidad ? F.pesos((x.nom + x.descNom) / x.cantidad) : '', d: F.pesos(x.descNom), s: F.pesos(x.nom) })),
        { total: { c: 'Total', d: F.pesos(desc), s: F.pesos(fac) } })) +
      bloque('Cómo se cobró', tablaHTML([{ k: 'f', t: 'Fecha' }, { k: 'm', t: 'Medio' }, { k: 'v', t: 'Monto', num: true }],
        cob.map(x => ({ f: F.fecha(x.f), m: esc(x.medio), v: F.pesos(x.monto) })), { vacio: 'Sin cobros registrados.' })) + '</div></div>';
  }

  const SECCIONES = [
    { id: 'economico', nombre: 'Análisis económico', unidad: true,
      desc: 'Lo que se vendió contra lo que se gastó, según la fecha de la venta y del egreso.', fn: economico },
    { id: 'financiero', nombre: 'Análisis financiero', unidad: false,
      desc: 'La plata que efectivamente entró y salió: cobros contra pagos, por fecha y por medio.', fn: financiero },
    { id: 'ventas', nombre: 'Ventas', unidad: true,
      desc: 'Qué se vendió, a quién, cómo vienen los clientes y cómo va el objetivo del año.', fn: ventasVista },
    { id: 'cobros', nombre: 'Cobros', unidad: false,
      desc: 'Lo cobrado por fecha y por medio. Con un solo día elegido, es el cierre de caja.', fn: cobrosVista },
    { id: 'egresos', nombre: 'Egresos y pagos', unidad: true,
      desc: 'En qué se gasta, a quién se le paga, con qué medio y qué queda por pagar.', fn: egresosVista },
    { id: 'cxc', nombre: 'Cuentas por cobrar', unidad: false,
      desc: 'Quién debe, cuánto y desde hace cuánto, de las ventas hechas en las fechas elegidas.', fn: cxcVista }
  ];

  global.Vistas = { SECCIONES, F, COL, CAMPOS_F, clicOrden, aplicarOrdenes, alternarGrupo, abrirTodas, fechas: { sinHora, masDias, masAnios, iniMes, finMes, lunes, claveDia, deClave, diasEntre } };
})(typeof window !== 'undefined' ? window : globalThis);
