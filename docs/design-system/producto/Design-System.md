# Design System

#diseno

Documento de diseño centralizado y **fuente de verdad visual** del proyecto: si un token cambia aquí, cambia en toda la interfaz. Los componentes React importan estos valores desde un punto central (variables CSS, ver `tokens.css`); ningún componente usa colores, tamaños ni espaciados "a mano".

> **Núcleo del estándar (ADR-048):** la marca también vive en [docs/design-system/](../design-system/README.md) (`tokens/tokens.json` y `marca/`), con el formato común a todos los proyectos. Este documento y su `tokens.css` siguen siendo lo que usa el frontend; si cambias un color aquí, cámbialo también en `tokens.json` (el sync avisa si se separan).

> Paleta elegida: **A — "Mercado"** (cálida, familiar). Validada en preview (`assets/preview-caja-diaria.html`) sobre la pantalla de [[Modulo-Dashboard]].

## 1. Colores (tokens)

| Token                 | Hex       | Uso                                                                              |
| --------------------- | --------- | -------------------------------------------------------------------------------- |
| `--color-fondo`       | `#FAF7F2` | Fondo general (blanco hueso cálido, no brilla bajo luz natural)                  |
| `--color-tinta`       | `#2B2620` | Texto principal (marrón casi negro, contraste alto sin dureza)                   |
| `--color-texto-suave` | `#6E6357` | Notas, rótulos secundarios                                                       |
| `--color-accion`      | `#1E6E42` | Acciones principales e ingresos (verde billete)                                  |
| `--color-aviso`       | `#B45F06` | Montos por cobrar / órdenes abiertas (ámbar tierra)                              |
| `--color-peligro`     | `#A33A2E` | Fiado, vencidos, errores (rojo ladrillo)                                         |
| `--color-superficie`  | `#FFFFFF` | Cards, barra superior, campos                                                    |
| `--color-linea`       | `#E8E0D4` | Bordes suaves de cards                                                           |
| `--borde-fuerte`      | `#C9BFAF` | Bordes de campos y separadores                                                   |
| `--color-info`        | `#1A5A8A` | Identidad del [[AI-Companion]] (azul, único color fuera de la lógica del dinero) |

**Regla del color:** salvo el azul del Asistente, el color SOLO comunica dinero — verde entra, ámbar pendiente, rojo deuda/vencido. El color nunca va solo: siempre acompañado de palabra (también cubre daltonismo).

> **Nota (ADR-068):** los nombres estándar son `--color-fondo`, `--color-tinta`, `--color-texto-suave`, `--color-accion`, `--color-aviso`, `--color-peligro`, `--color-superficie`, `--color-linea`, `--color-info`. Los alias (`--fondo`, `--primario`, `--pendiente`, `--deuda`, `--ia`, `--texto`, `--superficie`, `--borde`) se eliminaron: un solo nombre por significado.

## 2. Tipografía

- **Familia única: Lexend** — diseñada para mejorar la lectura en personas con baja fluidez lectora (nuestro [[Publico-Objetivo]]).
- **Todo en `rem`**, nunca en px (salvo bordes y sombras). La raíz por defecto es **«Mi letra»: la misma letra que la
  persona ya usa en su teléfono o computadora** (100 %). Toda la UI escala desde la raíz — ver selector (sección 5).
- **Números tabulares** (`font-variant-numeric: tabular-nums`) en todos los montos.

| Elemento                           | Tamaño (raíz de 20px) | Peso    |
| ---------------------------------- | ------------------ | ------- |
| Monto principal (caja)             | 2.5rem (50px)      | 700     |
| Título de página                   | 1.8rem (36px)      | 700     |
| Título de sección                  | 1.45rem (29px)     | 700     |
| Nombre de cliente / monto de orden | 1.25–1.7rem        | 600–700 |
| Subtítulo de card (etiqueta)       | 1.15rem (23px)     | 600     |
| Botón                              | 1.2rem (24px)      | 600     |
| Nota / texto suave                 | 1.05rem (21px)     | 400–500 |

**Jerarquía que debe leerse de lejos:** monto > título > subtítulo > nota.

## 3. Espaciado y controles táctiles

- Base de espaciado: **8px** (múltiplos: 0.4rem, 0.8rem, 1.2rem…).
- **Objetivos táctiles ≥ 56px** de alto (botones de acción 3.2rem; controles de barra ~2.9rem).
- Aire generoso entre cards (gap ~0.8–0.9rem) para evitar toques accidentales.
- Los botones crecen con la letra (padding en rem): nunca quedan chicos para su texto al subir el tamaño.
- Un botón que se elige entre varios (80 / 58 mm, «Hablar» mientras escucha) se ve **relleno y con ✓** cuando está
  elegido (`aria-pressed`): nunca solo por el color.

## 4. Texto sobre íconos (regla dura)

- **Botones siempre con texto completo:** "Registrar venta", "Cerrar orden", "Llegó un pedido". Nunca un ícono solo.
- Si se acompaña con ícono: el ícono **jamás** reemplaza la palabra y **jamás** cambia entre versiones.
- Razón: el [[Publico-Objetivo]] no descifra significados por logo.

## 5. Selector de tamaño de letra (decisión de UX)

- **Presente en toda la experiencia**, en la barra superior fija — nunca enterrado en configuración.
- Cuatro niveles: **Mi letra** (la del equipo, por defecto), Grande, Muy grande y Extra grande (desde ×1.15, ×1.35 y
  ×1.6 de la letra del equipo, que crecen un poco con pantallas anchas: en teléfono ~18/22/26px, en laptop 23/27/32px).
  Cada botón muestra "Aa" al tamaño real. Con «Mi letra»
  en ventana ancha los cuatro van a la vista; con letra grande o en ventana angosta pasan a **un botón «Letra: Grande»**
  que abre los cuatro debajo, para que la barra quede en una fila (ADR-072). En la pantalla de ingreso, los cuatro a la vista.
- Cambia el `font-size` de la raíz → **toda la interfaz re-escala** proporcionalmente.
- **Persistencia (ADR-072):** se guarda en el dispositivo por negocio y persona: cada quien la encuentra igual al volver a
  entrar. La pantalla de ingreso usa la última letra elegida en ese dispositivo. Por defecto, «Mi letra».

## 6. Menú lateral y barra superior

- **Menú siempre a la izquierda**, en el mismo lugar en todas las pantallas:
  - Pantalla ancha (desde 1000 px: computadora, tablet echada): fijo y siempre visible.
  - Pantalla angosta (teléfono, tablet parada): el mismo panel entra desde la izquierda con el botón **Menú**, sobre la
    pantalla y con el fondo oscurecido. Se cierra con "Cerrar menú", tocando fuera, con Escape o al elegir una pantalla.
- Cada opción lleva **ícono + nombre + para qué sirve** ("Fiados · Quién te debe"). La pantalla actual se marca con
  color fuerte **y** con las palabras "Aquí estás".
- Al final de la lista, separadas, las acciones del dueño (copia de los datos, reiniciar la práctica). **Salir** va en el
  pie, fuera de lo que se desplaza: siempre a la vista (ADR-072).
- **Compacto** (ícono + nombre, sin la línea de ayuda; la actual conserva "Aquí estás"): por defecto con letra grande o en
  ventanas de menos de 1280 px. **Ver menú completo** / **Achicar menú** lo cambia y se recuerda por persona.
- **Plegado**: al abrir el Asistente con poco espacio, el menú fijo deja su lugar y se abre encima con **Menú**; vuelve al
  cerrar el Asistente.
- **Barra superior** (`sticky top`, fondo `--color-superficie`, borde y `--sombra-barra`): a la izquierda **Menú** (solo en
  pantalla angosta o con el menú plegado) y **Asistente**; a la derecha el tamaño de letra. Todo en una fila.

## 6 bis. Pensado para personas mayores

Criterios tomados de apps diseñadas para personas mayores (teléfonos y launchers simplificados, banca y salud para
adultos mayores) y de las pautas WCAG 2.2:

- **Siempre se sabe dónde se está:** cada pantalla abre con su título y una frase de para qué sirve
  (`TituloPagina ayuda=…`), y el menú dice "Aquí estás".
- **Lo frecuente, primero y grande:** la Caja de hoy empieza con "¿Qué quieres hacer?": accesos grandes con dibujo,
  nombre y explicación. El más usado (Registrar venta) va relleno; en teléfono ocupa la fila entera.
- **Nada escondido:** sin gestos, sin menús de tres puntos, sin íconos sin texto. Lo destructivo pide confirmar en dos
  pasos con palabras ("Sí, reiniciar" / "No, dejarlo así").
- **Controles grandes y separados:** mínimo `--tactil-min` (56 px con letra de 16 px); las opciones del menú y los accesos, más.
- **Lenguaje de la persona, no del sistema:** "Anotar un pago", "Llegó un pedido", "Cuánto te queda".
- **Volver al inicio siempre a mano:** el menú lateral está a la vista en pantalla ancha y a un toque en la angosta.

## 6 ter. Asistente: apartado propio y ventana flotante

El [[AI-Companion]] tiene dos formas, con **la misma conversación**:

- **Apartado** (opción "Asistente" del menú): chat a pantalla completa, con quién habla dicho con palabras ("Tú",
  "Asistente"), preguntas sugeridas para empezar, la caja para escribir fija abajo y "Limpiar conversación".
- **Ventana** (botón "Asistente" de la barra): **junto a** la pantalla de trabajo, para llenar un formulario mientras se
  conversa. En pantalla ancha (o teléfono acostado) es una columna a la derecha que no tapa nada; en teléfono y tablet de
  pie, una hoja abajo con **"Achicar"** / **"Agrandar"**, y la pantalla gana espacio al final para que todo campo quede por
  encima. **Sigue abierta al cambiar de pantalla.** Botones "Pantalla completa" (no en el teléfono: la hoja ya ocupa casi
  todo) y "Cerrar"; desde el apartado, "Usar en ventana mientras trabajo".
- **El Asistente lleva y señala** (ADR-047): si el operador pide ir o hacer algo, la pantalla se abre sola y el Asistente
  lo cuenta ("Abrí Compras. Sigo aquí…"); si pregunta dónde está algo, además **marca** esa parte con un marco grueso del
  color del Asistente, que late tres veces (sin animación si el sistema pide menos movimiento).
- **Orden llenada** (ADR-049): tarjeta arriba de Ventas con borde del color del Asistente, título "El Asistente llenó
  esta orden" y la frase "Aún no se guardó nada". Todo editable; **«Guardar orden»** y **«Descartar»**. Los productos
  que se nombran en la conversación se subrayan en el color del Asistente y llevan a su tarjeta del inventario.
- **Hablar**: botón con texto junto a «Enviar pregunta»; mientras escucha dice «Listo, enviar»: lo dictado se envía solo al terminar, y «Corregir» (en el último mensaje) lo retira
  y lo devuelve a la caja. «Limpiar» tiene «Deshacer» por 10 s. Solo aparece si el
  navegador tiene dictado, y en un negocio real avisa que la voz va a Google o Microsoft.

## 7. Teclado

- Se usa **el teclado nativo de la tablet** (Android / iPad), que aparece al tocar un campo de texto.
- No se construye ni se fuerza un teclado propio: el nativo ya respeta la accesibilidad del SO. Forzar lo contrario complicaría al usuario y contradice el propósito del proyecto.

## 8. Identidad del Asistente

- Color `--color-info` (`#1A5A8A`) reservado para el [[AI-Companion]].
- Siempre el mismo color y lugar (botón "Asistente" en la barra y su opción en el menú). Única excepción a la regla
  del color del dinero.

## Implementación

- Los tokens se materializan en `tokens.css` (en esta misma carpeta), importado una vez al iniciar el frontend ([[Stack-Tecnologico]]).
- Cada componente expone su `data-ai-id` para el [[AI-Companion]].
- Decisiones registradas en [[Decisiones-Tecnicas]] (entradas 11–17 y 19–20).

## Estado

- Paleta, tipografía, escala, reglas de UX: **definidas y aprobadas**.
- Pendiente: tokens finos de componentes específicos (modales, tablas) se definirán al construir cada módulo.
