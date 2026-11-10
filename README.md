# Tablero de gestión GM (Graficamente)

Sitio estático (HTML, CSS y JavaScript, sin servidor) que, después de entrar con Google,
lee en vivo las planillas **2.3 GM | DataEntry** (Ventas, Cobros, CxC, Padrones) y
**1.1 GM | Egresos** (Egresos, Padrones) y muestra seis secciones en una sola página (Pagos quedó dentro de Egresos).

- `index.html`: la página.
- `css/estilos.css`: colores y tipografía (paleta del data entry).
- `js/config.js`: ID de cliente, clave de API, IDs de planillas y reglas editables.
- `js/datos.js`: lectura de planillas. Las columnas se buscan por nombre de encabezado.
- `js/vistas.js`: cálculos y gráficos de cada sección.
- `js/app.js`: ingreso con Google, menú y selector de período.

Cada cambio que se sube a la rama `main` se publica solo en Vercel.
