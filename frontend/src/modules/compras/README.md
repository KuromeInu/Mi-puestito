# Módulo: Compras (frontend)

## Qué es

Pedidos a proveedores, de la orden a la recepción (`docs/03-modulos/Modulo-Compras.md`). Offline-first igual que Ventas:
cada acción cambia la pantalla al instante, se guarda en IndexedDB y se encola; el total que manda es el del servidor.

## Qué datos maneja

- `GET /api/compras/ordenes` (sin las cerradas) y `GET /api/compras/proveedores`: se guardan en el dispositivo
  (`ordenesCompra`, `proveedores`) para abrir la pantalla sin red.
- `GET /api/compras/proveedores/{uuid}/frecuentes`: sugerencias al armar un pedido. Sin red el pedido se arma igual.
- `GET /api/inventario/productos`: solo para saber si preguntar cuánto entra al stock. Inventario es opcional.
- `GET /api/inventario/ubicaciones`: si hay más de un lugar, la recepción pregunta **¿Dónde se descarga?** (ADR-066). Por
  defecto, el puesto de este celular. Se envía como `destino_uuid`; sin la lista (o sin red) el servidor usa el primer
  puesto que almacena.

Compras está en la zona **Gestionar**: la usan gestor y dueño (el servidor responde 403 a quien solo vende).

## Qué acciones permite

| Acción                  | Botón                                                                                                                                               |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Armar un pedido         | **Nuevo pedido** → **Agregar al pedido** → **Guardar pedido**                                                                                       |
| Dejarlo sin confirmar   | **Guardar como borrador** → **Confirmar pedido**                                                                                                    |
| Registrar un proveedor  | **Registrar proveedor nuevo** (se le puede pasar la tablet)                                                                                         |
| Marcar que ya salió     | **Ya viene en camino**                                                                                                                              |
| Revisar lo que llegó    | **Llegó este pedido** → escanear QR o elegir stand destino → escanear unidades o marcar **Llegó / No llegó / Cambió** + fecha de caducidad por lote |
| Saldar con el proveedor | **Ya le pagué en efectivo** / **Ya le pagué con Yape** (la caja lo descuenta, D-24)                                                                 |

## Cómo debe interactuar la IA

- Puede llevar al operador aquí con `ACCION: ir_a compras`; nunca confirma una recepción por su cuenta.
- Los `data-ai-id` son `compras.*`. Los de cada pedido llevan su `uuid`: `compras.llego-<uuid>`. El lugar de descarga:
  `compras.recepcion-destino-<corto>` (`P2`, `P1-E03`).
- El monto "A pagar por lo que llegó" es el `monto_real` del servidor una vez sincronizado.

## Límites conocidos

- El RUC se escribe a mano: la búsqueda en SUNAT necesita un servicio externo que aún no se ha elegido.
- Una recepción confirmada no se reescribe, porque ya movió stock. Un error se corrige con un ajuste de Inventario.
