# Módulo: Avisos (frontend)

## Qué es

Lo que el negocio le avisa a cada persona (D-66), en la zona **Vender**: la ven todos los roles. El servidor decide qué
aviso ve cada rol (una pérdida solo el dueño). El menú muestra «N sin leer» junto a Avisos; `App.tsx` lo pregunta cada
30 segundos (`GET /api/avisos/pendientes`).

## Qué datos maneja

- `GET /api/avisos`: se guarda en el dispositivo (`base-local.ts`, tabla `avisos`) para verlos sin red, **por usuario**:
  si el dueño sale y entra la vendedora sin red, ella no ve la pérdida que solo era para él. Al cambiar de persona, la
  lista y el «N sin leer» se vacían antes de pedir los nuevos.

## Qué acciones permite

| Acción                                  | Botón                                                 |
| --------------------------------------- | ----------------------------------------------------- |
| Escribirle al dueño (quien no es dueño) | **Avisar al dueño** → «¿Qué pasó?» → **Enviar aviso** |
| Marcar un aviso como visto              | **Ya lo vi**                                          |

Las dos van por la cola: funcionan sin red y se envían al volver.

## Cómo debe interactuar la IA

- `data-ai-id`: `avisos`, `avisos.al-dueno-mensaje`, `avisos.al-dueno-enviar`, `avisos.aviso-<uuid>`,
  `avisos.leido-<uuid>`.
- Si quien vende pide algo que su rol no puede hacer (una salida sin venta), el Asistente le sugiere «Avisar al dueño».
  Nunca envía un aviso por su cuenta.
