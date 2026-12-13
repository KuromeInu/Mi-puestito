# Módulo backend: Ajustes

## Qué es

Configuración del proyecto (negocio) que **solo el dueño** puede leer y modificar (`docs/03-modulos/Modulo-Ajustes.md` pendiente D-75). Define dos parámetros de seguridad para el dinero:
- **Umbral de confirmación**: monto a partir del cual el cobro pide una confirmación grande con foco en la opción segura (default S/ 100).
- **Tope de venta rápida**: monto máximo que permite registrar como venta rápida (default S/ 500).

El módulo expone `GET /api/ajustes` y `PATCH /api/ajustes` (solo `dueno`). Si no existe fila, devuelve los defaults sin crearla; así la tabla puede estar vacía y la app funciona.

## Qué datos maneja (tablas)

- **`ajustes_proyecto`**: una sola fila por negocio (clave primaria `id=1`). Columnas:
  - `umbral_confirmacion_cobro_centimos` (int, > 0, default 10000 = S/ 100)
  - `tope_venta_rapida_centimos` (int, > 0, default 50000 = S/ 500)
  - `actualizado_en` (timestamp UTC)

Reglas clave:
- Validación en `schemas.py`: ambos enteros positivos.
- `servicio.obtener_o_defaults()` siempre devuelve valores; nunca falla por fila ausente.
- `servicio.actualizar()` exige rol `dueno` (dependencia `solo_dueno` en el router).

## Qué acciones permite

| Endpoint | Acción |
|---|---|
| `GET /api/ajustes` | Leer umbral y tope (cualquier rol autenticado) |
| `PATCH /api/ajustes` | Actualizar umbral y/o tope (solo dueño) |

Contrato completo: `.ai-context/06-api-mcp.md`.

## Cómo interactúa la IA

El Asistente no toca estos ajustes. El dueño los cambia desde la pantalla Ajustes (accesible solo para su rol) y la app los usa en Ventas (confirmación al cobrar) y Venta Rápida (tope al registrar). El Asistente puede explicar qué hace cada parámetro si el operador pregunta.