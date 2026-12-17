# Guía para la IA (y para quien siga): cómo funciona SAE Facturación

> Leé este archivo **antes de tocar nada**. Está escrito para que un asistente de IA (o una persona nueva) pueda
> seguir el proyecto sin contexto previo. Complementa a `README.md` (instalación) y `AGENTS.md` (reglas del Portal 3F).
> Última actualización: 17/12/2026 · página **1.29.0** · script **1.16.2**.

---

## 1. Qué es

Página web (estática, sin servidor propio) para **cargar facturas de contratos de suministros/servicios** en
planillas de Google Sheets, ver el avance de cada contrato, imprimir memos y órdenes de servicio, **planificar
pedidos por institución** y **controlar entregas**. Municipalidad de Tres de Febrero · Secretaría de Educación ·
ecosistema *Portal Educación 3F*.

Hay **dos planillas** con la misma estructura base, cada una con su equipo:

| Planilla | Quién la usa | Cómo se identifica en el código |
|---|---|---|
| **SAE** (Servicio Alimentario Escolar + mantenimiento: gas, electricidad, plomería, refrigeración, equipamiento, utensilios, viandas) | equipo SAE | `Datos.planilla === 'sae'` (por defecto) |
| **Noe · Suministros** (librería, limpieza, kits, alarmas, micros, etc.) | Noe | `Datos.planilla === 'noe'` → `esNoe()` en `app.js` |

Por ahora **Noe solo se usa en modo prueba** (selector de planilla del encabezado). La página oficial apunta a SAE.

### Arquitectura

```
Navegador (index.html + js/*.js, publicada en Vercel desde la rama main de SAE3F/facturacion)
   │  fetch GET  ?accion=...      (leer)
   │  fetch POST {accion: ...}    (escribir)
   ▼
Apps Script publicado como aplicación web (/exec)  ── uno por planilla
   ▼
Google Sheets (la planilla: bases, facturación, memos, órdenes, pestañas de pedido…)
```

- Todo se lee de la planilla: **en el repo no hay datos** (montos, proveedores, facturas).
- Sin `SCRIPT_URL` en `js/config.js`, la página arranca con datos inventados (`js/demo.js`).
- El push a `main` publica solo (Vercel). **No hay build**: son archivos estáticos.

---

## 2. Planillas y proyectos de Apps Script

| | ID de Google Sheets | Notas |
|---|---|---|
| SAE original | `1mku6iQQSy2Vjfa51QhXJ_WUMphHIlT3yYvMdB3baiIc` | `SCRIPT_URL` |
| SAE prueba ("Facturacion SAE 2026 - PRUEBA ARREGLOS") | `15ekZZJOkQYTwK-EamhNheubKV8y-yefdoYgJRkZwBNU` | `SCRIPT_URL_PRUEBA` |
| Noe original ("2026 - SUMINISTROS") | `1eMMZxRP6KbX1M0x9H9BhAmrk6tTskGVsby4oJBV-6E4` | **solo lectura** hasta que se migre |
| Noe prueba ("2026 - SUMINISTROS - PRUEBA") | `1RYFG8umZ9Kxsz6Gv_sXsho2jf7-fg-3Nmi6KoGtqpEE` | `PLANILLAS.noe.SCRIPT_URL_PRUEBA` |

**Proyecto de Apps Script de SAE** (en cada planilla SAE): `Codigo.gs` (= `apps-script/Codigo.gs` entero, incluye el
`onEdit`) + el archivo del menú de exportar (= `apps-script/Exportar.gs`).

**Proyecto de Apps Script de Noe** (copia de prueba) tiene 4 archivos:
- `Código.gs` → función `enviarMails` de Noe. **No tocar.**
- `CODIGO EXPORTAR.gs` → su exportador propio. No tocar.
- `Sin título.gs` → su `onEdit` (copia en `apps-script/noe/Sin titulo (onEdit de Noe).gs`; llama a `completarOcYPrecio(e)` de Pagina.gs).
- `Pagina.gs` → el código de la página = `apps-script/noe/Pagina.gs`.

`apps-script/noe/Pagina.gs` **se genera** desde `Codigo.gs`; no se edita a mano:

```bash
python3 tools/generar_pagina_noe.py      # cabecera de Noe + Codigo.gs desde la marca "// --- NUEVO · FUNCIÓN AUXILIAR 3"
```

(La diferencia es el encabezado y `CARPETA_PDF_FACTURAS`, que en Noe apunta a su carpeta "Pagos 2026".)

**Publicar un cambio del script:** pegar el archivo → Guardar → *Implementar → Gestionar implementaciones → ✏️ →
Versión: Nueva versión → Implementar*. Así la URL `/exec` no cambia. El pie de la página y *Estado del sistema*
muestran la versión del script que responde.

---

## 3. Mapa de archivos

| Archivo | Qué hace |
|---|---|
| `index.html` | Toda la interfaz (pestañas, diálogos). **Tiene el Guardián SSO en el `<head>`: no tocar** (ver `AGENTS.md`). |
| `estado.html` + `js/estado.js` | Estado del sistema (diagnóstico) y **Herramientas → modo prueba** y selector de planilla. |
| `js/config.js` | Versión de la página, URLs `/exec`, `VERSION_SCRIPT_MINIMA` / `VERSION_SCRIPT_ACTUAL`, `PLANILLAS` (Noe). |
| `js/datos.js` | Capa de datos: `pedir()` (GET), `postear()` (POST), cola de envíos con reintento (no duplica, usa id de envío), copia en caché comprimida (arranca rápido con lo último leído), modo demo, y una función por acción (`guardar`, `leerPlan`, `plan`, `entregas`, `planEntregas`, `grupos`, `leerCatalogo`, …). |
| `js/app.js` | Pantallas principales: Cargar factura, Contratos, Facturas, Entregas, impresión de memos/órdenes, avisos, "Cargar desde el pedido", imprimir varias, leyendas. |
| `js/plan.js` | **Planificación tipo Noe** (pestaña de pedido por institución antes de la OC): renglones/sub-renglones, instituciones, grilla de cantidades, adjudicación, OC → contratos; buscador de catálogo; "Falta:"; grupos. |
| `js/planc.js` | **Plan por contrato (SAE)**: escuela · ítem/renglón · cantidad · mes · hecho, sobre contratos que ya existen; y la vista de Entregas de SAE. |
| `js/escuelas.js` | Lista de instituciones (pestaña ESCUELAS), **armador de instituciones** (🏫) y **grupos** (fijos por prefijo + guardados en GRUPOS). Expone `window.Armador`. |
| `js/bases.js` | Pestaña Bases: ver/editar contratos y proveedores, sumar contratos pegando del Excel, historial. |
| `js/informe.js` | Informes Excel/PDF por contrato o generales (usa `js/vendor/exceljs.min.js`). |
| `js/demo.js` | Datos inventados para el modo prueba sin planilla. |
| `css/tokens-3f.css` | Kit de diseño 3F (**no tocar**). `css/app.css` = estilos propios. |
| `apps-script/Codigo.gs` | El script (lectura, escritura, validaciones, planificación, entregas…). |
| `apps-script/Exportar.gs` | Menú 🖨️ Exportar PDF (memo/orden → Drive + cola de impresión). Elige carpetas "- PRUEBA" si la planilla se llama PRUEBA. |
| `apps-script/noe/` | Pagina.gs de Noe (generado), su cabecera y su onEdit. |
| `tools/generar_pagina_noe.py` | Genera `apps-script/noe/Pagina.gs`. |

---

## 4. El script (apps-script/Codigo.gs)

### Acciones

- **GET** `?accion=`: `version`, `datos` (todo junto: `leerTodo()`), `estado`, `historial`, `plan&pestana=…`, `catalogo`.
- **POST** `{accion}`: `guardar` (factura), `exportar`, `bases`, `facturas` (editar/borrar), `escuelas`, `pdf`,
  `plan` (planificación Noe: ops `crear`, `celdas`, `renglon`, `renglones`, `borrarRenglon`, `institucion`,
  `instituciones`, `contratos`, `columna`), `entregas` (ops `marcar`, `borrar`), `planEntregas` (ops `guardar`,
  `borrar`), `grupos` (ops `guardar`, `borrar`).
- Todo lo que escribe usa `LockService` y queda en **HISTORIAL CAMBIOS** con `anotar(usuario, hoja, fila, qué, antes, después)`.
- Las columnas "extra" se detectan **por el nombre del encabezado** (`EXTRAS`: PDF FACTURA, FECHA INGRESO CONTA, NOTAS,
  OP, MONTO OP, FECHA PAGO, LEYENDA MEMO, LEYENDA ORDEN). Si no existen, la función correspondiente no se muestra.

### `leerTodo()` devuelve

`renglones` (BASE UNIDADES), `items` (BASE ITEMS), `contratos` (GENERAL), `facturas` (FACT. UNIDADES + ITEMS),
`totales`, `proveedores` (ANEXO PROVEEDORES), `flexibles`, `escuelas`, `pedidos` (`{lista, pestanas}`),
`entregasManuales`, `planEntregas`, `grupos`, `planilla` (info: nombre, si hay pagos/leyendas, nombre de la columna destino).

### Pestañas de la planilla

| Pestaña | Uso |
|---|---|
| `BASE SUMINISTROS UNIDADES` | Contratos por renglón. La página/script escriben **solo A–I** (DETALLE SUM, SUM, OC, AÑO, PROVEEDOR, RENGLON, DETALLE RENGLON, UNIDADES, PRECIO UNITARIO). J–N son ARRAYFORMULA. |
| `BASE SUMINISTROS ITEMS` | Contratos por lista de precios con códigos (01.01.02, 2.7…). |
| `GENERAL` | Resumen por contrato: es una fórmula UNIQUE sobre las bases (no se escribe). |
| `FACTURACION UNIDADES` / `FACTURACION ITEMS` | Una fila por línea de factura. Columnas que escribe el script: ver README ("Qué escribe la página"). **Nunca escribe celdas con fórmula.** |
| `MEMOS UNIDAD`, `MEMOS UNIDAD SAE`, `MEMOS ITEMS`, `ORDEN DE SERVICIO`, `ORDEN DE SERVICIO ITEMS`, `IMPRESION` | Plantillas de impresión. Las leyendas van en celdas combinadas (Exportar.gs ajusta el alto). |
| `ANEXO PROVEEDORES` | Proveedores ("20366-ERRE DE SOCIEDAD…"). Un contrato nuevo necesita su proveedor acá. |
| `HISTORIAL CAMBIOS` | Auditoría de todo lo que hace la página. |
| `CONTRATOS FLEXIBLES` | OC/SUM/AÑO de contratos que pueden pasar el 100%. |
| `ESCUELAS` | Lista de instituciones (columna A). Se suma desde el armador o desde Planificación. |
| `PEDIDOS` (Noe) | Une cada OC con la pestaña de pedido y el proveedor adjudicado (OC · PESTAÑA DEL PEDIDO · ADJUDICACION). |
| `ENTREGAS MANUALES` | Entregas marcadas a mano con remito (sin factura todavía). Se crea sola. |
| `PLAN ENTREGAS` (SAE) | Plan por contrato: ID · TIPO · SUM · OC · AÑO · INSTITUCIÓN · CÓDIGO · DETALLE · CANTIDAD · MES PREVISTO · HECHO · FECHA HECHO · NOTA · USUARIO · ACTUALIZADO. Se crea sola. |
| `GRUPOS` | Grupos de instituciones guardados (GRUPO · INSTITUCIÓN, una fila por miembro). Se crea sola. |
| `NNN - NOMBRE` (Noe) | **Pestañas de pedido por institución** (ver §6). |

---

## 5. Pantallas (pestañas de la página)

- **📥 Cargar factura** (`cargar`): elegir contrato → N° factura, fecha, remito, destino/mes → líneas (renglón o ítem +
  cantidad + escuela). Muchos avisos (cantidad > lo que queda, factura repetida, fecha rara, sin precio, total ≤ 0…).
  En Noe: **destinatario y remito por línea**, botón **"📋 Cargar desde el pedido"** (elige instituciones y completa
  renglones y cantidades), aviso si lo facturado no coincide con lo que pidió la institución.
- **📊 Contratos**: avance de cada contrato y sus renglones.
- **🧾 Facturas**: agrupadas; imprimir memo/orden; **imprimir varias** (modo multi); leyendas; seguimiento de pago (si hay columnas).
- **📝 Planificación** (`plan`): en Noe, planes por pestaña (§6); en SAE, además, **planes por contrato** (§7).
- **📦 Entregas**: qué pidió / qué se entregó / qué falta, por institución (Noe) o por escuela y mes (SAE).
- **🗂️ Bases**: contratos y proveedores.
- **Estado del sistema** (`estado.html`): chequeos + modo prueba + selector de planilla.

---

## 6. Noe: pestañas de pedido y Planificación (antes de la OC)

### Formato de una pestaña de pedido

- Nombre **`SUM - NOMBRE`** (ej. `492 - LIBRERIA 2`). El script detecta solo las pestañas cuyo nombre empieza con
  número y cuya **fila 1** tiene `Renglón`, `Detalle`, las **instituciones en columnas**, `CANT TOTAL` y `ADJUDICACION`.
  Las de limpieza/alarmas/kit armadas a mano con otro formato **no** se detectan (se pueden rehacer como planes).
- Renglones `1.00`, `2.00`… y **sub-renglones** `11.01`, `11.02` (colores, tamaños). El renglón padre es fórmula
  (=E13+E14) y `CANT TOTAL` = SUM de la fila. Los sub-renglones **no** se facturan ni numeran la OC.
- Adjudicación: columna `ADJUDICACION` (+ `PRECIO UNITARIO ORDEN DE COMPRA`). En `492` estaba en **otro bloque más
  abajo** (filas 148–278, columnas CRITERIO / ADJUDICACIÓN / precio): el script lo busca solo ("gana el primer bloque
  con adjudicación"). Si `CRITERIO` dice "FRACAS…", el renglón es **Fracasado** (no va a ninguna OC).
- `RENGLÓN OC`: número de renglón en la OC de cada proveedor (1, 2, 3… en orden). **Formato número "0"** (con formato
  moneda la página no coincidía: bug ya resuelto con `claveRen()`).
- `ACLARACIÓN`: qué son los sub-renglones (Color, Tamaño…).

### Flujo de Planificación (`js/plan.js`)

1. **＋ Nuevo plan** (SUM + nombre) → crea la pestaña.
2. **1. Renglones**: agregar (con **buscador de ítems ya pedidos** = catálogo de todas las pestañas + base), sub-renglones,
   pegar desde Excel, "Agregar varios del catálogo".
3. **2. Instituciones**: agregar una o **un grupo entero** (JM, UDI, EPI, CEDEM… o grupos propios); las nuevas se suman a ESCUELAS.
4. **3. Cantidades**: grilla tipo Excel (flechas para moverse), autoguardado (cola por celda, reintenta, pendientes en
   localStorage), pegar bloques, **⇉ cargar en varias** (por renglón, o **⇉ en varios renglones** a la vez: renglones elegidos /
   filtrados / todos × instituciones todas / un grupo / filtradas / elegidas, "solo vacías"),
   copiar de una institución a otra, pantalla completa. **Opcional: 🎯 Total a distribuir** — columna `TOTAL A DISTRIBUIR`
   en la pestaña (se crea al prenderlo); muestra por renglón cuánto falta repartir y un resumen en ítems y $ (precio de la
   adjudicación). Prendido/apagado se recuerda por plan en `localStorage` (`facturacion-plan-dist-<pestaña>`).
5. **4. Adjudicación**: proveedor + precio por renglón.
6. **5. OC y contratos**: N° OC + año + proveedor de ANEXO → **Crear contratos** = escribe BASE UNIDADES (A–I),
   `RENGLÓN OC` y una fila en PEDIDOS. Desde ahí es un contrato normal (se factura con "Cargar desde el pedido").
- Línea **"Falta: …"** (sin precio, sin proveedor, sin cantidades, OC sin cargar) + puntito en las sub-pestañas.

### Entregas en Noe

Por cada pedido (pestaña × proveedor) y cada institución: pidió / entregado / falta. Lo entregado sale de las
**facturas** (la institución se reconoce en el destinatario con `instEnTexto`: el nombre más largo contenido; acepta
sub-texto si tiene ≥ 8 letras) **o** de **entregas marcadas a mano** (📝, con remito; cuentan como `max(facturado, marcado)`).

---

## 7. SAE: plan por contrato y Entregas (`js/planc.js`)

Cómo carga SAE (analizado en la copia de prueba):
- **ÍTEMS** (gas, electricidad, plomería, refrigeración): factura por escuela, columna ESCUELA siempre completa,
  códigos tipo `2.7`, observaciones con el trabajo hecho.
- **UNIDADES**: en "observaciones/destino" ponen **el mes** (viandas, SAE JARDINES, GYULAND, TEYLEM), **un grupo**
  ("JARDINES MUNICIPALES") o **una escuela** (equipamiento).

Plan por contrato: Planificación → buscar contrato (marca ÍTEMS/UNIDADES) → escuelas (una o por grupo) → líneas
(código, cantidad, mes previsto) → ✓ hecho (con fecha y nota). Se guarda en `PLAN ENTREGAS` y se cruza con facturas por
**escuela + código** (`claveInst`: "EP 08" = "EP 8"). Escuelas ya facturadas y fuera del plan se suman de un toque.

Entregas en SAE: aparecen **todos** los contratos. Con plan (📋): plan / hecho / facturado / falta por escuela, filtro por
mes. Sin plan (🧾): lo facturado por escuela y mes. Destinos que son un mes ("Junio") se agrupan en
"Sin escuela (la factura dice el mes)".

---

## 8. Reglas para trabajar (las que se usaron hasta ahora)

- Responder en **español rioplatense** (voseo), directo y breve.
- **Acumular pedidos** y aplicar cuando el usuario diga "hacelo / hazlo ahora". Las preguntas se responden sin implementar.
- **Primero en las copias de prueba.** No tocar las planillas originales hasta que lo pidan explícitamente
  ("arrancá con la original"). La original de Noe es **solo lectura**: si hacen falta datos, se copian a la de prueba.
- Mantener el `onEdit` y el menú "Exportar PDF".
- **Nunca afirmar cifras de memoria**: leer la planilla con herramientas.
- Mantener el **Guardián SSO** y los encabezados de `vercel.json` (`AGENTS.md`).
- Probar antes de subir; mandar capturas cuando hay cambios visuales.

---

## 9. Publicar una versión

1. `js/config.js`: subir `VERSION`; si cambió el script, `VERSION_SCRIPT_ACTUAL` (y `VERSION_SCRIPT_MINIMA` solo si la
   página **necesita** el script nuevo para no romperse).
2. Cambiar todos los `?v=X.Y.Z` en `index.html` y `estado.html` (si no, los navegadores mezclan archivos viejos y nuevos).
3. Si cambió el script: subir `VERSION_SCRIPT` en `Codigo.gs`, correr `python3 tools/generar_pagina_noe.py`, y pasarle al
   usuario `Codigo.gs` (SAE) y `apps-script/noe/Pagina.gs` (Noe) para pegar y publicar "Nueva versión".
4. Commit en `main` y push → Vercel publica.

Convención: los cambios en el código se marcan con comentarios `// NUEVO x.y.z:` o `// CAMBIO x.y.z:`.

---

## 10. Cómo probar

- **Modo prueba** (Estado del sistema → Herramientas): usa `SCRIPT_URL_PRUEBA`; franja naranja arriba. El selector de
  planilla (SAE / Noe) aparece en modo prueba.
- **Sin planilla**: copiar el repo a una carpeta, dejar `SCRIPT_URL` y `SCRIPT_URL_PRUEBA` vacías y servir con
  `python3 -m http.server` → datos de `js/demo.js`. El Guardián SSO necesita una sesión en `localStorage`
  (`portal3f_sso_session`) para no bloquear la pantalla en pruebas automáticas.
- **El script sin Google**: se puede correr `Codigo.gs` en Node con un `SpreadsheetApp` simulado (rangos con
  `getValues/setValues/getFormulas`, `insertRowAfter`, `insertColumnBefore`, `deleteRow`) y servirlo como `/exec`
  falso para probar la página de punta a punta con datos reales exportados.
- Antes de subir: `node --check` de cada `.js` y del `.gs` (copiado como `.js`).

---

## 11. Detalles que muerden

- Planillas en **es_AR**: en fórmulas el separador es `;` (y `\` entre columnas de un array).
- Los números de renglón pueden venir como "1,00", "$1,00", "1.00" → usar `claveRen()`; códigos de ítem → `normCodigo()`.
- `BASE UNIDADES` J–N y `GENERAL` son fórmulas: **no escribir ahí**.
- El script **revierte** una factura si falla a mitad de camino (no deja filas sueltas); la página guarda un borrador para corregir.
- La caché del navegador (`facturacion-copia-v…`) hace que la página arranque con lo último leído y después actualice.
- `localStorage` usado: `facturacion-planilla`, `facturacion-modo-prueba`, `facturacion-cola-v…`, `facturacion-copia-v…`,
  `facturacion-borrador…`, `facturacion-plan-pend-<pestaña>`, `facturacion-grupos-<planilla>` (grupos viejos/sin script),
  `facturacion-escuelas-extra`, `facturacion-escuelas-ocultas`, `facturacion-armador-<planilla>`, `facturacion-tab`.
- Nombres de instituciones distintos entre planes y ESCUELAS ("ALADINO" vs "JIM ALADINO", "Udi mm" vs "UDI MI MAMITA"):
  los grupos saltean coincidencias por contención de palabras, pero abreviaturas no se pueden adivinar.

---

## 12. Pendiente / ideas

- **Migrar a las planillas originales** (cuando lo pidan): pegar script 1.16.2, columnas LEYENDA MEMO/ORDEN en FACT U e I,
  celdas de leyenda en memos/órdenes, `RENGLÓN OC` con formato número en las pestañas de pedido, pestaña PEDIDOS,
  configuración regional Argentina, y en Noe conectar `SCRIPT_URL` propia (hoy solo prueba). Ver también README
  "Al mudar los arreglos a la planilla original".
- Limpieza, alarmas y kit escolar en Noe: hoy se arman **a mano como planes** (limpieza = total del contrato por
  institución; alarmas = cantidad 12 meses por institución; kit = kits por institución, composición en el detalle).
  Si se vuelve incómodo, hacer tipos de plan propios (se analizó: limpieza por mes con base + ajuste; alarmas como
  grilla institución × mes; kit con composición).
- En Noe copia: borrar la pestaña "VIEJO (copia del 9-12) LIBRERIA 2" y la factura de prueba 2-123.
- Seguridad de `/exec` (hoy "Cualquier persona"): definir con el equipo del Portal.

---

## 13. Glosario

- **SUM**: número de suministro (expediente de compra). Aparece en el memo ("SUMINISTRO N° 492/26") y en el nombre de la pestaña.
- **OC**: orden de compra, una por proveedor adjudicado. Sin OC no hay contrato en la base ni facturas.
- **Renglón**: línea de un contrato por unidades. **Ítem**: línea de una lista de precios con código.
- **Pliego**: numeración original del pedido (puede diferir del renglón de la OC).
- **Adjudicación**: qué proveedor gana cada renglón. **Fracasado**: renglón sin oferta válida.
- **JM/JIM** jardín municipal · **JI** jardín de infantes · **EP** primaria · **EES** secundaria · **EE** especial ·
  **EPI / UDI** espacios de primera infancia · **CEDEM**, **Envión**, **CFP**, etc.
