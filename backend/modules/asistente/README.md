# Módulo backend: Asistente (AI Companion)

## Qué es

El endpoint del Asistente que guía al operador (`docs/04-ia/AI-Companion.md`). Toda llamada a un modelo pasa por
`backend/ia/` (regla no negociable de AGENTS.md): este módulo no sabe si detrás hay NVIDIA NIM o un modelo local.

## Qué datos maneja

Una tabla: `memorias_asistente` (`models.py`, `recuerdos.py`): lo que el operador le pidió recordar (ADR-052). En cada
pregunta:

1. Calcula el resumen de caja del proyecto del token (`modules/dashboard/servicio.py`, importado de forma perezosa: si
   falla, responde sin cifras) y reúne `pendientes_regularizar` (ventas rápidas por completar, recepciones por
   inventariar y sugerencias para stock negativo, filtrados según el rol del operador). Ante preguntas de regularización,
   `ia/regularizacion.py` responde de forma determinística paso a paso por voz sin llamar al modelo.
2. Da alias a todos los clientes y proveedores y seudonimiza resumen, `pendientes_regularizar`, recuerdos (`lo_que_recuerdas`), pregunta e
   historial (`ia/privacidad.py`, ADR-034): el modelo ve "Cliente 1" o "Proveedor 1", nunca un nombre.
3. Pregunta al modelo (`ia/servicio.py`), en el orden verificado de `ia/configuracion.py` (ADR-036).
4. Convierte las líneas `ACCION: ir_a <pantalla>` en botones de lista blanca (`ia/acciones.py`, ADR-037).
5. Si el registro está activo, guarda el intercambio seudonimizado para un futuro fine-tuning (`ia/registro.py`, ADR-038).
6. Si el operador pidió recordar algo y el modelo escribió `RECORDAR: <hecho>`, lo guarda con el nombre real, sin
   repetidos; al pasar de 20 recuerdos, el modelo repiensa la lista en 15 (`ia/memoria.py`).

## Qué acciones permite

| Endpoint | Acción |
|---|---|
| `POST /api/asistente/preguntar` | `{mensaje, historial?, pantalla_actual?, orden_llenada_pendiente?, producto_llenado_pendiente?}` → `{respuesta, acciones, borrador?, formulario?, recordado, pedir_confirmacion, id_respuesta, modelo}`; `503` si no hay proveedor |
| `POST /api/asistente/valoracion` | `{id_respuesta, util}` → `204` ("Me sirvió" / "No me sirvió") |
| `GET /api/asistente/memoria` | Lo que recuerda de este negocio, del más nuevo al más viejo |
| `DELETE /api/asistente/memoria/{uuid}` | Olvida un recuerdo (`204`, idempotente) |
| `DELETE /api/asistente/memoria` | Olvida todo (`204`) |

## Configuración

Variables en `backend/ia/configuracion.py` (tabla en su docstring). Para Staging con NVIDIA:
`powershell -ExecutionPolicy Bypass -File scripts\staging-con-ia.ps1` (pide la llave oculta y verifica los modelos).
Para un modelo local: `MI_PUESTITO_IA_PROVEEDOR=local` y `MI_PUESTITO_IA_MODELOS=<modelo instalado>`.

## Cómo interactúa la IA

Este módulo ES la IA de cara al usuario. Sus límites: no inventa cifras (solo el resumen), no registra ni cobra, y una
acción sugerida nunca se ejecuta sin que el operador toque el botón.
