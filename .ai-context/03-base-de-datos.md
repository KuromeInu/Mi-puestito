# 03 · Base de datos

> Modelo entidad-relación y diccionario de datos. Última revisión: 2026-12-12 (migraciones 0010 y 0011, Orden 11).
> Fuente de verdad del esquema: `backend/modules/*/models.py`; historial en `backend/migraciones/versions/` (0001–0011).
> Un archivo SQLite **por proyecto** (`mi_puestito_demo.db`, `mi_puestito_<real>.db`), mismo esquema en cada uno.
> `backend/tests/test_migraciones.py` falla si un modelo cambia sin su migración.

## 1. Diagrama ER

```mermaid
erDiagram
    CLIENTES ||--o{ VENTAS : "fiado / orden con nombre"
    CLIENTES ||--o{ PAGOS : "abono a cuenta"
    VENTAS ||--o{ ITEMS_VENTA : "cascade delete"
    VENTAS ||--o{ PAGOS : "cascade delete"
    PROVEEDORES ||--o{ ORDENES_COMPRA : "emite"
    PROVEEDORES ||--o{ ALIAS_PROVEEDORES : "mismo RUC, otro uuid"
    ORDENES_COMPRA ||--o{ ITEMS_ORDEN_COMPRA : "cascade delete"
    PRODUCTOS ||--o{ MOVIMIENTOS_INVENTARIO : "libro mayor"
    ORDENES_COMPRA |o..o| GASTOS : "orden_compra_uuid, SIN clave foránea"
    PRODUCTOS |o..o{ ITEMS_VENTA : "producto_uuid, SIN clave foránea"

    CLIENTES {
        int id PK
        string uuid UK "del dispositivo"
        string nombre "idx"
        string telefono "dato personal"
        int limite_credito "céntimos; NULL = libre"
        datetime creado_en "UTC"
        datetime actualizado_en "UTC; LWW"
    }
    VENTAS {
        int id PK
        string uuid UK "del dispositivo"
        enum tipo "orden_activa|fiado|venta_rapida"
        int cliente_id FK "obligatorio si fiado"
        string nombre_orden
        enum estado "abierta|pagada_cerrada|fiada|pendiente_formalizar"
        int monto_total "céntimos; Σ items (servidor)"
        enum metodo_pago "efectivo|yape_plin"
        datetime abierta_en "UTC"
        datetime cerrada_en "UTC"
        enum estado_anulacion "cobro_anulado; NULL = nunca anulada (0011)"
    }
    ITEMS_VENTA {
        int id PK
        string uuid UK
        int venta_id FK
        string nombre_producto
        string cantidad "texto libre"
        int monto "céntimos"
        string producto_uuid "opcional, idx"
        int cantidad_num "milésimas"
    }
    PAGOS {
        int id PK
        string uuid UK
        int venta_id FK "nullable"
        int cliente_id FK "nullable; uno de los dos"
        int monto "céntimos, > 0"
        enum metodo_pago
        datetime creado_en "UTC"
        enum estado "valido|anulado; idx (0011)"
        string motivo_anulacion "máx. 500; solo si anulado"
        datetime anulado_en "UTC; solo si anulado"
        string anulado_por "usuario; solo si anulado"
    }
    PROVEEDORES {
        int id PK
        string uuid UK
        string nombre "idx"
        string empresa "idx"
        string ruc UK "11 dígitos SUNAT"
        string telefono
        string categoria
        datetime creado_en
    }
    ALIAS_PROVEEDORES {
        string uuid PK "del dispositivo que lo registró sin red"
        int proveedor_id FK "cascade delete"
        datetime creado_en
    }
    ORDENES_COMPRA {
        int id PK
        string uuid UK
        int proveedor_id FK
        enum estado "borrador..cerrada"
        date fecha_estimada_llegada
        int monto_total "céntimos"
        int monto_real "céntimos, tras checklist"
        text notas
        datetime creado_en
        datetime actualizado_en
    }
    ITEMS_ORDEN_COMPRA {
        int id PK
        string uuid UK
        int orden_compra_id FK
        string nombre_producto
        string cantidad
        int monto "céntimos"
        enum estado_recepcion "pendiente|recibido|no_recibido|cambiado"
        string producto_sustituto
        int monto_sustituto "céntimos"
    }
    PRODUCTOS {
        int id PK
        string uuid UK
        string nombre UK
        string codigo_barras UK "nullable"
        enum unidad "unidad|kg|litro"
        int precio_venta "céntimos"
        int stock_actual "milésimas; caché de Σ movimientos"
        int stock_minimo "milésimas"
        bool tiene_vencimiento
        int costo_ultimo "céntimos, última compra"
        date vence_el "lote que vence primero"
        datetime creado_en
        datetime actualizado_en
    }
    APERTURAS_CAJA {
        int id PK
        string uuid UK
        date dia UK "día peruano"
        int efectivo_inicial "céntimos, >= 0"
        int yape_inicial "céntimos, >= 0"
        datetime creado_en
        datetime actualizado_en
    }
    GASTOS {
        int id PK
        string uuid UK "del dispositivo"
        int monto "céntimos, > 0"
        enum medio "efectivo|yape_plin"
        enum ambito "puesto|hogar"
        enum categoria "proveedor|alquiler|servicios|transporte|alimentacion|educacion|otros"
        string descripcion
        string orden_compra_uuid UK "solo el pago de un pedido"
        datetime creado_en "UTC, idx"
    }
    MOVIMIENTOS_INVENTARIO {
        int id PK
        int producto_id FK
        int delta "milésimas, distinto de 0"
        enum motivo "venta|anulacion_venta|compra|ajuste|merma"
        string origen_tipo "item_venta|ajuste|merma|stock_inicial…"
        string origen_ref "uuid del origen"
        string nota
        datetime creado_en "UTC, idx"
    }
    AJUSTES_PROYECTO {
        int id PK
        string proyecto_uuid UK "idx único"
        int umbral_confirmacion_cobro "céntimos; default 10000"
        int tope_venta_rapida "céntimos; default 50000"
        datetime creado_en "UTC"
        datetime actualizado_en "UTC"
    }
```

## 2. Fuera de la base de datos

> **Datos de práctica (`datos_demo.py`).** La demo siembra ventas, fiados, pedidos y, desde el 2026-11-08, **7 productos**
> en `productos` (Arroz Costeño, Fideos Anita, Azúcar rubia, Aceite Primor, Leche Gloria, Papa amarilla, Pollo), cada uno
> con su stock inicial como movimiento `ajuste` / `stock_inicial`, igual que al crearlo desde la pantalla. Papa y leche
> quedan bajo su mínimo. Sin cambios de esquema. La orden que llena el Asistente (ADR-049) no se guarda en ninguna
> tabla hasta que el operador toca «Guardar orden»: antes vive solo en memoria del navegador.

| Qué | Dónde | Contenido | Protección |
|---|---|---|---|
| Usuarios | `usuarios.json` en la carpeta de datos | `{usuario: {proyecto, sal, pin_hash, rol}}`; sin `rol` = dueño (ADR-059) | `.gitignore` + `test_higiene_repo.py` |
| Orden de modelos de IA | `ia_modelos.json` en la carpeta de datos | Nombres de modelos, latencias, fecha. **Nunca la llave** | Se regenera con `python -m ia.verificar` |
| Registro para fine-tuning | `ia_registro_<proyecto>.jsonl` en la carpeta de datos | Intercambios en formato chat, seudonimizados, y valoraciones (ADR-038) | Opt-in; `*.jsonl` ignorado y vigilado |
| Cola offline | IndexedDB `mi-puestito-<proyecto>` en el navegador | `operaciones`, `ventasAbiertas`, `clientes`, `instantaneas`, `ordenesCompra`, `proveedores`, `productos`, `ubicaciones`, `avisos`, `cajas`, `gastos`, `analisis` (v6) | Por proyecto; vive en el dispositivo |
| Conversación con el Asistente | IndexedDB `mi-puestito-<proyecto>`, tabla `conversacion` (v7, clave `actual`) | Los últimos 40 mensajes, con nombres reales (ADR-052) | Por proyecto; se borra con "Limpiar conversación" y al reiniciar la práctica |
| Puesto del aparato | `localStorage` `puesto-del-dispositivo` | uuid y nombre del puesto donde está este celular | Solo en el dispositivo |
| Secreto de sesión | `sesion.key` en la carpeta de datos | Firma los tokens en modo local | `*.key` en `.gitignore` y en el test de higiene |
| Llave de IA | `ia_llave.dpapi` en la carpeta de datos | Cifrada con DPAPI, ligada a la cuenta de Windows (ADR-043) | `*.dpapi` en `.gitignore` y en el test de higiene |
| Copias automáticas | `respaldos/antes-de-restaurar-<proyecto>-<momento>.db` en la carpeta de datos | Lo que había antes de cada restauración (ADR-044) | `*.db` y `respaldos/` en `.gitignore`. No se borran solas |

## 3. Diccionario de datos

| Tabla.columna | Tipo SQL | Nulo | Restricción / índice | Significado |
|---|---|---|---|---|
| `*.uuid` | VARCHAR(36) | no | `uq_<tabla>_uuid` | Identidad pública y clave de idempotencia (ADR-032) |
| `clientes.nombre` | VARCHAR(120) | no | `ix_clientes_nombre` | Búsqueda al fiar |
| `clientes.telefono` | VARCHAR(20) | sí | — | **Dato personal** (Ley 29733) |
| `clientes.limite_credito` | INTEGER | sí | — | Céntimos; NULL = crédito libre. Superarlo avisa, no bloquea |
| `ventas.estado` | VARCHAR enum | no | `ix_ventas_estado_abierta_en`, `ix_ventas_estado_cerrada_en` | Ciclo de la venta |
| `ventas.cliente_id` | INT FK | sí | `ck_fiado_requiere_cliente` | Obligatorio en fiado |
| `ventas.monto_total` | INTEGER | no | `ck_venta_monto_no_negativo` | Céntimos. Orden/fiado: Σ items; venta rápida: lo cobrado |
| `items_venta.monto` | INTEGER | no | `ck_item_venta_monto_no_negativo` | Céntimos |
| `items_venta.producto_uuid` | VARCHAR(36) | sí | `ix_items_venta_producto_uuid` | Enlace blando a Inventario: sin FK entre módulos |
| `items_venta.cantidad_num` | INTEGER | sí | — | Milésimas; lo que se descuenta del stock |
| `pagos.venta_id` / `cliente_id` | INT FK | sí | `ck_pago_tiene_destino` | Pago de venta o abono a cuenta |
| `pagos.monto` | INTEGER | no | `ck_pago_monto_positivo` | Céntimos |
| `pagos.estado` | VARCHAR enum | no | `ix_pagos_estado` | `valido` \| `anulado` (migración 0011). Solo `valido` suma a caja y a deuda |
| `pagos.motivo_anulacion` | VARCHAR(500) | sí | — | Obligatorio al anular (Orden 11, paso 4) |
| `pagos.anulado_en` | DATETIME UTC | sí | — | Hora de la anulación |
| `pagos.anulado_por` | VARCHAR(120) | sí | — | Usuario que anuló (auditoría) |
| `ventas.estado_anulacion` | VARCHAR enum | sí | — | `cobro_anulado` si un cobro fue anulado; NULL = nunca |
| `ajustes_proyecto.umbral_confirmacion_cobro` | INTEGER | no | — | Céntimos; default 10000 (S/ 100). ≥ ese monto pide confirmación grande (paso 3) |
| `ajustes_proyecto.tope_venta_rapida` | INTEGER | no | — | Céntimos; default 50000 (S/ 500). Tope de la venta rápida (paso 3) |
| `proveedores.ruc` | VARCHAR(11) | sí | `uq_proveedores_ruc` | Evita duplicados al autorregistrarse |
| `alias_proveedores.uuid` | VARCHAR(36) | no | PK | Otro uuid del mismo proveedor; `buscar_proveedor` lo resuelve (D-25) |
| `ordenes_compra.(estado, fecha_estimada_llegada)` | enum + DATE | — | `ix_ordenes_estado_llegada` | "Mañana necesitas en caja" |
| `ordenes_compra.monto_total` | INTEGER | no | — | Céntimos, Σ items, calculado en el servidor. No cambia al recibir |
| `ordenes_compra.monto_real` | INTEGER | sí | — | Céntimos; NULL hasta la primera recepción. Σ recibido + Σ sustitutos |
| `items_orden_compra.estado_recepcion` | VARCHAR enum | no | — | Una vez distinto de `pendiente`, no se reescribe (ADR-045) |
| `productos.stock_actual` | INTEGER | no | — | Milésimas. Solo lo cambia `registrar_movimiento` (incremento atómico) |
| `movimientos_inventario.(origen_tipo, origen_ref)` | VARCHAR | no | `uq_movimiento_origen` | Un origen mueve el stock una sola vez |
| `movimientos_inventario.delta` | INTEGER | no | `ck_movimiento_delta_no_cero` | Milésimas, ± |

## 4. Convenciones

- **Dinero:** columnas `INTEGER` en céntimos vía el tipo `Dinero` (ADR-035); en Python es `Decimal`, en JSON un string
  decimal (`"485.50"`), en el frontend céntimos enteros. `SUM()` hereda el tipo: ya devuelve soles.
- **Cantidades:** tipo `Cantidad`, milésimas enteras (kg con 3 decimales).
- **Fechas:** `FechaHoraUTC` (UTC con zona). `America/Lima` solo al presentar o al definir "hoy".
- **Nombres de índices y únicos:** convención en `Base.metadata` (`ix_…`, `uq_<tabla>_<columna>`), para que Alembic pueda
  migrarlos.
- **Migraciones:** `backend/migraciones/ejecutar.py` migra cada proyecto al arrancar. Una base sin `alembic_version`
  (creada con `create_all` en la Demo 1) se marca en 0001. Las claves foráneas se apagan durante la migración para que
  el modo batch de SQLite no dispare `ON DELETE CASCADE`, y `PRAGMA foreign_key_check` lo confirma al final.
- **Concurrencia:** WAL + `busy_timeout=5000`; sesiones de escritura con `BEGIN IMMEDIATE` (D-02).
- **Sin FK entre módulos:** Ventas y Compras funcionan sin Inventario.
- **Tabla solo en copias:** `respaldo_info (proyecto, creado_en)` existe únicamente dentro del archivo de respaldo; se quita
  al restaurar y no forma parte del esquema (ADR-044).

### Caja y Gastos (migración 0006, ADR-051)

| Tabla.columna | Tipo SQL | Nulo | Restricción / índice | Significado |
|---|---|---|---|---|
| `aperturas_caja.dia` | DATE | no | UNIQUE | Día peruano de la caja: una apertura por día; repetirla corrige |
| `aperturas_caja.efectivo_inicial`, `.yape_inicial` | INTEGER | no | `>= 0` | Con cuánto se empezó, en céntimos |
| `gastos.monto` | INTEGER | no | `> 0` | Céntimos que salieron |
| `gastos.medio` | VARCHAR | no | `efectivo` \| `yape_plin` | De dónde salió la plata |
| `gastos.ambito` | VARCHAR | no | `puesto` \| `hogar` | Del negocio o de la casa |
| `gastos.categoria` | VARCHAR | no | enum | `proveedor` lo crea Compras al pagar; el resto lo elige el operador |
| `gastos.orden_compra_uuid` | VARCHAR(36) | sí | UNIQUE | Pago de un pedido: un pedido se paga una vez |
| `gastos.creado_en` | DATETIME | no | índice | Hora real en el dispositivo (UTC) |

En IndexedDB (versión 4): `cajas` (por día) y `gastos` (con su día), para ver la caja y los gastos sin red.

### Costo y vencimiento (migración 0007, D-22)

| Tabla.columna | Tipo SQL | Nulo | Significado |
|---|---|---|---|
| `productos.costo_ultimo` | INTEGER | sí | Céntimos que costó UNA unidad (kg, litro) en la última compra recibida con cantidad |
| `productos.vence_el` | DATE | sí | Día peruano en que vence el lote más antiguo que queda |

En IndexedDB (versión 5): `analisis` (el último análisis de cada período, para verlo sin red). Análisis no tiene tablas
en el servidor: solo lee `ventas`, `items_venta`, `gastos` y `productos`.

## memorias_asistente (migración 0008, ADR-052)

Lo que el Asistente recuerda del negocio: hechos cortos que el operador le pidió recordar. Vive en la base del
proyecto; hacia el proveedor de IA viaja seudonimizado (ADR-034). Límite de 20; al pasarlo se consolida en 15 (si el
modelo falla, quedan los 15 más nuevos). Al consolidar se reemplaza la tabla entera en una sola transacción.

| Columna | Tipo | Notas |
|---|---|---|
| `id` | entero | PK |
| `uuid` | texto(36) | único |
| `texto` | texto(160) | el hecho, con nombres reales (solo en el dispositivo) |
| `creado_en` | fecha y hora UTC | |

La usan `POST /api/asistente/preguntar` (lee y guarda), `GET /api/asistente/memoria` y los dos `DELETE` (ver 06). Sin
claves foráneas: un recuerdo es texto libre, no apunta a un cliente. Entra en el respaldo (misma base) y el reinicio de
la demo la vacía.

## Puestos, estantes, traslados, roles y avisos (migración 0009, ADR-059, 060, 066)

Implementado el 2026-12-10. La migración crea el **Puesto 1** (`id = 1`, `MP-UB-0001`, `P1`, vende y almacena) y le
asigna todo el inventario anterior: el stock total no cambia.

```mermaid
erDiagram
  UBICACIONES ||--o{ UBICACIONES : "un puesto contiene estantes"
  UBICACIONES ||--o{ MOVIMIENTOS_INVENTARIO : "dónde se mueve"
  TRASLADOS ||--o{ ITEMS_TRASLADO : "cascade delete"
  UBICACIONES ||--o{ TRASLADOS : "origen y destino"
  PRODUCTOS ||--o{ ITEMS_TRASLADO : "qué se movió"
  AVISOS ||--o{ AVISOS_LEIDOS : "quién ya lo vio"
  UBICACIONES {
    int id PK
    string uuid UK
    string codigo UK "MP-UB-0007, va en el QR, nunca cambia"
    string corto "P2, P2-E03: va impreso"
    string nombre "único entre hermanos activos"
    string nivel "puesto o estante"
    int padre_id FK "estante: su puesto"
    bool vende "estante: hereda de su puesto"
    bool almacena
    bool activa
  }
  MOVIMIENTOS_INVENTARIO {
    int ubicacion_id FK "NUEVO, indexado"
    string motivo "+ ingreso, traslado"
    string causa "NUEVO, nullable"
    string registrado_por "NUEVO: usuario"
  }
  TRASLADOS {
    int id PK
    string uuid UK
    int origen_id FK
    int destino_id FK
    string nota
    string registrado_por
    datetime creado_en
  }
  ITEMS_TRASLADO {
    int id PK
    string uuid UK "es el origen_ref de sus dos movimientos"
    int traslado_id FK
    int producto_id FK
    decimal cantidad "milésimas, > 0"
  }
  VENTAS {
    string puesto_uuid "NUEVO, sin FK: Ventas no depende de Inventario"
  }
  AVISOS {
    int id PK
    string uuid UK
    string tipo "traslado, falta_en_puesto, perdida, al_dueno"
    string mensaje "<= 300"
    string para_rol "mínimo que lo ve, nullable"
    string para_usuario "nullable"
    string autor
    string puesto_uuid
    string origen_ref UK "un evento repetido no duplica"
  }
  AVISOS_LEIDOS {
    int id PK
    int aviso_id FK
    string usuario "UK con aviso_id"
  }
```

| Campo | Regla |
|---|---|
| `ubicaciones.codigo` | Lo da el servidor (`MP-UB-%04d`). Sin IP ni puesto: la etiqueta sigue valiendo si cambia la red |
| `ubicaciones.vende`, `almacena` | En un puesto, al menos uno de los dos; siempre queda al menos un puesto activo que vende. Solo el dueño los cambia |
| `ubicaciones.activa` | Un puesto o estante con stock no se puede desactivar (409) |
| stock por puesto | Σ `delta` agrupando por puesto (un estante suma a su padre). `productos.stock_actual` sigue siendo el total |
| `movimientos_inventario.causa` | `ingreso`: `bonificacion`, `devolucion_cliente`, `stock_inicial`, `otro`. `merma`: `vencido`, `danado`, `regalado`, `consumo_casa`, `perdida`, `otro` |
| traslado | Dos movimientos (`origen_tipo` `traslado_salida` −, `traslado_entrada` +) con el mismo `origen_ref` (uuid del ítem); respeta `uq_movimiento_origen` |
| `ventas.puesto_uuid` | El puesto del celular (`stores/puesto.ts`); vacío → el principal. La venta nunca se bloquea por el stock del puesto |
| `avisos.para_rol` | Rol mínimo: `vendedor` lo ven todos, `dueno` solo el dueño. Roles escalonados (ADR-059) |

### Propuesto: pedidos externos (ADR-065, futuro)

```mermaid
erDiagram
  PEDIDOS_EXTERNOS ||--o{ ITEMS_PEDIDO_EXTERNO : "cascade delete"
  PRODUCTOS ||--o{ ITEMS_PEDIDO_EXTERNO : "qué se pidió"
  PEDIDOS_EXTERNOS {
    int id PK
    string uuid UK
    string plataforma
    string ref_externa UK "un webhook repetido no duplica"
    string estado "recibido, preparando, listo, entregado, cancelado"
    int venta_id "sin FK: lo une un evento"
  }
  ITEMS_PEDIDO_EXTERNO {
    int id PK
    int pedido_id FK
    int producto_id FK
    decimal pedido "milésimas"
    decimal preparado "nullable"
    string estado "pendiente, listo, faltante, reemplazado"
  }
```

Fuera de la base: `usuarios.json` suma `rol` (implementado; sin `rol` = dueño); propuesto: `perifericos.json` (puertos y protocolos de balanza e impresoras, modo de
la XP-365B en la fase 1); certificado TLS y token de la API del DNS en la carpeta de datos (ignorados por git).

## Ajustes del proyecto y anulación de cobro (migraciones 0010 y 0011, Orden 11)

| Migración | Qué hace | Notas |
|---|---|---|
| 0010 `ajustes_del_proyecto` | Crea `ajustes_proyecto` (`proyecto_uuid` único, `umbral_confirmacion_cobro` default 10000, `tope_venta_rapida` default 50000, `creado_en`, `actualizado_en`) | Una fila por proyecto. Sin fila, el servicio responde los defaults sin crear nada (paso 3) |
| 0011 `anulacion_cobro` | `pagos.estado` enum (`valido`/`anulado`, default `valido`) + índice `ix_pagos_estado`; `pagos.motivo_anulacion`, `anulado_en`, `anulado_por`; `ventas.estado_anulacion` enum nullable | Los enums se declaran con los mismos nombres que los modelos (`native_enum=False`) para que `compare_metadata` no marque `modify_type`. Downgrade completo |

Sin cambios en IndexedDB: el Deshacer (paso 4) vive en memoria (`stores/deshacer.ts`) y la retractación de pendientes
usa la cola existente (`retractarPendientes` en `sincronizacion/cola.ts`).
