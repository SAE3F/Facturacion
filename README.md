# SAE Facturación

> ¿Vas a seguir el proyecto? Empezá por **[docs/GUIA_PARA_IA.md](docs/GUIA_PARA_IA.md)**.

Página para cargar facturas en la planilla de facturación del SAE y ver cuánto lleva cada contrato.
Municipalidad de Tres de Febrero · ecosistema Portal Educación 3F.

- **📥 Cargar factura:** se elige el contrato, se completan N° de factura, fecha, remito y mes, y las cantidades de
  cada renglón (o los ítems, en los contratos por lista de precios). Avisa si una cantidad supera lo que queda, si la
  factura ya está cargada o si hay otra factura del mismo mes con las mismas cantidades.
- **📂 PDF en Drive:** desde una factura, guarda el memo o la orden de servicio en *PAGOS SUMINISTROS 2026* y manda
  una copia a *COLA_DE_IMPRESION*, igual que el menú de la planilla.
- **🗂️ Bases:** ver y modificar los contratos (por unidades y por ítems), sumar contratos nuevos pegando los renglones
  copiados del Excel, sumar o modificar proveedores, y ver el historial de cambios. No deja cambiar la OC ni el N° de
  renglón/ítem, ni borrar, si ya hay facturas cargadas. Todo queda en la pestaña *HISTORIAL CAMBIOS* de la planilla.
- **🩺 Estado del sistema** (`estado.html`): revisa envíos pendientes, conexión, pestañas, columnas, fórmulas pisadas,
  filas para revisar, contratos pasados y carpetas de Drive. Se comparte por WhatsApp. Ahí adentro, en *Herramientas*,
  se prende el **modo prueba**.
- **📊 Contratos:** avance de cada contrato (lo mismo que la hoja GENERAL), con sus renglones.
- **🧾 Facturas:** todas las facturas agrupadas; desde acá se imprime el memorándum o la orden de servicio de cualquiera.

**Modo prueba:** se prende desde Estado del sistema → Herramientas (solo en esa computadora). Usa la planilla de prueba
(`SCRIPT_URL_PRUEBA`) o, si no hay, datos inventados. Mientras está prendido se ve una franja naranja arriba de todo.

Los datos (proveedores, montos, facturas) **no están en este repo**: la página los lee de la planilla a través del
Apps Script. Sin `SCRIPT_URL` la página arranca en **modo prueba** con datos inventados.

## Archivos

| Archivo | Qué es |
|---|---|
| `index.html` | La página (con el guardián del Portal) |
| `css/tokens-3f.css` | Colores y piezas del kit 3F (no tocar) |
| `css/app.css` | Estilos propios |
| `js/config.js` | **Lo único que se configura:** versión, dirección del Apps Script oficial (`SCRIPT_URL`) y de la planilla de prueba (`SCRIPT_URL_PRUEBA`) |
| `estado.html` · `js/estado.js` | Estado del sistema y herramienta de modo prueba |
| `js/bases.js` | Pestaña Bases |
| `js/datos.js` | Lectura de la planilla y cola de envíos (reintenta sola y no duplica) |
| `js/app.js` | Pantallas |
| `js/demo.js` | Datos inventados para el modo prueba |
| `apps-script/Codigo.gs` | Script de la planilla: bordes y desplegable que ya estaban, autocompletado de OC/renglón/precio y la aplicación web de la página |
| `apps-script/Exportar.gs` | Menú 🖨️ Exportar PDF (PDF a Drive + cola de impresión), que también usa la página |
| `js/plan.js` · `js/planc.js` | Planificación: pedido por institución (Noe) y plan por contrato (SAE) |
| `js/escuelas.js` · `js/informe.js` | Instituciones, armador y grupos · informes Excel/PDF |
| `apps-script/noe/Pagina.gs` | Script para la planilla de Noe (se genera con `tools/generar_pagina_noe.py`) |
| `docs/GUIA_PARA_IA.md` | **Guía completa del proyecto** para quien siga (persona o IA) |

## Cómo conectarla a la planilla

1. Abrir la planilla → **Extensiones → Apps Script**.
   - En `Codigo.gs`: **reemplazar todo** por `apps-script/Codigo.gs` (ya incluye el `onEdit` de bordes y desplegable).
   - En el archivo del menú de exportar: **reemplazar todo** por `apps-script/Exportar.gs`.
   - Guardar. La primera vez Google pide permisos (planilla, Drive y conexión externa para generar el PDF).
2. **Implementar → Nueva implementación → Aplicación web.**
   - Ejecutar como: **Yo** (la cuenta dueña de la planilla).
   - Quién tiene acceso: ver "Pendiente" abajo.
3. Copiar la dirección que termina en `/exec` y pegarla en `SCRIPT_URL` dentro de `js/config.js`.
4. Pedirle a Matías el `APP_ID` del Portal y reemplazar `TU_APP_ID` en `index.html`.
5. Cada vez que se cambie `Codigo.gs`: **Implementar → Administrar implementaciones → Editar → Versión nueva**
   (así la dirección `/exec` no cambia) y subir `VERSION_SCRIPT`.

## Qué escribe la página en la planilla

Solo las columnas que antes se completaban a mano, más tres nuevas. Nunca escribe donde hay fórmulas.

- `FACTURACION UNIDADES`: A fecha, B servicio, C detalle, F OC, G renglón, I unidades, K factura, L remito,
  M observación/destino, N precio, O ajuste $, P id de envío, Q cargado por.
- `FACTURACION ITEMS`: A fecha, B servicio, E OC, F ítem, H unidades, J factura, K remito, L escuela,
  M observaciones, N precio, O ajuste $, P id de envío, Q cargado por.

El precio lo toma el script de la base en el momento de guardar, no la página.

Si la planilla rechaza una factura, el script no deja filas a medias: borra lo que llegó a escribir. La página
guarda una copia del formulario y la vuelve a cargar con el error marcado ("Recuperar para corregir").

## Carpetas de Drive de prueba

`Exportar.gs` elige las carpetas solo: si el nombre de la planilla dice **PRUEBA**, guarda los PDF en
`PAGOS SUMINISTROS 2026 - PRUEBA` y `COLA_DE_IMPRESION - PRUEBA` (se crean solas). Si no, usa las reales.
No hay que tocar nada al copiar el script entre la planilla de prueba y la oficial.

## Contratos con límite flexible

Los contratos que pueden pasar del 100% (por ejemplo, ampliaciones abiertas) se marcan en **Bases → Datos del
contrato → Límite flexible**. Quedan en la pestaña `CONTRATOS FLEXIBLES` (OC, SUM, año): no se muestran en rojo ni
cuentan como pasados. En `js/config.js`, `PREFIJO_EQUIPO` es lo que se muestra delante del nombre de cada contrato (SAE).

## Al mudar los arreglos a la planilla original

Además de lo que ya está en la lista de la mudanza, en la planilla original hay que:
- Crear la pestaña `CONTRATOS FLEXIBLES` (o marcar los contratos desde la página: se crea sola) con
  SAE GYULAND 2026 - AMPLIACION (OC 34) y SAE TEYLEM 2026 - AMPLIACION (OC 31).
- Renombrar EQUIPAMIENTO JARDINES 2026 y EQUIPAMIENTO PROVINCIA 2026 agregando " - TAGAM" / " - VALYDAR" según la OC
  (112 y 120 son T.A.G.A.M.; 111 y 121 son VALYDAR), en la base y en la columna B de FACTURACION UNIDADES.
- Poner la configuración regional en **Argentina** (Archivo → Configuración → Configuración regional).
- En las tablas `FACTURACION` y `FACTURACION_2`, poner las columnas **PRECIO UNITARIO** y **AJUSTE $** como tipo
  **Moneda** (si no, Google se niega a darles formato y en la configuración de España muestra €).

## Pendiente

- **Quién puede pedirle datos al Apps Script.** Publicado con acceso "Cualquier persona", alguien que consiga la
  dirección `/exec` podría leer los montos. Hay que definir con el equipo cómo se resuelve (por ejemplo, como en
  SAE Gestión).
- Excel de lo que se está viendo (se puede copiar `js/excel.js` de SAE Gestión).

## Al publicar una versión nueva

1. Subir `VERSION` en `js/config.js`.
2. Cambiar el `?v=...` de los archivos `css/` y `js/` en `index.html` y `estado.html` por la misma versión
   (así el navegador de cada persona baja los archivos nuevos y no mezcla viejos con nuevos).
3. Si cambió el Apps Script: subir `VERSION_SCRIPT` en `Codigo.gs`, publicar una versión nueva de la
   implementación y subir `VERSION_SCRIPT_MINIMA` en `js/config.js`.
