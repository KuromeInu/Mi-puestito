# Módulo: Gestionar mercadería (frontend)

## Qué es

Las pantallas de la zona **Gestionar** del menú (ADR-066) que mueven la mercadería sin vender ni comprar. Las ven gestor
y dueño; quien vende no las ve, para no confundirse. No tiene backend propio: usa el de Inventario
(`/api/inventario/...`). Productos (`modules/inventario`) y Compras (`modules/compras`) están en la misma zona.

| Pantalla           | Archivo                         | Para qué                                                                                                                                                                                      |
| ------------------ | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Puestos y estantes | `Puestos.tsx`                   | Crear puestos (dueño) y estantes (gestor); interruptores Vende / Almacena (dueño); etiquetas QR                                                                                               |
| Ingresos           | `Movimientos.tsx` → `Ingresos`  | Lo que entra sin comprarlo: bonificación, devolución de un cliente, lo que ya había                                                                                                           |
| Salidas sin venta  | `Movimientos.tsx` → `Salidas`   | Vencido, dañado, regalado, para la casa, pérdida (esta avisa solo al dueño)                                                                                                                   |
| Traslados          | `Movimientos.tsx` → `Traslados` | Lista de productos que pasó de un puesto/estante a otro, pestaña **Mínimos por trasladar** (productos agotados o en mínimo en puesto de ventas con posición exacta en otro stand) e historial |

## Qué datos maneja

- `ubicaciones` (puestos y estantes): se guardan en el dispositivo (`base-local.ts`, tabla `ubicaciones`) para elegir
  origen y destino sin red.
- Productos: los del almacén de Inventario.
- Traslados: los últimos 30, solo con red.

## Qué acciones permite

- **Mínimos por trasladar al puesto de ventas** (`reposicion.ts`): calcula productos con stock `<= stock_minimo` (o agotados) en puestos con `vende: true` que tienen stock disponible en otros stands o estantes (`lotes` FEFO y `stock_por_puesto`), mostrando su posición exacta (`P2-E01 · Estante 1 (Almacén)`) y un botón **Preparar traslado** para precargar origen, producto y destino.
- **Sin red** (van a la cola, como una venta): ingresos, salidas y traslados. Cada uno lleva su `uuid`: reenviar no
  duplica.
- **Con red**: crear o cambiar puestos y estantes. El código del QR (`MP-UB-0003`) lo da el servidor y no se repite.
- **Ver etiquetas QR** → **Imprimir etiquetas**: imprime desde el navegador una hoja con el QR de cada puesto y estante
  (el QR lleva solo el código fijo; debajo, el texto `P1-E02 · Arroces (Puesto 1)`). Al imprimir se esconden el menú y
  la barra. La impresión en la etiquetadora térmica va en la rama de equipos conectados.

## Cómo debe interactuar la IA

- `data-ai-id`: `puestos.*`, `ingresos.*`, `salidas.*`, `traslados.*`. Los lugares se nombran por su código corto:
  `traslados.origen.lugar-P1`, `salidas.lugar-P1-E02`.
- El Asistente solo ofrece estas pantallas a gestor y dueño (`ROL_DE_PANTALLA` en el backend). Nunca registra un
  traslado, ingreso o salida por su cuenta.

## Límites conocidos

- El QR se lee escribiendo su código; escanearlo con la cámara del celular queda pendiente (D-67).
- Un traslado se registra cuando ya se hizo; "pedido de reposición" en dos pasos (enviado / recibido) queda para el
  módulo Reposición (ADR-060, punto 6).
