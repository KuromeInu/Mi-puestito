# Módulo backend: Auth (login, usuarios y roles)

## Qué es

Login simple por usuario + PIN. Cada usuario está ligado a **un solo
proyecto** (`demo` o `anita`): el token que se entrega solo abre la base de
datos de ese proyecto, nunca la de otro. Las cuentas base se crean solas al
primer arranque (`seguridad.py`); las demás las crea el **dueño** desde la
pantalla Usuarios.

Cada usuario tiene un **rol** (ADR-059), de menos a más; cada uno puede lo del
anterior:

| Rol | Nombre en pantalla | Qué puede |
|---|---|---|
| `vendedor` | Vende | Zona Vender: ventas, fiados, caja, gastos, avisos. Consulta el stock, no lo cambia |
| `gestor` | Gestiona | Además la zona Gestionar: productos, ingresos, salidas, traslados, estantes, compras |
| `dueno` | Dueño | Todo: ¿Cómo me va?, usuarios, puestos, copias de seguridad, llave del Asistente |

## Qué datos maneja

Ninguna tabla del esquema de negocio. Guarda un archivo `usuarios.json` (en
la carpeta de datos, fuera del repo) con el PIN **con hash** de cada cuenta,
nunca en claro, y su `rol` (si falta, es `dueno`: así siguen funcionando las
cuentas creadas antes de los roles). La cuenta `demo` usa un PIN fijo y
público (`0000`, no protege nada real), igual que sus cuentas de práctica
`demo-gestor` y `demo-vende`, que sirven para ver la app como cada rol. La
cuenta del proyecto real genera su PIN al azar en el primer arranque (o toma
`MI_PUESTITO_ANITA_PIN`) y lo imprime una sola vez en la consola.

## Qué acciones permite

| Endpoint | Quién | Descripción |
|---|---|---|
| `POST /api/auth/ingresar` | todos | `{nombre_usuario, pin}` → `{token, proyecto, nombre_proyecto, es_real, usuario, rol}` |
| `GET /api/auth/cuentas` | todos | Cuentas para la pantalla de ingreso (sin PIN ni hash), con su rol |
| `GET /api/auth/yo` | con sesión | `{usuario, rol}`: el rol vigente, aunque el dueño lo haya cambiado |
| `GET/POST /api/auth/usuarios` | dueño | Listar y crear usuarios del mismo negocio |
| `PATCH/DELETE /api/auth/usuarios/{nombre}` | dueño | Cambiar rol o PIN; quitar acceso |

Reglas: siempre queda al menos un dueño; nadie se quita a sí mismo; el nombre
va en minúsculas, sin espacios (`^[a-z0-9][a-z0-9_-]{1,29}$`).

El token es `proyecto:usuario:rol:vence:firma` (HMAC), sin librerías
externas. Al verificarlo manda el rol guardado en `usuarios.json`: un cambio
de rol o un usuario quitado vale desde la siguiente petición. Un token del
formato anterior (`proyecto:vence:firma`) recibe 401 y se vuelve a ingresar
una vez. Dura una jornada de trabajo (12 horas). Los permisos se piden con las
dependencias `exigir_rol`, `solo_gestor` y `solo_dueno`; la pantalla solo
esconde lo que el servidor ya niega con 403.

## Cómo interactúa la IA

El AI Companion no debe ver PINes ni tokens. Sabe el rol de quien pregunta
(`rol_del_operador` en su contexto): solo ofrece pantallas que ese rol puede
abrir (`ia/acciones.py: solo_las_del_rol`) y, si no es dueño, no recibe las
cifras de la semana ni del mes. También debe saber en qué proyecto está
operando (`demo` vs `anita`) para no confundir datos de práctica con reales.
