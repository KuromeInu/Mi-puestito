# Módulo: Usuarios (frontend)

## Qué es

Quién entra a la app y qué puede hacer (ADR-059). Solo el **dueño** la ve (zona «Del dueño» del menú).

## Qué datos maneja

`GET/POST/PATCH/DELETE /api/auth/usuarios`: nombre de usuario y rol. Nunca muestra ni guarda un PIN: el PIN se escribe
para crearlo o cambiarlo y viaja una sola vez. Necesita conexión con el equipo del puesto (las cuentas viven ahí).

## Qué acciones permite

| Acción              | Botón                                                                           |
| ------------------- | ------------------------------------------------------------------------------- |
| Agregar una persona | nombre, PIN (4 a 6 números) y rol → **Agregar persona**                         |
| Cambiar su rol      | **Cambiar rol o PIN** → tocar el rol (vale desde ya, sin que vuelva a ingresar) |
| Cambiar su PIN      | **Cambiar rol o PIN** → «PIN nuevo» → **Guardar PIN nuevo**                     |
| Quitarle el acceso  | **Cambiar rol o PIN** → **Quitar acceso**                                       |

Muestra el detalle de permisos de cada usuario (`usuarios.permisos-roles` y por tarjeta) aclarando que siempre queda al menos un dueño/administrador mientras los demás roles son opcionales; quitar acceso pide confirmación en dos pasos (`*.confirmar-quitar`).

En la **práctica** (demo) la lista se ve pero no se cambia: el PIN 0000 es público y cualquiera podría crear cuentas que
saldrían en la pantalla de ingreso de todos, o cambiarle el PIN a `demo`. Para probar cada rol se entra como
`demo-gestor` o `demo-vende` (aviso `usuarios.practica`). En el negocio real aparece habilitado el formulario para agregar,
editar y quitar personas.

## Cómo debe interactuar la IA

- `data-ai-id`: `usuarios.*`, por ejemplo `usuarios.nuevo-nombre`, `usuarios.editar-<nombre>`.
- El Asistente no abre esta pantalla ni ve PINes. Puede explicar qué hace cada rol.
