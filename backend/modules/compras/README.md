# Módulo backend: Compras y Proveedores

## Qué es

API y modelo de datos de `docs/03-modulos/Modulo-Compras.md`: proveedores,
órdenes de pedido y recepción de mercadería (checklist). Independiente de los
demás módulos (sin claves foráneas cruzadas).

## Qué datos maneja (tablas)

- **`proveedores`** — nombre y empresa (indexados, se buscan por texto), RUC
  (opcional, 11 dígitos, **único**: evita registrar dos veces al mismo
  proveedor), teléfono, categoría. El proveedor puede registrarse a sí mismo
  desde la tablet.
- **`ordenes_compra`** — proveedor, estado (`borrador → pendiente → en_camino →
  recibida → cerrada`), fecha estimada de llegada (alimenta la proyección del
  Dashboard, indexada junto al estado), `monto_total` planificado y
  `monto_real` recalculado tras el checklist de recepción.
- **`items_orden_compra`** — producto (nombre único en el sistema), cantidad en
  texto libre ("2 packs"), monto total del ítem (no precio unitario en esta
  fase), estado de recepción (`pendiente / recibido / no_recibido / cambiado`)
  y, si hubo cambio, el sustituto con su monto. Se borran en cascada junto con
  su orden.

Fechas en UTC (tipo `FechaHoraUTC`, siempre con zona); la zona horaria
(America/Lima) se aplica al presentar.

## Qué acciones permite

| Endpoint | Estado |
|---|---|
| `GET /api/compras/proveedores?busqueda=` | Lista proveedores; busca por nombre, empresa o RUC |
| `POST /api/compras/proveedores` | Alta idempotente por `uuid`. Un RUC ya registrado devuelve ese proveedor (`200`) y el uuid nuevo queda como alias (`alias_proveedores`, D-25) |
| `GET /api/compras/proveedores/{uuid}/frecuentes` | Lo que más se le pide, según sus últimas órdenes |
| `GET /api/compras/ordenes?estado=` | Órdenes con items, paginada, sin N+1 |
| `POST /api/compras/ordenes` | Nuevo pedido; el total lo calcula el servidor |
| `PATCH /api/compras/ordenes/{uuid}/estado` | Borrador → Pendiente → En camino, solo hacia adelante |
| `POST /api/compras/ordenes/{uuid}/recepcion` | Checklist: recalcula `monto_real` y publica `compra.item_recibido` (con `monto`, `cantidad`, `vence_el` del lote y `destino_uuid`, el puesto que recibe: Inventario guarda el costo, el vencimiento y en qué puesto entró, D-22, D-63) |
| `POST /api/compras/ordenes/{uuid}/cerrar` | De Recibida a Cerrada. Con `{medio}` publica `compra.pagada` y Gastos lo anota (D-24) |

**Permisos** (ADR-059, ADR-066): todo el módulo es de la zona Gestionar, para gestor o dueño (`solo_gestor` en el router).

Toda escritura admite reenvío de la cola offline (ADR-032). Una recepción ya confirmada
no se reescribe: reenviarla igual no hace nada y cambiarla da `409`, porque ya movió stock.
Inventario suma lo recibido solo si llega `cantidad_stock` ("2 packs" no dice cuántas unidades
son) y busca el producto por nombre; si no está o falla, la recepción se guarda igual.

## Cómo interactúa la IA

El AI Companion consulta estos endpoints para responder preguntas como
"¿cuánto le debo pagar a Distribuidora Norte?" o "¿qué pedidos llegan mañana?".
El monto a pagar de una orden recibida es `monto_real` (lo efectivamente
recibido), no `monto_total`.
