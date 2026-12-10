# Módulo: Inventario

#modulo #fase2

> ⚠️ Independiente de Compras y Ventas: ellos funcionan sin él. Al activarse, **enriquece** automáticamente a los demás.

## Registro de producto

- **Código de barras** → nombre automático desde base de datos pública de productos.
- **Sin código (ej. arroz a granel):** foto + categoría + nombre manual.
- Datos: nombre, cantidad, **precio de venta**, unidad (unidad / kg / litro), ¿tiene vencimiento?
- **Costo:** calculado desde la última orden de compra ([[Modulo-Compras]]). Si no hay compra registrada, queda pendiente hasta la próxima.

## Fechas de vencimiento

- Si el producto vence: registrar fecha.
- Alertas configurables al acercarse (3 / 7 / 15 días).

## Precios

- **Por peso:** se registra el precio por kg una vez; en [[Modulo-Ventas]] solo se digita el peso.
- **Cambio de precio:** se edita y se confirma como "precio nuevo" → todas las ventas futuras lo usan. Historial de precios guardado.

## Puestos, estantes y traslados (hecho 2026-12-10)

- El negocio puede tener varios **puestos**. Cada uno tiene dos interruptores: **vende** y **almacena** (pueden estar los
  dos). Solo el dueño los cambia, y cambiarlos no altera la historia.
- Cada **estante** pertenece a un puesto y lleva una etiqueta con QR (código fijo) y un texto como `P2-E03 · Arroces`.
- Cada movimiento de stock dice en qué puesto o estante ocurrió. El stock total del producto sigue igual; el de un
  puesto es la suma de sus movimientos.
- **Traslado:** sale de un puesto o estante y entra en otro (dos movimientos).
- Una venta nunca se bloquea: si el puesto no tenía stock suficiente, queda en negativo y se avisa al gestor y al
  dueño con el traslado ya sugerido (un aviso por producto, puesto y día).
- Cada celular elige su puesto al empezar (lo toca o escribe el código que está bajo el QR) y lo recuerda. Con un solo
  puesto que vende no pregunta. Escanear el QR con la cámara queda pendiente.
- Las etiquetas QR de puestos y estantes se imprimen desde la pantalla **Puestos y estantes**.

## Zona Gestionar (hecho 2026-12-10)

Todo lo que cambia el stock sin vender va en una zona aparte de la que usa la vendedora, visible solo para los roles
**gestor** y **dueño** (decisiones 59 y 66 de [[Decisiones-Tecnicas]]):

| Apartado | Qué hace |
|---|---|
| Productos | Alta, precio, mínimo, vencimiento |
| Ingresos | Recibir compras de un proveedor ([[Modulo-Compras]]) eligiendo dónde entra; ingresos sin compra: bonificación, devolución de un cliente, stock inicial |
| Salidas sin venta | Merma con causa: vencido, dañado, regalado, consumo de la casa, pérdida (la pérdida avisa solo al dueño) |
| Traslados | De un puesto o estante a otro, varios productos a la vez; funciona sin red |
| Conteos | En Productos, «Contar lo que hay», por puesto |
| Puestos y estantes | Alta, interruptores (solo dueño) y etiquetas |

La vendedora ve el stock al vender, pero no lo cambia ni ve el costo; puede usar "Avisar al dueño" si algo se dañó. Los
roles son escalonados: el gestor también vende y el dueño puede todo. Ver [[Despliegue-En-El-Puesto]].

## Relación con proveedores

- Un producto ↔ uno o más proveedores.
- Al crear una orden, el sistema sugiere qué pedir a ese proveedor según stock bajo.

## Estado

- Fase: **2 del producto** (base técnica adelantada).
- **Avance:** backend completo como libro mayor de movimientos (decisión 31 de [[Decisiones-Tecnicas]]): productos,
  stock que se descuenta solo al vender con `producto_uuid` (si [[Modulo-Ventas]] lo envía), conteo físico, mermas,
  descuadres y conciliación. Ver `backend/modules/inventario/README.md`.
- **Pantalla (2026-11-07):** alta de productos, stock con "Queda poco" y "Descuadre", conteo, merma, precio y mínimo,
  historial, todo sin red. Las compras recibidas suman al stock si se dice cuánto ([[Modulo-Compras]]).
- **Ventas (2026-11-07):** al vender se puede elegir un producto del inventario; la cantidad descuenta el stock y el
  precio sugiere el monto ([[Modulo-Ventas]]).
- **Pendiente:** alertas de vencimiento, costo desde la última compra, código de barras y sugerencia de pedido por stock
  bajo.

- **Hecho (2026-11-17, D-22):** costo de la última compra y ganancia por unidad; vencimiento del lote más antiguo con
  aviso en Inventario y en la [[Modulo-Dashboard]]; búsqueda por código de barras (lector USB o Bluetooth). Pendiente:
  escanear con la cámara (D-30).
