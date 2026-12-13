# Módulo: Ventas (frontend)

## Qué es

Pantalla de ventas (`docs/03-modulos/Modulo-Ventas.md`): órdenes activas en paralelo, fiado, venta rápida y su detalle
posterior. Funciona **sin conexión**: cada acción cambia la pantalla al instante, se guarda en el dispositivo y se envía
cuando hay red (ADR-032).

## Qué datos maneja

- `almacen.ts` (Zustand): órdenes abiertas, ventas rápidas por completar, clientes buscados y avisos del servidor.
  Persiste las órdenes abiertas en IndexedDB para abrir la app sin red.
- Toda escritura genera un `uuid` en el dispositivo y pasa por `sincronizacion/cola.ts`. La respuesta del servidor
  reemplaza a la versión local cuando ya no quedan cambios pendientes de esa venta.
- Montos en céntimos enteros; lo que escribe o dicta el operador ("12,50", "S/ 12", "12 soles") se lee con
  `leerMontoEscrito` (única frontera).
- Uso local de productos del inventario (`usoProductos` en `localStorage` por proyecto): cuenta cada producto agregado en
  el dispositivo para ordenar los más vendidos sin depender de red.
- El contrato del estado de cuenta del cliente ya está en `api/contrato.ts`: `MovimientoCuentaCable` /
  `MovimientoCuenta` y `leerMovimientoCuenta()` (Orden 15.4). `monto` sin signo; `saldoDespues` con signo (negativo =
  saldo a favor). La pantalla de Fiados lo consume cuando se implemente la vista detalle.

## Qué acciones permite

| Acción                                             | Botón                                                                      |
| -------------------------------------------------- | -------------------------------------------------------------------------- |
| Abrir una orden (con nombre opcional: "Mesa 2")    | **Nueva orden**                                                            |
| Abrir un fiado eligiendo o registrando al cliente  | **Nuevo fiado**                                                            |
| Registrar solo el monto cobrado                    | **Venta rápida** → **Cobré en efectivo** / **Cobré con Yape o Plin**       |
| Cambiar de orden con un toque                      | Pestañas de órdenes abiertas                                               |
| Agregar / quitar productos                         | **Agregar producto** / **Quitar**                                          |
| Cerrar la orden                                    | **Cobrar en efectivo**, **Cobrar con Yape o Plin**, **Fiar a un cliente**  |
| Anular una orden vacía                             | **Anular esta orden**                                                      |
| Deshacer un cobro (10 s)                           | Toast inferior **Deshacer** (ADR-073); sin auto-salto a la siguiente orden |
| Deshacer quitar un producto (10 s)                 | Toast inferior **Deshacer**                                                |
| Completar una venta rápida (debe sumar lo cobrado) | **Completar el detalle** → **Guardar el detalle**                          |

Los avisos del servidor (límite de crédito, stock negativo) y las operaciones rechazadas se muestran en palabras, con
**Entendido**.

**Dinero a prueba de errores (ADR-073).** Al cobrar genera un `uuidCobro` idempotente, muestra el toast «Cobrado S/ X · cliente» con **Deshacer** (10 s, en la barra superior) y **no** salta automáticamente a la siguiente orden. Si el monto alcanza el umbral del dueño (Ajustes, default S/ 100), antes pide una confirmación grande (`ConfirmacionCobro.tsx`) con el foco en «No, corregir». Si el cobro aún está pendiente en la cola, deshacer lo retracta; si ya salió al servidor, deshace con la operación compensadora `POST /anular_cobro`. Quitar un producto también anuncia Deshacer por el mismo canal.

## Cómo interactúa la IA

`data-ai-id`: `ventas`, `ventas.nueva`, `ventas.nuevo-fiado`, `ventas.rapida`, `ventas.ordenes`,
`ventas.pestana-<uuid>`, `ventas.orden-<uuid>` y sus `.cobrar-efectivo`, `.cobrar-yape`, `.fiar`, `.anular`,
`.quitar-<item>`, `.total`; formularios `ventas-orden-<uuid>.producto|cantidad|monto|agregar`,
`ventas-orden-<uuid>.producto.hablar|monto.hablar`, `ventas-orden-<uuid>.mas-vendidos`,
`ventas-orden-<uuid>.mas-vendido-<producto_uuid>`, `ventas-orden-<uuid>.ver-todos`,
`ventas.venta-rapida.*` (incluye `ventas.venta-rapida.monto.hablar`),
`ventas.selector-cliente.*` (incluye `ventas.selector-cliente.buscar.hablar`), `ventas.rapidas`,
`ventas.rapida-<uuid>.*`. El Asistente puede sugerir "Ir a Ventas" y explicar los pasos; nunca toca estos botones por el
operador.

**Orden llenada por el Asistente (ADR-049).** `BorradorAsistente.tsx` muestra, arriba de todo, la orden que el Asistente
llenó (`stores/borradorAsistente.ts`): nombre de la orden, y por producto nombre, cantidad y precio, todo editable.
**Guardar orden** la crea con `abrirOrden` + `agregarItem`, igual que a mano y sin red, oculta la tarjeta de llenado y
muestra un aviso de éxito (`Orden guardada`, visible 10 s o hasta tocar **Entendido**, y confirmado también en el hilo
del Asistente); **Descartar** la quita. Cada línea se enlaza con su producto del inventario por nombre
(`inventario/nombres.ts`) y, si falta el precio, propone el suyo.
`data-ai-id`: `ventas.borrador-asistente`, `ventas.borrador-nombre-orden`, `ventas.borrador-nombre|cantidad|precio-<n>`,
`ventas.borrador-guardar`, `ventas.borrador-descartar`, `ventas.borrador-guardado`,
`ventas.borrador-guardado-cerrar`.

## Productos del inventario y dictado por voz

- Debajo de **Producto** aparecen hasta 6 productos más vendidos del inventario como botones tocables (`*.mas-vendidos`),
  ordenados offline-first por uso local y stock positivo, más **Ver todos** (`*.ver-todos`) si hay más.
- Al escribir el producto aparecen los del inventario que coinciden (`ventas-*.sugerido-N`). Al elegir uno, la cantidad
  se pide en su unidad (acepta decimales, unidades y fracciones habladas como "medio kilo", "un cuarto", "1/2"), el monto
  se sugiere con su precio y se puede cambiar. El ítem lleva `producto_uuid` y `cantidad_num`, y el servidor descuenta el
  stock; quitar el ítem lo devuelve. Sin inventario, o sin elegir, todo funciona como antes.
- Los campos **Monto** (en orden y en venta rápida) y **Cliente** ofrecen el botón **Hablar** (reutiliza
  `dictado.ts` cuando el navegador lo soporta) para llenar el campo sin enviar el formulario automáticamente; en **Producto** se elige tocando, escribiendo o escaneando.
