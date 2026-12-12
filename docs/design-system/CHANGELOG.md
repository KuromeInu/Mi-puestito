# Cambios del Design System · Mi Puestito

Cada cambio dice qué se cambió, cuándo y por qué.

## 2026-12-12

- **Velo genérico (Orden 7):** `--velo-menu` pasa a `--velo`, porque ahora también va detrás de la confirmación «¿Guardo la venta?». Un solo token para el fondo de lo que se abre encima.
- **Limpieza de color (ADR-068):** un solo nombre por significado. Eliminados los alias (`--fondo`, `--texto`, `--texto-suave`, `--primario`, `--pendiente`, `--deuda`, `--superficie`, `--borde`, `--ia`, `--fuente`, `--radio`, `--radio-chico`) y sus extensiones `pe.proyectos-ia.alias` en `tokens/tokens.json`. Todos los usos en el frontend migrados a los roles estándar (`--color-fondo`, `--color-tinta`, `--color-texto-suave`, `--color-accion`, `--color-aviso`, `--color-peligro`, `--color-superficie`, `--color-linea`, `--color-info`, `--tipo-cuerpo`, `--radio-m`, `--radio-s`). Tintes renombrados: `--tinte-primario→--tinte-accion`, `--tinte-pendiente→--tinte-aviso`, `--tinte-deuda→--tinte-peligro`, `--tinte-ia→--tinte-info`. Sombras y velo movidos a tokens: `--sombra-barra` (`0 2px 10px` con color-mix al 6%), `--sombra-ventana` (`0 -6px 24px` al 25%), `--velo-menu` (color-mix al 45%). Sin literales derivados en `tokens-producto.css`. Íconos PWA generados desde plantilla SVG + tokens (script `npm run iconos`). Tests ampliados: detectan literales en CSS/HTML/TSX, duplicados en tokens-producto.css, alias en tokens.json, íconos desactualizados.

## 2026-11-08

- 2026-11-17 · Traslado (ADR-050): `docs/06-diseno/` pasa a `producto/`. El frontend toma los colores solo de `tokens/tokens.css` (generado desde `tokens.json`) y lo propio de `producto/tokens-producto.css`; se quita `css_producto`, que comparaba dos copias de los colores que ya no existen. Colores sin cambios.
- Núcleo en el estándar (ADR-048): `tokens/tokens.json` (W3C DTCG) con los roles comunes y `marca/` 01–07 a partir de `docs/06-diseno/Design-System.md`, con enlaces markdown normales. Colores sin cambios; el frontend sigue importando `docs/06-diseno/tokens.css`.
- Capa nueva en el Estudio (`proyectos/mi-puestito/`): social, video y web, con Lexend.
