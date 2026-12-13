# Módulo backend: Ventas

## Qué es

API y reglas de `docs/03-modulos/Modulo-Ventas.md`: órdenes activas en paralelo, fiado con deuda derivada y venta
rápida. Independiente de los demás módulos: no valida stock y no tiene claves foráneas hacia Inventario ni Compras.
Las reglas viven en `servicio.py`; `router.py` solo traduce a HTTP.

## Qué datos maneja (tablas)

- **`clientes`**: `uuid`, nombre (indexado), teléfono (dato personal), límite de crédito opcional en céntimos (`NULL` =
  libre).
- **`ventas`**: `uuid`, tipo (`orden_activa` / `fiado` / `venta_rapida`), cliente (obligatorio en fiado), nombre de la
  orden, estado (`abierta` / `pagada_cerrada` / `fiada` / `pendiente_formalizar`), `monto_total` en céntimos, método de
  pago, fechas de apertura y cierre, y **`puesto_uuid`**: el puesto donde se vendió (D-58). Es texto, sin clave
  foránea: Ventas funciona aunque Inventario no esté cargado.
- **`items_venta`**: `uuid`, producto, cantidad en texto libre, monto, y opcionalmente `producto_uuid` + `cantidad_num`
  para que Inventario descuente stock.
- **`pagos`**: `uuid`, pagos de ventas y abonos a cuenta (`venta_id` NULL). Desde ADR-073 (migración 0011) un Pago puede quedar **ANULADO**: nunca se borra físicamente; guarda `motivo_anulacion`, `anulado_en` y `anulado_por` (auditoría). Caja y deuda solo cuentan Pagos `VALIDO`.
- **`ventas`** además lleva `estado_anulacion` (NULL / `anulada`) para marcar una venta cuya cobro fue anulado y volvió a `abierta`.

Reglas clave (ver `.ai-context/01-logica-sistema.md`):

- `monto_total` de una orden o fiado es SIEMPRE Σ items, calculado aquí. La venta rápida conserva lo cobrado y su
  detalle debe cuadrar al formalizar.
- Deuda = Σ ventas `fiada` − Σ abonos. Nunca se guarda un saldo.
- Toda escritura es idempotente por `uuid` (201 si creó, 200 si ya existía).
- Lo que ya ocurrió (un fiado sobre el límite) se guarda y devuelve un **aviso**, no un error.
- Agregar o quitar un item publica `venta.item_registrado` / `venta.item_anulado` en `eventos.py`, con el `puesto_uuid`
  de la venta: Inventario descuenta de ese puesto. Si queda negativo, el aviso dice de qué otro puesto traer.
- Cualquier rol puede vender (ADR-059).
- **Estado de cuenta (Orden 15.4):** `GET /api/ventas/clientes/{uuid}/cuenta?limite&desde` funde los fiados (con sus
  items) y los abonos `VALIDO` sin `venta_id` — la misma definición de la deuda derivada — y devuelve cada movimiento con
  el `saldo_despues`. El `monto` viaja sin signo (el sentido lo da `tipo`); `saldo_despues` sí lleva signo (negativo =
  saldo a favor). El saldo se acumula desde el inicio de la cuenta, así que la página 2 no reinicia en 0. Paginación
  offset del módulo; cliente inexistente → `404`.
- **Anulación de cobro (ADR-073):** `anular_cobro` deja el Pago en `ANULADO`, devuelve el stock con eventos `venta.item_anulado`, marca la venta `anulada` y la reabre (`abierta`). Exige motivo y queda registrado quién y cuándo. La idempotencia por uuid ya no trata un Pago `ANULADO` como re-cobro silencioso: re-cobrar requiere un uuid nuevo.

## Qué acciones permite

| Endpoint | Acción |
|---|---|
| `GET /api/ventas/`, `/abiertas`, `/{uuid}` | Listar, panel de órdenes abiertas, detalle |
| `POST /api/ventas/` | Abrir orden activa o fiado; registrar venta rápida ya cobrada |
| `POST /api/ventas/{uuid}/items`, `DELETE …/items/{item}` | Agregar o quitar productos |
| `POST /api/ventas/{uuid}/cobrar`, `/fiar`, `/formalizar` | Cerrar cobrando, a crédito, o completar una venta rápida |
| `POST /api/ventas/{uuid}/anular_cobro` | Anular el cobro de una venta pagada (cualquier rol autenticado; ADR-073) |
| `DELETE /api/ventas/{uuid}` | Anular una orden abierta sin productos |
| `GET/POST/PATCH /api/ventas/clientes…`, `GET /api/ventas/clientes/{uuid}/cuenta`, `GET /api/ventas/fiados`, `POST /api/ventas/abonos` | Clientes, estado de cuenta movimiento a movimiento, quién debe, abonos |

Contrato completo: `.ai-context/06-api-mcp.md`.

## Cómo interactúa la IA

El Asistente no llama a estos endpoints: lee el resumen del Dashboard (que agrega estas tablas) para responder "¿cuánto
me debe la Sra. Flora?" o "¿qué órdenes siguen abiertas?", y puede sugerir el botón "Ir a Ventas" o "Ir a Fiados". Nunca
cobra, fía ni registra por su cuenta.
