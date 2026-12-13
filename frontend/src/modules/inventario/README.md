# Módulo: Inventario (frontend) — pantalla «Productos»

## Qué es

Cuánto hay de cada producto (`docs/03-modulos/Modulo-Inventario.md`). Opcional: Ventas y Compras funcionan sin él. El
stock que manda es el del servidor, Σ movimientos (ADR-031). Nunca se escribe a mano: se cuenta lo que hay y el servidor
calcula la diferencia.

Está en la zona **Gestionar** del menú, con el nombre «Productos» (ADR-066): la ven gestor y dueño. Quien vende ve el
stock al vender, pero no entra aquí.

## Qué datos maneja

- `GET /api/inventario/productos`: se guarda en el dispositivo (`productos`) para abrir la pantalla sin red.
- `GET /api/inventario/productos/{uuid}/movimientos`: el historial, solo con red.
- Cantidades en **milésimas enteras** (`aMilesimas`), igual que el dinero en céntimos: "1.5 kg" es 1500.
  `leerCantidadEscrita` es la única frontera para entradas humanas o dictadas ("2", "1,5", "medio", "medio kilo",
  "un cuarto", "1/2").

## Qué acciones permite

| Acción                             | Botón                                                                                                                                                                                                                                                    |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Registrar un producto              | **Nuevo producto** (escanea o escribe código de barras primero, valida sugerencia web o completa manual y toma foto opcional) → **Guardar producto** → opcional **Inventariar en un stand**                                                              |
| Inventariar en stand               | **Inventariar en stand** (`InventariarEnStand`) → escanear QR del stand → escanear unidades o ingresar cantidad + regalo/yapa opcional + caducidad → **Guardar inventariado**                                                                            |
| Regularizar pendientes y negativos | Tarjeta **Pendientes de inventariar** (`inventario.pendientes`, con **Ubicar en stand**, **Crear producto** u **Omitir**) y avisos en productos negativos (`inventario.sugerencia-negativo-<uuid>`) con **Asociar y ubicar en stand** o **Ir a Compras** |
| Etiquetas de códigos               | **Etiquetas de códigos** (`VistaEtiquetasCodigos`) → imprime etiquetas EAN-13 / Code 128B y comodines internos (`200…`) para productos sin código de fábrica                                                                                             |
| Ver movimientos del día            | **Kardex diario** (`KardexDiario`): filtro por fecha, stand, producto u operario                                                                                                                                                                         |
| Corregir el stock con la vista     | **Contar lo que hay** → **Guardar conteo**                                                                                                                                                                                                               |
| Algo salió sin venderse            | **Salida sin venta** → causa → **Guardar salida**                                                                                                                                                                                                        |
| Precio de venta y aviso            | **Cambiar precio o mínimo** → **Guardar cambios**                                                                                                                                                                                                        |
| Por qué cambió el stock            | **Ver historial**                                                                                                                                                                                                                                        |
| Ver lo que se acaba                | **Solo lo que queda poco**                                                                                                                                                                                                                               |

Todo se guarda sin red y se envía por la cola (`sincronizacion/cola.ts`); el stock se refleja al instante y el servidor
lo confirma.

Por puestos (ADR-060): el conteo y la salida van al puesto de este celular (`stores/puesto.ts`); sin puesto elegido, al
principal. La tarjeta muestra cuánto hay en cada puesto cuando hay más de uno con mercadería
(`inventario.por-puesto-<uuid>`), y el historial dice la causa, el lugar (`P1-E02`) y quién lo anotó. `almacen.ts`
también ofrece `ingreso(...)` y `stockEnPuesto(...)`, que usan las pantallas de `modules/gestion/`. Las causas están en
`causas.ts`.

## Cómo debe interactuar la IA

- Puede llevar al operador aquí con `ACCION: ir_a inventario`. Hoy no ve el stock (no está en su contexto): no debe
  decir cuánto queda de nada.
- Nunca cuenta ni registra salidas ni productos por su cuenta. Puede dejar llenada una salida o la ficha de **Nuevo producto** (`formulario.tipo === 'producto'`, con consulta web automática si trae código y confirmación con «guárdalo») solo para gestor o dueño.
- Los `data-ai-id` son `inventario.*`; los de cada producto llevan su `uuid`: `inventario.contar-<uuid>`.

## Límites conocidos

- Sin costo desde la última compra (pendiente del módulo); las alertas de vencimiento están cubiertas por `vence_el`.
- La consulta web por código de barras requiere red solo para autocompletar desde Open Food Facts; crear, editar y tomar foto del producto funcionan 100% offline.
- Las ventas descuentan stock solo si el operador elige el producto del inventario al venderlo (`FormularioProducto`);
  con texto libre no se toca el stock.

## Costo, vencimiento, código de barras y foto (D-22)

- La tarjeta muestra los lotes activos por stand y fecha de vencimiento (`inventario.lotes-<uuid>`), dice cuánto costó en la última compra y cuánto se gana por unidad, y avisa "Vence el …: véndelo primero"
  o "Venció el …" con palabras (`inventario.vence-pronto-<uuid>`, `inventario.vencido-<uuid>`).
- **Cambiar precio, mínimo, código o vencimiento** (`inventario.precio-vence`, `inventario.precio-codigo`, `inventario.generar-codigo-<uuid>`) edita la fecha (vaciarla la borra) o asigna un código escaneado o interno (`200…`).
- **Solo lo que vence pronto** (`inventario.por-vencer`) filtra; el buscador acepta el código de barras y **Nuevo
  producto** parte del campo `inventario.codigo-barras` con lector por cámara (celular o webcam de laptop), USB/Bluetooth o botón **Generar código interno** (`inventario.generar-codigo`), consulta sugerencia web cuando hay red (omitiendo códigos internos `200…`) para que el operador confirme (`Sí, usar estos datos` / `No, escribirlo yo`), y agrupa el botón de cámara (`TomarFoto`) junto al campo **Nombre** (debajo va la miniatura si hay foto, y en `AccionProducto` junto a los botones de guardado). Además, **Etiquetas de códigos** (`inventario.ver-etiquetas`) imprime la hoja de etiquetas y comodines desde el navegador. Tanto **Nuevo producto** como la búsqueda/filtros viven en tarjetas separadas.
