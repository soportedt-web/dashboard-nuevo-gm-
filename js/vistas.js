/*
 * VISTAS: cálculos de cada sección y su HTML + gráficos.
 * Cada vista devuelve { html, graficos: [{ id, cfg }], alMontar?: fn(raiz) }.
 * Los controles internos (botones de escala, filtros, día de caja) llevan
 * data-control / data-filtro y los maneja app.js.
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
    // variación contra el año anterior, para columnas de tablas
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
  const lunes = d => { const x = sinHora(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  function semanaISO(d) {
    const x = sinHora(d); x.setDate(x.getDate() + 3 - ((x.getDay() + 6) % 7));
    const e = new Date(x.getFullYear(), 0, 4);
    return 1 + Math.round(((x - e) / DIA - 3 + ((e.getDay() + 6) % 7)) / 7);
  }
  const mesMenos = (m, k) => { const d = new Date(+m.slice(0, 4), +m.slice(5) - 1 - k, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };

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

  // Meses comparables: los elegidos que tienen datos este año y el anterior
  function baseComp(sel, conDatos) {
    const comp = sel.filter(m => conDatos.has(m) && conDatos.has(mesAnt(m)));
    if (!comp.length) return null;
    return { sA: new Set(comp), sP: new Set(comp.map(mesAnt)), n: comp.length, desde: comp[0], hasta: comp[comp.length - 1] };
  }
  function comparar(arr, vf, sel, conDatos) {
    const b = baseComp(sel, conDatos); if (!b) return null;
    return Object.assign(b, { act: sum(arr.filter(x => b.sA.has(x.mes)), vf), ant: sum(arr.filter(x => b.sP.has(x.mes)), vf) });
  }
  function compararCuenta(arr, kf, sel, conDatos) { // cantidad de valores distintos
    const b = baseComp(sel, conDatos); if (!b) return null;
    const n = s => new Set(arr.filter(x => s.has(x.mes)).map(kf)).size;
    return Object.assign(b, { act: n(b.sA), ant: n(b.sP) });
  }
  // Para columnas %Δ: montos por clave en los meses comparables y en los del año anterior
  function deltas(arr, kf, vf, b) {
    if (!b) return null;
    return { a: agrupar(arr.filter(x => b.sA.has(x.mes)), kf, vf), p: agrupar(arr.filter(x => b.sP.has(x.mes)), kf, vf) };
  }
  const celDelta = (d, k) => d ? F.delta(d.a.get(k) || 0, d.p.has(k) ? d.p.get(k) : 0) : '';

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
  const hoja = kpis => { kpis = kpis.filter(Boolean); return '<div class="corte"><div class="hoja" style="--n:' + kpis.length + '">' + kpis.map(kpi).join('') + '</div></div>'; };
  const miniKpis = kpis => '<div class="mini-kpis" style="--n:' + kpis.length + '">' + kpis.map(kpi).join('') + '</div>';
  function panel(titulo, cuerpo, nota, clase, acciones) {
    const cab = acciones ? '<div class="panel-cabecera"><h2>' + titulo + '</h2>' + acciones + '</div>' : '<h2>' + titulo + '</h2>';
    return '<section class="panel ' + (clase || '') + '">' + cab + cuerpo +
      (nota ? '<p class="nota">' + nota + '</p>' : '') + '</section>';
  }
  const lienzo = (id, alto) => '<div class="grafico" style="height:' + (alto || 300) + 'px"><canvas id="' + id + '"></canvas></div>';
  function tablaHTML(cols, filas, opciones) {
    opciones = opciones || {};
    cols = cols.filter(Boolean);
    const th = cols.map(c => '<th' + (c.num ? ' class="num"' : '') + '>' + c.t + '</th>').join('');
    const tr = filas.map(f => '<tr' + (f._cls ? ' class="' + f._cls + '"' : '') + '>' +
      cols.map(c => '<td' + (c.num ? ' class="num"' : '') + '>' + (f[c.k] === undefined ? '' : f[c.k]) + '</td>').join('') + '</tr>').join('');
    const pie = opciones.total ? '<tfoot><tr>' + cols.map(c => '<td' + (c.num ? ' class="num"' : '') + '>' +
      (opciones.total[c.k] === undefined ? '' : opciones.total[c.k]) + '</td>').join('') + '</tr></tfoot>' : '';
    return '<div class="tabla-envoltorio' + (opciones.alto ? ' tabla-alta' : '') + '"><table><thead><tr>' + th +
      '</tr></thead><tbody>' + (tr || '<tr><td colspan="' + cols.length + '" class="vacio">' + (opciones.vacio || 'No hay datos en este período.') + '</td></tr>') +
      '</tbody>' + pie + '</table></div>';
  }
  // Botonera para cambiar la escala de un gráfico (la maneja app.js)
  function botonera(control, actual, opciones) {
    return '<div class="unidad botonera" role="group">' + opciones.map(([v, t]) =>
      '<button class="segmento" data-control="' + control + '" data-valor="' + v + '" aria-pressed="' + (v === actual) + '">' + t + '</button>').join('') + '</div>';
  }
  const ESCALAS = [['mes', 'Mes'], ['semana', 'Semana'], ['dia', 'Día'], ['acum', 'Acumulado del año']];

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
  function barras(labels, datasets, apilado, extra) {
    return {
      type: 'bar', data: { labels, datasets },
      options: Object.assign({
        responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        scales: ejes(apilado),
        plugins: { legend: { position: 'bottom', align: 'start', labels: { sort: (a, b) => a.datasetIndex - b.datasetIndex } },
          tooltip: { callbacks: { label: valorTooltip } } }
      }, extra || {})
    };
  }
  function barrasH(pares, color, fmt) {
    return {
      type: 'bar',
      data: { labels: pares.map(p => p[0]), datasets: [{ label: 'Monto', data: pares.map(p => p[1]), backgroundColor: color || COL.cian, borderRadius: 2, _fmt: fmt }] },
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

  // Barras apiladas por una clave (medio, tipo...) en cualquier escala de tiempo
  function apiladoPor(arr, claves, deX, kf, vf, maxSeries) {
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
    return nombres.map((k, i) => ds(k, claves.map(b => porB.get(b).get(k) || 0), SERIE[i % SERIE.length]));
  }

  // Escalas de tiempo dentro del período elegido
  function tramos(c, gran) {
    if (gran === 'mes') return { claves: c.sel, labels: c.labels, deX: x => x.mes };
    const ini = c.inicio, fin = c.fin, claves = [], labels = [];
    if (gran === 'semana') {
      const variosAnios = ini.getFullYear() !== fin.getFullYear();
      for (let d = lunes(ini); d <= fin; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) {
        claves.push(claveDia(d));
        labels.push('Sem ' + semanaISO(d) + (variosAnios ? " '" + String(d.getFullYear()).slice(2) : ''));
      }
      return { claves, labels, deX: x => claveDia(lunes(x.f)) };
    }
    for (let d = new Date(ini); d <= fin; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      claves.push(claveDia(d)); labels.push(d.getDate() + '/' + (d.getMonth() + 1));
    }
    return { claves, labels, deX: x => claveDia(x.f) };
  }

  // Gráfico de evolución con escala elegible. Mensual compara con el año anterior.
  function evolucion(o) {
    const { c, gran, arrSel, arrAll, vf, conDatos, nombre } = o;
    if (gran === 'acum') {
      const mA = agrupar(arrAll, x => x.mes, vf);
      let acu = 0, acuP = 0, cortado = false;
      const act = [], ant = [];
      c.sel.forEach((m, i) => {
        if (i === 0 || m.endsWith('-01')) { acu = 0; acuP = 0; cortado = false; }
        acu += mA.get(m) || 0; act.push(acu);
        if (!conDatos.has(mesAnt(m))) cortado = true;
        acuP += mA.get(mesAnt(m)) || 0; ant.push(cortado ? null : acuP);
      });
      return barras(c.labels, [ds(nombre + ' acumuladas', act, o.color || COL.cian),
        linea('Año anterior acumulado', ant, COL.gris, { borderDash: [5, 4], pointRadius: 0 })], false,
      { plugins: { legend: { position: 'bottom', align: 'start' }, tooltip: { callbacks: { label: valorTooltip } } } });
    }
    const t = tramos(c, gran);
    let datasets;
    if (o.apilarPor) datasets = apiladoPor(arrSel, t.claves, t.deX, o.apilarPor, vf, o.maxSeries || 8);
    else { const m = agrupar(arrSel, t.deX, vf); datasets = [ds(nombre, t.claves.map(k => m.get(k) || 0), o.color || COL.cian)]; }
    if (gran === 'mes') {
      const antM = agrupar(arrAll, x => x.mes, vf);
      const serieAnt = c.sel.map(m => conDatos.has(mesAnt(m)) ? (antM.get(mesAnt(m)) || 0) : null);
      if (serieAnt.some(x => x !== null)) datasets.push(linea('Año anterior' + (o.apilarPor ? ' (total)' : ''), serieAnt, COL.gris, { borderDash: [5, 4], pointRadius: 0, spanGaps: false, stack: 'ant' }));
    }
    return barras(t.labels, datasets, !!o.apilarPor);
  }
  const notaEscala = (gran, extra) => (gran === 'mes' ? 'La línea punteada es el mismo mes del año anterior, cuando hay datos. ' :
    gran === 'acum' ? 'Suma desde enero (o desde el primer mes elegido). ' : '') + (extra || '');

  // =====================================================================
  // SECCIONES
  // =====================================================================
  function contexto(modelo, st) {
    const sel = modelo.meses.slice(st.desde, st.hasta + 1);
    const set = new Set(sel);
    const v = x => st.unidad === 'cer' ? x.cer : x.nom;
    const u = sel[sel.length - 1];
    const finMes = new Date(+u.slice(0, 4), +u.slice(5), 0);
    const hoy = sinHora(modelo.hoy);
    return {
      sel, set, v, labels: sel.map(F.mes),
      inicio: new Date(+sel[0].slice(0, 4), +sel[0].slice(5) - 1, 1),
      fin: finMes < hoy ? finMes : hoy,
      ventas: modelo.ventas.filter(x => set.has(x.mes)),
      egresos: modelo.egresos.filter(x => set.has(x.mes)),
      cobros: modelo.cobros.filter(x => set.has(x.mes)),
      mV: mesesDe(modelo.ventas), mE: mesesDe(modelo.egresos), mC: mesesDe(modelo.cobros),
      unidadTxt: st.unidad === 'cer' ? 'en pesos de hoy (CER)' : 'en pesos nominales'
    };
  }
  const gran = (st, k) => (st.gran && st.gran[k]) || 'mes';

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
      compMargen = { txt: (pp > 0.05 ? '▲ ' : pp < -0.05 ? '▼ ' : '= ') + Math.abs(pp).toLocaleString('es-AR', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' puntos vs. ' + periodoAnt(cR),
        cls: Math.abs(pp) <= 0.05 ? 'neutro' : pp > 0 ? 'bien' : 'mal' };
    }

    const vM = agrupar(c.ventas, x => x.mes, c.v), eM = agrupar(c.egresos, x => x.mes, c.v);
    const serieV = c.sel.map(m => vM.get(m) || 0), serieE = c.sel.map(m => eM.get(m) || 0);
    const serieR = serieV.map((x, i) => x - serieE[i]);
    const serieMargen = serieV.map((x, i) => x ? serieR[i] / x : null);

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
      bloquePE = miniKpis([
        { titulo: 'Costos fijos por mes', valor: F.corto(fijoMes), completo: F.pesos(fijoMes) },
        { titulo: 'Variables sobre ventas', valor: F.pct(ratioVar) },
        { titulo: 'Punto de equilibrio mensual', valor: isFinite(pe) ? F.corto(pe) : 'No se alcanza', completo: isFinite(pe) ? F.pesos(pe) : '', destacado: true },
        { titulo: 'Ventas promedio por mes', valor: F.corto(ventaMes), completo: F.pesos(ventaMes) },
        { titulo: 'Margen de seguridad', valor: F.pct(margenSeg), detalle: 'Cuánto pueden caer las ventas antes de perder plata' }
      ]) + lienzo('g-fv', 300);
    }
    const notaPE = n ? 'Promedio de ' + n + (n === 1 ? ' mes' : ' meses') + ' (' + F.mes(mesesPE[0]) + ' a ' + F.mes(mesesPE[n - 1]) +
      '). Equilibrio = costos fijos por mes ÷ (1 − variables ÷ ventas).' +
      (sinClas ? ' Hay ' + F.pesos(sinClas) + ' sin clasificar que no entran en el cálculo.' : '') : '';

    const html = hoja([
      { titulo: 'Ventas', valor: F.corto(ventas), completo: F.pesos(ventas), comp: textoComp(cV, true) },
      { titulo: 'Egresos', valor: F.corto(egresos), completo: F.pesos(egresos), comp: textoComp(cE, false) },
      { titulo: 'Resultado', valor: F.corto(res), completo: F.pesos(res), comp: textoComp(cR, true), destacado: true },
      { titulo: 'Rentabilidad', valor: F.pct(ventas ? res / ventas : NaN), comp: compMargen, detalle: 'Resultado ÷ ventas' }
    ]) +
      panel('Ventas, egresos, resultado y rentabilidad por mes', lienzo('g-ve', 340),
        'Ventas por fecha de venta y egresos por fecha de egreso, ' + c.unidadTxt + '. La rentabilidad (resultado ÷ ventas) se lee en el eje de la derecha. El detalle de egresos por tipo y su peso sobre las ventas está en Egresos.') +
      panel('Costos fijos, variables y punto de equilibrio', bloquePE, notaPE);

    const cfgVE = barras(c.labels, [
      ds('Ventas', serieV, COL.cian), ds('Egresos', serieE, COL.magenta),
      linea('Resultado', serieR, COL.tinta),
      linea('Rentabilidad', serieMargen, COL.amarilloOscuro, { yAxisID: 'y1', borderDash: [6, 3], _fmt: 'pct' })
    ]);
    cfgVE.options.scales.y1 = { position: 'right', grid: { display: false }, border: { display: false },
      ticks: { callback: v => Math.round(v * 100) + ' %' } };
    const graficos = [{ id: 'g-ve', cfg: cfgVE }];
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
      'Sirve para ver qué cuentas o cajas se vacían: un neto negativo indica que por ese medio se pagó más de lo que se cobró. El detalle de cada lado está en Cobros y en Egresos.');
    return { html, graficos: [{ id: 'g-cp', cfg: barras(c.labels, [
      ds('Cobros', sC, COL.cian), ds('Pagos', sP, COL.magenta), linea('Acumulado', sA, COL.tinta)
    ]) }] };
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
  // Puntaje 1 a 5 por posición relativa (quintiles con empates)
  function puntaje(valores, v, mayorEsMejor) {
    const n = valores.length; if (n < 2) return 3;
    let menos = 0, igual = 0;
    valores.forEach(x => { if (x === v) igual++; else if (mayorEsMejor ? x < v : x > v) menos++; });
    return Math.min(5, Math.max(1, 1 + Math.floor(5 * (menos + (igual - 1) / 2) / n)));
  }

  function ventasVista(modelo, st) {
    const c = contexto(modelo, st);
    const fl = st.filtros || {};
    const pasa = x => (!fl.tipo || x.tipoCliente === fl.tipo) && (!fl.cat || x.categoria === fl.cat) && (!fl.sub || x.subcategoria === fl.sub);
    const filtrando = !!(fl.tipo || fl.cat || fl.sub);
    const todas = modelo.ventas.filter(pasa);
    const vs = c.ventas.filter(pasa);
    const esDet = x => x.concepto !== 'Histórico sin detalle';
    const detTodas = todas.filter(esDet), det = vs.filter(esDet);
    const mDet = mesesDe(modelo.ventas.filter(esDet));
    const desc = st.unidad === 'cer' ? (x => x.descCer) : (x => x.descNom);

    // --- filtros ---
    const opc = (arr, kf) => [...new Set(arr.map(kf))].sort((a, b) => a.localeCompare(b, 'es'));
    const base = c.ventas.filter(esDet);
    const sel = (k, t, ops) => (fl[k] && !ops.includes(fl[k]) && ops.push(fl[k]), '<label class="filtro"><span>' + t + '</span><select data-filtro="' + k + '"><option value="">Todos</option>') +
      ops.map(o => '<option' + (o === fl[k] ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select></label>';
    const filtros = '<div class="filtros">' +
      sel('tipo', 'Tipo de cliente', opc(base, x => x.tipoCliente)) +
      sel('cat', 'Categoría', opc(base, x => x.categoria)) +
      sel('sub', 'Subcategoría', opc(fl.cat ? base.filter(x => x.categoria === fl.cat) : base, x => x.subcategoria)) +
      (filtrando ? '<button class="boton boton-chico" data-control="limpiarFiltros" data-valor="1">Quitar filtros</button>' : '') + '</div>';

    // --- indicadores ---
    const netas = sum(vs, c.v), descT = sum(vs, desc), brutas = netas + descT;
    const nVentas = new Set(det.map(x => x.nro)).size;
    const ticket = nVentas ? sum(det, c.v) / nVentas : NaN;
    const dias = new Set(det.map(x => claveDia(x.f))).size;
    const cliKey = x => x.cliente.toLowerCase();
    const clientes = new Set(det.filter(x => !esCF(x.cliente)).map(cliKey)).size;
    const cV = comparar(todas, c.v, c.sel, c.mV);
    const cB = modelo.hayDescuento ? comparar(todas, x => c.v(x) + desc(x), c.sel, c.mV) : null;
    const cDias = compararCuenta(detTodas, x => claveDia(x.f), c.sel, mDet);
    const cCli = compararCuenta(detTodas.filter(x => !esCF(x.cliente)), cliKey, c.sel, mDet);
    const cN = compararCuenta(detTodas, x => x.nro, c.sel, mDet);
    let cT = null;
    if (cN) {
      const bT = baseComp(c.sel, mDet);
      const tk = s => { const a = detTodas.filter(x => s.has(x.mes)); const n = new Set(a.map(x => x.nro)).size; return n ? sum(a, c.v) / n : 0; };
      cT = Object.assign(bT, { act: tk(bT.sA), ant: tk(bT.sP) });
    }
    const hayHist = det.length < vs.length;

    const kpis = hoja([
      { titulo: 'Ventas netas', valor: F.corto(netas), completo: F.pesos(netas), comp: textoComp(cV, true), destacado: true },
      modelo.hayDescuento ? { titulo: 'Ventas brutas', valor: F.corto(brutas), completo: F.pesos(brutas), comp: textoComp(cB, true), detalle: 'Antes de descuentos' } : null,
      { titulo: 'Días operativos', valor: F.entero(dias), comp: textoComp(cDias, true), detalle: dias ? F.corto(sum(det, c.v) / dias) + ' por día' : '' },
      { titulo: 'Clientes', valor: F.entero(clientes), comp: textoComp(cCli, true), detalle: 'Sin contar consumidor final' },
      { titulo: 'Ticket promedio', valor: isFinite(ticket) ? F.corto(ticket) : 's/d', completo: isFinite(ticket) ? F.pesos(ticket) : '', comp: textoComp(cT, true) },
      { titulo: 'Cantidad de ventas', valor: F.entero(nVentas), comp: textoComp(cN, true), detalle: hayHist ? 'Sin los totales mensuales históricos' : '' }
    ]);

    // --- evolución ---
    const gV = gran(st, 'ventas');
    const pEvol = panel('Facturación en el tiempo', lienzo('g-vm', 300),
      notaEscala(gV, 'Montos ' + c.unidadTxt + '.'), '', botonera('gran.ventas', gV, ESCALAS));

    // --- objetivo del año (siempre en pesos de hoy) ---
    const anio = c.sel[c.sel.length - 1].slice(0, 4);
    const crec = global.CONFIG.OBJETIVO_CRECIMIENTO !== undefined ? global.CONFIG.OBJETIVO_CRECIMIENTO : 0.2;
    const mesesAnio = Array.from({ length: 12 }, (_, i) => anio + '-' + String(i + 1).padStart(2, '0'));
    const cerM = agrupar(todas, x => x.mes, x => x.cer);
    const serieVA = mesesAnio.map(m => c.mV.has(m) && m <= modelo.mesHoy ? (cerM.get(m) || 0) : null);
    const piso = mesesAnio.map(m => c.mV.has(mesAnt(m)) ? (cerM.get(mesAnt(m)) || 0) : null);
    const obj = piso.map(p => p === null ? null : p * (1 + crec));
    const hasta = c.sel[c.sel.length - 1];
    const idxAcu = mesesAnio.map((m, i) => i).filter(i => mesesAnio[i] <= hasta && serieVA[i] !== null && piso[i] !== null);
    const vAcu = sum(idxAcu, i => serieVA[i]), pAcu = sum(idxAcu, i => piso[i]), oAcu = pAcu * (1 + crec);
    const parcial = idxAcu.length && mesesAnio[idxAcu[idxAcu.length - 1]] === modelo.mesHoy;
    const pObj = panel('Objetivo ' + anio, idxAcu.length ? miniKpis([
      { titulo: 'Ventas ' + anio + ' (a ' + F.mes(mesesAnio[idxAcu[idxAcu.length - 1]]) + ')', valor: F.corto(vAcu), completo: F.pesos(vAcu) },
      { titulo: 'Piso', valor: F.corto(pAcu), completo: F.pesos(pAcu), detalle: 'Mismos meses de ' + (anio - 1) + ', a pesos de hoy' },
      { titulo: 'Objetivo', valor: F.corto(oAcu), completo: F.pesos(oAcu), detalle: 'Piso + ' + F.pct(crec, 0) },
      { titulo: 'Cumplimiento del piso', valor: F.pct(pAcu ? vAcu / pAcu : NaN, 0), destacado: vAcu >= pAcu },
      { titulo: 'Cumplimiento del objetivo', valor: F.pct(oAcu ? vAcu / oAcu : NaN, 0), destacado: vAcu >= oAcu }
    ]) + lienzo('g-obj', 280) : '<p class="vacio">No hay ventas de ' + (anio - 1) + ' para armar el piso de ' + anio + '.</p>',
    'Siempre en pesos de hoy (CER). Piso = ventas del mismo mes del año anterior actualizadas por inflación; objetivo = piso + ' + F.pct(crec, 0) +
      '. El acumulado llega hasta el último mes elegido' + (parcial ? ' e incluye el mes en curso, que todavía no terminó' : '') + '.' +
      (filtrando ? ' Respeta los filtros elegidos.' : ''));

    // --- categoría / subcategoría y tipo de cliente ---
    const bDet = baseComp(c.sel, mDet);
    const totDet = sum(det, c.v);
    const dCat = deltas(detTodas, x => x.categoria, c.v, bDet), dSub = deltas(detTodas, x => x.categoria + '|' + x.subcategoria, c.v, bDet);
    const filasCat = [];
    ordenar(agrupar(det, x => x.categoria, c.v)).forEach(([k, m]) => {
      filasCat.push({ c: esc(k), m: F.pesos(m), d: celDelta(dCat, k), p: F.pct(totDet ? m / totDet : NaN), _cls: 'grupo' });
      ordenar(agrupar(det.filter(x => x.categoria === k), x => x.subcategoria, c.v)).forEach(([s, ms]) =>
        filasCat.push({ c: '<span class="sangria">' + esc(s) + '</span>', m: F.pesos(ms), d: celDelta(dSub, k + '|' + s), p: F.pct(totDet ? ms / totDet : NaN) }));
    });
    const colD = bDet ? { k: 'd', t: '%Δ año ant.', num: true } : null;
    const dTipo = deltas(detTodas, x => x.tipoCliente, c.v, bDet);
    const tipos = ordenar(agrupar(det, x => x.tipoCliente, c.v));
    const pCat = '<div class="dos-columnas dos-columnas-ancha">' +
      panel('Categorías y subcategorías', tablaHTML([{ k: 'c', t: 'Categoría / subcategoría' }, { k: 'm', t: 'Ventas', num: true }, colD, { k: 'p', t: '%', num: true }],
        filasCat, { alto: true, total: { c: 'Total', m: F.pesos(totDet), d: bDet ? F.delta(sum(detTodas.filter(x => bDet.sA.has(x.mes)), c.v), sum(detTodas.filter(x => bDet.sP.has(x.mes)), c.v)) : '', p: F.pct(1) } }),
      'Según Padrones de la planilla 2.3. Sin las ventas históricas cargadas como total mensual.') +
      panel('Tipo de cliente', lienzo('g-tipo', 200) + tablaHTML([{ k: 't', t: 'Tipo' }, { k: 'm', t: 'Ventas', num: true }, colD, { k: 'p', t: '%', num: true }],
        tipos.map(([t, m]) => ({ t: esc(t), m: F.pesos(m), d: celDelta(dTipo, t), p: F.pct(totDet ? m / totDet : NaN) }))),
      'Según la columna "Tipo de cliente" de Padrones.') + '</div>';

    // --- productos con Pareto ---
    const dProd = deltas(detTodas, x => x.concepto, c.v, bDet);
    const cantM = agrupar(det, x => x.concepto, x => x.cantidad);
    const catDe = new Map(det.map(x => [x.concepto, x.categoria]));
    const prods = ordenar(agrupar(det, x => x.concepto, c.v));
    let acu = 0, n80 = 0;
    const filasProd = prods.map(([k, m]) => {
      const antes = acu; acu += m; if (totDet && antes / totDet < 0.8) n80++;
      return { c: esc(k), cat: esc(catDe.get(k) || ''), q: F.entero(cantM.get(k) || 0), m: F.pesos(m), d: celDelta(dProd, k),
        p: F.pct(totDet ? m / totDet : NaN), a: F.pct(totDet ? acu / totDet : NaN), _cls: totDet && antes / totDet < 0.8 ? 'pareto' : '' };
    });
    const pProd = panel('Productos: qué se vende y de cuáles dependemos', tablaHTML(
      [{ k: 'c', t: 'Producto' }, { k: 'cat', t: 'Categoría' }, { k: 'q', t: 'Cantidad', num: true }, { k: 'm', t: 'Ventas', num: true }, colD, { k: 'p', t: '%', num: true }, { k: 'a', t: '% acum.', num: true }],
      filasProd, { alto: true }),
    prods.length ? 'Resaltados: los ' + n80 + ' productos (de ' + prods.length + ') que juntos hacen el 80 % de la facturación.' : '');

    // --- clientes: recurrencia y RFM ---
    const pRFM = bloqueClientes(modelo, c, det, detTodas, bDet, totDet, pasa, esDet);

    // --- descuentos ---
    let pDesc = '';
    if (modelo.hayDescuento) {
      const conD = det.filter(x => desc(x) > 0);
      const porVenta = agrupar(conD, x => x.nro, desc);
      const nD = porVenta.size, maxD = nD ? Math.max(...porVenta.values()) : 0;
      const cD = comparar(todas, desc, c.sel, c.mV);
      const fil = (kf, extra) => {
        const ks = new Set(conD.map(kf));
        return [...ks].map(k => { const a = det.filter(x => kf(x) === k); const d = sum(a, desc), nt = sum(a, c.v); return [k, d, nt + d, a[0]]; })
          .sort((a, b) => b[1] - a[1]).map(([k, d, br, x]) => Object.assign({ c: esc(k), b: F.pesos(br), d: F.pesos(d), p: F.pct(br ? d / br : NaN) }, extra ? extra(x) : {}));
      };
      const resumen = [];
      [['Tipo de cliente', x => x.tipoCliente], ['Categoría', x => x.categoria]].forEach(([t, kf]) => {
        resumen.push({ c: t, _cls: 'grupo' });
        fil(kf).forEach(f => { f.c = '<span class="sangria">' + f.c + '</span>'; resumen.push(f); });
      });
      const colsD = [{ k: 'd', t: 'Descuento', num: true }, { k: 'p', t: '% desc.', num: true }];
      pDesc = panel('Descuentos', miniKpis([
        { titulo: 'Descuento otorgado', valor: F.corto(descT), completo: F.pesos(descT), comp: textoComp(cD, false), destacado: true },
        { titulo: 'Ventas con descuento', valor: F.entero(nD), detalle: F.pct(nVentas ? nD / nVentas : NaN) + ' de las ventas' },
        { titulo: 'Descuento máximo', valor: F.corto(maxD), completo: F.pesos(maxD), detalle: 'En una sola venta' },
        { titulo: 'Descuento promedio', valor: nD ? F.corto(descT / nD) : 's/d', detalle: 'Por venta con descuento' },
        { titulo: 'Sobre ventas brutas', valor: F.pct(brutas ? descT / brutas : NaN) }
      ]) + '<div class="tres-columnas">' +
        '<div><h3>Por cliente</h3>' + tablaHTML([{ k: 'c', t: 'Cliente' }].concat(colsD), fil(x => x.cliente), { alto: true, vacio: 'Sin descuentos en el período.' }) + '</div>' +
        '<div><h3>Por producto</h3>' + tablaHTML([{ k: 'c', t: 'Producto' }].concat(colsD), fil(x => x.concepto), { alto: true, vacio: 'Sin descuentos en el período.' }) + '</div>' +
        '<div><h3>Por tipo de cliente y categoría</h3>' + tablaHTML([{ k: 'c', t: '' }].concat(colsD), resumen.length > 2 ? resumen : [], { alto: true, vacio: 'Sin descuentos en el período.' }) + '</div>' +
        '</div>', '% desc. = descuento ÷ venta bruta (venta neta + descuento) de ese cliente, producto o grupo, en el período.');
    }

    const html = filtros + kpis + pEvol + pObj + pCat + pProd + pRFM.html + pDesc;
    const graficos = [{ id: 'g-vm', cfg: evolucion({ c, gran: gV, arrSel: vs, arrAll: todas, vf: c.v, conDatos: c.mV, nombre: 'Ventas' }) }];
    if (idxAcu.length) graficos.push({ id: 'g-obj', cfg: barras(mesesAnio.map(F.mes), [
      ds('Ventas', serieVA, COL.cian), linea('Piso', piso, COL.gris, { borderDash: [5, 4], pointRadius: 0 }),
      linea('Objetivo', obj, COL.magenta, { pointRadius: 0 })]) });
    graficos.push({ id: 'g-tipo', cfg: barrasH(tipos, COL.cian) });
    return { html, graficos: graficos.concat(pRFM.graficos) };
  }

  function bloqueClientes(modelo, c, det, detTodas, bDet, totDet, pasa, esDet) {
    const cliKey = x => x.cliente.toLowerCase();
    // primera compra de cada cliente en toda la historia con detalle (sin filtros)
    const primera = new Map();
    modelo.ventas.forEach(x => { if (!esDet(x) || esCF(x.cliente)) return; const k = cliKey(x); if (!primera.has(k) || x.f < primera.get(k)) primera.set(k, x.f); });
    const mesPrimeraConDetalle = [...mesesDe(modelo.ventas.filter(esDet))].sort()[0];

    const ident = det.filter(x => !esCF(x.cliente));
    const porCli = new Map();
    ident.forEach(x => {
      const k = cliKey(x);
      const o = porCli.get(k) || { nombre: x.cliente, tipo: x.tipoCliente, monto: 0, compras: new Set(), ultima: x.f };
      o.monto += c.v(x); o.compras.add(x.nro); if (x.f > o.ultima) o.ultima = x.f; porCli.set(k, o);
    });
    const lista = [...porCli.entries()].map(([k, o]) => ({ k, nombre: o.nombre, tipo: o.tipo, monto: o.monto, f: o.compras.size,
      r: Math.max(0, Math.floor((c.fin - sinHora(o.ultima)) / DIA)), nuevo: primera.get(k) >= c.inicio }));
    const R = lista.map(x => x.r), Fq = lista.map(x => x.f), M = lista.map(x => x.monto);
    lista.forEach(x => {
      x.sr = puntaje(R, x.r, false); x.sf = puntaje(Fq, x.f, true); x.sm = puntaje(M, x.monto, true);
      x.seg = SEGMENTOS.find(s => s.cond(x.sr, x.sf)).n;
    });
    lista.sort((a, b) => b.monto - a.monto);

    const nCli = lista.length;
    const nuevos = lista.filter(x => x.nuevo).length;
    const repiten = lista.filter(x => x.f >= 2).length;
    const montoVuelven = sum(lista.filter(x => !x.nuevo), x => x.monto), montoIdent = sum(lista, x => x.monto);
    // retención: clientes del período anterior de igual largo que volvieron a comprar
    const largo = c.sel.length;
    const previos = new Set(Array.from({ length: largo }, (_, i) => mesMenos(c.sel[0], i + 1)));
    const cliPrev = new Set(detTodas.filter(x => previos.has(x.mes) && !esCF(x.cliente)).map(cliKey));
    const volvieron = [...cliPrev].filter(k => porCli.has(k)).length;
    const hayPrev = [...previos].some(m => m >= mesPrimeraConDetalle);

    // por mes: nuevos vs. que vuelven
    const nuevosM = [], vuelvenM = [];
    c.sel.forEach(m => {
      const ks = new Set(det.filter(x => x.mes === m && !esCF(x.cliente)).map(cliKey));
      let n = 0; ks.forEach(k => { const p = primera.get(k); if (p && claveDiaMes(p) === m) n++; });
      nuevosM.push(n); vuelvenM.push(ks.size - n);
    });

    // segmentos
    const dCli = deltas(detTodas.filter(x => !esCF(x.cliente)), cliKey, c.v, bDet);
    const filasSeg = SEGMENTOS.map(s => {
      const a = lista.filter(x => x.seg === s.n); if (!a.length) return null;
      const m = sum(a, x => x.monto);
      return { s: '<span class="seg seg-' + slug(s.n) + '">' + s.n + '</span>', n: F.entero(a.length), pn: F.pct(nCli ? a.length / nCli : NaN, 0),
        m: F.pesos(m), pm: F.pct(montoIdent ? m / montoIdent : NaN, 0), r: F.entero(sum(a, x => x.r) / a.length), f: (sum(a, x => x.f) / a.length).toLocaleString('es-AR', { maximumFractionDigits: 1 }), a: s.accion };
    }).filter(Boolean);
    const colD = bDet ? { k: 'd', t: '%Δ año ant.', num: true } : null;
    const filasCli = lista.map(x => ({ c: esc(x.nombre), t: esc(x.tipo), s: '<span class="seg seg-' + slug(x.seg) + '">' + x.seg + '</span>',
      m: F.pesos(x.monto), d: celDelta(dCli, x.k), p: F.pct(totDet ? x.monto / totDet : NaN), f: F.entero(x.f), tk: F.pesos(x.monto / x.f),
      r: F.entero(x.r), rfm: x.sr + '-' + x.sf + '-' + x.sm, _cls: x.seg === 'En riesgo' ? 'alerta' : '' }));
    const cf = det.filter(x => esCF(x.cliente)), cfMonto = sum(cf, c.v);

    const html = panel('Clientes: recurrencia y segmentos (RFM)', miniKpis([
      { titulo: 'Clientes identificados', valor: F.entero(nCli), detalle: 'Compraron en el período' },
      { titulo: 'Clientes nuevos', valor: F.entero(nuevos), detalle: F.pct(nCli ? nuevos / nCli : NaN, 0) + ' de los clientes' },
      { titulo: 'Compraron más de una vez', valor: F.pct(nCli ? repiten / nCli : NaN, 0), detalle: F.entero(repiten) + ' clientes', destacado: true },
      { titulo: 'Ventas de clientes que vuelven', valor: F.pct(montoIdent ? montoVuelven / montoIdent : NaN, 0), detalle: 'Ya habían comprado antes del período' },
      { titulo: 'Retención', valor: hayPrev && cliPrev.size ? F.pct(volvieron / cliPrev.size, 0) : 's/d',
        detalle: hayPrev && cliPrev.size ? volvieron + ' de ' + cliPrev.size + ' clientes de los ' + largo + (largo === 1 ? ' mes' : ' meses') + ' anteriores volvieron' : 'Sin período anterior con detalle' }
    ]) +
      '<h3>Segmentos</h3>' + tablaHTML([{ k: 's', t: 'Segmento' }, { k: 'a', t: 'Qué hacer' }, { k: 'n', t: 'Clientes', num: true }, { k: 'pn', t: '%', num: true },
        { k: 'm', t: 'Ventas', num: true }, { k: 'pm', t: '%', num: true }, { k: 'r', t: 'Días sin comprar (prom.)', num: true }, { k: 'f', t: 'Compras (prom.)', num: true }],
      filasSeg, { vacio: 'No hay clientes identificados en el período.' }) +
      '<h3 class="separado">Clientes por mes: nuevos y que vuelven</h3>' + lienzo('g-rec', 220) +
      '<h3 class="separado">Detalle por cliente</h3>' + tablaHTML([{ k: 'c', t: 'Cliente' }, { k: 't', t: 'Tipo' }, { k: 's', t: 'Segmento' }, { k: 'm', t: 'Ventas', num: true }, colD,
        { k: 'p', t: '% ventas', num: true }, { k: 'f', t: 'Compras', num: true }, { k: 'tk', t: 'Ticket', num: true }, { k: 'r', t: 'Días sin comprar', num: true }, { k: 'rfm', t: 'R-F-M', num: true }],
      filasCli, { alto: true }),
    'RFM: R = días desde la última compra hasta el ' + F.fecha(c.fin) + ', F = cantidad de ventas en el período, M = monto. Cada uno se puntúa de 1 a 5 comparando ' +
      'con el resto de los clientes del período (5 = mejor). Funciona mejor con 6 o 12 meses elegidos. En magenta, clientes en riesgo. ' +
      'Nuevo = primera compra registrada dentro del período (el detalle por cliente empieza en ' + F.mesLargo(mesPrimeraConDetalle) + ', así que los primeros meses muestran muchos nuevos). ' +
      'Consumidor final no entra: ' + F.pesos(cfMonto) + ' (' + F.pct(totDet ? cfMonto / totDet : NaN) + ' de las ventas).');

    const cfg = barras(c.labels, [ds('Nuevos', nuevosM, COL.magenta, { _fmt: 'n' }), ds('Vuelven', vuelvenM, COL.cian, { _fmt: 'n' })], true);
    cfg.options.scales.y.ticks = { precision: 0 };
    return { html, graficos: [{ id: 'g-rec', cfg }] };
  }
  const claveDiaMes = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '-');

  // ---- Cobros ----
  function cobrosVista(modelo, st) {
    const c = contexto(modelo, st);
    const total = sum(c.cobros, x => x.monto), cant = c.cobros.length;
    const cC = comparar(modelo.cobros, x => x.monto, c.sel, c.mC);
    const cCant = comparar(modelo.cobros, () => 1, c.sel, c.mC);
    const med = ordenar(agrupar(c.cobros, x => x.medio, x => x.monto));
    const gC = gran(st, 'cobros');

    // Detalle: un día (cierre de caja) o todo el período
    const diasCon = [...new Set(c.cobros.map(x => claveDia(x.f)))].sort();
    let dia = st.diaCaja && diasCon.includes(st.diaCaja) ? st.diaCaja : (st.diaCaja === 'todo' ? 'todo' : diasCon[diasCon.length - 1] || 'todo');
    const alcance = dia === 'todo' ? c.cobros : c.cobros.filter(x => claveDia(x.f) === dia);
    const totA = sum(alcance, x => x.monto);
    const medA = ordenar(agrupar(alcance, x => x.medio, x => x.monto)), cantA = agrupar(alcance, x => x.medio, () => 1);
    let acu = 0;
    const filasMed = medA.map(([k, v]) => { acu += v; return { m: esc(k), n: F.entero(cantA.get(k)), v: F.pesos(v), p: F.pct(totA ? v / totA : NaN), a: F.pct(totA ? acu / totA : NaN) }; });
    const lista = alcance.slice().sort((a, b) => b.f - a.f || (+b.nroCobro || 0) - (+a.nroCobro || 0));
    const LIM = 500;
    const filasLista = lista.slice(0, LIM).map(x => ({ f: F.fecha(x.f), n: esc(x.nroCobro || ''), v: esc(x.nro || ''), c: esc(x.cliente), m: esc(x.medio), $: F.pesos(x.monto) }));
    const tituloDia = dia === 'todo' ? 'todo el período' : F.fecha(new Date(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8)));
    const ctrlDia = '<div class="control-dia"><label>Día <input type="date" data-control-input="diaCaja" value="' + (dia === 'todo' ? '' : dia) +
      '" min="' + (diasCon[0] || '') + '" max="' + (diasCon[diasCon.length - 1] || '') + '"></label>' +
      '<button class="segmento" data-control="diaCaja" data-valor="todo" aria-pressed="' + (dia === 'todo') + '">Todo el período</button></div>';

    const html = hoja([
      { titulo: 'Total cobrado', valor: F.corto(total), completo: F.pesos(total), comp: textoComp(cC, true), destacado: true },
      { titulo: 'Cobros registrados', valor: F.entero(cant), comp: textoComp(cCant, true) },
      { titulo: 'Cobro promedio', valor: cant ? F.corto(total / cant) : 's/d', completo: cant ? F.pesos(total / cant) : '' },
      { titulo: 'Medio más usado', valor: med.length ? esc(med[0][0]) : 's/d', detalle: med.length ? F.pct(total ? med[0][1] / total : NaN) + ' de lo cobrado' : '' }
    ]) +
      panel('Cobros en el tiempo, por medio', lienzo('g-cm', 320), notaEscala(gC, 'Por fecha de cobro, en pesos nominales.'), '', botonera('gran.cobros', gC, ESCALAS)) +
      panel('Detalle de cobros: ' + tituloDia,
        '<div class="dos-columnas dos-columnas-inversa">' +
        '<div><h3>Por medio de cobro</h3>' + tablaHTML([{ k: 'm', t: 'Medio' }, { k: 'n', t: 'Cobros', num: true }, { k: 'v', t: 'Monto', num: true }, { k: 'p', t: '%', num: true }, { k: 'a', t: '% acum.', num: true }],
          filasMed, { total: { m: 'Total', n: F.entero(alcance.length), v: F.pesos(totA), p: F.pct(totA ? 1 : NaN), a: '' }, vacio: 'No hay cobros ese día.' }) + '</div>' +
        '<div><h3>Cobro por cobro</h3>' + tablaHTML([{ k: 'f', t: 'Fecha' }, { k: 'n', t: 'Nro cobro' }, { k: 'v', t: 'Nro venta' }, { k: 'c', t: 'Cliente' }, { k: 'm', t: 'Medio' }, { k: '$', t: 'Monto', num: true }],
          filasLista, { alto: true, vacio: 'No hay cobros ese día.' }) + '</div></div>',
        'Elegí un día para el cierre de caja, o el período completo.' + (lista.length > LIM ? ' Se muestran los ' + LIM + ' cobros más recientes de ' + lista.length + '.' : '') +
        ' El cliente sale de la venta asociada al cobro.', '', ctrlDia);

    const cfg = gC === 'acum'
      ? evolucion({ c, gran: gC, arrSel: c.cobros, arrAll: modelo.cobros, vf: x => x.monto, conDatos: c.mC, nombre: 'Cobros' })
      : evolucion({ c, gran: gC, arrSel: c.cobros, arrAll: modelo.cobros, vf: x => x.monto, conDatos: c.mC, nombre: 'Cobros', apilarPor: x => x.medio, maxSeries: 8 });
    return { html, graficos: [{ id: 'g-cm', cfg }] };
  }

  // ---- Egresos y pagos ----
  function egresosVista(modelo, st) {
    const c = contexto(modelo, st);
    const total = sum(c.egresos, c.v);
    const ventas = sum(c.ventas, c.v);
    const esMerc = x => /^mercader/i.test(x.tipo.normalize('NFD').replace(/[̀-ͯ]/g, ''));
    const merc = sum(c.egresos.filter(esMerc), c.v);
    const porClas = k => sum(c.egresos.filter(x => x.clas === k), c.v);
    const b = baseComp(c.sel, c.mE);
    const cE = comparar(modelo.egresos, c.v, c.sel, c.mE);
    const cM = comparar(modelo.egresos.filter(esMerc), c.v, c.sel, c.mE);
    const cO = comparar(modelo.egresos.filter(x => !esMerc(x)), c.v, c.sel, c.mE);
    const cProv = compararCuenta(modelo.egresos, x => x.proveedor.toLowerCase(), c.sel, c.mE);
    const nProv = new Set(c.egresos.map(x => x.proveedor.toLowerCase())).size;
    const fijo = porClas('Fijo'), vari = porClas('Variable'), sinc = porClas('Sin clasificar');
    const colD = b ? { k: 'd', t: '%Δ año ant.', num: true } : null;

    // tipo y subconcepto (con su peso sobre ventas, que antes estaba en Análisis económico)
    const dT = deltas(modelo.egresos, x => x.tipo, c.v, b), dS = deltas(modelo.egresos, x => x.tipo + '|' + x.sub, c.v, b);
    const filas = [];
    ordenar(agrupar(c.egresos, x => x.tipo, c.v)).forEach(([t, m]) => {
      filas.push({ c: esc(t), cl: '', m: F.pesos(m), d: celDelta(dT, t), p: F.pct(total ? m / total : NaN), pv: F.pct(ventas ? m / ventas : NaN), _cls: 'grupo' });
      const subs = c.egresos.filter(x => x.tipo === t);
      const clasSub = new Map(subs.map(x => [x.sub, x.clas]));
      ordenar(agrupar(subs, x => x.sub, c.v)).forEach(([s, ms]) =>
        filas.push({ c: '<span class="sangria">' + esc(s) + '</span>', cl: clasSub.get(s), m: F.pesos(ms), d: celDelta(dS, t + '|' + s), p: F.pct(total ? ms / total : NaN), pv: F.pct(ventas ? ms / ventas : NaN) }));
    });

    // proveedores (todos, con Pareto)
    const dP = deltas(modelo.egresos, x => x.proveedor, c.v, b);
    let acu = 0;
    const filasProv = ordenar(agrupar(c.egresos, x => x.proveedor, c.v)).map(([k, m]) => {
      acu += m; return { c: esc(k), m: F.pesos(m), d: celDelta(dP, k), p: F.pct(total ? m / total : NaN), a: F.pct(total ? acu / total : NaN) };
    });

    // medios de pago (antes sección Pagos)
    const dMed = deltas(modelo.egresos, x => x.medio, c.v, b);
    const cantMed = agrupar(c.egresos, x => x.medio, () => 1);
    const filasMed = ordenar(agrupar(c.egresos, x => x.medio, c.v)).map(([k, v]) => ({ m: esc(k), n: F.entero(cantMed.get(k)), v: F.pesos(v), d: celDelta(dMed, k),
      p: F.pct(total ? v / total : NaN), _cls: k === 'Sin medio registrado' ? 'alerta' : '' }));

    const gE = gran(st, 'egresos');
    const html = hoja([
      { titulo: 'Egresos', valor: F.corto(total), completo: F.pesos(total), comp: textoComp(cE, false), destacado: true, detalle: F.pct(ventas ? total / ventas : NaN) + ' de las ventas' },
      { titulo: 'Mercadería', valor: F.corto(merc), completo: F.pesos(merc), comp: textoComp(cM, false) },
      { titulo: 'Otros gastos', valor: F.corto(total - merc), completo: F.pesos(total - merc), comp: textoComp(cO, false) },
      { titulo: 'Fijos / variables', valor: F.pct(total ? fijo / total : NaN, 0) + ' / ' + F.pct(total ? vari / total : NaN, 0),
        detalle: sinc ? F.corto(sinc) + ' sin clasificar' : 'Sobre el total' },
      { titulo: 'Proveedores', valor: F.entero(nProv), comp: textoComp(cProv, false), detalle: F.entero(c.egresos.length) + ' movimientos' }
    ]) +
      panel('Egresos en el tiempo, por tipo', lienzo('g-em', 320), notaEscala(gE, 'Por fecha del egreso, ' + c.unidadTxt + '. Incluye retiros de Joaco (Sueldos).'), '', botonera('gran.egresos', gE, ESCALAS)) +
      panel('Detalle por tipo y subconcepto', tablaHTML([{ k: 'c', t: 'Concepto' }, { k: 'cl', t: 'Clasificación' }, { k: 'm', t: 'Monto', num: true }, colD,
        { k: 'p', t: '% egresos', num: true }, { k: 'pv', t: '% ventas', num: true }],
      filas, { alto: true, total: { c: 'Total', m: F.pesos(total), d: cE && cE.ant ? F.delta(cE.act, cE.ant) : '', p: F.pct(1), pv: F.pct(ventas ? total / ventas : NaN) } }),
      'La clasificación fija/variable sale de Padrones de la planilla 1.1. "% ventas" es cuánto de lo vendido se lleva cada concepto.') +
      '<div class="dos-columnas">' +
      panel('Proveedores', tablaHTML([{ k: 'c', t: 'Proveedor' }, { k: 'm', t: 'Monto', num: true }, colD, { k: 'p', t: '%', num: true }, { k: 'a', t: '% acum.', num: true }],
        filasProv, { alto: true })) +
      panel('Medios de pago', tablaHTML([{ k: 'm', t: 'Medio de pago' }, { k: 'n', t: 'Pagos', num: true }, { k: 'v', t: 'Monto', num: true }, colD, { k: 'p', t: '%', num: true }],
        filasMed, { total: { m: 'Total', n: F.entero(c.egresos.length), v: F.pesos(total), d: '', p: F.pct(1) } }),
      'Cada egreso de la planilla 1.1 es un pago con su fecha y medio. En magenta, pagos donde falta cargar el medio.') +
      '</div>' + bloqueCxP(modelo);

    const cfg = gE === 'acum'
      ? evolucion({ c, gran: gE, arrSel: c.egresos, arrAll: modelo.egresos, vf: c.v, conDatos: c.mE, nombre: 'Egresos', color: COL.magenta })
      : evolucion({ c, gran: gE, arrSel: c.egresos, arrAll: modelo.egresos, vf: c.v, conDatos: c.mE, nombre: 'Egresos', apilarPor: x => x.tipo, maxSeries: 9 });
    return { html, graficos: [{ id: 'g-em', cfg }] };
  }

  function bloqueCxP(modelo) {
    if (!modelo.cxp) {
      return panel('Cuentas por pagar', '<p class="vacio">Para ver las facturas de proveedores pendientes, indicá en js/config.js el nombre de la hoja ' +
        '(dentro de HOJAS_EGRESOS agregá <code>cxp: \'Nombre de la hoja\'</code>). Se leen las columnas Proveedor, Total, Fecha de vencimiento, Subconcepto, Estado e ID Factura.</p>');
    }
    const a = modelo.cxp.slice().sort((x, y) => (x.dias === null ? 1e9 : x.dias) - (y.dias === null ? 1e9 : y.dias));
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
      '<div><h3>Facturas pendientes</h3>' + tablaHTML([{ k: 'i', t: 'Factura' }, { k: 'p', t: 'Proveedor' }, { k: 'e', t: 'Emisión' }, { k: 'v', t: 'Vencimiento' }, { k: 's', t: 'Subconcepto' }, { k: 'x', t: 'Estado' }, { k: 't', t: 'Total', num: true }],
        a.map(x => ({ i: esc(x.id), p: esc(x.proveedor), e: F.fecha(x.emision), v: F.fecha(x.vence), s: esc(x.sub), x: estadoTxt(x), t: F.pesos(x.total), _cls: x.dias !== null && x.dias < 0 ? 'alerta-fila' : '' })),
        { alto: true, total: { i: 'Total', t: F.pesos(total) }, vacio: 'No hay facturas pendientes.' }) + '</div>' +
      '<div><h3>Por proveedor</h3>' + tablaHTML([{ k: 'p', t: 'Proveedor' }, { k: 't', t: 'Pendiente', num: true }, { k: 'r', t: '%', num: true }],
        prov.map(([k, v]) => ({ p: esc(k), t: F.pesos(v), r: F.pct(total ? v / total : NaN) }))) + '</div></div>',
    'Toda la deuda pendiente, sin importar el período elegido. Montos nominales.');
  }

  // ---- Cuentas por cobrar ----
  function cxcVista(modelo) {
    const deudas = modelo.cxc.filter(x => x.saldo > 0.5);
    const total = sum(deudas, x => x.saldo);
    const fac = sum(modelo.cxc, x => x.fac), cob = sum(modelo.cxc, x => x.cob);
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
      .map(([k, o]) => { acu += o.s; return { c: esc(k), n: F.entero(o.n), s: F.pesos(o.s), p: F.pct(total ? o.s / total : NaN), a: F.pct(total ? acu / total : NaN), d: F.entero(o.d), _cls: o.d > t[2] ? 'alerta' : '' }; });
    const html = '<p class="aviso-seccion">Toda la historia, sin importar el período elegido. Montos nominales.</p>' + hoja([
      { titulo: 'Saldo a cobrar', valor: F.corto(total), completo: F.pesos(total), destacado: true, detalle: F.pct(fac ? total / fac : NaN) + ' de lo facturado' },
      { titulo: 'Total facturado', valor: F.corto(fac), completo: F.pesos(fac) },
      { titulo: 'Total cobrado', valor: F.corto(cob), completo: F.pesos(cob) },
      { titulo: 'Clientes con deuda', valor: F.entero(porCli.size), detalle: F.entero(deudas.length) + ' ventas con saldo' },
      { titulo: 'Con más de ' + t[2] + ' días', valor: F.corto(viejo), completo: F.pesos(viejo), detalle: F.pct(total ? viejo / total : NaN) + ' del saldo' }
    ]) +
      '<div class="dos-columnas dos-columnas-ancha">' +
      panel('Deuda por cliente', tablaHTML([{ k: 'c', t: 'Cliente' }, { k: 'n', t: 'Ventas', num: true }, { k: 's', t: 'Saldo', num: true }, { k: 'p', t: '%', num: true }, { k: 'a', t: '% acum.', num: true }, { k: 'd', t: 'Días de la más vieja', num: true }],
        filas, { alto: true, total: { c: 'Total', n: F.entero(deudas.length), s: F.pesos(total), p: F.pct(1) } }),
      'Desde la hoja CxC de la planilla 2.3. En magenta, clientes con alguna venta impaga de más de ' + t[2] + ' días.') +
      panel('Antigüedad del saldo', lienzo('g-ant', 220) + tablaHTML([{ k: 't', t: 'Tramo' }, { k: 's', t: 'Saldo', num: true }, { k: 'p', t: '%', num: true }],
        porTramo.map(([n, s]) => ({ t: n, s: F.pesos(s), p: F.pct(total ? s / total : NaN) }))), 'Días contados desde la fecha de venta hasta hoy.') +
      '</div>' +
      panel('Cuenta corriente y detalle de ventas',
        '<div class="buscador"><input type="search" id="buscar-cxc" placeholder="Buscá un cliente o un número de venta" autocomplete="off">' +
        '<label><input type="checkbox" id="solo-saldo" checked> Solo ventas con saldo</label></div><div id="resultado-cxc"></div>',
      'Escribí parte del nombre del cliente para ver su cuenta corriente, o el número exacto de una venta para ver qué se vendió y cómo se cobró.');
    return { html, graficos: [{ id: 'g-ant', cfg: barrasH(porTramo, COL.magenta) }], alMontar: raiz => montarBuscador(raiz, modelo) };
  }

  function montarBuscador(raiz, modelo) {
    const inp = raiz.querySelector('#buscar-cxc'), solo = raiz.querySelector('#solo-saldo'), out = raiz.querySelector('#resultado-cxc');
    if (!inp) return;
    const normal = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const pintar = () => {
      const q = normal(inp.value.trim());
      let a = modelo.cxc.filter(x => !solo.checked || x.saldo > 0.5);
      if (q) a = a.filter(x => normal(x.cliente).includes(q) || x.nro === inp.value.trim());
      a = a.slice().sort((x, y) => (y.dias || 0) - (x.dias || 0));
      const LIM = 300;
      const tot = { fac: sum(a, x => x.fac), cob: sum(a, x => x.cob), s: sum(a, x => x.saldo) };
      let h = tablaHTML([{ k: 'f', t: 'Fecha de venta' }, { k: 'n', t: 'Nro venta' }, { k: 'c', t: 'Cliente' }, { k: 'd', t: 'Días', num: true },
        { k: 'fa', t: 'Facturado', num: true }, { k: 'co', t: 'Cobrado', num: true }, { k: 's', t: 'Saldo', num: true }],
      a.slice(0, LIM).map(x => ({ f: F.fecha(x.fv), n: '<button class="enlace" data-nro="' + esc(x.nro) + '">' + esc(x.nro) + '</button>', c: esc(x.cliente), d: x.dias === null ? '' : F.entero(x.dias),
        fa: F.pesos(x.fac), co: F.pesos(x.cob), s: F.pesos(x.saldo), _cls: x.saldo > 0.5 && x.dias > (global.CONFIG.TRAMOS_DEUDA || [30, 60, 90])[2] ? 'alerta-fila' : '' })),
      { alto: true, total: { f: 'Total (' + a.length + ')', fa: F.pesos(tot.fac), co: F.pesos(tot.cob), s: F.pesos(tot.s) }, vacio: 'No hay ventas que coincidan.' });
      if (a.length > LIM) h += '<p class="nota">Se muestran ' + LIM + ' de ' + a.length + '. Escribí algo para achicar la lista.</p>';
      const nro = inp.value.trim();
      if (nro && modelo.ventas.some(x => x.nro === nro)) h += detalleVenta(modelo, nro);
      out.innerHTML = h;
    };
    let espera;
    inp.addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(pintar, 150); });
    solo.addEventListener('change', pintar);
    out.addEventListener('click', e => {
      const b = e.target.closest('[data-nro]'); if (!b) return;
      inp.value = b.dataset.nro; pintar();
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
      '<div>' + tablaHTML([{ k: 'c', t: 'Concepto' }, { k: 'q', t: 'Cantidad', num: true }, { k: 'u', t: 'Precio unitario', num: true }, { k: 'd', t: 'Descuento', num: true }, { k: 's', t: 'Subtotal', num: true }],
        items.map(x => ({ c: esc(x.concepto), q: F.entero(x.cantidad), u: x.cantidad ? F.pesos((x.nom + x.descNom) / x.cantidad) : '', d: F.pesos(x.descNom), s: F.pesos(x.nom) })),
        { total: { c: 'Total', d: F.pesos(desc), s: F.pesos(fac) } }) + '</div>' +
      '<div>' + tablaHTML([{ k: 'f', t: 'Fecha de cobro' }, { k: 'm', t: 'Medio' }, { k: 'v', t: 'Monto', num: true }],
        cob.map(x => ({ f: F.fecha(x.f), m: esc(x.medio), v: F.pesos(x.monto) })), { vacio: 'Sin cobros registrados.' }) + '</div></div></div>';
  }

  const SECCIONES = [
    { id: 'economico', nombre: 'Análisis económico', unidad: true, periodo: true,
      desc: 'Lo que se vendió contra lo que se gastó cada mes, según la fecha de la venta y del egreso.', fn: economico },
    { id: 'financiero', nombre: 'Análisis financiero', unidad: false, periodo: true,
      desc: 'La plata que efectivamente entró y salió: cobros contra pagos, por fecha y por medio.', fn: financiero },
    { id: 'ventas', nombre: 'Ventas', unidad: true, periodo: true,
      desc: 'Qué se vendió, a quién, cómo vienen los clientes y cómo va el objetivo del año.', fn: ventasVista },
    { id: 'cobros', nombre: 'Cobros', unidad: false, periodo: true,
      desc: 'Lo cobrado por fecha y por medio, con el cierre de caja de cada día.', fn: cobrosVista },
    { id: 'egresos', nombre: 'Egresos y pagos', unidad: true, periodo: true,
      desc: 'En qué se gasta, a quién se le paga, con qué medio y qué queda por pagar.', fn: egresosVista },
    { id: 'cxc', nombre: 'Cuentas por cobrar', unidad: false, periodo: false,
      desc: 'Quién debe, cuánto y desde hace cuánto. Cuenta corriente y detalle de cada venta.', fn: cxcVista }
  ];

  global.Vistas = { SECCIONES, F, COL };
})(typeof window !== 'undefined' ? window : globalThis);
