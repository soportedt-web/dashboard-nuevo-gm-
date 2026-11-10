/*
 * DATOS: lee las planillas y deja todo listo para los gráficos.
 * Las columnas se buscan POR NOMBRE de encabezado. Si alguien renombra un
 * encabezado en la planilla, el tablero avisa qué columna no encontró.
 */
(function (global) {
  'use strict';

  // ---------- utilidades ----------
  const norm = s => String(s == null ? '' : s)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v).replace(/[$\s\u00a0]/g, '');
    if (!s) return null;
    const neg = /^\(.*\)$/.test(s) || s.startsWith('-');
    s = s.replace(/[()\-]/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const n = parseFloat(s);
    return isNaN(n) ? null : (neg ? -n : n);
  }

  function fecha(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') {
      if (v < 1000) return null;
      const d = new Date(Math.round((v - 25569) * 86400000));
      return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
    if (m) {
      let y = +m[3]; if (y < 100) y += 2000;
      return new Date(y, +m[2] - 1, +m[1]);
    }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    return null;
  }

  const claveMes = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  const txt = v => (v === null || v === undefined) ? '' : String(v).trim();

  // ---------- lectura de tablas por encabezado ----------
  // campos: { nombreInterno: { alias: ['encabezado', ...], obligatorio: bool } }
  function tabla(valores, campos, nombreHoja) {
    valores = valores || [];
    const obligatorios = Object.keys(campos).filter(k => campos[k].obligatorio);
    // El encabezado puede estar en la fila 1 o 2 (Padrones usa la 2): se busca
    // la fila, entre las primeras 5, que contiene más columnas pedidas.
    let filaEnc = -1, mejor = -1, mapaFinal = null;
    for (let i = 0; i < Math.min(5, valores.length); i++) {
      const fila = (valores[i] || []).map(norm);
      const mapa = {}; let hits = 0;
      for (const k of Object.keys(campos)) {
        const idx = fila.findIndex(h => h && campos[k].alias.map(norm).includes(h));
        if (idx >= 0) { mapa[k] = idx; hits++; }
      }
      if (hits > mejor) { mejor = hits; filaEnc = i; mapaFinal = mapa; }
    }
    const faltan = obligatorios.filter(k => !mapaFinal || mapaFinal[k] === undefined);
    if (faltan.length) {
      const nombres = faltan.map(k => '"' + campos[k].alias[0] + '"').join(', ');
      throw new Error('En la hoja "' + nombreHoja + '" no encontramos ' + (faltan.length > 1 ? 'las columnas ' : 'la columna ') + nombres +
        '. Revisá que el encabezado no haya cambiado de nombre.');
    }
    const filas = [];
    for (let i = filaEnc + 1; i < valores.length; i++) {
      const r = valores[i] || [];
      if (!r.some(c => c !== '' && c !== null && c !== undefined)) continue;
      const o = { _fila: i + 1 };
      for (const k of Object.keys(mapaFinal)) o[k] = r[mapaFinal[k]];
      filas.push(o);
    }
    return filas;
  }

  const CAMPOS = {
    ventas: {
      fecha: { alias: ['Fecha'], obligatorio: true },
      nro: { alias: ['Nro. de Venta', 'Nro de Venta', 'N° de Venta', 'Nro Venta'], obligatorio: true },
      cliente: { alias: ['Cliente'], obligatorio: true },
      concepto: { alias: ['Concepto'] },
      cantidad: { alias: ['Cantidad'] },
      total: { alias: ['Total facturado'], obligatorio: true },
      descuento: { alias: ['Descuento', 'Descuentos', 'Monto Descuento', 'Descuento otorgado'] },
      cer: { alias: ['Total CER'], obligatorio: true }
    },
    cobros: {
      nroCobro: { alias: ['Nro Cobro', 'Nro. de Cobro', 'N° Cobro', 'Nro de Cobro'] },
      nro: { alias: ['Nro Venta', 'Nro. de Venta', 'N° Venta'] },
      cliente: { alias: ['Cliente'] },
      fecha: { alias: ['Fecha'], obligatorio: true },
      medio: { alias: ['Medio de Cobro'] },
      monto: { alias: ['Monto Cobrado'], obligatorio: true }
    },
    cxc: {
      nro: { alias: ['N° Venta', 'Nro Venta', 'Nro. de Venta'] },
      cliente: { alias: ['Cliente'], obligatorio: true },
      facturado: { alias: ['Total Facturado'], obligatorio: true },
      cobrado: { alias: ['Total Cobrado'], obligatorio: true },
      fechaVenta: { alias: ['Fecha de Venta'], obligatorio: true },
      ultimo: { alias: ['Último Cobro'] },
      saldo: { alias: ['Saldo'] }
    },
    padronesVentas: {
      cliente: { alias: ['Cliente'] },
      tipoCliente: { alias: ['Tipo de cliente'] },
      concepto: { alias: ['Concepto'], obligatorio: true },
      categoria: { alias: ['Categoría'], obligatorio: true },
      subcategoria: { alias: ['Subcategoría'] }
    },
    egresos: {
      fecha: { alias: ['Fecha'], obligatorio: true },
      proveedor: { alias: ['Proveedor'] },
      tipo: { alias: ['Tipo de Egreso'], obligatorio: true },
      sub: { alias: ['Subconcepto'] },
      total: { alias: ['Total'], obligatorio: true },
      medio: { alias: ['Medio Pago', 'Medio de Pago'] },
      obs: { alias: ['Observaciones'] },
      cer: { alias: ['Total CER'], obligatorio: true }
    },
    padronesEgresos: {
      tipo: { alias: ['Concepto'], obligatorio: true },
      sub: { alias: ['Subconcepto'], obligatorio: true },
      clas: { alias: ['Clasificación'], obligatorio: true }
    },
    // Opcional: solo si en config.js está HOJAS_EGRESOS.cxp
    cxp: {
      id: { alias: ['ID Factura', 'Nro Factura', 'N° Factura', 'ID'] },
      proveedor: { alias: ['Proveedor'], obligatorio: true },
      emision: { alias: ['Fecha de emisión', 'Fecha emisión', 'Fecha'] },
      vence: { alias: ['Fecha de vencimiento', 'Vencimiento'] },
      sub: { alias: ['Subconcepto'] },
      total: { alias: ['Total', 'Monto', 'Saldo'], obligatorio: true },
      estado: { alias: ['Estado'] }
    }
  };

  // ---------- armado del modelo ----------
  function procesar(crudo, config, hoyParam) {
    const hoy = hoyParam || new Date();
    const mesHoy = claveMes(hoy);
    const avisos = [];
    const cont = { ventasSinCer: 0, ventasSinCerMonto: 0, egresosSinCer: 0, egresosSinCerMonto: 0,
      sinFecha: 0, futuras: 0, sinClasif: 0 };

    // Padrones de ventas: concepto -> categoría ; cliente -> tipo
    const pv = tabla(crudo.padronesVentas, CAMPOS.padronesVentas, 'Padrones (2.3)');
    const categoriaDe = new Map(), tipoClienteDe = new Map();
    pv.forEach(r => {
      if (txt(r.concepto)) categoriaDe.set(norm(r.concepto), {
        cat: txt(r.categoria) || 'Sin categoría', sub: txt(r.subcategoria) || 'Sin subcategoría' });
      if (txt(r.cliente)) tipoClienteDe.set(norm(r.cliente), txt(r.tipoCliente) || 'Sin tipo');
    });

    // Padrones de egresos: tipo|subconcepto -> Fijo/Variable
    const pe = tabla(crudo.padronesEgresos, CAMPOS.padronesEgresos, 'Padrones (1.1)');
    const clasPar = new Map(), clasSub = new Map();
    const limpiaClas = c => { const n = norm(c); return n.startsWith('fij') ? 'Fijo' : n.startsWith('var') ? 'Variable' : null; };
    pe.forEach(r => {
      const c = limpiaClas(r.clas); if (!c || !txt(r.sub)) return;
      clasPar.set(norm(r.tipo) + '|' + norm(r.sub), c);
      if (!clasSub.has(norm(r.sub))) clasSub.set(norm(r.sub), c);
    });
    const porTipo = {};
    Object.keys(config.CLASIFICACION_POR_TIPO || {}).forEach(k => { porTipo[norm(k)] = config.CLASIFICACION_POR_TIPO[k]; });
    function clasificar(tipo, sub) {
      if (sub) {
        const c = clasPar.get(norm(tipo) + '|' + norm(sub)) || clasSub.get(norm(sub));
        if (c) return c;
      }
      return porTipo[norm(tipo)] || 'Sin clasificar';
    }

    // Ventas (un renglón por producto)
    const ventas = [];
    const filasVentas = tabla(crudo.ventas, CAMPOS.ventas, 'Ventas');
    const hayDescuento = filasVentas.length > 0 && Object.prototype.hasOwnProperty.call(filasVentas[0], 'descuento');
    filasVentas.forEach(r => {
      const nom = num(r.total);
      const f = fecha(r.fecha);
      if (nom === null) return;
      if (!f) { cont.sinFecha++; return; }
      let cer = num(r.cer);
      if (cer === null || (cer === 0 && nom !== 0)) { cer = nom; cont.ventasSinCer++; cont.ventasSinCerMonto += nom; }
      const mes = claveMes(f);
      if (mes > mesHoy) cont.futuras++;
      const concepto = txt(r.concepto);
      const cat = concepto ? (categoriaDe.get(norm(concepto)) || { cat: 'Sin categoría en Padrones', sub: '' })
                           : { cat: 'Histórico sin detalle', sub: '' };
      const cliente = txt(r.cliente) || 'Sin cliente';
      // Descuento: en pesos del renglón; se pasa a pesos de hoy con el mismo coeficiente del renglón
      const descNom = hayDescuento ? Math.abs(num(r.descuento) || 0) : 0;
      const descCer = nom ? descNom * (cer / nom) : descNom;
      ventas.push({ f, mes, nro: txt(r.nro), cliente, tipoCliente: tipoClienteDe.get(norm(cliente)) || 'Sin tipo',
        concepto: concepto || 'Histórico sin detalle', categoria: cat.cat, subcategoria: cat.sub || 'Sin subcategoría',
        cantidad: num(r.cantidad) || 0, nom, cer, descNom, descCer });
    });

    // Cliente de cada venta, para ponerle nombre a los cobros
    const clienteDeVenta = new Map();
    ventas.forEach(v => { if (v.nro && !clienteDeVenta.has(v.nro)) clienteDeVenta.set(v.nro, v.cliente); });

    // Cobros (nominales, por fecha)
    const cobros = [];
    tabla(crudo.cobros, CAMPOS.cobros, 'Cobros').forEach(r => {
      const monto = num(r.monto); const f = fecha(r.fecha);
      if (monto === null) return;
      if (!f) { cont.sinFecha++; return; }
      const mes = claveMes(f); if (mes > mesHoy) cont.futuras++;
      const nro = txt(r.nro);
      cobros.push({ f, mes, nro, nroCobro: txt(r.nroCobro), medio: txt(r.medio) || 'Sin medio registrado', monto,
        cliente: txt(r.cliente) || clienteDeVenta.get(nro) || (nro ? 'Venta ' + nro : 'Sin dato') });
    });

    // Cuentas por pagar (opcional)
    let cxp = null;
    if (crudo.cxp) {
      try {
        cxp = [];
        tabla(crudo.cxp, CAMPOS.cxp, 'Cuentas por pagar').forEach(r => {
          const total = num(r.total); if (!total) return;
          const estado = txt(r.estado);
          if (estado && !/^pend|^impag|^adeud|^venc/.test(norm(estado))) return; // solo pendientes
          const vence = fecha(r.vence);
          cxp.push({ id: txt(r.id), proveedor: txt(r.proveedor) || 'Sin proveedor', emision: fecha(r.emision), vence,
            sub: txt(r.sub), total, dias: vence ? Math.floor((vence - new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) / 86400000) : null });
        });
      } catch (e) { avisos.push('Cuentas por pagar: ' + e.message); cxp = null; }
    }

    // Egresos (= pagos: misma fecha y medio de pago)
    const egresos = [];
    tabla(crudo.egresos, CAMPOS.egresos, 'Egresos (1.1)').forEach(r => {
      const nom = num(r.total); const f = fecha(r.fecha);
      if (nom === null) return;
      if (!f) { cont.sinFecha++; return; }
      let cer = num(r.cer);
      if (cer === null || (cer === 0 && nom !== 0)) { cer = nom; cont.egresosSinCer++; cont.egresosSinCerMonto += nom; }
      const mes = claveMes(f); if (mes > mesHoy) cont.futuras++;
      const tipo = txt(r.tipo) || 'Sin tipo';
      const sub = txt(r.sub);
      const clas = clasificar(tipo, sub);
      if (clas === 'Sin clasificar') cont.sinClasif++;
      egresos.push({ f, mes, proveedor: txt(r.proveedor) || 'Sin proveedor', tipo, sub: sub || 'Sin subconcepto',
        clas, medio: txt(r.medio) || 'Sin medio registrado', nom, cer });
    });

    // Cuentas por cobrar (toda la historia, nominal)
    const cxc = [];
    tabla(crudo.cxc, CAMPOS.cxc, 'CxC').forEach(r => {
      const fac = num(r.facturado); if (fac === null) return;
      const cob = num(r.cobrado) || 0;
      let saldo = num(r.saldo); if (saldo === null) saldo = fac - cob;
      const fv = fecha(r.fechaVenta);
      const dias = fv ? Math.max(0, Math.floor((hoy - fv) / 86400000)) : null;
      cxc.push({ nro: txt(r.nro), cliente: txt(r.cliente) || 'Sin cliente', fac, cob, saldo, fv, dias });
    });

    // Meses con datos (solo hasta el mes actual)
    const set = new Set();
    [ventas, egresos, cobros].forEach(a => a.forEach(x => { if (x.mes <= mesHoy) set.add(x.mes); }));
    const meses = [...set].sort();

    // Avisos al pie
    const fmt = n => '$ ' + Math.round(n).toLocaleString('es-AR');
    if (cont.ventasSinCer) avisos.push(cont.ventasSinCer + ' renglones de Ventas no tienen Total CER: se usa el importe nominal (' + fmt(cont.ventasSinCerMonto) + ').');
    if (cont.egresosSinCer) avisos.push(cont.egresosSinCer + ' egresos no tienen Total CER: se usa el importe nominal (' + fmt(cont.egresosSinCerMonto) + ').');
    if (cont.sinClasif) avisos.push(cont.sinClasif + ' egresos no tienen clasificación fija/variable (en su mayoría "Varios" sin subconcepto).');
    if (cont.sinFecha) avisos.push(cont.sinFecha + ' renglones con importe pero sin fecha válida no se tienen en cuenta.');
    if (cont.futuras) avisos.push(cont.futuras + ' renglones tienen fecha posterior a este mes y no se muestran.');
    if (!hayDescuento) avisos.push('La hoja Ventas no tiene una columna "Descuento": no se pueden mostrar ventas brutas ni el detalle de descuentos.');
    if (crudo.cxpError) avisos.push('No se pudo leer la hoja de cuentas por pagar: ' + crudo.cxpError);

    return { ventas, cobros, egresos, cxc, cxp, hayDescuento, meses, mesHoy, hoy, avisos };
  }

  // ---------- pedido a Google ----------
  async function batchGet(idPlanilla, hojas, token, apiKey) {
    const qs = hojas.map(h => 'ranges=' + encodeURIComponent("'" + h.replace(/'/g, "''") + "'")).join('&');
    const url = 'https://sheets.googleapis.com/v4/spreadsheets/' + idPlanilla + '/values:batchGet?' + qs +
      '&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER&key=' + encodeURIComponent(apiKey);
    const resp = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
    if (!resp.ok) {
      let detalle = ''; try { detalle = (await resp.json()).error.message; } catch (e) { /* sin detalle */ }
      const err = new Error(detalle || ('Error ' + resp.status));
      err.status = resp.status; throw err;
    }
    const json = await resp.json();
    return (json.valueRanges || []).map(v => v.values || []);
  }

  async function leer(token, config) {
    const hv = config.HOJAS_VENTAS, he = config.HOJAS_EGRESOS;
    const [a, b] = await Promise.all([
      batchGet(config.PLANILLA_VENTAS, [hv.ventas, hv.cobros, hv.cxc, hv.padrones], token, config.API_KEY),
      batchGet(config.PLANILLA_EGRESOS, [he.egresos, he.padrones], token, config.API_KEY)
    ]);
    const crudo = { ventas: a[0], cobros: a[1], cxc: a[2], padronesVentas: a[3], egresos: b[0], padronesEgresos: b[1] };
    // Cuentas por pagar: hoja opcional. Si falla no frena el resto del tablero.
    if (he.cxp) {
      try { crudo.cxp = (await batchGet(config.PLANILLA_EGRESOS, [he.cxp], token, config.API_KEY))[0]; }
      catch (e) { if (e.status === 401) throw e; crudo.cxpError = e.message; }
    }
    return crudo;
  }

  const api = { leer, procesar, num, fecha, norm, claveMes, tabla, CAMPOS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.Datos = api;
})(typeof window !== 'undefined' ? window : globalThis);
