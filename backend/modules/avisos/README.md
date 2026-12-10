# Módulo backend: Avisos

## Qué es

Mensajes del negocio para las personas que lo atienden (D-62, D-66, ADR-061). Los otros módulos **no importan** este:
publican el evento `aviso.nuevo` en `eventos.py` y, si Avisos está cargado, se guarda en la misma transacción. Si no está
o falla, la operación que lo originó (una venta, un traslado) se guarda igual.

## Qué datos maneja (tablas)

- **`avisos`**: `uuid`, `tipo` (`traslado`, `traer_de_otro_puesto`, `perdida`, `mensaje`), `mensaje` (≤ 300),
  `para_rol` (rol mínimo que lo ve), `para_usuario` (opcional: solo esa persona), `autor`, `puesto_uuid`, `creado_en` y
  `origen_ref` único (el mismo hecho nunca avisa dos veces: `venta:{item}`, `merma:{uuid}`, `traslado:{uuid}`).
- **`avisos_leidos`**: quién leyó cada aviso. Cada persona marca los suyos.

Quién ve qué: un aviso para `gestor` lo ven gestor y dueño; uno para `dueno`, solo el dueño. Por ahora:

| Tipo | Lo publica | Para |
|---|---|---|
| `traslado` | Inventario, al registrar un traslado entre puestos | todos |
| `traer_de_otro_puesto` | Inventario, si una venta deja un puesto en negativo y otro tiene | gestor y dueño |
| `perdida` | Inventario, salida sin venta con causa `perdida` | solo el dueño |
| `mensaje` | Avisar al dueño | solo el dueño |

Los mensajes pueden tener nombres de productos y lo que escribió una persona: son datos del negocio (ley peruana de
protección de datos personales); no se envían fuera del equipo del puesto.

## Qué acciones permite

| Endpoint | Descripción |
|---|---|
| `GET /api/avisos?solo_sin_leer=` | Mis avisos, del más nuevo al más antiguo, con `leido` |
| `GET /api/avisos/pendientes` | `{sin_leer}`: el número junto a "Avisos" en el menú |
| `POST /api/avisos/{uuid}/leido` | Marcarlo como visto (idempotente) |
| `POST /api/avisos/al-dueno` | `{uuid, mensaje, puesto_uuid?}`: cualquier rol le escribe al dueño. Reenviar no duplica |

El celular consulta cada 30 segundos. Llegar al instante (SSE en la red local), con voz y vibración, y Web Push con la
app cerrada quedan pendientes (ADR-061, D-37).

## Cómo interactúa la IA

El Asistente no lee avisos todavía. Si quien vende pide registrar una salida sin venta, el Asistente le sugiere contárselo
al dueño desde Avisos («Avisar al dueño») en vez de abrir una pantalla que su rol no ve.
