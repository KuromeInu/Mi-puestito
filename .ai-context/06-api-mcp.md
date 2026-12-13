# 06 · API y MCP

> Contrato HTTP del backend (FastAPI) y estado de MCP. Última revisión: 2026-12-13 (Orden 15.4: estado de cuenta del cliente `GET /api/ventas/clientes/{uuid}/cuenta`; Orden 11: `anular_cobro` y `ajustes`).
> Fuente de verdad: `backend/main.py`, `backend/seguridad.py`, `backend/database.py` y `backend/modules/*/router.py`.
> Esquemas: `frontend/src/api/openapi.json`, exportado por `backend/exportar_openapi.py` y vigilado por
> `backend/tests/test_contrato.py`. Con el servidor en marcha, el OpenAPI completo está en `/docs` y `/openapi.json`.

## 1. Servidor

| Entorno | Cómo arranca | Dirección |
|---|---|---|
| Staging | `cd backend && uvicorn main:app --reload` + dev server de Vite (CORS: `MI_PUESTITO_ORIGENES`, por defecto `localhost:5173`) | `127.0.0.1`, puerto de uvicorn |
| Producción local | `MiPuestito.exe` (`backend/escritorio.py`) sirve API y frontend juntos | `127.0.0.1`, puerto libre que se recuerda en `puerto.txt` de la carpeta de datos |

- Las rutas `/api/*` se registran primero. Después, `/assets/*` y un comodín `/{ruta}` (fuera del esquema) devuelven la
  PWA construida (`frontend/dist/`), así que recargar `/ventas` abre la aplicación y no un 404.
- Cada módulo se monta por separado (`MODULOS` en `main.py`). Si uno falla al importarse, sus rutas no existen (404) y
  aparece en `modulos_degradados` de `/api/salud`; los demás siguen respondiendo.

## 2. Autenticación y convenciones

```mermaid
sequenceDiagram
    participant UI as PWA (tablet)
    participant API as FastAPI
    participant DB as SQLite del proyecto
    UI->>API: POST /api/auth/ingresar {nombre_usuario, pin}
    API-->>UI: {token, proyecto, nombre_proyecto, es_real}
    UI->>API: POST /api/ventas/ {uuid, tipo, ...} + Authorization: Bearer token
    API->>DB: BEGIN IMMEDIATE · crea la venta
    API-->>UI: 201 Created
    Note over UI: sin red: la operación queda en la cola offline
    UI->>API: reintento con el mismo uuid
    API-->>UI: 200 OK (ya existía, no se duplica)
```

- **Token:** `Authorization: Bearer <proyecto>:<vence>:<firma>`, HMAC-SHA256 con `MI_PUESTITO_SECRETO`, válido 12 h. Cada token
  abre **solo** la base de su proyecto (`demo` o el real), nunca la de otro. Sin token o con token inválido: `401`.
- **Límite de intentos (D-04):** tras 5 PIN fallidos seguidos, `429` con `Retry-After`; la espera empieza en 30 s y se
  duplica con cada fallo, hasta 15 min.
- **Idempotencia (ADR-032):** toda escritura lleva un `uuid` generado en el dispositivo. Responde `201` si creó algo y `200`
  si ya existía (reintento de la cola offline).
- **`ocurrido_en`:** hora real de la operación en el dispositivo; la pone la app, nunca el usuario.
- **Escrituras serializadas (D-02):** las rutas que escriben usan `obtener_sesion_escritura` (`BEGIN IMMEDIATE`); las de
  lectura, `obtener_sesion`.
- **Paginación:** `limite` y `desde` en los listados (por defecto 50, máximo 200; productos: 100 y 500).
- **Roles (ADR-059):** el token es `proyecto:usuario:rol:vence:firma` y el rol se relee de `usuarios.json` en cada
  petición. Escalonados: `vendedor` < `gestor` < `dueno`. Una ruta que el rol no alcanza da `403`. En las tablas de abajo,
  **[gestor]** o **[dueño]** marca el rol mínimo; sin marca, cualquier rol.
- **Errores:** `401` sesión, `403` rol, `422` validación de Pydantic, `429` intentos, `503` Asistente no disponible. Las reglas de
  negocio devuelven el código que fija `servicio.py` (`ErrorDeVenta`, `ErrorDeInventario`) con un `detail` legible.
- **Montos:** string decimal en soles (`"485.50"`); el frontend los convierte a céntimos en `api/contrato.ts` (ADR-033).

## 3. Endpoints REST

Valores de dominio: `tipo` = `orden_activa` | `fiado` | `venta_rapida`; `estado` = `abierta` | `pagada_cerrada` | `fiada` |
`pendiente_formalizar`; `metodo_pago` = `efectivo` | `yape_plin`; `unidad` = `unidad` | `kg` | `litro`.

### Salud y acceso (sin token)

| Método | Ruta | Entrada | Respuesta | Notas |
|---|---|---|---|---|
| GET | `/api/salud` | – | `SaludSalida {estado, modulos_degradados, eventos_con_fallas, red: RedSalida {modo, nombre, certificado_vence_en_dias, certificado_por_vencer}}` | Responde `ok` aunque haya módulos caídos; el humo del ejecutable exige `modulos_degradados == []` (ADR-029). `red` (modo red local, ADR-058): en `lan`, `certificado_por_vencer` con ≤ 10 días o si no se puede leer (ADR-067) |
| POST | `/api/auth/ingresar` | `IngresoEntrada {nombre_usuario, pin}` | `IngresoSalida {token, proyecto, nombre_proyecto, es_real, usuario, rol}` | `401` credenciales, `429` espera |
| GET | `/api/auth/cuentas` | – | `CuentaVisible[] {nombre_usuario, nombre_proyecto, es_real, rol}` | Para la pantalla de ingreso; nunca incluye PIN, hash ni sal |

### Dashboard (token)

| Método | Ruta | Respuesta | Notas |
|---|---|---|---|
| GET | `/api/dashboard/resumen` | `ResumenDashboard` | Día actual en hora de Lima y proyección de mañana; si un módulo no pudo leerse, su parte sale en cero y se nombra en `secciones_no_disponibles` |
| POST | `/api/dashboard/demo/reiniciar` | `204` | Vuelve a sembrar la práctica; con un negocio real → `403` |

### Ventas, clientes y fiado (token)

| Método | Ruta | Entrada | Respuesta | Notas |
|---|---|---|---|---|
| GET | `/api/ventas/` | `limite`, `desde`, `estado?` | `VentaSalida[]` | De la más reciente a la más antigua, con items |
| GET | `/api/ventas/abiertas` | – | `VentaSalida[]` | Panel de órdenes activas, en orden de apertura |
| GET | `/api/ventas/{uuid}` | – | `VentaSalida` | |
| POST | `/api/ventas/` | `VentaEntrada {uuid, tipo, nombre_orden?, cliente_uuid?, monto?, metodo_pago?}` | `ResultadoVenta {venta, avisos}` | Abre orden activa o fiado, o registra una venta rápida ya cobrada. Idempotente |
| DELETE | `/api/ventas/{uuid}` | – | `204` | Anula una orden abierta por error, solo si aún no tiene productos |
| POST | `/api/ventas/{uuid}/items` | `ItemEntrada {uuid, nombre_producto, monto, cantidad?, cantidad_num?, producto_uuid?}` | `ResultadoVenta` | Con `producto_uuid`, Inventario descuenta stock por evento. Idempotente |
| DELETE | `/api/ventas/{uuid}/items/{item_uuid}` | – | `ResultadoVenta` | |
| POST | `/api/ventas/{uuid}/cobrar` | `CobroEntrada {uuid, metodo_pago?, monto_esperado?}` | `ResultadoVenta` | Cierra como `pagada_cerrada`; `monto_esperado` ≠ total del servidor → `409` (Orden 11). Un Pago `ANULADO` con el mismo uuid ya no cuenta como re-cobro: exige uuid nuevo |
| POST | `/api/ventas/{uuid}/anular_cobro` | `AnularCobroEntrada {uuid, motivo}` | `AnularCobroSalida {uuid, venta_uuid, monto, metodo_pago, creado_en, anulado_en, motivo, autor}` | Orden 11 paso 4 (ADR-073). Cualquier rol autenticado. El Pago queda `ANULADO` con motivo obligatorio (vacío → `422`), hora y autor; la venta vuelve a `abierta` con `estado_anulacion = cobro_anulado` y el stock regresa por `venta.item_anulado`. Idempotente por uuid del Pago: mismo uuid ya anulado → `200`; uuid distinto sobre cobro ya anulado → `409`; sin cobro vigente → `404` |
| POST | `/api/ventas/{uuid}/fiar` | `FiarEntrada {cliente_uuid?}` | `ResultadoVenta` | Cierra a crédito; suma a la deuda del cliente |
| POST | `/api/ventas/{uuid}/formalizar` | – | `ResultadoVenta` | Completa una venta rápida con su detalle; debe cuadrar con lo cobrado |
| GET | `/api/ventas/clientes` | `buscar?`, `limite`, `desde` | `ClienteSalida[]` | Orden alfabético |
| GET | `/api/ventas/clientes/{uuid}` | – | `ClienteConDeuda` | |
| GET | `/api/ventas/clientes/{uuid}/cuenta` | `limite`, `desde` | `MovimientoCuentaSalida[] {tipo: fiado\|abono, fecha, monto, items: ItemCuentaSalida[]\|null, saldo_despues}` | Orden 15.4: estado de cuenta movimiento a movimiento, descendente. `monto` sin signo (lo da `tipo`); `items` solo en fiado (`nombre_producto`, `cantidad`, `monto`); `saldo_despues` con signo, calculado desde el inicio (la página 2 no reinicia). Cliente inexistente → `404` |
| POST | `/api/ventas/clientes` | `ClienteEntrada {uuid, nombre, telefono?, limite_credito?}` | `ClienteSalida` | Idempotente |
| PATCH | `/api/ventas/clientes/{uuid}` | `ClienteCambios {nombre?, telefono?, limite_credito?, quitar_limite?}` | `ClienteSalida` | |
| GET | `/api/ventas/fiados` | – | `ClienteConDeuda[]` | Clientes con deuda, del que más debe al que menos |
| POST | `/api/ventas/abonos` | `AbonoEntrada {uuid, cliente_uuid, monto, metodo_pago?, a_favor?}` | `AbonoSalida` (incluye `deuda_restante`) | Paga parte o todo un fiado. Idempotente. Orden 11 paso 2: si monto > deuda y `a_favor` es falso → `422`; con `a_favor: true` el exceso queda como saldo a favor (deuda negativa) |

### Inventario (token · ADR-031 · escrituras [gestor])

| Método | Ruta | Entrada | Respuesta | Notas |
|---|---|---|---|---|
| GET | `/api/inventario/productos` | `buscar?`, `solo_bajo_minimo`, `limite`, `desde` | `ProductoConEstado[]` | Incluye `bajo_minimo`, `descuadre`, `stock_por_puesto` y `lotes [{ubicacion_uuid, ubicacion_corto, ubicacion_nombre, vence_el, cantidad}]` |
| GET | `/api/inventario/kardex` | `dia?`, `ubicacion_uuid?`, `producto_uuid?`, `limite` | `KardexFilaSalida[]` | Kardex diario cruzado con tablas de dimensión (`productos`, `ubicaciones`): fecha, hora lima, tipo, motivo, causa, delta, `vence_el`, usuario (operario) y datos del stand/puesto |
| POST | `/api/inventario/productos` | `ProductoEntrada {uuid, nombre, unidad?, precio_venta?, stock_inicial?, stock_minimo?, codigo_barras?, tiene_vencimiento?}` | `ProductoConEstado` | Idempotente |
| PATCH | `/api/inventario/productos/{uuid}` | `ProductoCambios` | `ProductoConEstado` | |
| GET | `/api/inventario/productos/{uuid}/movimientos` | `limite`, `desde` | `MovimientoSalida[]` | Por qué cambió el stock: ventas, compras y ajustes |
| POST | `/api/inventario/ajustes` | `AjusteEntrada {uuid, producto_uuid, contado, ubicacion_uuid?, nota?}` | `AjusteSalida {producto, diferencia}` | Conteo físico del puesto (sin puesto: el principal) |
| POST | `/api/inventario/mermas` | `MermaEntrada {uuid, producto_uuid, cantidad, causa?, ubicacion_uuid?, nota?}` | `ProductoConEstado` | Salida sin venta. `causa`: vencido, danado, regalado, consumo_casa, perdida, otro (por defecto). `perdida` avisa solo al dueño |
| POST | `/api/inventario/ingresos` | `IngresoEntrada {uuid, producto_uuid, cantidad, causa (bonificacion\|devolucion_cliente\|stock_inicial\|otro), ubicacion_uuid?, nota?, ocurrido_en?}` | `ProductoConEstado` | Entra mercadería sin compra |
| POST | `/api/inventario/traslados` | `TrasladoEntrada {uuid, origen_uuid, destino_uuid, nota?, ocurrido_en?, items (1–100) [{uuid, producto_uuid, cantidad}]}` | `TrasladoSalida {…, avisos}` | Dos movimientos por ítem; origen = destino → `422`; `avisos` si el origen queda en negativo |
| GET | `/api/inventario/traslados` | `limite` | `TrasladoSalida[]` | Los más recientes primero |
| GET | `/api/inventario/ubicaciones` | `incluir_inactivas` | `UbicacionSalida[]` | Crea el Puesto 1 si no hay ninguno |
| GET | `/api/inventario/ubicaciones/codigo/{codigo}` | – | `UbicacionSalida` | El código del QR (`MP-UB-0003`); `404` si no existe |
| POST | `/api/inventario/ubicaciones` | `UbicacionEntrada {uuid, nivel (puesto\|estante), nombre, padre_uuid?, vende?, almacena?}` | `UbicacionSalida` | Estante [gestor]; puesto [dueño]. Nombre repetido entre hermanos activos → `409` |
| PATCH | `/api/inventario/ubicaciones/{uuid}` | `UbicacionCambios {nombre?, vende?, almacena?, activa?}` | `UbicacionSalida` | `vende`, `almacena` y `activa` de un puesto [dueño]; desactivar con stock → `409`; quedarse sin puesto que vende → `409` |
| GET | `/api/inventario/descuadres` | – | `ProductoConEstado[]` | Stock negativo: se vendió más de lo registrado |
| GET | `/api/inventario/pendientes` | – | `PendienteInventariarSalida[]` | Mercadería recibida en Compras pendiente de ubicar en stand (`cantidad_sugerida`, `en_negativo`) |
| POST | `/api/inventario/pendientes/{uuid}/completar` | `CompletarPendienteEntrada {cantidad, cantidad_regalo?, ubicacion_uuid?, vence_el?, producto_uuid?, nota?}` | `ProductoConEstado` | Ubica en stand (`COMPRA`) y suma regalo/yapa opcional (`INGRESO` con causa `bonificacion`) |
| POST | `/api/inventario/pendientes/{uuid}/descartar` | – | `204` | Omite un pendiente de la lista (idempotente) |
| GET | `/api/inventario/sugerencias-negativos` | – | `SugerenciaNegativoSalida[]` | Productos en stock negativo cruzados con recepciones pendientes o pedidos cercanos |
| GET | `/api/inventario/conciliacion` | – | `Descuadre[]` | Control interno: debe estar siempre vacío (stock = Σ movimientos) |

### Compras (token · ADR-045 · [gestor])

| Método | Ruta | Entrada | Respuesta | Notas |
|---|---|---|---|---|
| GET | `/api/compras/proveedores` | `busqueda?`, `limite`, `desde` | `ProveedorSalida[]` | Por nombre, empresa o RUC |
| POST | `/api/compras/proveedores` | `ProveedorEntrada {uuid, nombre, empresa?, ruc? (11 dígitos), telefono?, categoria?}` | `ProveedorSalida` | `201`/`200`; un RUC ya registrado devuelve ese proveedor (`200`) y guarda el uuid como alias |
| GET | `/api/compras/proveedores/{uuid}/frecuentes` | — | `ProductoFrecuente[] {nombre_producto, cantidad, monto, veces}` | Máx. 10 |
| GET | `/api/compras/ordenes` | `estado?` repetible, `limite`, `desde` | `OrdenCompraSalida[]` con items | |
| POST | `/api/compras/ordenes` | `OrdenEntrada {uuid, proveedor_uuid, estado? (borrador\|pendiente), fecha_estimada_llegada?, notas?, items (1–100) [{uuid, nombre_producto, cantidad?, monto}]}` | `ResultadoOrden {orden, avisos}` | `201`/`200`; el total lo calcula el servidor |
| PATCH | `/api/compras/ordenes/{uuid}/estado` | `{estado: pendiente\|en_camino}` | `ResultadoOrden` | Solo hacia adelante; atrás → `409` |
| POST | `/api/compras/ordenes/{uuid}/recepcion` | `RecepcionEntrada {destino_uuid?, items [{item_uuid, estado, producto_sustituto?, monto_sustituto?, cantidad_stock?}]}` | `ResultadoOrden` | Recalcula `monto_real`; publica `compra.item_recibido`; reescribir → `409` |
| POST | `/api/compras/ordenes/{uuid}/cerrar` | — | `ResultadoOrden` | Solo desde `recibida` |

### Respaldo (token · ADR-044 · [dueño])

| Método | Ruta | Entrada | Respuesta | Notas |
|---|---|---|---|---|
| GET | `/api/respaldo/copia` | — | Archivo `application/octet-stream` | `Cache-Control: no-store`. Solo del proyecto del token |
| POST | `/api/respaldo/restaurar` | Bytes de la copia en el cuerpo | `204` | `400` no sirve · `409` otro negocio o versión más nueva · `413` > 200 MB · `507` sin disco |

### Caja y Gastos (token, ADR-051)

| Método | Ruta | Entrada | Respuesta | Notas |
|---|---|---|---|---|
| POST | `/api/caja/apertura` | `AperturaEntrada {uuid, efectivo_inicial, yape_inicial, ocurrido_en?}` | `CajaDelDia` | Una por día peruano; repetirla corrige los saldos |
| GET | `/api/caja?dia=` | — | `CajaDelDia {dia, abierta, inicial, ingresos, egresos, en_caja, no_disponibles}` | Cada parte `{efectivo, yape_plin}`; hoy por defecto |
| POST | `/api/gastos` | `GastoEntrada {uuid, monto, medio, ambito?, categoria?, descripcion?, ocurrido_en?}` | `GastoSalida` | `201` nuevo, `200` reenvío |
| DELETE | `/api/gastos/{uuid}` | — | `204` | Idempotente |
| GET | `/api/gastos?dia=` | — | `GastosDelDia {dia, gastos, total, del_puesto, del_hogar}` | Hoy por defecto |

`POST /api/compras/ordenes/{uuid}/cerrar` acepta `CierreEntrada {medio?: efectivo|yape_plin, ocurrido_en?}`: con medio
publica `compra.pagada` y Gastos anota el pago.

### Asistente (token)

| Método | Ruta | Entrada | Respuesta | Notas |
|---|---|---|---|---|
| POST | `/api/asistente/preguntar` | `PreguntaEntrada {mensaje (1–500), historial? [{rol: operador\|asistente, texto}] (≤ 12), pantalla_actual? (id de pantalla de la app, `^[a-z_-]+$`, ≤ 30: una pantalla nueva no rompe la pregunta), orden_llenada_pendiente? (bool), producto_llenado_pendiente? (bool)}` | `RespuestaSalida {respuesta, acciones [{tipo: ir_a\|resaltar, pantalla, etiqueta, automatica, apartado}], borrador? {items [{nombre, cantidad, precio?}], para?}, formulario? {tipo (abono\|gasto\|merma\|producto), …, unidad?, stock_minimo?, codigo_barras?, tiene_vencimiento?}, recordado [{uuid?, texto}], pedir_confirmacion (bool, solo por regla fija: ADR-070), id_respuesta, modelo}` | Responde con el mismo resumen que ve el operador y con lo que recuerda del negocio (`lo_que_recuerdas`, ADR-052). Seudonimiza resumen, recuerdos, pregunta e historial antes de salir al proveedor (alias para todos los clientes y proveedores) y restituye los nombres en la respuesta (ADR-034). `acciones` solo trae pantallas que el rol ve (`ROL_DE_PANTALLA`). `acciones` solo trae pantallas de la lista blanca (ADR-037). `recordado`: lo que anotó si el operador pidió recordar; `uuid` null si al repensar quedó unido a otro. `503` si no hay proveedor configurado |
| POST | `/api/asistente/valoracion` | `ValoracionEntrada {id_respuesta, util}` | `204` | "Me sirvió" / "No me sirvió". Se guarda solo si el registro está activo (ADR-038) |
| GET | `/api/asistente/estado` | — | `EstadoAsistente {listo, puede_guardar_llave, llave_guardada, voz_local}` | Nunca incluye la llave; `voz_local` indica si Piper está listo |
| POST | `/api/asistente/hablar` | `HablarEntrada {texto (1–1000)}` | Bytes `audio/wav` | Sintetiza la respuesta con Piper por subproceso (ADR-073); `503` si no está configurado |
| POST | `/api/asistente/llave` | `LlaveEntrada {llave}` | `EstadoAsistente` | [dueño]. Solo modo local, Windows y desde el mismo equipo (`403`); mal copiada o rechazada → `400`, sin repetirla (ADR-043) |
| DELETE | `/api/asistente/llave` | — | `EstadoAsistente` | Mismas condiciones |
| GET | `/api/asistente/memoria` | — | `[RecuerdoSalida {uuid, texto, creado_en}]` | Lo que recuerda de este negocio, del más nuevo al más viejo (ADR-052) |
| DELETE | `/api/asistente/memoria/{uuid}` | — | `204` | Olvida un recuerdo. Idempotente: un uuid que no existe también da `204` |
| DELETE | `/api/asistente/memoria` | — | `204` | Olvida todo lo que recuerda de este negocio |

## 4. Proveedor de IA (salida del backend)

No es un endpoint de Mi Puestito, sino lo que el backend consume (ADR-036):

| Qué | Valor |
|---|---|
| Protocolo | `POST {MI_PUESTITO_IA_URL}/chat/completions`, compatible con OpenAI (`model`, `messages`, `max_tokens` 450, `temperature` 0.3) |
| NVIDIA NIM (hoy) | `https://integrate.api.nvidia.com/v1`, `Authorization: Bearer` con `NVIDIA_API_KEY` o la llave guardada (ADR-043) |
| Local (futuro) | `MI_PUESTITO_IA_PROVEEDOR=local` → `http://127.0.0.1:11434/v1` (Ollama) o la URL de llama.cpp |
| Orden de modelos | `MI_PUESTITO_IA_MODELOS` > `ia_modelos.json` (de `python -m ia.verificar`) > lista por defecto |
| Ajustes por familia | Nemotron: `chat_template_kwargs: {enable_thinking: false}` · gpt-oss: `reasoning_effort: low` (`ia/configuracion.py`) |
| Respuesta | Se quita `<think>…</think>` y el markdown en negrita; si el contenido es un borrador de razonamiento se descarta y se prueba el siguiente modelo; las líneas `ACCION: ir_a <pantalla>` (o la mención "pantalla fiados") y `ACCION: resaltar <apartado>` (lista blanca `APARTADOS`) se convierten en `acciones`; la primera es `automatica` si el operador pidió ir o hacer algo o preguntó dónde está algo (ADR-047). Si el modelo solo escribió la línea, el operador lee una frase ("Mira aquí: …"). Las líneas `VENTA: <cantidad> x <producto> a <precio>` y `PARA: <nombre>` forman `borrador` (ADR-049): solo si el operador pidió registrar, y solo con precios que él dijo. Ninguna línea de control llega al operador. El contexto lleva `productos_del_inventario` (solo nombres) |

## 5. MCP

**N/A por ahora.** Mi Puestito no expone un servidor MCP. Si se agrega un adaptador MCP, debe construirse sobre los
mismos servicios de los módulos (no duplicar reglas), heredar la autenticación por proyecto y documentarse aquí con el
esquema de cada herramienta.

## 6. Cómo se mantiene este contrato

1. Cambia un esquema o una ruta en `backend/modules/<modulo>/`.
2. `cd backend && python exportar_openapi.py` actualiza `frontend/src/api/openapi.json`.
3. `pytest` (incluye `test_contrato.py`) y `npm run test` (incluye `contrato.test.ts`) deben pasar.
4. Actualiza esta pestaña y ejecuta el sync de contexto del workspace.

### Inventario: costo, vencimiento, código, foto y consulta web (D-22)

- `ProductoConEstado` suma `costo_ultimo`, `vence_el`, `vence_pronto`, `vencido` y `foto` (`data:image/…` o `https://…`, máx. 200 KB).
- `GET /api/inventario/productos?buscar=` busca por nombre **o** por código de barras exacto; `por_vencer=true` deja solo
  lo que vence en 7 días o menos (con stock).
- `PATCH /api/inventario/productos/{uuid}` acepta `vence_el` y `foto`; enviar `null` los borra, omitirlos no los toca.
- `POST /api/inventario/productos`, `/ingresos`, `/mermas` y `ItemTrasladoEntrada` aceptan `vence_el?` para registrar la fecha de caducidad por lote (`movimientos_inventario.vence_el`), recalculando `productos.vence_el` por FEFO al consumir los lotes más antiguos en ventas, mermas o traslados.
- `GET /api/inventario/codigo/{codigo}` (autenticado): consulta best-effort en Open Food Facts y devuelve `ProductoWebSalida` (`encontrado`, `codigo`, `nombre`, `unidad`, `foto`, `fuente`); omite la llamada externa para códigos internos (`200…` EAN-13 y `MP-…`) y ante falla de red o código desconocido responde `encontrado=false` sin error.
- `POST /api/compras/ordenes/{uuid}/recepcion`: cada ítem acepta `vence_el` (fecha del lote), que viaja en
  `compra.item_recibido`.
- `GET /api/dashboard/resumen` suma `productos_por_vencer`.

### Formularios llenados por el Asistente (D-28)

`RespuestaSalida.formulario` (`FormularioLlenado`, o `null`): `{tipo: abono|gasto|merma, cliente?, producto?, monto?,
cantidad?, medio?: efectivo|yape_plin, ambito?: puesto|hogar, categoria?, nota?}`. Viene de una línea `ABONO:`,
`GASTO:` o `MERMA:` del modelo; solo si el operador pidió anotar y con el monto solo si él lo dijo. La app lo abre en
Fiados, Gastos o Inventario sin guardarlo.

### Análisis (token, Fase 7 · [dueño])

| Método | Ruta | Respuesta | Notas |
|---|---|---|---|
| GET | `/api/analisis?periodo=semana\|mes\|mes_pasado` | `AnalisisDelPeriodo {periodo, desde, hasta, vendido, ventas, pagado_a_proveedores, gastos_del_puesto, gastos_de_la_casa, resultado_del_negocio, libre, fiados_por_cobrar, por_dia [{dia, vendido, gastado}], mejores_productos [{nombre, vendido, ganancia_estimada}], no_disponibles}` | Solo lectura; un período desconocido da `422` |

El contexto del Asistente suma `semana` y `mes` con esas cifras.

### Usuarios y roles (token, ADR-059)

| Método | Ruta | Entrada | Respuesta | Notas |
|---|---|---|---|---|
| GET | `/api/auth/yo` | — | `CuentaActual {usuario, rol}` | Cualquier rol: la app lo usa para enterarse de un cambio de rol |
| GET | `/api/auth/usuarios` | — | `UsuarioSalida[] {nombre_usuario, rol}` | [dueño]. Solo los del proyecto; nunca PIN, hash ni sal |
| POST | `/api/auth/usuarios` | `UsuarioEntrada {nombre_usuario, rol, pin (4–6 dígitos)}` | `UsuarioSalida` | [dueño]. `201`; nombre usado → `409` |
| PATCH | `/api/auth/usuarios/{nombre}` | `UsuarioCambios {rol?, pin?}` | `UsuarioSalida` | [dueño]. Dejar el negocio sin dueño → `409` |
| DELETE | `/api/auth/usuarios/{nombre}` | — | `204` | [dueño]. A sí mismo o al último dueño → `409` |

### Avisos (token, D-46, D-66)

| Método | Ruta | Entrada | Respuesta | Notas |
|---|---|---|---|---|
| GET | `/api/avisos` | `limite` (50, máx. 200) | `AvisoSalida[] {uuid, tipo, mensaje, para_rol, autor, puesto_uuid, creado_en, leido}` | Solo los que el rol y el usuario pueden ver |
| GET | `/api/avisos/pendientes` | — | `Pendientes {sin_leer}` | La app lo pregunta cada 30 s |
| POST | `/api/avisos/{uuid}/leido` | — | `204` | Por usuario; idempotente |
| POST | `/api/avisos/al-dueno` | `AvisarAlDuenoEntrada {uuid, mensaje (1–300), puesto_uuid?, ocurrido_en?}` | `AvisoSalida` | Cualquier rol; `201`/`200` |

Los demás avisos los crean los módulos por el evento `aviso.nuevo` (pérdida, traslado, falta en el puesto), con un
`origen_ref` único que evita duplicados.

`VentaEntrada` y `VentaSalida` suman `puesto_uuid?`: el puesto del celular. Las ventas son de cualquier rol.
`VentaSalida` suma `estado_anulacion?` (`cobro_anulado` tras anular un cobro; `null` = nunca, Orden 11 paso 4).

### Ajustes del proyecto (token · [dueño] · Orden 11 paso 3, ADR-073)

| Método | Ruta | Entrada | Respuesta | Notas |
|---|---|---|---|---|
| GET | `/api/ajustes` | – | `AjustesProyectoSalida {proyecto_uuid, umbral_confirmacion_cobro, tope_venta_rapida}` | Solo dueño. Sin fila creada responde los defaults (S/ 100 y S/ 500) sin crearla |
| PATCH | `/api/ajustes` | `AjustesProyectoEntrada {umbral_confirmacion_cobro, tope_venta_rapida}` | `AjustesProyectoSalida` | Solo dueño. Valores `>= 0` (el tope 0 lo rechaza la UI, no el servidor) |

### Equipos del puesto (token, ADR-057)

| Método | Ruta | Entrada | Respuesta | Notas |
|---|---|---|---|---|
| GET | `/api/perifericos/estado` | — | `EstadoPerifericos {balanza, impresora_tickets, impresora_etiquetas: {conectada, tipo}, error_de_configuracion}` | Cualquier rol; decide qué botones se ven |
| GET | `/api/perifericos/balanza/peso` | — | `PesoSalida {kilos, estable}` | Sugerencia; sin balanza o sin respuesta → `503` |
| POST | `/api/perifericos/tickets/{venta_uuid}` | — | `ImpresionSalida {impreso, mensaje}` | Venta abierta → `409`; aún no llega → `404`; sin impresora → `503`; práctica en la red del puesto → `403`. Soporta `archivo`, `dispositivo` (ESC/POS) y `windows` (`impresion_windows.py`, GDI en A4 escalado a 58/80 mm en UTF-8). Repetir reimprime |
| GET | `/api/perifericos/ticket` | — | `TicketSalida {nombre, mensaje, ancho_mm, columnas, impresora, vista_previa: [{texto, estilo}]}` | [dueño]. Vista previa con una venta de ejemplo, armada con el mismo código que imprime |
| POST | `/api/perifericos/ticket/vista` | `TicketEntrada` | `TicketSalida` | [dueño]. Vista previa mientras escribe; no guarda |
| PATCH | `/api/perifericos/ticket` | `TicketEntrada {nombre (1–40), mensaje (≤ 2 líneas de ≤ 80), ancho_mm: 58\|80}`; solo caracteres que la impresora escribe (PC850: sin emojis) | `TicketSalida` | [dueño]. El texto es **de cada negocio** (`tickets.<proyecto>` en `perifericos.json`); el ancho es de la impresora y solo lo cambia un negocio real (la práctica guarda el suyo aparte). Reiniciar la práctica lo olvida. Práctica en la red del puesto → `403`. El `422` explica qué corregir |
| POST | `/api/perifericos/ticket/prueba` | — | `ImpresionSalida` | [dueño]. Imprime el ticket de ejemplo; sin impresora → `503`; práctica en la red del puesto → `403` |
| POST | `/api/perifericos/etiquetas` | `EtiquetasEntrada {ubicaciones (1–100), copias (1–5)}` | `ImpresionSalida` | [gestor]. TSPL con el código fijo en el QR. Práctica en la red del puesto → `403` |
