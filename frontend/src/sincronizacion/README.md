# Sincronización offline (frontend)

## Qué es

La cola que cumple la regla offline-first (AGENTS.md, ADR-032): toda escritura de Ventas, Fiados y Compras se guarda en el
dispositivo ANTES de enviarse, y se envía sola cuando hay red.

## Qué datos maneja

`base-local.ts` abre una base IndexedDB **por proyecto** (`mi-puestito-<proyecto>`) con:

| Tabla            | Contenido                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `operaciones`    | Cola: método, ruta, cuerpo (con `ocurrido_en`), descripción en palabras, estado e intentos |
| `ventasAbiertas` | Última versión de las órdenes abiertas, para abrir la app sin red                          |
| `clientes`       | Clientes buscados o creados, para fiar sin red                                             |
| `instantaneas`   | Última "Caja de hoy" conocida                                                              |

## Qué acciones permite

`cola.ts`:

- `encolar`: guarda y dispara el envío. La hora real viaja en `ocurrido_en`.
- `procesarCola`: FIFO, de a una. Sin red se detiene; `4xx` → queda **rechazada** con el motivo del servidor y sigue con
  las demás; `5xx` o `401` → se reintenta más tarde (nada se pierde).
- Cada operación guarda su `autor`. Si en la tablet entró otra persona, la operación queda **retenida**: no se envía con
  la sesión de otra persona, porque podría rechazarse por su rol o quedar a su nombre. Sale cuando su autor vuelve a entrar
  (`liberarRetenidas`), en su orden de siempre.
- `iniciarSincronizacion`: libera las retenidas de quien entró, reintenta al volver la red (`online`) y cada 20 s.
- `alAplicarOperacion`: avisa a quien escucha con la respuesta del servidor.

`componentes/sincronizacion/EstadoSincronizacion.tsx` muestra el estado ("Sin conexión. 2 cambios guardados en esta
tablet; se enviarán solos."), las retenidas por autor ("Hay 2 cambios que anotó «rosa»…") y las rechazadas. Cada
rechazo se explica en `rechazos.ts`: qué no llegó, con su monto y su hora, y qué hacer ("El cobro de Orden 1 (S/ 12.00, a
las 4:20 p. m.) no llegó al sistema. Vuelve a cobrarla."); lo que respondió el servidor queda en un detalle plegado.
**Corregir** (si hay dónde) lleva a la pantalla con el formulario lleno (`stores/corregir.ts`: un pago en
Fiados, un producto en la orden de Ventas; lo demás, a su pantalla) y nunca guarda solo. **Entendido** lo descarta y deja
constancia en Avisos del dueño («Se descartó sin corregir…»). Cada botón quita solo ese rechazo; con más de 2, los demás esperan detrás de **Ver los otros N**. En la barra el aviso
va en su propia franja, de lado a lado («2 cosas no se guardaron · Ver qué pasó»).

## Cómo interactúa la IA

`data-ai-id`: `sincronizacion.estado`, `sincronizacion.rechazadas`, `sincronizacion.retenidas-<usuario>`, `sincronizacion.rechazada-<id>` y sus `.corregir` y `.entendido`,
`sincronizacion.rechazadas.ver-todas`, `barra.rechazadas`. El
Asistente puede explicar qué significa el aviso de conexión; no manipula la cola.
