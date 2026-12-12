# Componente: Menú lateral

## Qué es

La navegación de toda la app, siempre a la izquierda (Design-System §6). En pantalla ancha (desde 1000 px) está fija y a
la vista; en la angosta entra desde la izquierda con el botón **Menú** de la barra superior.

## Qué datos maneja

- La pantalla actual y si el panel está abierto (`stores/navegacion.ts`). Las opciones salen de `PANTALLAS`, cada una con
  nombre y para qué sirve.
- El nombre del negocio activo, quién entró y su rol (`stores/sesion.ts`), y el puesto de este aparato (`stores/puesto.ts`).

### Zonas por rol (ADR-066)

Las opciones van en grupos con título. Los roles son escalonados: el gestor puede todo lo del vendedor, y el dueño
todo lo del gestor.

| Zona          | Pantallas                                                                      | Quién la ve    |
| ------------- | ------------------------------------------------------------------------------ | -------------- |
| **Vender**    | Caja de hoy, Ventas, Fiados, Gastos, Avisos                                    | todos          |
| **Gestionar** | Productos, Compras, Ingresos, Salidas sin venta, Traslados, Puestos y estantes | gestor y dueño |
| **Del dueño** | Análisis, Usuarios                                                             | dueño          |
| Asistente     | Asistente                                                                      | todos          |

Esconder la opción no es la seguridad: el servidor revisa el rol en cada acción (403). Si alguien abre una pantalla que
no le toca escribiendo la dirección, la app lo lleva a la Caja de hoy. Junto a Avisos aparece «N sin leer».

## Qué acciones permite

| Acción                | Control                                                              |
| --------------------- | -------------------------------------------------------------------- |
| Ir a una pantalla     | Una opción grande por pantalla: ícono, nombre y para qué sirve       |
| Saber dónde estoy     | La opción actual va en color fuerte y dice "Aquí estás"              |
| Copia de los datos    | **Guardar una copia de mis datos** / **Recuperar una copia** (dueño) |
| Reiniciar la práctica | Solo en demo, con confirmación en dos pasos                          |
| Salir                 | **Salir de este negocio**, en el pie: siempre a la vista             |
| Menú más chico/grande | **Achicar menú** / **Ver menú completo** (se recuerda por persona)   |
| Cerrar (teléfono)     | **Cerrar menú**, tocar fuera, Escape o elegir una pantalla           |

## Cómo interactúa la IA

`data-ai-id`: `menu`, `menu.negocio`, `menu.cuenta`, `menu.ir-<pantalla>` (`caja`, `ventas`, `fiados`, `gastos`,
`avisos`, `inventario`, `compras`, `ingresos`, `salidas`, `traslados`, `puestos`, `analisis`, `usuarios`, `asistente`),
`menu.cerrar`, `menu.tamano`, `menu.lista`, `menu.salir`. `data-compacto` dice si está compacto. Para dar espacio a la
ventana del Asistente se llama `useNavegacion.getState().plegarMenu()` (vuelve con `desplegarMenu()` o al cerrar el
Asistente). Solo existen los de las pantallas que el rol ve. La opción actual lleva `aria-current="page"`. El Asistente nunca navega solo:
sugiere un botón y el operador decide.
