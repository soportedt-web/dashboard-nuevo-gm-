/*
 * VISTAS: cálculos de cada sección y su HTML + gráficos.
 * Cada vista devuelve { html, graficos: [{ id, cfg }] }.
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
    mesLargo: m => MESES_LARGO[+m.slice(5) - 1] + ' ' + m.slice(0, 4)
  };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- cálculos ----------
  const sum = (a, f) => a.reduce((t, x) => t + (f(x) || 0), 0);
  function agrupar(a, kf, vf) {
    const m = new Map();
    a.forEach(x => { const k = kf(x); m.set(k, (m.get(k) || 0) + vf(x)); });
    return m;
  }
  const ordenar = m => [...m.entries()].sort((a, b) => b[1] - a[1]);
  const mesAnt = m => (+m.slice(0, 4) - 1) + m.slice(4);
  const mesesDe = a => new Set(a.map(x => x.mes));
  const interseccion = (a, b) => new Set([...a].filter(x => b.has(x)));

  // Comparación con los mismos meses del año anterior (solo meses con datos en ambos)
  function comparar(arr, vf, sel, conDatos) {
    const comp = sel.filter(m => conDatos.has(m) && conDatos.has(mesAnt(m)));
    if (!comp.length) return null;
    const sA = new Set(comp), sP = new Set(comp.map(mesAnt));
    return {
      act: sum(arr.filter(x => sA.has(x.mes)), vf),
      ant: sum(arr.filter(x => sP.has(x.mes)), vf),
      n: comp.length, desde: comp[0], hasta: comp[comp.length - 1]
    };
  }
  function periodoAnt(c) {
    return c.n === 1 ? F.mesLargo(mesAnt(c.desde)) : 'mismos ' + c.n + ' meses de ' + mesAnt(c.desde).slice(0, 4) +
      (mesAnt(c.desde).slice(0, 4) !== mesAnt(c.hasta).slice(0, 4) ? '–' + mesAnt(c.hasta).slice(2, 4) : '');
  }
  function textoComp(c, subirEsBueno = true) {
    if (!c) return { txt: 'Sin datos del año anterior para comparar', cls: 'neutro' };
    const act = c.act, ant = c.ant;
    if (!ant) return { txt: 'Sin base en el año anterior', cls: 'neutro' };
    const d = (act - ant) / Math.abs(ant);
    const flecha = d > 0.0005 ? '▲' : d < -0.0005 ? '▼' : '=';
    const bueno = d === 0 ? null : (d > 0) === subirEsBueno;
    return { txt: flecha + ' ' + F.pct(Math.abs(d)) + ' vs. ' + periodoAnt(c), cls: bueno === null ? 'neutro' : bueno ? 'bien' : 'mal' };
  }

  // ---------- piezas de HTML ----------
  function kpi(o) {
    return '<div class="kpi' + (o.destacado ? ' kpi-destacado' : '') + '">' +
      '<div class="kpi-titulo">' + o.titulo + '</div>' +
      '<div class="kpi-valor"' + (o.completo ? ' title="' + esc(o.completo) + '"' : '') + '>' + o.valor + '</div>' +
      (o.comp ? '<div class="kpi-comp ' + o.comp.cls + '">' + o.comp.txt + '</div>' : '') +
      (o.detalle ? '<div class="kpi-detalle">' + o.detalle + '</div>' : '') + '</div>';
  }
  const hoja = kpis => '<div class="corte"><div class="hoja">' + kpis.map(kpi).join('') + '</div></div>';
  function panel(titulo, cuerpo, nota, clase) {
    return '<section class="panel ' + (clase || '') + '"><h2>' + titulo + '</h2>' + cuerpo +
      (nota ? '<p class="nota">' + nota + '</p>' : '') + '</section>';
  }
  const lienzo = (id, alto) => '<div class="grafico" style="height:' + (alto || 300) + 'px"><canvas id="' + id + '"></canvas></div>';
  function tablaHTML(cols, filas, opciones) {
    opciones = opciones || {};
    const th = cols.map(c => '<th' + (c.num ? ' class="num"' : '') + '>' + c.t + '</th>').join('');
    const tr = filas.map(f => '<tr' + (f._cls ? ' class="' + f._cls + '"' : '') + '>' +
      cols.map(c => '<td' + (c.num ? ' class="num"' : '') + '>' + (f[c.k] === undefined ? '' : f[c.k]) + '</td>').join('') + '</tr>').join('');
    const pie = opciones.total ? '<tfoot><tr>' + cols.map(c => '<td' + (c.num ? ' class="num"' : '') + '>' +
      (opciones.total[c.k] === undefined ? '' : opciones.total[c.k]) + '</td>').join('') + '</tr></tfoot>' : '';
    return '<div class="tabla-envoltorio' + (opciones.alto ? ' tabla-alta' : '') + '"><table><thead><tr>' + th +
      '</tr></thead><tbody>' + (tr || '<tr><td colspan="' + cols.length + '" class="vacio">No hay datos en este período.</td></tr>') +
      '</tbody>' + pie + '</table></div>';
  }

  // ---------- gráficos ----------
  const tickPesos = v => F.corto(v).replace('$ ', '');
  function ejes(apilado) {
    return {
      x: { stacked: !!apilado, grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 12 } },
      y: { stacked: !!apilado, grid: { color: '#E4E7E6' }, border: { display: false }, ticks: { callback: tickPesos } }
    };
  }
  const tooltipPesos = { callbacks: { label: c => ' ' + c.dataset.label + ': ' + F.pesos(c.parsed.y !== undefined && c.chart.config.options.indexAxis !== 'y' ? c.parsed.y : c.parsed.x) } };
  function barras(labels, datasets, apilado, extra) {
    return {
      type: 'bar', data: { labels, datasets },
      options: Object.assign({
        responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        scales: ejes(apilado),
        plugins: { legend: { position: 'bottom', align: 'start', labels: { sort: (a, b) => a.datasetIndex - b.datasetIndex } }, tooltip: tooltipPesos }
      }, extra || {})
    };
  }
  function barrasH(pares, color) {
    return {
      type: 'bar',
      data: { labels: pares.map(p => p[0]), datasets: [{ label: 'Monto', data: pares.map(p => p[1]), backgroundColor: color || COL.cian, borderRadius: 2 }] },
      options: {
        indexAxis: 'y', responsive: true, maintainAspectRatio: false,
        scales: { x: { grid: { color: '#E4E7E6' }, border: { display: false }, ticks: { callback: tickPesos } }, y: { grid: { display: false } } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ' ' + F.pesos(c.parsed.x) } } }
      }
    };
  }
  const ds = (label, data, color, extra) => Object.assign({ label, data, backgroundColor: color, borderColor: color, borderRadius: 2 }, extra || {});
  const linea = (label, data, color, extra) => Object.assign({
    type: 'line', label, data, borderColor: color, backgroundColor: color, borderWidth: 2,
    pointRadius: 2, pointHoverRadius: 4, tension: 0.25, order: -1
  }, extra || {});

  function apiladoPorMes(arr, sel, kf, vf, maxSeries) {
    const tot = ordenar(agrupar(arr, kf, vf));
    let claves = tot.map(t => t[0]);
    const otros = claves.length > maxSeries ? new Set(claves.slice(maxSeries - 1)) : new Set();
    if (otros.size) claves = claves.slice(0, maxSeries - 1).concat(['Otros']);
    const porMes = new Map(sel.map(m => [m, new Map()]));
    arr.forEach(x => {
      const k = otros.has(kf(x)) ? 'Otros' : kf(x);
      const mm = porMes.get(x.mes); if (!mm) return;
      mm.set(k, (mm.get(k) || 0) + vf(x));
    });
    return claves.map((k, i) => ds(k, sel.map(m => porMes.get(m).get(k) || 0), SERIE[i % SERIE.length]));
  }

  // =====================================================================
  // SECCIONES
  // =====================================================================
  function contexto(modelo, st) {
    const sel = modelo.meses.slice(st.desde, st.hasta + 1);
    const set = new Set(sel);
    const v = x => st.unidad === 'cer' ? x.cer : x.nom;
    return {
      sel, set, v, labels: sel.map(F.mes),
      ventas: modelo.ventas.filter(x => set.has(x.mes)),
      egresos: modelo.egresos.filter(x => set.has(x.mes)),
      cobros: modelo.cobros.filter(x => set.has(x.mes)),
      mV: mesesDe(modelo.ventas), mE: mesesDe(modelo.egresos), mC: mesesDe(modelo.cobros),
      unidadTxt: st.unidad === 'cer' ? 'en pesos de hoy (CER)' : 'en pesos nominales'
    };
  }

  // ---- Análisis económico ----
  function economico(modelo, st) {
    const c = contexto(modelo, st);
    const ventas = sum(c.ventas, c.v), egresos = sum(c.egresos, c.v), res = ventas - egresos;
    const ambos = interseccion(c.mV, c.mE);
    const cV = comparar(modelo.ventas, c.v, c.sel, c.mV);
    const cE = comparar(modelo.egresos, c.v, c.sel, c.mE);
    const compSel = c.sel.filter(m => ambos.has(m) && ambos.has(mesAnt(m)));
    let cR = null;
    if (compSel.length) {
      const sA = new Set(compSel), sP = new Set(compSel.map(mesAnt));
      const vA = sum(modelo.ventas.filter(x => sA.has(x.mes)), c.v), vP = sum(modelo.ventas.filter(x => sP.has(x.mes)), c.v);
      cR = { n: compSel.length, desde: compSel[0], hasta: compSel[compSel.length - 1],
        act: vA - sum(modelo.egresos.filter(x => sA.has(x.mes)), c.v),
        ant: vP - sum(modelo.egresos.filter(x => sP.has(x.mes)), c.v) };
      cR.margen = vA && vP ? (cR.act / vA - cR.ant / vP) : null;
    }
    let compMargen = null;
    if (cR && cR.margen !== null) {
      const pp = cR.margen * 100;
      const base = 'vs. ' + periodoAnt(cR);
      compMargen = { txt: (pp > 0.05 ? '▲ ' : pp < -0.05 ? '▼ ' : '= ') + Math.abs(pp).toLocaleString('es-AR', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' puntos ' + base,
        cls: Math.abs(pp) <= 0.05 ? 'neutro' : pp > 0 ? 'bien' : 'mal' };
    }

    const vM = agrupar(c.ventas, x => x.mes, c.v), eM = agrupar(c.egresos, x => x.mes, c.v);
    const serieV = c.sel.map(m => vM.get(m) || 0), serieE = c.sel.map(m => eM.get(m) || 0);

    // Fijos / variables y punto de equilibrio
    const mesesPE = c.sel.filter(m => m >= global.CONFIG.EQUILIBRIO_DESDE && c.mV.has(m) && c.mE.has(m));
    const sPE = new Set(mesesPE);
    const egPE = c.egresos.filter(x => sPE.has(x.mes));
    const fijos = sum(egPE.filter(x => x.clas === 'Fijo'), c.v);
    const variables = sum(egPE.filter(x => x.clas === 'Variable'), c.v);
    const sinClas = sum(egPE.filter(x => x.clas === 'Sin clasificar'), c.v);
    const ventasPE = sum(c.ventas.filter(x => sPE.has(x.mes)), c.v);
    const n = mesesPE.length;
    const fijoMes = n ? fijos / n : 0, ventaMes = n ? ventasPE / n : 0;
    const ratioVar = ventasPE ? variables / ventasPE : NaN;
    const pe = (n && ratioVar < 1) ? fijoMes / (1 - ratioVar) : NaN;
    const margenSeg = isFinite(pe) && ventaMes ? (ventaMes - pe) / ventaMes : NaN;

    const clasM = k => { const m = agrupar(c.egresos.filter(x => x.clas === k), x => x.mes, c.v); return c.sel.map(mm => m.get(mm) || 0); };

    let bloquePE;
    if (!n) {
      bloquePE = '<p class="vacio">El punto de equilibrio se calcula desde ' + F.mesLargo(global.CONFIG.EQUILIBRIO_DESDE) +
        ', cuando los egresos empiezan a tener detalle. Elegí un período que incluya esos meses.</p>';
    } else {
      bloquePE = '<div class="mini-kpis">' + [
        kpi({ titulo: 'Costos fijos por mes', valor: F.corto(fijoMes), completo: F.pesos(fijoMes) }),
        kpi({ titulo: 'Variables sobre ventas', valor: F.pct(ratioVar) }),
        kpi({ titulo: 'Punto de equilibrio mensual', valor: isFinite(pe) ? F.corto(pe) : 'No se alcanza', completo: isFinite(pe) ? F.pesos(pe) : '', destacado: true }),
        kpi({ titulo: 'Ventas promedio por mes', valor: F.corto(ventaMes), completo: F.pesos(ventaMes) }),
        kpi({ titulo: 'Margen de seguridad', valor: F.pct(margenSeg), detalle: 'Cuánto pueden caer las ventas antes de perder plata' })
      ].join('') + '</div>' + lienzo('g-fv', 300);
    }
    const notaPE = n ? 'Promedio de ' + n + (n === 1 ? ' mes' : ' meses') + ' (' + F.mes(mesesPE[0]) + ' a ' + F.mes(mesesPE[n - 1]) +
      '). Equilibrio = costos fijos por mes ÷ (1 − variables ÷ ventas).' +
      (sinClas ? ' Hay ' + F.pesos(sinClas) + ' sin clasificar que no entran en el cálculo.' : '') : '';

    const porTipo = ordenar(agrupar(c.egresos, x => x.tipo, c.v));
    const filasTipo = porTipo.map(([t, m]) => ({ t: esc(t), m: F.pesos(m), pv: F.pct(ventas ? m / ventas : NaN), pe: F.pct(egresos ? m / egresos : NaN) }));

    const html = hoja([
      { titulo: 'Ventas', valor: F.corto(ventas), completo: F.pesos(ventas), comp: textoComp(cV, true) },
      { titulo: 'Egresos', valor: F.corto(egresos), completo: F.pesos(egresos), comp: textoComp(cE, false) },
      { titulo: 'Resultado', valor: F.corto(res), completo: F.pesos(res), comp: textoComp(cR, true), destacado: true },
      { titulo: 'Margen sobre ventas', valor: F.pct(ventas ? res / ventas : NaN), comp: compMargen }
    ]) +
      panel('Ventas y egresos por mes', lienzo('g-ve', 320), 'Ventas por fecha de venta y egresos por fecha de egreso, ' + c.unidadTxt + '.') +
      panel('Costos fijos, variables y punto de equilibrio', bloquePE, notaPE) +
      panel('Egresos por tipo', tablaHTML(
        [{ k: 't', t: 'Tipo de egreso' }, { k: 'm', t: 'Monto', num: true }, { k: 'pv', t: '% de ventas', num: true }, { k: 'pe', t: '% de egresos', num: true }],
        filasTipo, { total: { t: 'Total', m: F.pesos(egresos), pv: F.pct(ventas ? egresos / ventas : NaN), pe: F.pct(1) } }));

    const graficos = [{ id: 'g-ve', cfg: barras(c.labels, [
      ds('Ventas', serieV, COL.cian), ds('Egresos', serieE, COL.magenta),
      linea('Resultado', serieV.map((x, i) => x - serieE[i]), COL.tinta)
    ]) }];
    if (n) {
      graficos.push({ id: 'g-fv', cfg: barras(c.labels, [
        ds('Fijos', clasM('Fijo'), COL.tinta, { stack: 'e' }),
        ds('Variables', clasM('Variable'), COL.magenta, { stack: 'e' }),
        ds('Sin clasificar', clasM('Sin clasificar'), COL.borde, { stack: 'e' }),
        linea('Ventas', serieV, COL.cian, { stack: 'v' }),
        linea('Punto de equilibrio', c.sel.map(() => isFinite(pe) ? pe : null), COL.amarilloOscuro, { stack: 'pe', borderDash: [7, 4], pointRadius: 0, tension: 0, borderWidth: 3 })
      ], true) });
    }
    return { html, graficos };
  }

  // ---- Análisis financiero ----
  function financiero(modelo, st) {
    const c = contexto(modelo, st);
    const cob = sum(c.cobros, x => x.monto), pag = sum(c.egresos, x => x.nom), neto = cob - pag;
    const ventasNom = sum(c.ventas, x => x.nom);
    const cC = comparar(modelo.cobros, x => x.monto, c.sel, c.mC);
    const cP = comparar(modelo.egresos, x => x.nom, c.sel, c.mE);
    const cM = agrupar(c.cobros, x => x.mes, x => x.monto), pM = agrupar(c.egresos, x => x.mes, x => x.nom);
    const sC = c.sel.map(m => cM.get(m) || 0), sP = c.sel.map(m => pM.get(m) || 0);
    let acu = 0; const sA = sC.map((x, i) => (acu += x - sP[i]));

    const medC = agrupar(c.cobros, x => x.medio, x => x.monto), medP = agrupar(c.egresos, x => x.medio, x => x.nom);
    const medios = [...new Set([...medC.keys(), ...medP.keys()])]
      .map(m => [m, medC.get(m) || 0, medP.get(m) || 0]).sort((a, b) => (b[1] + b[2]) - (a[1] + a[2]));
    const filas = medios.map(([m, a, b]) => ({ m: esc(m), c: F.pesos(a), p: F.pesos(b), n: F.pesos(a - b), _cls: a - b < 0 ? 'negativo' : '' }));

    const html = hoja([
      { titulo: 'Cobros', valor: F.corto(cob), completo: F.pesos(cob), comp: textoComp(cC, true) },
      { titulo: 'Pagos', valor: F.corto(pag), completo: F.pesos(pag), comp: textoComp(cP, false) },
      { titulo: 'Flujo neto', valor: F.corto(neto), completo: F.pesos(neto), destacado: true,
        detalle: neto >= 0 ? 'Entró más de lo que salió' : 'Salió más de lo que entró' },
      { titulo: 'Cobros sobre ventas', valor: F.pct(ventasNom ? cob / ventasNom : NaN), detalle: 'Cobrado ÷ vendido en el período' }
    ]) +
      panel('Cobros y pagos por mes', lienzo('g-cp', 320), 'Por fecha de cobro y de pago, en pesos nominales. La línea muestra cuánto se acumula desde el primer mes elegido.') +
      panel('Entradas y salidas por medio', tablaHTML(
        [{ k: 'm', t: 'Medio' }, { k: 'c', t: 'Cobros', num: true }, { k: 'p', t: 'Pagos', num: true }, { k: 'n', t: 'Neto', num: true }],
        filas, { total: { m: 'Total', c: F.pesos(cob), p: F.pesos(pag), n: F.pesos(neto) } }),
        'Sirve para ver qué cuentas o cajas se vacían: un neto negativo indica que por ese medio se pagó más de lo que se cobró.');
    return { html, graficos: [{ id: 'g-cp', cfg: barras(c.labels, [
      ds('Cobros', sC, COL.cian), ds('Pagos', sP, COL.magenta), linea('Acumulado', sA, COL.tinta)
    ]) }] };
  }

  // ---- Ventas ----
  function ventasVista(modelo, st) {
    const c = contexto(modelo, st);
    const total = sum(c.ventas, c.v);
    const det = c.ventas.filter(x => x.concepto !== 'Histórico sin detalle');
    const nVentas = new Set(det.map(x => x.nro)).size;
    const ticket = nVentas ? sum(det, c.v) / nVentas : NaN;
    const clientes = new Set(det.filter(x => !/consumidor final/i.test(x.cliente)).map(x => x.cliente.toLowerCase())).size;
    const hayHist = det.length < c.ventas.length;
    const cV = comparar(modelo.ventas, c.v, c.sel, c.mV);

    const vM = agrupar(c.ventas, x => x.mes, c.v);
    const antM = agrupar(modelo.ventas, x => x.mes, c.v);
    const serieAnt = c.sel.map(m => c.mV.has(mesAnt(m)) ? (antM.get(mesAnt(m)) || 0) : null);

    const cats = ordenar(agrupar(c.ventas, x => x.categoria, c.v));
    const cli = ordenar(agrupar(c.ventas, x => x.cliente, c.v)).slice(0, 12);
    const prodM = agrupar(det, x => x.concepto, c.v), cantM = agrupar(det, x => x.concepto, x => x.cantidad);
    const prods = ordenar(prodM).slice(0, 15);
    const tipos = ordenar(agrupar(det, x => x.tipoCliente, c.v));
    const totDet = sum(det, c.v);

    const html = hoja([
      { titulo: 'Ventas', valor: F.corto(total), completo: F.pesos(total), comp: textoComp(cV, true), destacado: true },
      { titulo: 'Cantidad de ventas', valor: F.entero(nVentas), detalle: hayHist ? 'Sin contar los totales mensuales históricos' : '' },
      { titulo: 'Ticket promedio', valor: isFinite(ticket) ? F.corto(ticket) : 's/d', completo: isFinite(ticket) ? F.pesos(ticket) : '' },
      { titulo: 'Clientes identificados', valor: F.entero(clientes), detalle: 'Sin contar consumidor final' }
    ]) +
      panel('Ventas por mes', lienzo('g-vm', 300), 'La línea punteada muestra el mismo mes del año anterior, cuando hay datos. Montos ' + c.unidadTxt + '.') +
      '<div class="dos-columnas">' +
      panel('Ventas por categoría', lienzo('g-vc', Math.max(220, cats.length * 30 + 40)),
        cats.some(x => x[0] === 'Histórico sin detalle') ? '"Histórico sin detalle" son las ventas cargadas como total mensual, sin producto.' :
        cats.some(x => x[0] === 'Sin categoría en Padrones') ? 'Los productos sin categoría no figuran en Padrones con ese nombre exacto.' : '') +
      panel('Ventas por tipo de cliente', tablaHTML([{ k: 't', t: 'Tipo de cliente' }, { k: 'm', t: 'Monto', num: true }, { k: 'p', t: '%', num: true }],
        tipos.map(([t, m]) => ({ t: esc(t), m: F.pesos(m), p: F.pct(totDet ? m / totDet : NaN) }))),
        'Según la columna "Tipo de cliente" de Padrones.') +
      '</div><div class="dos-columnas">' +
      panel('Clientes que más compraron', tablaHTML([{ k: 'c', t: 'Cliente' }, { k: 'm', t: 'Monto', num: true }, { k: 'p', t: '% de ventas', num: true }],
        cli.map(([k, m]) => ({ c: esc(k), m: F.pesos(m), p: F.pct(total ? m / total : NaN) })))) +
      panel('Productos más vendidos', tablaHTML([{ k: 'c', t: 'Producto' }, { k: 'q', t: 'Cantidad', num: true }, { k: 'm', t: 'Monto', num: true }],
        prods.map(([k, m]) => ({ c: esc(k), q: F.entero(cantM.get(k) || 0), m: F.pesos(m) })))) +
      '</div>';
    return { html, graficos: [
      { id: 'g-vm', cfg: barras(c.labels, [ds('Ventas', c.sel.map(m => vM.get(m) || 0), COL.cian),
        linea('Año anterior', serieAnt, COL.gris, { borderDash: [5, 4], pointRadius: 0, spanGaps: false })]) },
      { id: 'g-vc', cfg: barrasH(cats, COL.cian) }
    ] };
  }

  // ---- Cobros ----
  function cobrosVista(modelo, st) {
    const c = contexto(modelo, st);
    const total = sum(c.cobros, x => x.monto), cant = c.cobros.length;
    const cC = comparar(modelo.cobros, x => x.monto, c.sel, c.mC);
    const med = ordenar(agrupar(c.cobros, x => x.medio, x => x.monto));
    const cantMed = agrupar(c.cobros, x => x.medio, () => 1);
    const html = hoja([
      { titulo: 'Total cobrado', valor: F.corto(total), completo: F.pesos(total), comp: textoComp(cC, true), destacado: true },
      { titulo: 'Cobros registrados', valor: F.entero(cant) },
      { titulo: 'Cobro promedio', valor: cant ? F.corto(total / cant) : 's/d', completo: cant ? F.pesos(total / cant) : '' },
      { titulo: 'Medio más usado', valor: med.length ? esc(med[0][0]) : 's/d', detalle: med.length ? F.pct(total ? med[0][1] / total : NaN) + ' de lo cobrado' : '' }
    ]) +
      panel('Cobros por mes y medio', lienzo('g-cm', 320), 'Por fecha de cobro, en pesos nominales.') +
      panel('Cobros por medio', tablaHTML([{ k: 'm', t: 'Medio de cobro' }, { k: 'n', t: 'Cobros', num: true }, { k: 'v', t: 'Monto', num: true }, { k: 'p', t: '%', num: true }],
        med.map(([k, v]) => ({ m: esc(k), n: F.entero(cantMed.get(k)), v: F.pesos(v), p: F.pct(total ? v / total : NaN) })),
        { total: { m: 'Total', n: F.entero(cant), v: F.pesos(total), p: F.pct(1) } }));
    return { html, graficos: [{ id: 'g-cm', cfg: barras(c.labels, apiladoPorMes(c.cobros, c.sel, x => x.medio, x => x.monto, 8), true) }] };
  }

  // ---- Egresos ----
  function egresosVista(modelo, st) {
    const c = contexto(modelo, st);
    const total = sum(c.egresos, c.v);
    const porClas = k => sum(c.egresos.filter(x => x.clas === k), c.v);
    const cE = comparar(modelo.egresos, c.v, c.sel, c.mE);
    const tipos = ordenar(agrupar(c.egresos, x => x.tipo, c.v));
    const filas = [];
    tipos.forEach(([t, m]) => {
      filas.push({ c: esc(t), cl: '', m: F.pesos(m), p: F.pct(total ? m / total : NaN), _cls: 'grupo' });
      const subs = c.egresos.filter(x => x.tipo === t);
      const clasSub = new Map(subs.map(x => [x.sub, x.clas]));
      ordenar(agrupar(subs, x => x.sub, c.v)).forEach(([s, ms]) =>
        filas.push({ c: '<span class="sangria">' + esc(s) + '</span>', cl: clasSub.get(s), m: F.pesos(ms), p: F.pct(total ? ms / total : NaN) }));
    });
    const prov = ordenar(agrupar(c.egresos, x => x.proveedor, c.v)).slice(0, 15);
    const fijo = porClas('Fijo'), vari = porClas('Variable'), sinc = porClas('Sin clasificar');
    const html = hoja([
      { titulo: 'Egresos', valor: F.corto(total), completo: F.pesos(total), comp: textoComp(cE, false), destacado: true },
      { titulo: 'Fijos', valor: F.corto(fijo), completo: F.pesos(fijo), detalle: F.pct(total ? fijo / total : NaN) + ' del total' },
      { titulo: 'Variables', valor: F.corto(vari), completo: F.pesos(vari), detalle: F.pct(total ? vari / total : NaN) + ' del total' },
      { titulo: 'Sin clasificar', valor: F.corto(sinc), completo: F.pesos(sinc), detalle: 'Registros viejos sin subconcepto' }
    ]) +
      panel('Egresos por mes y tipo', lienzo('g-em', 320), 'Por fecha del egreso, ' + c.unidadTxt + '. Incluye retiros de Joaco (Sueldos).') +
      '<div class="dos-columnas dos-columnas-ancha">' +
      panel('Detalle por tipo y subconcepto', tablaHTML([{ k: 'c', t: 'Concepto' }, { k: 'cl', t: 'Clasificación' }, { k: 'm', t: 'Monto', num: true }, { k: 'p', t: '%', num: true }],
        filas, { alto: true, total: { c: 'Total', m: F.pesos(total), p: F.pct(1) } }), 'La clasificación fija/variable sale de Padrones de la planilla 1.1.') +
      panel('Principales proveedores', tablaHTML([{ k: 'c', t: 'Proveedor' }, { k: 'm', t: 'Monto', num: true }, { k: 'p', t: '%', num: true }],
        prov.map(([k, m]) => ({ c: esc(k), m: F.pesos(m), p: F.pct(total ? m / total : NaN) })), { alto: true })) +
      '</div>';
    return { html, graficos: [{ id: 'g-em', cfg: barras(c.labels, apiladoPorMes(c.egresos, c.sel, x => x.tipo, c.v, 9), true) }] };
  }

  // ---- Pagos ----
  function pagosVista(modelo, st) {
    const c = contexto(modelo, st);
    const total = sum(c.egresos, x => x.nom), cant = c.egresos.length;
    const cP = comparar(modelo.egresos, x => x.nom, c.sel, c.mE);
    const med = ordenar(agrupar(c.egresos, x => x.medio, x => x.nom));
    const cantMed = agrupar(c.egresos, x => x.medio, () => 1);
    const sinMedio = sum(c.egresos.filter(x => x.medio === 'Sin medio registrado'), x => x.nom);
    const html = hoja([
      { titulo: 'Total pagado', valor: F.corto(total), completo: F.pesos(total), comp: textoComp(cP, false), destacado: true },
      { titulo: 'Pagos registrados', valor: F.entero(cant) },
      { titulo: 'Pago promedio', valor: cant ? F.corto(total / cant) : 's/d', completo: cant ? F.pesos(total / cant) : '' },
      { titulo: 'Sin medio registrado', valor: F.corto(sinMedio), completo: F.pesos(sinMedio), detalle: 'Pagos donde falta cargar el medio' }
    ]) +
      panel('Pagos por mes y medio', lienzo('g-pm', 320), 'Por fecha de pago, en pesos nominales. Cada egreso de la planilla 1.1 es un pago.') +
      panel('Pagos por medio', tablaHTML([{ k: 'm', t: 'Medio de pago' }, { k: 'n', t: 'Pagos', num: true }, { k: 'v', t: 'Monto', num: true }, { k: 'p', t: '%', num: true }],
        med.map(([k, v]) => ({ m: esc(k), n: F.entero(cantMed.get(k)), v: F.pesos(v), p: F.pct(total ? v / total : NaN) })),
        { total: { m: 'Total', n: F.entero(cant), v: F.pesos(total), p: F.pct(1) } }));
    return { html, graficos: [{ id: 'g-pm', cfg: barras(c.labels, apiladoPorMes(c.egresos, c.sel, x => x.medio, x => x.nom, 8), true) }] };
  }

  // ---- Cuentas por cobrar ----
  function cxcVista(modelo) {
    const deudas = modelo.cxc.filter(x => x.saldo > 0.5);
    const total = sum(deudas, x => x.saldo);
    const t = global.CONFIG.TRAMOS_DEUDA || [30, 60, 90];
    const tramos = [['Hasta ' + t[0] + ' días', 0, t[0]], [(t[0] + 1) + ' a ' + t[1] + ' días', t[0] + 1, t[1]],
      [(t[1] + 1) + ' a ' + t[2] + ' días', t[1] + 1, t[2]], ['Más de ' + t[2] + ' días', t[2] + 1, Infinity]];
    const porTramo = tramos.map(([n, a, b]) => [n, sum(deudas.filter(x => x.dias !== null && x.dias >= a && x.dias <= b), x => x.saldo)]);
    const viejo = porTramo[3][1];
    const porCli = new Map();
    deudas.forEach(x => {
      const k = x.cliente; const o = porCli.get(k) || { n: 0, s: 0, d: 0 };
      o.n++; o.s += x.saldo; o.d = Math.max(o.d, x.dias || 0); porCli.set(k, o);
    });
    const filas = [...porCli.entries()].sort((a, b) => b[1].s - a[1].s)
      .map(([k, o]) => ({ c: esc(k), n: F.entero(o.n), s: F.pesos(o.s), p: F.pct(total ? o.s / total : NaN), d: F.entero(o.d), _cls: o.d > t[2] ? 'alerta' : '' }));
    const html = '<p class="aviso-seccion">Toda la historia, sin importar el período elegido. Montos nominales.</p>' + hoja([
      { titulo: 'Saldo a cobrar', valor: F.corto(total), completo: F.pesos(total), destacado: true },
      { titulo: 'Ventas con saldo', valor: F.entero(deudas.length) },
      { titulo: 'Clientes con deuda', valor: F.entero(porCli.size) },
      { titulo: 'Con más de ' + t[2] + ' días', valor: F.corto(viejo), completo: F.pesos(viejo), detalle: F.pct(total ? viejo / total : NaN) + ' del saldo' }
    ]) +
      '<div class="dos-columnas dos-columnas-ancha">' +
      panel('Deuda por cliente', tablaHTML([{ k: 'c', t: 'Cliente' }, { k: 'n', t: 'Ventas', num: true }, { k: 's', t: 'Saldo', num: true }, { k: 'p', t: '%', num: true }, { k: 'd', t: 'Días de la más vieja', num: true }],
        filas, { alto: true, total: { c: 'Total', n: F.entero(deudas.length), s: F.pesos(total), p: F.pct(1) } }),
        'Desde la hoja CxC de la planilla 2.3. En magenta, clientes con alguna venta impaga de más de ' + t[2] + ' días.') +
      panel('Antigüedad del saldo', lienzo('g-ant', 260), 'Días contados desde la fecha de venta hasta hoy.') +
      '</div>';
    return { html, graficos: [{ id: 'g-ant', cfg: barrasH(porTramo, COL.magenta) }] };
  }

  const SECCIONES = [
    { id: 'economico', nombre: 'Análisis económico', unidad: true, periodo: true,
      desc: 'Lo que se vendió contra lo que se gastó cada mes, según la fecha de la venta y del egreso.', fn: economico },
    { id: 'financiero', nombre: 'Análisis financiero', unidad: false, periodo: true,
      desc: 'La plata que efectivamente entró y salió: cobros contra pagos, por fecha y por medio.', fn: financiero },
    { id: 'ventas', nombre: 'Ventas', unidad: true, periodo: true,
      desc: 'Qué se vendió, a quién y cómo viene contra el año anterior.', fn: ventasVista },
    { id: 'cobros', nombre: 'Cobros', unidad: false, periodo: true,
      desc: 'Lo cobrado por fecha de cobro y por medio.', fn: cobrosVista },
    { id: 'egresos', nombre: 'Egresos', unidad: true, periodo: true,
      desc: 'En qué se gasta, separado en costos fijos y variables.', fn: egresosVista },
    { id: 'pagos', nombre: 'Pagos', unidad: false, periodo: true,
      desc: 'Lo pagado por fecha y por medio de pago.', fn: pagosVista },
    { id: 'cxc', nombre: 'Cuentas por cobrar', unidad: false, periodo: false,
      desc: 'Quién debe, cuánto y desde hace cuánto.', fn: cxcVista }
  ];

  global.Vistas = { SECCIONES, F, COL };
})(typeof window !== 'undefined' ? window : globalThis);
