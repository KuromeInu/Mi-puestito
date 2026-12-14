# Módulo backend: Inventario

## Qué es

Stock de productos como **libro mayor de movimientos** (ADR-031, `docs/03-modulos/Modulo-Inventario.md`). Ventas y
Compras funcionan sin este módulo; cuando está cargado, se suscribe a los eventos de Ventas y descuenta stock en la misma
transacción que la venta, dentro de un SAVEPOINT (si falla, la venta se guarda igual).

## Qué datos maneja (tablas)

- **`productos`**: `uuid`, nombre único, código de barras opcional, unidad (`unidad` / `kg` / `litro`), precio de venta
  (céntimos), `stock_actual` (milésimas; caché de Σ movimientos), stock mínimo, `foto` opcional (`data:image/` o `https://`) y si vence.
- **`movimientos_inventario`**: `delta` ±, motivo (`venta`, `anulacion_venta`, `compra`, `ajuste`, `merma`, `ingreso`,
  `traslado`), origen (`origen_tipo` + `origen_ref`, único), nota, **`ubicacion_id`** (dónde ocurrió), **`causa`** (solo
  mermas e ingresos), **`vence_el`** (caducidad del lote movido) y **`registrado_por`** (usuario/operario en ventas, compras, ingresos, salidas y traslados). Solo se insertan, nunca se editan.
- **`ubicaciones`** (ADR-060): puestos y estantes. `codigo` fijo para el QR (`MP-UB-0003`), `corto` legible (`P1`,
  `P1-E03`), `nivel` (`puesto` / `estante`), `padre_id` (el puesto del estante), interruptores `vende` / `almacena` (los
  estantes heredan `vende` de su puesto) y `activa`.
- **`traslados`** e **`items_traslado`** (D-57): de dónde a dónde, quién y qué productos. Cada item genera dos
  movimientos `traslado` con el mismo `origen_ref` (el uuid del item): `traslado_salida` (−) en el origen y
  `traslado_entrada` (+) en el destino. Suman cero: el total no cambia.
- **`pendientes_inventariar`**: recepciones de Compras que llegaron sin cantidad en stock (o de un producto que aún
  no existía) y esperan ubicarse en su stand. Al completarlos, admiten `cantidad_regalo` (bonificación/yapa sin costo).

Reglas clave:

- `servicio.registrar_movimiento` es la única función que cambia `stock_actual`, con un incremento atómico en SQL.
- Un origen mueve el stock una sola vez (`UNIQUE(origen_tipo, origen_ref)`): reenviar una venta no descuenta dos veces.
- Vender más de lo que hay **no se rechaza**: el stock queda negativo, se avisa al operador y aparece en `descuadres`.
- El conteo físico (`ajustes`) recibe cuánto HAY **en un puesto** y calcula la diferencia en el servidor, contra el stock
  de ese puesto en ese momento. Un estante cuenta como su puesto.
- **Stock por puesto** = Σ delta de los movimientos del puesto y de sus estantes (`servicio.stock_por_puesto`).
  `stock_actual` sigue siendo el total del negocio.
- **Puesto principal**: el primer puesto activo que vende. Si no hay ninguno (base vacía) se crea el "Puesto 1". Todo lo
  que no dice dónde ocurrió va ahí; las compras sin destino van al primer puesto que almacena.
- **Venta en un puesto sin stock** (D-58): no se bloquea. Si el puesto queda negativo y otro puesto tiene, la respuesta
  dice cuánto trasladar y se publica `aviso.nuevo` para gestor y dueño: uno por producto, puesto y día
  (`origen_ref = falta:<producto>:<puesto>:<día>`), no uno por cada venta.
- **Salida con causa `perdida`**: publica `aviso.nuevo` solo para el dueño.
- Siempre queda al menos un puesto activo que vende; no se desactiva un puesto con mercadería; no hay dos puestos (ni dos
  estantes del mismo puesto) activos con el mismo nombre.
- **Lugar desactivado**: no recibe estantes nuevos, pero un movimiento que llega de la cola con ese lugar se registra
  igual (ya ocurrió), y se puede contar o trasladar desde ahí para dejarlo en cero.
- **Reenvíos**: un traslado repetido responde `200` con el mismo traslado; dos items con el mismo `uuid` en un traslado
  dan `422`.

## Qué acciones permite

| Endpoint | Acción |
|---|---|
| `GET /api/inventario/productos` | Listar (con `bajo_minimo`, `descuadre` y lotes FEFO por stand/vencimiento); filtros `buscar`, `solo_bajo_minimo` |
| `GET /api/inventario/kardex` | Kardex diario cruzado con `productos` y `ubicaciones` (`fecha`, `hora`, stand/puesto, `usuario`, `vence_el`) |
| `GET /api/inventario/codigo/{codigo}` | Consulta best-effort en múltiples catálogos web (Open Food/Beauty/Products/Pet Food Facts y UPCitemdb) para prellenar productos; rechaza códigos internos (`200…`, `MP-…`) y de stand (`MP-UB-…`, `P1…`); tolera ausencia de red |
| `POST /api/inventario/productos`, `PATCH …/{uuid}` | Registrar producto (con stock inicial y foto opcionales), editar datos maestros (rechaza códigos de stand como `codigo_barras`) |
| `GET /api/inventario/productos/{uuid}/movimientos` | Por qué cambió el stock |
| `POST /api/inventario/ajustes` | Conteo físico en un puesto (`ubicacion_uuid` opcional: el principal) |
| `POST /api/inventario/mermas` | Salida sin venta con `causa`: vencido, danado, regalado, consumo_casa, perdida, otro |
| `POST /api/inventario/ingresos` | Entrada sin compra con `causa`: bonificacion, devolucion_cliente, stock_inicial, otro |
| `POST /api/inventario/traslados`, `GET …/traslados` | Registrar un traslado ya hecho (varios productos); historial |
| `GET /api/inventario/ubicaciones` | Puestos y estantes (crea el Puesto 1 si no hay ninguno) |
| `GET /api/inventario/ubicaciones/codigo/{codigo}` | Lo que dice un QR |
| `POST /api/inventario/ubicaciones`, `PATCH …/{uuid}` | Crear o cambiar un puesto (dueño) o un estante (gestor) |
| `GET /api/inventario/descuadres`, `/conciliacion` | Stock negativo; control interno (siempre vacío) |
| `GET /api/inventario/pendientes` | Recepciones pendientes de ubicar en stand (`cantidad_sugerida`, `en_negativo`) |
| `POST /api/inventario/pendientes/{uuid}/completar` | Ubica en stand (`COMPRA`) y suma regalo/yapa opcional (`INGRESO`, causa `bonificacion`) |
| `POST /api/inventario/pendientes/{uuid}/descartar` | Omite un pendiente de la lista (idempotente) |
| `GET /api/inventario/sugerencias-negativos` | Cruza stock negativo contra recepciones pendientes y pedidos cercanos de Compras |

**Permisos** (ADR-059): consultar, cualquier rol. Productos, conteos, ingresos, salidas, traslados y estantes: gestor o
dueño. Crear puestos y cambiar sus interruptores (`vende`, `almacena`, `activa`): solo el dueño. Quien solo vende recibe
`costo_ultimo` vacío: con el precio daría el margen, que es del dueño y del gestor.

## Cómo interactúa la IA

Tiene pantalla (`frontend/src/modules/inventario/`) y el Asistente puede ofrecer el botón "Ir a Inventario", pero el
stock aún no entra en su contexto: ante "¿cuánto arroz me queda?" dice que no lo sabe. Nunca hace un ajuste por su cuenta.
Suscriptores: `venta.item_registrado` (descuenta del `puesto_uuid` de la venta), `venta.item_anulado` (devuelve al mismo
lugar de donde salió) y `compra.item_recibido` (con cantidad entra directo en `destino_uuid` o el primer puesto que
almacena; sin cantidad o con producto inexistente registra un `PendienteInventariar` para ubicar luego). Publica `aviso.nuevo` (traslado, traer de otro puesto, pérdida): si el módulo Avisos no está, no pasa nada.

## Costo, vencimiento y código (D-22)

- `lotes_por_producto` y `_sincronizar_vencimiento`: calculan el stock vivo por `(ubicación, vence_el)` en orden FEFO; al agotarse el lote más antiguo en ventas o salidas, `productos.vence_el` avanza automáticamente al siguiente lote activo.
- `actualizar_costo_y_vencimiento`: al recibir una compra nueva con cantidad, `costo_ultimo = monto ÷ cantidad` y el lote recibido registra `vence_el` en `movimientos_inventario` recalculando `productos.vence_el`.
- `_con_estado` calcula `vence_pronto` (≤ `DIAS_AVISO_VENCE` = 7 días, con stock) y `vencido`.
- `GET /productos?buscar=` también busca por código de barras exacto; `?por_vencer=true` filtra lo que vence pronto.
