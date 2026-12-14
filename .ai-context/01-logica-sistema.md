# 01 · Lógica del sistema

> Flujos transaccionales, inventario, cobro offline y Asistente. Última revisión: 2026-12-13 (Orden 11 dinero a prueba de errores: ajustes, confirmación de cobro, anulación y deshacer 10 s; productos frecuentes, dictado en Ventas y fronteras de entrada en `leerMontoEscrito` / `leerCantidadEscrita`; Orden 15.4: estado de cuenta del cliente movimiento a movimiento).
> Todo lo descrito aquí está **implementado** salvo lo marcado **[Pendiente]**.
> Fuente funcional: `docs/03-modulos/Modulo-Ventas.md`, `Modulo-Inventario.md`, `docs/02-arquitectura/Sincronizacion-Offline.md`. (Pendiente crear `Modulo-Ajustes.md`: ver D-75 en la pestaña 05.)
> Código: `backend/modules/ventas/servicio.py`, `backend/modules/inventario/servicio.py`, `backend/modules/ajustes/servicio.py`, `frontend/src/sincronizacion/cola.ts`, `frontend/src/stores/deshacer.ts`.

## 1. Ciclo de vida de una venta

Tres tipos (`TipoVenta`) comparten la tabla `ventas`. El estado vive en `EstadoVenta`.

```mermaid
stateDiagram-v2
    [*] --> abierta: orden_activa / fiado
    [*] --> pendiente_formalizar: venta_rapida (solo monto, ya cobrada)
    abierta --> abierta: agregar o quitar item (el servidor recalcula monto_total)
    abierta --> pagada_cerrada: cobrar (efectivo | yape_plin)
    abierta --> fiada: fiar (suma a la deuda del cliente)
    abierta --> [*]: anular (solo si no tiene items)
    pendiente_formalizar --> pagada_cerrada: formalizar (Σ items = monto cobrado)
    pagada_cerrada --> abierta: anular_cobro (vuelve a ABIERTA, marca cobro_anulado)
    pagada_cerrada --> [*]
    fiada --> [*]
```

Principios (los hace cumplir `servicio.py`):

1. **Totales en el servidor (D-11):** `monto_total` de orden activa y fiado es SIEMPRE Σ `items_venta.monto`, recalculado
   en la misma transacción. Un `monto` enviado por el cliente para una orden se rechaza (`422`).
2. **Lo que ocurrió no se rechaza:** una venta o un fiado son hechos físicos. Superar el límite de crédito o dejar el
   stock negativo se guarda igual y devuelve un **aviso** en palabras simples. Solo se rechazan errores de captura
   (formalizar con un detalle que no cuadra) o transiciones imposibles (cobrar una venta ya fiada).
3. **Deuda derivada:** Σ ventas `fiada` − Σ abonos (`pagos` con `cliente_id` y sin `venta_id`, solo `estado == VALIDO`). Negativa = saldo a favor.
4. **"Vendiste hoy"** = ventas `pagada_cerrada` + `pendiente_formalizar` con `cerrada_en` dentro del día de Lima
   (`fechas.rango_utc_del_dia`). Un fiado no es dinero en caja: no cuenta.
5. **La hora la pone el dispositivo** (`ocurrido_en`): una venta hecha sin red a las 10:00 cuenta a las 10:00. Si la hora
   es imposible (más de 5 min en el futuro o más de 30 días atrás) se usa la del servidor (`fechas.momento_de_operacion`).
6. **Confirmación grande al cobrar (Orden 11, paso 3):** si el monto ≥ `umbral_confirmacion_cobro` (default S/ 100), la UI
   muestra un diálogo modal ("¿Cobraste S/ X?") antes de enviar el cobro. El foco va a "No, corregir" (opción segura).
   El umbral lo cambia el dueño en Ajustes (`GET/PATCH /api/ajustes`, solo dueño).
7. **Tope de venta rápida (Orden 11, paso 3):** una venta rápida no puede superar `tope_venta_rapida` (default S/ 500).
   Si se intenta, la UI avisa y obliga a abrir una orden normal. El tope lo cambia el dueño en Ajustes.
8. **Anulación de cobro sin borrado físico (Orden 11, paso 4):** `POST /api/ventas/{uuid}/anular_cobro` (cualquier rol
   autenticado). El `Pago` queda `ANULADO` con motivo obligatorio, hora y autor; la venta vuelve a `abierta` con
   `estado_anulacion = cobro_anulado`; el stock vuelve por evento `venta.item_anulado` por cada ítem con producto.
   Caja y deuda excluyen los Pagos `ANULADO`. Idempotente por uuid del Pago.
9. **Deshacer de 10 segundos (Orden 11, paso 4):** tras cobrar, quitar un producto o borrar un gasto, un toast en la
   barra superior ofrece «Deshacer (10s)»:
   - Si la operación sigue **pendiente** en la cola offline → `retractarPendientes()` la retira y el efecto local se revierte.
   - Si ya salió → operación compensadora en servidor: anular_cobro (cobro) o re-POST con el mismo uuid (ítem/gasto).
   Limitación: sin conexión, el Deshacer no puede compensar lo que ya salió; el toast avisa si la operación aún no se envió.

## 2. Cobro offline-first con cola idempotente (ADR-032)

La venta ocurre en la tablet aunque no haya red. Toda entidad que crea la tablet (cliente, venta, item, abono) lleva un
`uuid` generado en el dispositivo: es su identidad pública **y** su clave de idempotencia (`UNIQUE` en cada tabla).

```mermaid
sequenceDiagram
    autonumber
    actor Op as Operadora
    participant UI as PWA (almacen.ts)
    participant IDB as IndexedDB (Dexie)
    participant API as FastAPI /api/ventas
    participant BD as SQLite / PostgreSQL

    Op->>UI: Toca "Cobrar en efectivo"
    UI->>UI: cambia la pantalla al instante (optimista)
    UI->>IDB: guarda la operación + ocurrido_en en la cola
    UI-->>Op: la orden sale del panel (sin esperar red)
    loop FIFO, de a una, mientras haya pendientes y red
        IDB->>API: POST /api/ventas/{uuid}/cobrar
        API->>BD: BEGIN IMMEDIATE
        alt ya estaba cobrada (reintento)
            API-->>IDB: 200, sin crear otro pago → se borra de la cola
        else nueva
            API->>BD: estado, cerrada_en, Pago(uuid = uuidCobro de la operación, Orden 11 paso 4)
            API->>BD: COMMIT
            API-->>IDB: 200 + ResultadoVenta (la verdad del servidor)
        end
    end
    Note over IDB,API: sin red → la cola se detiene y reintenta (evento online + cada 20 s)
    Note over IDB,API: 4xx → "rechazada", se muestra con su motivo · 5xx → se reintenta
```

- La respuesta del servidor reemplaza a la versión local **solo si ya no quedan operaciones pendientes de esa venta**
  (si no, un producto agregado sin red desaparecería un momento de la pantalla).
- Un `401` (sesión vencida, p. ej. al reiniciar el servidor local) **no** descarta nada: la cola espera al nuevo ingreso.
- Cada proyecto tiene su propia base IndexedDB (`mi-puestito-<proyecto>`), igual que en el servidor.

## 3. Inventario: libro mayor de movimientos (ADR-031)

El stock **no es un número que se sobreescribe**: es Σ de `movimientos_inventario`, que solo crece.

| Evento | Movimiento | Origen (único) |
|---|---|---|
| Item vendido con `producto_uuid` | `−cantidad_num` | `item_venta` + uuid del item |
| Item quitado de una orden abierta | `+` lo descontado | `item_venta_anulado` + uuid del item |
| Cobro anulado (`anular_cobro`, Orden 11 paso 4) | `+cantidad_num` por ítem con producto | `item_venta_anulado` + uuid del ítem |
| Producto creado con stock inicial | `+stock_inicial` | `stock_inicial` + uuid del producto |
| Conteo físico | `contado − stock actual` | `ajuste` + uuid del ajuste |
| Merma / vencido | `−cantidad` | `merma` + uuid |
| Pedido recibido con cantidad (evento `compra.item_recibido`) | `+cantidad_stock` | `item_compra` + uuid del ítem |

```mermaid
flowchart TD
    A[Ventas publica venta.item_registrado] --> B{¿Inventario cargado?<br/>eventos.py}
    B -- No --> Z[La venta se guarda igual, sin descontar]
    B -- Sí, en un SAVEPOINT --> C{¿Ya existe movimiento<br/>con ese origen?}
    C -- Sí --> Y[Nada: reintento idempotente]
    C -- No --> D[INSERT movimiento delta]
    D --> E["UPDATE productos SET stock_actual = stock_actual + :delta<br/>(incremento atómico)"]
    E --> F{stock_actual < 0?}
    F -- Sí --> G[Aviso: 'cuenta cuánto hay'<br/>la venta NO se rechaza]
    F -- No --> H[COMMIT junto con la venta]
    G --> H
```

Garantías contra condiciones de carrera (verificadas en `tests/test_inventario.py`):

1. **Actualización perdida:** nunca "leer stock → restar en Python → escribir". El incremento es SQL atómico, y las
   escrituras abren con `BEGIN IMMEDIATE` (control negativo: sin él, 40 escrituras paralelas fallan con
   `database is locked`).
2. **Sincronización:** los movimientos son conmutativos; "gana la última escritura" queda solo para datos maestros.
3. **Reintentos:** `UNIQUE(origen_tipo, origen_ref)`.
4. **Aislamiento de módulos:** si Inventario lanza, su SAVEPOINT se deshace, la venta se confirma y el fallo aparece en
   `eventos_con_fallas` de `/api/salud`.
5. **Conciliación:** `GET /api/inventario/conciliacion` compara la caché `stock_actual` con Σ movimientos; debe estar vacía.

## 4. Recepción de compras

Código: `backend/modules/compras/servicio.py`, `frontend/src/modules/compras/`.

```mermaid
flowchart LR
    B[borrador] --> P[pendiente] --> C[en_camino] --> R[recibida] --> X[cerrada]
    P & C -. checklist por ítem .-> I{estado_recepcion}
    I -->|recibido| S1[evento: +stock si dijeron cuánto]
    I -->|cambiado| S2[evento: +stock del sustituto<br/>monto_sustituto]
    I -->|no_recibido| S3[sin movimiento · no se paga]
    I -->|pendiente| S4[el pedido sigue abierto<br/>se confirma después]
    I --> M[monto_real = Σ recibido + Σ sustitutos]
```

Reglas (ADR-045):

- **Totales en el servidor:** `monto_total` = Σ items; `monto_real` = Σ de lo que llegó de verdad. `monto_total` no cambia.
- **Solo hacia adelante:** Borrador → Pendiente → En camino. Pasa a Recibida cuando ningún ítem queda pendiente, y a
  Cerrada con "Ya le pagué". Volver atrás da `409`.
- **Una recepción confirmada no se reescribe:** ya movió stock. Reenviar la misma es un no-op (cola offline); cambiarla
  da `409`. Un error se corrige con un ajuste de Inventario.
- **Stock por evento:** `compra.item_recibido` lleva el nombre efectivo y `cantidad_stock`. Inventario suma solo con
  cantidad explícita, porque "2 packs" no dice cuántas unidades son; busca por nombre (único) y es idempotente por
  `("item_compra", uuid del ítem)`. Si no está o falla, la recepción se guarda igual.
- **Caja:** "Mañana necesitas" y "Pedidos por llegar" usan `monto_por_recibir`: tras una recepción parcial, solo lo que falta.
- **Sugerencias:** lo más pedido a ese proveedor en sus últimas 30 órdenes (sin borradores), con la cantidad y el monto de
  la última vez.
- **Offline:** proveedor, pedido, avance, recepción y cierre pasan por la misma cola FIFO que Ventas. Un RUC repetido se
  avisa en el dispositivo si ya se conoce. Si dos tablets sin red lo registran, el segundo uuid queda como **alias** del
  primero (`alias_proveedores`): el alta responde `200` con el proveedor existente y sus pedidos se aceptan (D-25).

## 5. Asistente (AI Companion)

```mermaid
sequenceDiagram
    participant UI as Asistente.tsx
    participant R as /api/asistente/preguntar
    participant D as dashboard.servicio
    participant P as ia.privacidad
    participant S as ia.servicio
    participant M as Modelo (NVIDIA hoy · local mañana)
    UI->>R: {mensaje, historial (≤ 6 turnos)} + token
    R->>D: resumen SOLO del proyecto del token
    R->>P: nombres → "Cliente 1", "Proveedor A" (resumen, pregunta e historial)
    R->>S: preguntar(pregunta, contexto, historial)
    loop modelos en el orden verificado (ia_modelos.json)
        S->>M: chat/completions (≤ 12 s por modelo)
        M-->>S: texto o error → siguiente modelo
    end
    S-->>R: texto + "ACCION: ir_a <pantalla>" o "ACCION: resaltar <apartado>"
    R->>R: acciones de la lista blanca · la 1.ª automatica si pidió ir/hacer o preguntó dónde (ADR-047)
    R-->>UI: {respuesta con nombres reales, acciones, id_respuesta, modelo}
    UI-->>UI: automatica → abre la pantalla y marca la parte · si no, botón · "Me sirvió"
```

Reglas: el Asistente no inventa cifras (solo usa el resumen), nunca registra ni cobra (solo guía), y solo navega y señala:
abre una pantalla o marca una parte de ella, nunca llena ni guarda datos (ADR-037, ADR-047). Sin Dashboard disponible responde igual, avisando que no tiene cifras.

El Asistente tiene dos formas (ADR-046): **apartado propio** (pantalla `asistente` en el menú, `#asistente`) y **ventana
flotante** (botón de la barra), que queda sobre la pantalla actual y sigue abierta al navegar: si sugiere "Ir a Fiados" y
el operador lo toca, Fiados aparece detrás de la ventana. Ambas comparten la conversación de `stores/conversacion.ts`,
separada por negocio y guardada en el dispositivo desde ADR-052 (ver §14). Al empezar ofrece preguntas sugeridas.

**Trabajar con el Asistente a la vista (ADR-047).** La ventana va junto a la pantalla, no encima: en pantalla ancha (o
teléfono acostado) es una columna a la derecha; en teléfono y tablet de pie, una hoja abajo que se **achica** a su barra,
y el contenido gana espacio al final para que todo campo quede por encima. Llevar a otra pantalla desde el apartado pasa
la conversación a la ventana (`llevarConAsistente`): nunca se pierde de vista. La app actúa sola solo en dos casos, que
decide una regla fija sobre lo que escribió el operador (`ia/acciones.py`, nunca el modelo):

| El operador…                           | Ejemplo                                 | La app                                                            |
| -------------------------------------- | --------------------------------------- | ----------------------------------------------------------------- |
| pide ir o hacer algo                   | "Quiero registrar una compra"           | abre Compras con el Asistente al lado: "Abrí Compras. Sigo aquí…" |
| pregunta dónde está algo o qué tocar   | "¿Qué botón toco para hacer un pedido?" | abre la pantalla y **marca** `compras.nuevo-pedido` 4 s           |
| pregunta una cifra o cómo se hace algo | "¿Qué pedido llega mañana?"             | solo deja el botón ("Ir a…", "Muéstrame…")                        |

El modelo señala con `ACCION: resaltar <apartado>`: el apartado es un `data-ai-id` real de la lista blanca `APARTADOS`
(16 partes, solo lo visible al abrir cada pantalla; un test verifica que existan en el frontend). La app lo trae a la
vista debajo de la barra y lo marca con el color del Asistente (`componentes/asistente/senalar.ts`). En la pantalla abierta
solo se marca si esa parte está dibujada en ese momento, y el aviso dice solo lo que pasó. El backend recibe además
`pantalla_actual` para decir "toca este botón" donde el operador está.

Con una orden llenada esperando «Guardar orden», el frontend envía `orden_llenada_pendiente`. Si el operador pide
guardarla sin negarlo ("guárdala", "grábala", "sí, dale"; no "no la guardes": `borrador.pide_guardar`), la respuesta es fija,
sin llamar al modelo (funciona con el proveedor caído)
(`CONFIRMA_TU`), lleva `pedir_confirmacion: true` y la tarjeta de la orden abre «¿Guardo la venta…?» (ADR-070): guarda
solo si la persona toca o dice «sí» mientras está a la vista. Al guardarse desde `BorradorAsistente`, desaparece la
tarjeta de llenado y se muestra `Orden guardada` tanto en Ventas (`ventas.borrador-guardado`, 10 s o hasta «Entendido»)
como en la conversación del Asistente. Con orden
pendiente no se reemplaza "revisa la orden" por el pedido de productos, y la red de seguridad `desde_lo_dicho` solo mira
el mensaje actual (no rehace la orden anterior).

La ventana del Asistente tiene «Limpiar» (y la pantalla completa «Limpiar conversación», fija junto al título, «Usar en ventana», «Lo que recuerda de tu negocio» y «¿Cómo funciona?» en `asistente.barra-opciones`, ocupando todo el ancho y alto disponibles sin encuadre mediante `<Pantalla llena>` sobre el área con scroll interno del chat, acotada en memoria y disco a `MAX_GUARDADOS = 40`): borra el hilo
también del dispositivo. Tanto el frontend (`historialLimpio`, mensajes `esError`) como el backend (`_limpiar_historial` y regla del prompt en `ia/servicio.py`) excluyen avisos locales previos de fallo de conexión del historial enviado al modelo para evitar que imite un error antiguo tras recuperarse la red. Al abrir la ventana en columna con letra grande o menos de 85em, el menú lateral se
pliega y vuelve al cerrarla (ADR-072). Al dictar, el texto reconocido aparece directamente dentro del mismo cuadro «Escribe tu pregunta» y una mini-franja compacta sobre la caja (`<prefijo>.escuchando`, `role=status`) muestra "Escuchando… habla ahora" / "Te oigo…" con barras en movimiento cuando el navegador detecta voz (`onspeechstart`). Quieto con `prefers-reduced-motion`. Lo dictado se envía solo al terminar de hablar (decisión del owner,
2026-12-12, en lugar de revisarlo antes); si salió mal, «Corregir» en el último mensaje lo retira junto con la respuesta.
Al tocar «Hablar» se pide el micrófono primero (`getUserMedia`, y se recuerda en la conversación para los turnos
siguientes), así el navegador muestra su permiso; si lo niega,
no hay https o el micrófono no responde en 6 s, se avisa junto al botón en vez de quedarse callado. Al responder, el
Asistente lee el texto en voz alta (Piper local vía `POST /api/asistente/hablar` si `voz_local` está activo, o
`speechSynthesis` en `es-PE`; se controla con **«Voz: sí/no»**, **«Escuchar»**, **«Hablar ahora»**, **«Callar»** y
**«Terminar conversación»**) y reabre el micrófono en modo fluido hasta que se detenga, haya silencio (`no-speech`),
se escriba/corrija o se abra «¿Guardo la venta…?». En el teléfono la
hoja del Asistente se achica al tocar la pantalla de atrás (ese toque solo achica y no ejecuta el botón de atrás) y también al guiar, resaltar o llenar una orden/formulario en hoja móvil, dejando ver la navegación y el scroll; al achicarse mantiene montada la conversación con barra viva (`asistente-ventana.barra-min`: estado/subtítulo + **«Hablar»** / **«Callar»** / **«Terminar»**). En la hoja expandida, las acciones secundarias (**«Voz: sí/no»**, **«Limpiar»**, **«Pantalla completa»**) pasan a **«Opciones»** y abajo queda un solo botón contextual (**«Hablar»** cuando la caja está vacía o **«Enviar»** al escribir) para dar prioridad a los mensajes. Las preguntas sugeridas van
en una fila que se desliza y
«Lo que recuerda de tu negocio» está arriba, junto a «Usar en ventana» y «Limpiar conversación» (y dentro de **Opciones** en la ventana flotante), abriéndose en ventana modal (`Modal.tsx`: portal al `body`, bloqueo de scroll y cierre por `Escape` respetando diálogos apilados, clic fuera o **Cerrar**) igual que **¿Cómo funciona?**, **Lo que no se guardó** y las secciones/formularios secundarios de Ventas, Productos, Fiados, Gastos, Puestos, Usuarios y Caja de hoy para no desplazar elementos en pantalla.
  Si el modelo da un monto sin respaldo y el operador NO preguntó por dinero («¿cómo creo un producto?»), se
  quitan solo esas frases y llega el resto; si no queda nada útil, «No te entendí bien…» sin llevar a la Caja.
  «No tengo esa cifra» y el botón a la Caja quedan para cuando sí preguntó una cifra. La guía del modelo
  describe Productos (cómo crear uno), Ingresos, Salidas sin venta, Traslados y Puestos y estantes.
- **Nunca formato interno a la vista** (Auditora O11-6c): de la respuesta se quitan las frases con `VENTA:`, `PARA:`,
  `<nombre>`, las que quedan colgando en «:» o con comillas sin cerrar, y, con la orden ya llenada, los pasos para
  llenarla a mano («toca Nueva orden y agrega…»). Con orden llenada siempre queda la frase de «Guardar orden»
  (`borrador.sin_formato_interno`).
- **Crear o mover no es vender** (Auditora O10-6b): si el operador habla de crear, registrar o agregar un producto,
  de un producto nuevo, del inventario, del stock, de traslados o de mover mercadería, nunca se llena una orden de
  venta, ni desde la línea `VENTA:` del modelo ni desde sus palabras (`borrador.no_es_venta`).
- **Probar micrófono y cámara** (Equipos y ticket): pide cada uno al navegador de ese equipo y dice en palabras qué
  respondió (permitido, negado con qué tocar, sin conexión segura, ocupado, sin el aparato o bloqueado por `Permissions-Policy` del servidor). Sirve para saber por qué
  un teléfono no muestra la pregunta de permiso. Consulta antes `document.permissionsPolicy`/`featurePolicy` y el estado del sitio (`navigator.permissions`): si el servidor lo bloquea, avisa reiniciar con la versión al día; si el sitio está
  bloqueado, guía a Configuración de sitios de Chrome; si el sitio no está bloqueado y aun así se niega sin preguntar,
  el bloqueo es del teléfono (interruptor «Acceso al micrófono» de los ajustes rápidos o permiso de la app Chrome).
(y la orden que haya llenado) y lo devuelve a la caja. «Limpiar» se puede deshacer durante 10 s.

La regla que decide qué hace sola la app reconoce **toda forma del verbo** ("registrar", "anota", "regístrala por mí",
"¿cómo registro…?"), excepto el pasado ("dime que ya registraste…"). Una pregunta de cifras ("¿cuánto vendí hoy?") no
mueve nada. Ante "¿cómo…?" el Asistente da los pasos con los nombres de los botones y ofrece hacerlo.

**El Asistente llena la orden; el operador la guarda (ADR-049).** Si el operador pide registrar una venta y dice qué
lleva, el modelo escribe una línea por producto y, si dijo para quién, una línea `PARA`:

```
VENTA: 1 x Arroz Costeño
PARA: Sra. Bertha
```

`ia/borrador.py` la lee (tolera "1 kg x", "1 kilo de" y precios de relleno como `a <precio>`) y la app abre Ventas con la
tarjeta **"El Asistente llenó esta orden"**: nombre de la orden, producto, cantidad y precio, todo editable, y nada
guardado hasta tocar **«Guardar orden»**. Invariantes, ninguna depende del modelo:

- Solo hay orden llenada si el operador pidió registrar, en este mensaje o en el anterior ("regístrala por mí").
- Si un modelo dice que llenó algo ("te dejé la orden llenada", "te lo dejé llenado", "toca «Guardar»") y no trae
  ninguna línea `VENTA` ni de formulario, esa respuesta se descarta y responde el siguiente modelo; si ninguno las
  trae, se le pide al operador lo que falta y nunca le llega la afirmación falsa (`DICE_QUE_LLENO_UNA_ORDEN`).
- Si un modelo afirma haber guardado, registrado o cobrado algo por su cuenta ("la orden quedó guardada", "la registré",
  `borrador.afirma_que_guardo`), esa respuesta también se descarta; si ningún modelo responde sin mentir (y en el
  router como defensa final), responde con `NO_LA_GUARDE_PENDIENTE` señalando `ventas.borrador-guardar` si hay orden
  pendiente, o con `NO_GUARDO_YO`.
- Lo que dijo el operador manda sobre lo que escribió el modelo (`ia/borrador.py`):
  - con un solo producto, una fracción dicha ("medio kilo", "kilo y medio", "un cuarto", "1/2") reemplaza la
    cantidad del modelo (`corregir_cantidad`); con dos fracciones no se adivina. "Medio kilo" cuenta aunque
    vaya tras "por" ("por medio kilo de arroz"); solo "por/en medio de…" no es cantidad. Con una orden ya
    llenada esperando, la fracción sale solo del mensaje actual;
  - un tratamiento solo ("señor", "la clienta", "doña") no es nombre de orden: queda sin nombre (`nombre_de_orden`);
  - red de seguridad: si pidió o describió una venta ("va a llevar…", "orden/venta/pedido de/para…", `LLEVA`), o si
    está respondiendo a "Dime qué productos lleva…" (`ASISTENTE_PIDIO_PRODUCTOS`) sin hacer una pregunta, nombró UN
    producto del inventario sin dudas EN EL MENSAJE ACTUAL y ningún modelo escribió `VENTA`, la app arma la orden con lo
    dicho, sin precio (lo pone el inventario) (`desde_lo_dicho`). De los mensajes anteriores solo toma para quién es
    (`_CLIENTE_DICHO`, con o sin mayúscula en el nombre): así nunca
    rehace la orden anterior ante un "hola, ¿me escuchas?". Con dos
    candidatos, una pregunta o nada reconocible no se llena nada.
- "Genera", "véndele", "haz", "nueva venta/orden" cuentan como pedido de hacer (`acciones.pide_ir_o_hacer`); el
  pasado ("vendí", "generaste") no.
- **Un precio que el operador no dijo se descarta**: la línea queda con el precio del inventario, o en blanco.
- Cada línea se enlaza con su producto si el nombre calza, sin importar mayúsculas, tildes ni plurales
  (`inventario/nombres.ts`): así descuenta stock al guardarse.
- Si el texto del modelo habla de "revisa la orden" y no hay orden llenada, se reemplaza por un pedido de los productos:
  el operador nunca busca una orden que no existe. Ninguna línea de control (`ACCION`, `VENTA`, `PARA`) llega a la pantalla.
- El verificador de cifras acepta también el **producto** de dos cifras del operador (2 × 4.80 = 9.60).

Para escribir bien los nombres, el modelo recibe `productos_del_inventario`: solo los nombres, sin stock ni precios.
En la conversación, cada producto del inventario que se nombra (lo diga el Asistente o el operador) es un **enlace** a su
tarjeta en Inventario, que se abre y se marca. Se le puede **hablar** al Asistente (botón «Hablar»): el dictado del
navegador escribe lo entendido mientras se habla y lo envía al terminar.

**Verificador de cifras (ADR-042):** cada monto de la respuesta debe estar en el contexto o en lo que dijo el operador. Si
un modelo inventa uno, se prueba el siguiente; si todos fallan, se responde con un mensaje de respaldo y el botón a la Caja.

**Calidad medida:** `python -m ia.evaluar` corre 19 casos fijos sobre una demo temporal. Con NVIDIA el 2026-11-01:
`nemotron-3.5-bolt-e4b` 19/19 en una corrida, mediana 1,4 s, sin nombres reales hacia el proveedor en 30 llamadas (Bolt tuvo
404 intermitentes, cubiertos por los reintentos). Entre corridas hay variación: hubo 17/18 antes de añadir el caso de Compras.
El 2026-11-07, con la pantalla de Inventario en la guía: 18/19 y 19/19, mediana 1,2 s. El fallo intermitente es "cómo
cobrar" sin nombrar el botón. Nombrar "reportes" en la guía hacía que el modelo los mencionara; ahora la guía dice
que solo hay cifras de hoy. El Asistente no ve el stock: ante "¿cuánto arroz me queda?" ofrece ir a Inventario.

**Dataset:** `python -m ia.dataset salida.jsonl` exporta solo lo valorado "Me sirvió", sin borradores, sin respuestas de
respaldo y sin cifras ausentes de su contexto. Una valoración posterior negativa saca el ejemplo.

## 6. Respaldo y restauración (ADR-044)

Código: `backend/modules/respaldo/servicio.py`, `frontend/src/componentes/barra-superior/Respaldo.tsx`.

```mermaid
flowchart TB
    G[Guardar una copia] --> BK[API backup de SQLite<br/>coherente con WAL] --> INF[+ respaldo_info: de qué negocio es] --> ARC[archivo .db para el vendedor]
    ARC --> REV{Revisar en carpeta temporal}
    REV -->|cabecera, integridad, tablas,<br/>triggers/vistas| NO1[400 no sirve]
    REV -->|otro negocio o versión más nueva| NO2[409]
    REV -->|ok| ANT[guardar lo actual en respaldos/] --> REE[reemplazar] --> MIG{migrar al esquema de hoy}
    MIG -->|falla| VOL[volver a lo anterior · 409]
    MIG -->|ok| FIN[204: el dispositivo limpia su caché y recarga]
```

- Recuperar no se ofrece con cambios sin enviar en la cola: se perderían.
- La copia no lleva los PIN, la llave de IA ni el secreto de sesión; va **sin cifrar** y la custodia el vendedor (D-23).

## 7. Inventario en pantalla

Código: `frontend/src/modules/inventario/`. El stock no se escribe a mano: **Contar lo que hay** envía cuánto hay y el
servidor calcula la diferencia (ADR-031); **Registrar merma** resta; las ventas con `producto_uuid` y las compras
recibidas con cantidad lo mueven solas. Las cantidades viajan con 3 decimales y en el frontend se llevan en milésimas
enteras, igual que el dinero en céntimos. Todo pasa por la cola offline; "Queda poco" y "Descuadre" se dicen con
palabras, calculados igual que `_con_estado` del backend.

**Vender un producto del inventario:** debajo del campo Producto se muestran hasta 6 productos más vendidos como botones
tocables (ordenados offline-first por uso local en `localStorage` y stock disponible) más «Ver todos». Al escribir el producto en una venta aparecen los que coinciden. Al elegir uno,
la cantidad se pide en su unidad (`leerCantidadEscrita` acepta decimales, unidades y fracciones como "medio kilo", "un cuarto", "1/2"; `leerMontoEscrito` acepta "S/ 12", "S/12.50", "12 soles") y el monto se sugiere con `montoPorCantidad` (precio × cantidad, redondeado al céntimo;
el operador puede cambiarlo). El dictado por voz vive centralizado en el Asistente para mantener alineados los formularios de Ventas (Producto usa escritura, botones rápidos, escáner o lector USB). El ítem viaja con `producto_uuid` y `cantidad_num`, y el servidor descuenta por el evento
`venta.item_registrado`; quitar el ítem lo devuelve. La pantalla refleja el stock al instante con `ajustarLocal`, que no
encola nada. Sin elegir, se vende con texto libre y el stock no cambia.

## 8. Datos de práctica

`POST /api/dashboard/demo/reiniciar` borra lo practicado y vuelve a sembrar con las fechas de hoy; con un negocio real da
`403`. El botón pide confirmación en dos pasos y limpia también lo guardado en el dispositivo, para que la cola no reenvíe
operaciones de la práctica anterior.

## 9. Caja con saldo inicial y Gastos (ADR-051)

Código: `backend/modules/caja/`, `backend/modules/gastos/`, `frontend/src/modules/dashboard/EnCaja.tsx`,
`frontend/src/modules/gastos/`. Decisión del owner (2026-11-17): la caja empieza siempre con un saldo en efectivo y
otro en Yape.

```mermaid
flowchart LR
    A[Abrir caja<br/>efectivo + Yape iniciales] --> C{En caja ahora<br/>por medio}
    V[Ventas cobradas y abonos<br/>tabla pagos, por metodo_pago] -->|+| C
    G[Gastos del puesto y de la casa] -->|−| C
    P[Compras: Ya le pagué en efectivo / con Yape] -->|evento compra.pagada| G
```

- **En caja = inicial + ingresos − egresos**, por separado en efectivo y en Yape. Un fiado no es dinero: no entra hasta
  que se abona. El día es el peruano (`rango_utc_del_dia`); la hora de cada operación la pone el dispositivo.
- **Cobros anulados no cuentan (Orden 11, paso 4):** un Pago `ANULADO` no suma a la caja del día de su cobro original.
- **Una apertura por día**: repetirla corrige los saldos (dato maestro, gana la última). Si la caja no se abrió, se
  muestra el formulario "¿Con cuánto empiezas hoy?" y todo cuenta desde cero.
- **Gastos**: monto, de dónde salió (gaveta o Yape), si es del puesto o de la casa, y su categoría. Separar el puesto de
  la casa es lo que deja ver si el negocio gana (Modulo-Gastos.md). Idempotentes por `uuid`; borrar uno mal anotado lo
  elimina.
- **Pagar un pedido**: "Ya le pagué en efectivo / con Yape" cierra el pedido y publica `compra.pagada` con `monto_real`.
  Gastos lo anota una sola vez por pedido (`orden_compra_uuid` único). Sin Gastos, el pedido se cierra igual.
- **Aislamiento**: la Caja lee Ventas y Gastos dentro de un `try`; si uno falla, esa parte queda en cero y se dice en
  `no_disponibles`.
- **El Asistente** recibe `caja_abierta` y `en_caja` en su contexto: "¿cuánto tengo en efectivo?" se responde con la cifra
  real. Lleva a Gastos ("quiero anotar un gasto") y corrige hacia Gastos un "Ir a la Caja" cuando se habla de gastos.

## 10. Costo, vencimientos y código de barras (D-22)

- **Costo de la última compra**: al recibir un pedido con cantidad (`compra.item_recibido`), Inventario guarda
  `costo_ultimo = monto ÷ cantidad`, redondeado al céntimo, solo si el movimiento es nuevo (un reenvío no lo cambia). La
  tarjeta dice "Costó S/ 3.60 · ganas S/ 0.60 por unidad" (en rojo si se vende por debajo del costo).
- **Vencimiento por lote (FEFO)**: cada movimiento (`movimientos_inventario.vence_el`) puede guardar la fecha de caducidad de ese lote (recepción de compra, ingreso en stand, traslado o merma). `lotes_por_producto` calcula el stock vivo por `(ubicacion_id, vence_el)` descontando por salida primero lo que vence antes en esa ubicación (FEFO); cuando un lote anterior se agota por ventas o traslados/mermas, `productos.vence_el` avanza automáticamente al siguiente lote activo. Se corrige o borra a mano ("ya no queda ese lote"). `vence_pronto` = vence en 7 días o menos (o ya venció) **y queda stock**; `vencido` = ya pasó.
- **Inventariado en stand y Kardex diario**: crear un producto en **Nuevo producto** puede registrar un stock supuesto, pero luego ofrece **Inventariar en un stand** (`InventariarEnStand.tsx`) para escanear el QR del stand (distinguiendo Puesto 1 vs Puesto 2) y escanear los códigos de barras de cada unidad (`mantenerAbierto`) o validar la cantidad manual si no tiene código, con fecha de caducidad por lote. El **Kardex diario** (`GET /api/inventario/kardex`) muestra los movimientos del día con fecha, hora peruana, stand/puesto y operario desde sus tablas de dimensión (`productos`, `ubicaciones`). Las compras recibidas escanean destino QR, cantidades y vencimiento por lote; traslados restan origen y suman destino conservando caducidad; ventas y retiros sin venta solo salen (y solo reingresan ante anulación o devolución).
- **Pendientes de inventariar, regalos/yapas y regularización por voz**: si al recibir una compra se deja vacía la cantidad de stock (o el producto aún no existe en Inventario), el evento `compra.item_recibido` registra un `PendienteInventariar` (migración `0014`) que se muestra en **Dashboard** (`pendientes_inventariar`) y en **Productos** (`inventario.pendientes`, con opción de **Crear producto** si aún no existe o **Ubicar en stand** anotando opcionalmente regalos/yapas `cantidad_regalo` como `INGRESO` con causa `bonificacion` sin diluir el costo unitario). Además, `GET /api/inventario/sugerencias-negativos` cruza productos con stock negativo contra recepciones pendientes o pedidos cercanos del proveedor para sugerir asociarlos o recibirlos. El Asistente incluye `backend/ia/regularizacion.py` y `resumen["pendientes_regularizar"]` (con nombres de proveedores seudonimizados) para guiar paso a paso por voz.
- **Código de barras, ficha web y foto**: al crear un producto se parte del código de barras (escaneado con cámara con `tipoEsperado="producto"` en celular o laptop/webcam, leído por USB/Bluetooth con `Enter`, o generado como código interno EAN-13 `200…` mediante **Generar código interno** para productos sin código de fábrica, e imprimible junto con comodines desde **Etiquetas de códigos**). Tanto en cámara (`validarCodigo.ts`) como en formularios y esquemas del servidor (`schemas.py`), los códigos de stand/puesto (`MP-UB-…`, `P1…`) y los de producto quedan aislados para evitar inserciones cruzadas. Cuando hay red y el código no es interno (`200…` / `MP-…`) ni de stand, consulta `GET /api/inventario/codigo/{codigo}` (`catalogo_web.py`: Open Food Facts, Open Beauty Facts, Open Products Facts, Open Pet Food Facts y UPCitemdb, normalizando EAN-13/UPC-A) para mostrar una vista previa y que el operador confirme (`Sí, usar estos datos` o `No, escribirlo yo`); sin red crea el producto igual offline. Opcionalmente guarda una foto tomada con cámara (`TomarFoto`, `foto`, ubicado junto al campo Nombre y en la fila de acciones al editar) que se muestra como miniatura en el catálogo y en `AccionProducto`. También el Asistente puede prellenar **Nuevo producto** mediante `PRODUCTO:` para que el operador lo revise, agregue foto si quiere y confirme con «Guardar producto». La búsqueda global de la barra superior (`BuscadorGlobal`) también navega a pantallas, productos y clientes desde cualquier vista.

## 11. Pago de fiado, gasto, merma y producto llenados por el Asistente (D-28)

Mismo principio que la orden de venta (ADR-049): **el Asistente llena, el operador guarda**. Una línea por respuesta
(`ia/formularios.py`):

```
ABONO: Cliente 3 | 10.00 | yape
GASTO: 5.00 | transporte | efectivo | puesto | pasaje
MERMA: 2 x Leche Gloria | vencido
PRODUCTO: Queso fresco | kg | 18.00 | 5 | 2 | 7750182001234 | si
```

La app abre Fiados, Gastos o Inventario con el formulario de siempre ya llenado y la frase "Lo llenó el Asistente:
revísalo y toca «Guardar …». Aún no se guardó nada". Reglas fijas: solo si el operador pidió anotar o crear; precio, stock inicial, mínimo, código de barras y vencimiento solo si el operador los dijo; medio, ámbito, categoría y unidad de listas cerradas (un "otros" del modelo se corrige por palabras claras: pasaje →
transporte, luz → servicios); si el producto nuevo trae código de barras, **Nuevo producto** consulta la ficha web automáticamente y queda pendiente por si dice «guárdalo». El cliente se busca en la lista de los que deben y el producto en el inventario, sin
importar plurales ni tildes; si no aparece, se dice.

**Seudónimos y tratamientos**: "Sra. Rosa" también se oculta cuando llega como "señora Rosa", "sra rosa" o "doña Rosa"
(y "Don Julio" como "señor Julio"). Sin esto, el modelo veía el nombre real y llenaba el pago a otra clienta (visto en
`ia.evaluar`). El nombre solo, sin tratamiento, no se toca ("rosa" también es un color).

**Abono por medio de pago y Nuevo fiado**: desde **Fiados** y **Ventas** se puede iniciar un **Nuevo fiado** en modal (`fiados.nuevo-fiado` / `ventas.nuevo-fiado`, eligiendo cliente o tocando **Registrar a «nombre» como cliente nuevo** y abriendo su orden en **Ventas**); además, el formulario de abono pregunta "Pagó en efectivo / Pagó por Yape o Plin"; antes todo
abono entraba como efectivo y la caja lo sumaba en la gaveta aunque llegara por Yape.

**Abono mayor que la deuda (Orden 11, paso 2):** si el operador escribe un monto > deuda del cliente, el formulario **no
envía nada** y muestra un diálogo con tres botones:
- «Pagó todo»: abona exactamente la deuda (sin `a_favor`), la deuda queda en 0.
- «Dejar a favor»: abona el monto escrito con `a_favor: true`, la deuda queda negativa (saldo a favor, se descuenta del
  siguiente fiado).
- «Corregir el monto»: cierra el diálogo y el operador edita el campo.
El servidor también rechaza `422` si llega `monto > deuda` sin `a_favor: true` (la UI es la primera defensa).

**Estado de cuenta del cliente (Orden 15.4):** `GET /api/ventas/clientes/{uuid}/cuenta?limite&desde` devuelve el detalle
movimiento a movimiento fusionando ventas `fiada` del cliente (con sus items) y abonos `VALIDO` sin `venta_id` — exactamente
la definición de la deuda derivada (§1.3). Responde un arreglo descendente por fecha. Cada movimiento lleva `tipo`
(`fiado`|`abono`), `fecha`, `monto` **sin signo** (el sentido lo da `tipo`), `items` solo en `fiado` (en `abono` es `null`) y
`saldo_despues` **con signo** (positivo = debía tras el movimiento, negativo = saldo a favor, 0 = sin deuda). El
`saldo_despues` se calcula acumulando desde el inicio de la cuenta: la página 2 no reinicia en 0. Paginación offset del
módulo (`limite` default 50, máx. 200; `desde`); cliente inexistente → `404`.

## 12. ¿Cómo me va? — Análisis (Fase 7)

Código: `backend/modules/analisis/`, `frontend/src/modules/analisis/`. Solo lectura, sin tablas propias.

- **Vendido** (como "Vendiste hoy", sumado por día peruano) − **pagado a proveedores** − **gastos del puesto** =
  **resultado del negocio**; menos **gastos de la casa** = **libre**. Los fiados se muestran aparte: no son dinero hasta
  que se abonan.
- Períodos: esta semana (desde el lunes), este mes (hasta hoy) y el mes pasado completo.
- **Ganancia por producto**: lo vendido de cada producto del inventario menos cantidad × costo de la última compra;
  es un estimado y solo cuenta productos con costo.
- La frase de arriba dice el resultado en palabras: "te quedó S/ X libre", "el negocio dejó S/ X pero la casa gastó
  más" o "gastaste más de lo que vendiste".
- El Asistente recibe la semana y el mes: deja de responder "solo tengo las cifras de hoy".

## 13. Puestos, gestión de inventario y zonas por rol (ADR-059, 060, 066)

Implementado el 2026-12-10 (migración 0009). Tests en `backend/tests/test_puestos.py`.

### Zonas según el rol (ADR-066)

```mermaid
flowchart LR
  LOGIN(["Ingreso con usuario y PIN"]) --> ROL{"Rol en el token"}
  ROL -- "vendedor" --> V["Vender: Caja de hoy · Ventas · Fiados · Gastos · Avisos"]
  ROL -- "gestor" --> G["Vender + Gestionar: Productos (con Conteo) · Compras · Ingresos<br/>Salidas sin venta · Traslados · Puestos y estantes"]
  ROL -- "dueño" --> D["Vender + Gestionar + Del dueño: Análisis · Usuarios<br/>interruptores de los puestos · copia de datos"]
  G & V & D --> SRV["Cada router valida el rol en el servidor (403)"]
```

Los roles son **escalonados**: el gestor puede todo lo del vendedor y el dueño todo lo del gestor. Si alguien abre
por dirección una pantalla que no le toca, la app lo lleva a la Caja de hoy.

### Movimientos de inventario por tipo

| Tipo                  | `motivo`                                                                               | Signo | Quién                                 | Ubicación                                                      |
| --------------------- | -------------------------------------------------------------------------------------- | ----- | ------------------------------------- | -------------------------------------------------------------- |
| Venta                 | `venta`                                                                                | −     | todos                                 | puesto del celular (`puesto_uuid`); sin puesto, el principal   |
| Ingreso por proveedor | `compra`                                                                               | +     | gestor, dueño (al recibir en Compras) | `destino_uuid`, o el primer puesto que almacena                |
| Ingreso sin compra    | `ingreso` + `causa` (`bonificacion`, `devolucion_cliente`, `stock_inicial`)            | +     | gestor, dueño                         | puesto o estante                                               |
| Salida sin venta      | `merma` + `causa` (`vencido`, `danado`, `regalado`, `consumo_casa`, `perdida`, `otro`) | −     | gestor, dueño                         | puesto o estante                                               |
| Anulación de venta    | `venta` (devuelve)                                                                     | +     | quien anula                           | el mismo lugar de donde salió                                  |
| Traslado              | `traslado`: `traslado_salida` y `traslado_entrada`                                     | − / + | gestor, dueño                         | origen y destino                                               |
| Conteo                | `ajuste`                                                                               | ±     | gestor, dueño                         | el puesto: el contado fija el stock de ese puesto, no el total |

Cada fila es un movimiento idempotente por `(origen_tipo, origen_ref)` (ADR-031, ADR-032) y suma o resta en
`productos.stock_actual`, que sigue siendo el total. El stock de un puesto es `Σ delta` del puesto y sus estantes.

### Venta con el stock en otro puesto (ADR-060)

```mermaid
flowchart TD
  INI(["El celular eligió su puesto<br/>(lo toca o escribe el código del QR)"]) --> VEN["Venta: el stock sale de ese puesto"]
  VEN --> ST{"¿Le alcanza?"}
  ST -- "Sí" --> OK["Venta guardada"]
  ST -- "No" --> NEG["Venta guardada igual; el puesto queda en negativo"]
  NEG --> AV["Aviso para gestor (y dueño): «Trae N de P2 a P1»<br/>origen_ref venta:item, no se repite"]
  AV --> TR["Gestionar → Traslados: confirma origen, cantidad y destino"]
```

Al elegir su puesto, el celular solo ofrece los puestos que venden. Reglas: una venta nunca se bloquea por stock; los interruptores `vende` y `almacena` solo los cambia el dueño y no alteran la historia; una salida con causa `perdida` avisa solo al dueño. En **Traslados**, la pestaña **Mínimos por trasladar** (`reposicion.ts`) lista automáticamente los productos agotados o en mínimo en puestos de ventas (`vende: true`) que cuentan con existencias en otros puestos o estantes (`lotes` en orden FEFO y `stock_por_puesto`), indicando la posición exacta donde recogerlos y ofreciendo **Preparar traslado** en un toque.

### Avisos (D-46, D-66)

```mermaid
flowchart LR
  MERMA["Salida con causa perdida"] -- "aviso.nuevo · para_rol dueno" --> AV[("avisos")]
  TRAS["Traslado entre puestos"] -- "para_rol vendedor" --> AV
  FALTA["Venta deja el puesto sin stock"] -- "para_rol gestor" --> AV
  BOT["«Avisar al dueño» (cualquier rol)"] -- "POST /api/avisos/al-dueno" --> AV
  AV -- "filtra por rol y usuario" --> APP["Pantalla Avisos · «N sin leer» cada 30 s"]
  APP -- "Ya lo vi" --> LEI[("avisos_leidos por usuario")]
```

Cada aviso nacido de un evento lleva un `origen_ref` único (`merma:<uuid>`, `venta:<item>`): reenviar la operación no
lo duplica. Pendiente: SSE en la red local, voz y push (ADR-061).

## 14. Memoria del Asistente y conversación guardada (D-26, ADR-052)

**La conversación** se guarda en la base local del negocio (IndexedDB, tabla `conversacion`): recargar o actualizar la app
no corta el hilo. Se guardan los últimos 40 mensajes; al modelo siguen yendo solo los últimos 6 turnos. "Empezar una
conversación nueva" y "Reiniciar datos de práctica" la borran. Si el navegador no puede guardar, sigue en memoria.

**Lo que recuerda del negocio** (`memorias_asistente`):

```mermaid
sequenceDiagram
    participant O as Operador
    participant R as /api/asistente/preguntar
    participant M as Modelo
    O->>R: "Acuérdate que la Sra. Rosa paga los viernes"
    R->>R: alias para TODOS los clientes y proveedores · recuerdos → lo_que_recuerdas (seudonimizados)
    R->>M: contexto + pregunta ("… Cliente 3 paga los viernes")
    M-->>R: "Lo tendré en cuenta." + RECORDAR: Cliente 3 paga los viernes
    R->>R: ¿pidió recordar? (regla fija) · reidentificar · sin repetidos
    alt pasa de 20
        R->>M: repensar la lista (seudonimizada) en 15
        M-->>R: lista nueva (si falla: los 15 más nuevos)
    end
    R->>R: escribir (BEGIN IMMEDIATE, después de la red)
    R-->>O: "Lo tendré en cuenta." + "Lo anoté para recordarlo: Sra. Rosa paga los viernes" [Olvidar esto]
```

Invariantes:

- Se guarda **solo** si el mensaje del operador pide recordar o cuenta algo que dura ("acuérdate", "siempre", "prefiero",
  "cada sábado"…, `ia/memoria.py`). Una pregunta de cifras nunca deja recuerdos aunque el modelo los proponga.
- La línea `RECORDAR` nunca llega al operador (se separa antes del verificador de cifras y la red final de
  `ia/acciones.py` la borra si viene mal escrita). Si el modelo solo escribió esa línea, el operador lee "Listo, lo voy a
  tener en cuenta."
- Se guarda con el nombre real (solo en la base del negocio); hacia el proveedor siempre viaja con alias.
- Máximo 20, de 160 caracteres. El operador ve todo en el panel "Lo que el Asistente recuerda" y olvida uno o todos.

## 15. Equipos del puesto y el ticket (ADR-057, ADR-062)

- Todo equipo es opcional: sin balanza el peso se escribe; sin impresora el ticket no sale y la venta sigue igual.
- **Escanear códigos y cámara** (D-30, D-67): usa `BarcodeDetector` cuando está disponible o `@zxing/browser` offline sobre cámara web (`getUserMedia`) en laptop/escritorio y celular (EAN/UPC/Code128/QR), además de lector USB como teclado. Al abrir la cámara en `EscanearCodigo` o `TomarFoto`, `linterna.ts` activa el flash (`torch: true`) por defecto cuando la cámara lo soporta y `configurarOpticaEscaneo` configura enfoque cercano/continuo, zoom inicial (`1.8×`), toque para reenfocar sobre el cuadro guía central (`.guiaEscaneo` con recorte ROI central) y botón «Enfoque cerca» si el hardware lo soporta; en **Equipos y ticket**, **Probar el micrófono**, **Probar la cámara** y **Calibrar enfoque con código** (`mostrarTexto`) van en una fila horizontal. Los botones de escáner (`EscanearCodigo`) y foto de producto (`TomarFoto`) usan íconos SVG reconocibles con `aria-label` y `title`. Sin cámara o permiso el botón se oculta o muestra aviso.
- **El ticket** lo define el dueño en «Equipos y ticket»: nombre arriba, un mensaje al pie de hasta 2 líneas (el
  contacto, p. ej. el WhatsApp) y el ancho del rollo (80 mm por defecto: la XP-365B; 58 mm posible). Siempre dice
  "No es comprobante de pago" (D-50). La vista previa y la impresión salen del mismo armado
  (`escpos.renglones_ticket`), con una venta de ejemplo que no se guarda; en pantalla la letra se achica para que las
  48 (o 32) columnas quepan enteras en cualquier ancho. En la red del puesto la práctica no cambia
  el ticket ni imprime (`403`). Los textos viven en `perifericos.json`, en la carpeta de datos, nunca en el repo, y son
  de cada negocio: lo que escribe la práctica no cambia el ticket real y «Reiniciar datos de práctica» lo olvida. El
  ancho del rollo es de la impresora (uno para todo el equipo): solo lo cambia un negocio real; la práctica guarda el
  suyo aparte. En un teléfono la vista previa no baja de ~10px y se desliza de lado, con aviso. Solo
  se aceptan caracteres que la impresora sabe escribir (PC850: letras, tildes, ñ, signos; sin emojis). Un número
  ("999 111 222") nunca se parte entre dos líneas. La vista previa cambia mientras se escribe, sin guardar.
