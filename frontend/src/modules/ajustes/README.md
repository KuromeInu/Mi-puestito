# Módulo: Ajustes (frontend)

## Qué es

Pantalla de configuración del negocio que **solo el dueño** ve (`docs/03-modulos/Modulo-Ajustes.md` pendiente D-75). Permite cambiar dos parámetros de seguridad para el dinero:

- **Umbral de confirmación**: a partir de este monto, al cobrar aparece una confirmación grande con el foco en "No, corregir" (default S/ 100).
- **Tope de venta rápida**: monto máximo que permite registrar como venta rápida (default S/ 500).

Lee y escribe `GET/PATCH /api/ajustes` vía `almacen.ts` (Zustand con defaults integrados; si no hay fila en el servidor, usa los defaults y no falla).

## Qué datos maneja

- `almacen.ts`: estado con `umbralConfirmacionCentimos` y `topeVentaRapidaCentimos`, más `cargando` y `error`.
- Persiste en memoria (no en IndexedDB); al recargar vuelve a leer del servidor o usa defaults.
- Montos en céntimos enteros; la UI muestra "S/ 100" y "S/ 500" pero guarda 10000 y 50000.

## Qué acciones permite

| Acción                              | Componente                                         |
| ----------------------------------- | -------------------------------------------------- |
| Ver y editar umbral de confirmación | `Ajustes.tsx` → input numérico con validación > 0  |
| Ver y editar tope de venta rápida   | `Ajustes.tsx` → input numérico con validación > 0  |
| Guardar cambios                     | Botón **Guardar** (PATCH /api/ajustes, solo dueño) |
| Volver                              | Botón **Volver** (cierra la pantalla)              |

Si el usuario no es dueño, la ruta `/ajustes` no existe en el menú y la pantalla muestra "Solo el dueño puede cambiar los ajustes".

## Cómo interactúa la IA

`data-ai-id`: `ajustes`, `ajustes.umbral`, `ajustes.tope`, `ajustes.guardar`, `ajustes.volver`. El Asistente no cambia estos valores; puede explicarle al dueño qué hace cada uno si pregunta ("¿por qué me pide confirmar al cobrar 100 soles?"). El umbral y el tope se leen desde `almacen.ts` en Ventas (`DetalleOrden.tsx`, `formularios.tsx`) y no requieren red para decidirse.
