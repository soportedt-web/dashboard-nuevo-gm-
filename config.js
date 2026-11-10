/*
 * CONFIGURACIÓN DEL TABLERO GM
 * Este archivo se versiona a propósito. La seguridad no depende de esconder
 * estos valores: la clave de API está restringida por dominio y a la Sheets API,
 * y solo pueden entrar los "Usuarios de prueba" cargados en Google Cloud que
 * además tengan las planillas compartidas como Lector.
 */
window.CONFIG = {
  // Google Cloud > APIs y servicios > Credenciales
  CLIENT_ID: '1079457219561-52g864plt8hihhd8s3rscal5hqjuum4a.apps.googleusercontent.com',
  API_KEY: 'AIzaSyBYlbeYdU49Y_F9MiHtrcwa86Q2X4P2lMk',

  // Planillas (el ID es la parte larga de la dirección, entre /d/ y /edit)
  PLANILLA_VENTAS: '1rrkBgH9NYyZeXhCYiKOLxs04lphxf-b1eIw6kXoxqVk',  // 2.3 GM | DataEntry
  PLANILLA_EGRESOS: '1D_v2RzgXR2K_MpWwiwiXlUGJo9BoEoM2B3h4y6e3wfU', // 1.1 GM | Egresos

  // Nombres de las hojas que se leen (tienen que coincidir exactamente)
  HOJAS_VENTAS: { ventas: 'Ventas', cobros: 'Cobros', cxc: 'CxC', padrones: 'Padrones' },
  HOJAS_EGRESOS: { egresos: 'Egresos', padrones: 'Padrones' },

  // Fijo / Variable cuando un egreso NO tiene subconcepto (registros viejos).
  // Si tiene subconcepto, manda la columna "Clasificación" de Padrones (1.1).
  // "Varios" sin subconcepto queda como "Sin clasificar" a propósito.
  CLASIFICACION_POR_TIPO: {
    'Mercadería': 'Variable',
    'Bienes de Uso': 'Variable',
    'Alquiler': 'Fijo',
    'Servicios': 'Fijo',
    'Honorarios': 'Fijo',
    'Tributos': 'Fijo',
    'Sueldos': 'Fijo'
  },

  // Antes de este mes los egresos están cargados como totales mensuales sin
  // detalle, así que el punto de equilibrio se calcula desde acá.
  EQUILIBRIO_DESDE: '2025-01',

  // Tramos de antigüedad de la deuda (en días)
  TRAMOS_DEUDA: [30, 60, 90]
};
