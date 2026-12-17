/**
 * SAE Facturación · Apps Script (versión para la planilla de Noe · Suministros)
 * Va pegado en la planilla de facturación (Extensiones → Apps Script) y se publica
 * como aplicación web. La página lee y carga facturas a través de este script.
 *
 * Columnas que escribe el script (las demás las calculan las fórmulas de la planilla):
 *   FACTURACION UNIDADES: A fecha · B servicio · C detalle · F OC · G renglón · I unidades ·
 *                         K factura · L remito · M observaciones/escuela · N precio · O ajuste ·
 *                         P id de envío · Q cargado por
 *   FACTURACION ITEMS:    A fecha · B servicio · E OC · F ítem · H unidades · J factura ·
 *                         K remito · L escuela · M observaciones · N precio · O ajuste ·
 *                         P id de envío · Q cargado por
 * La columna REVISAR (R en las dos hojas; el script la busca por su título) la calcula la planilla y el script solo la lee.
 * Este archivo convive con Exportar.gs (menú 🖨️ Exportar PDF), en el mismo proyecto.
 * NUEVO 1.12.0: pedidos reconocidos solos por el SUM del nombre de la pestaña; adjudicación desde otro cuadro;
 *   sub-renglones de colores aparte.
 * NUEVO 1.11.0: pedidos por institución (pestaña PEDIDOS): la página carga una factura desde el pedido.
 * NUEVO 1.10.0: leyendas del memo y de la orden de servicio (columnas LEYENDA MEMO y LEYENDA ORDEN),
 *   guardadas con la factura; las hojas de memo y orden las toman de la pestaña IMPRESION.
 * NUEVO 1.9.3: remito propio por línea (facturas con un remito por escuela) y la cantidad negativa se rechaza.
 * CAMBIO 1.9.2: el link de los PDF se lee solo hasta la última factura (antes leía miles de filas vacías y la
 *   lectura tardaba tanto que la página daba "La planilla tardó demasiado en responder").
 * CAMBIO 1.9.1: la fila libre se busca por la columna OC (no por SERVICIO): así una nota escrita más abajo
 *   en la columna B no hace que la factura nueva quede lejos, al final de la hoja. Las filas sin OC no se leen como facturas.
 * NUEVO 1.9.0: subir el PDF de la factura desde la página (se guarda en Drive y el link va a PDF FACTURA).
 * NUEVO 1.8.1: borrar instituciones de la lista desde la página.
 * NUEVO 1.8.0: pestaña ESCUELAS con la lista de instituciones del buscador de destinos de la página.
 * NUEVO 1.7.0: el mismo archivo sirve para otras planillas con la misma estructura (por ejemplo la de
 * Suministros). Si la planilla tiene las columnas PDF FACTURA, FECHA INGRESO CONTA, NOTAS, OP, MONTO OP y
 * FECHA PAGO (se buscan por su título), la página las muestra y deja editarlas. Si el proyecto no tiene
 * Exportar.gs o la planilla no tiene la pestaña IMPRESION, la página no ofrece "Guardar en Drive".
 * Nunca escribe en D, E, H, J (unidades) ni en C, D, G, I (ítems): ahí hay fórmulas que se
 * rompen si una celda tiene un valor.
 */

// =====================================================================
// PARTE 1 · Versión para la planilla de Noe (Suministros)
// En este proyecto el onEdit, los bordes y el desplegable están en "Sin título.gs" (no se repiten acá).
// Desde ese onEdit se llama a completarOcYPrecio(e), que está acá abajo.
// =====================================================================

