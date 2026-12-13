# 02 · Arquitectura

> Entornos, dependencias, capa de IA y seguridad. Última revisión: 2026-12-12 (Orden 11: módulo ajustes y toast de deshacer).
> Stack oficial en `AGENTS.md` y `docs/02-arquitectura/Stack-Tecnologico.md`.

## 1. Entornos: Staging y Producción

| Entorno | Dónde corre | Datos | Configuración | Cómo se valida |
|---|---|---|---|---|
| **Staging** | PC del desarrollador: `scripts/staging-con-ia.ps1` (uvicorn sirve API + frontend construido) o `uvicorn --reload` + Vite | `MI_PUESTITO_DATOS` → `%LOCALAPPDATA%\MiPuestito-staging` (nunca dentro del repo) | Variables de la ventana; llave de NVIDIA solo en memoria o en la variable de usuario de Windows | `pytest`, `ruff`, `npm run lint/test/build`, navegador con el proyecto **demo** |
| **Producción local** | `MiPuestito.exe` en la PC/tablet del puesto, solo `127.0.0.1` | `%LOCALAPPDATA%\MiPuestito\` (un SQLite por proyecto) | Variables del sistema | CI `Ejecutable Windows`: humo exige `modulos_degradados == []` |
| **Producción nube** *(futuro)* | Servidor con PostgreSQL | URL en `MI_PUESTITO_BD` | `MI_PUESTITO_ENTORNO=production` exige `MI_PUESTITO_SECRETO` ≥ 32 caracteres | Igual que Staging + migraciones con Alembic |

Regla: todo lo que toca dinero o stock se prueba primero en Staging con **demo**. El negocio real solo recibe código ya
verificado. Las dependencias pesadas (venv, `node_modules`) nunca van en la carpeta de Google Drive.

## 2. Dependencias de módulos

```mermaid
flowchart TB
    subgraph FE["frontend/ · React 18 + TS + Vite + Zustand + Dexie (PWA)"]
        App[App.tsx<br/>login · pantallas · LimiteErrores por módulo] --> Barra[BarraSuperior<br/>Menú · Asistente · letra · conexión · toast Deshacer]<br/>Deshacer[stores/deshacer.ts<br/>una sola ranura · 10 s]
        Barra --> Deshacer
        App --> Menu[componentes/menu-lateral<br/>fijo en pantalla ancha · panel en la angosta]
        App --> Caja[modules/dashboard<br/>accesos grandes + cifras]
        App --> Ven[modules/ventas<br/>almacen.ts optimista]
        App --> Fia[modules/fiados]
        App --> Com[modules/compras<br/>almacen.ts optimista]
        App --> Inv[modules/inventario<br/>almacen.ts optimista]
        App --> Gas[modules/gastos<br/>almacen.ts optimista]
        App --> Ana[modules/analisis<br/>¿Cómo me va?]
        App --> Ges[modules/gestion<br/>Puestos · Ingresos · Salidas · Traslados]
        App --> Avi[modules/avisos]
        App --> Usu[modules/usuarios<br/>solo dueño]
        App --> Aju[modules/ajustes<br/>umbral y tope · solo dueño<br/>ConfirmacionCobro]
        App --> Equ[modules/equipos<br/>Equipos y ticket · solo dueño]
        Menu -. zonas según rol .-> Ses[stores/sesion.ts<br/>usuario · rol]
        Caja --> Pue[componentes/puesto<br/>stores/puesto.ts]
        App --> Asis[componentes/asistente<br/>apartado + ventana al lado<br/>senalar.ts · dictado.ts]
        Asis --> Conv[stores/conversacion.ts<br/>sobrevive al cambiar de pantalla]
        Menu --> Res[Respaldo · ReiniciarPractica]
        Pwa[pwa.ts + stores/actualizacion<br/>aviso de versión nueva] -.-> Barra
        Ven & Fia & Com & Inv & Ges & Avi --> Cola[sincronizacion/cola.ts<br/>FIFO idempotente]
        Cola --> IDB[(IndexedDB por proyecto)]
        Caja & Ven & Fia & Com & Inv & Asis --> Api[api/cliente.ts + api/contrato.ts<br/>céntimos · snake→camel]
        UI[ui/componentes.tsx<br/>Boton · Campo · Monto · Aviso] -.usa.- Caja & Ven & Fia & Com & Inv & Asis
        Pant[ui/Pantalla.tsx<br/>único main · ancho normal/amplio<br/>contenedor de @container · ADR-069] -.envuelve.- Caja & Ven & Fia & Com & Inv
        Tokens[(docs/design-system/<br/>tokens/tokens.css + producto/tokens-producto.css)] -.alias Vite.-> UI
        Nucleo[(docs/design-system/tokens/tokens.json<br/>núcleo de marca, ADR-048; sin alias desde ADR-068)] -.ds-validar vigila que coincidan.- Tokens
    end

    subgraph BE["backend/ · FastAPI + SQLAlchemy 2 + Alembic"]
        Main[main.py<br/>migra · siembra demo · monta módulos aislados] --> MAuth[auth]
        Main --> MDash[dashboard<br/>servicio.py]
        Main --> MVen[ventas<br/>servicio.py]
        Main --> MCom[compras<br/>servicio.py]
        Main --> MInv[inventario<br/>servicio.py]
        Main --> MCaja[caja<br/>apertura · en caja]
        Main --> MGas[gastos<br/>servicio.py]
        MCom -- compra.pagada --> MGas
        MCaja -. lee, no exige .-> MVen & MGas
        Main --> MAna[analisis<br/>solo lectura]
        MAna -. lee, no exige .-> MVen & MGas & MInv
        Main --> MAju[ajustes<br/>solo dueño]
        Main --> MAsi[asistente]
        Main --> MRes[respaldo<br/>archivo completo]
        Main --> MAvi[avisos<br/>por rol y usuario]
        MInv -- aviso.nuevo --> MAvi
        Main -. seguridad.py: rol en el token<br/>solo_gestor · solo_dueno .-> MInv & MCom & MAna & MRes
        MVen & MCom -- eventos.py<br/>SAVEPOINT --> MInv
        MDash -. lee tablas, no exige .-> MVen & MCom
        MAsi -. usa si existe .-> MDash
        MAsi --> IA[ia/servicio.py]
        MVen & MInv & MCom --> DB[database.py<br/>WAL · BEGIN IMMEDIATE · Dinero]
        DB --> Mig[migraciones/ · una base por proyecto]
        MRes --> SQL
    end

    Api -- REST + Bearer --> Main
    IA --> Prov[ia/compatible_openai.py]
    Prov -- HTTPS --> NIM[(NVIDIA NIM)]
    Prov -. futuro .-> Local[(Ollama / llama.cpp<br/>Gemma pequeño en el dispositivo)]
    DB --> SQL[(SQLite por proyecto<br/>demo · real)]
```

- **Sin dependencias cruzadas obligatorias:** Ventas y Compras no conocen a Inventario (le avisan por `eventos.py`); el Dashboard
  lee tablas de Ventas y Compras dentro de `try` y marca `secciones_no_disponibles`; el Asistente importa el servicio
  del Dashboard de forma perezosa y responde sin cifras si falla (D-06 resuelto).
- **Estilos aislados:** cada módulo usa `*.module.css`; el único CSS global es el reset `estilos-base.css`
  (`frontend/src/pruebas/estilos-aislados.test.ts` lo vigila). Colores y tamaños solo desde tokens.
- **Páginas y cortes (ADR-069):** cada pantalla es `<Pantalla>` (`frontend/src/ui/Pantalla.tsx`), contenedor `pantalla`
  de las container queries con los cortes de `frontend/src/ui/cortes.ts`; `@media` solo en el armazón
  (`App`, `MenuLateral`, `BarraSuperior`, Asistente). `frontend/src/pruebas/medidas.test.ts` (incluyendo evitar varias
  columnas fijas en corte `angosta` de `28rem`) y ESLint lo vigilan.
- **Letra:** todo en `rem`. «Mi letra» (por defecto) es la raíz al 100 %: la letra que la persona ya eligió en su
  teléfono o computadora (~16 px). Grande, Muy grande y Extra grande usan `clamp` con el ancho
  (`docs/design-system/producto/tokens-producto.css`), acotados en el teléfono (~17 / 18.4 / 20 px a 375 px) para no romper la navegabilidad. `frontend/src/pruebas/letra-raiz.test.ts` impide una raíz fija en px o desbordada en el teléfono.
- **Componentes comunes:** `frontend/src/ui/componentes.tsx` + `ui.module.css` (Boton, Campo, Monto, Aviso…). Un `Boton`
  con `presionado` (`aria-pressed`) se rellena y lleva ✓ cuando está elegido; la pantalla «Equipos y ticket» vive en
  `frontend/src/modules/equipos`.
- **Contrato:** `backend/exportar_openapi.py` → `frontend/src/api/openapi.json`, comparado por `backend/tests/test_contrato.py`
  y `frontend/src/api/contrato.test.ts`.

## 3. Capa de IA (AI-first, agnóstica · ADR-036/037/038)

```mermaid
flowchart LR
    subgraph Hoy["Hoy: nube"]
        Q[Pregunta + historial] --> Priv[ia/privacidad.py<br/>seudónimos]
        Priv --> Serv[ia/servicio.py<br/>prompt + guía de la app]
        Serv --> Conf[ia/configuracion.py<br/>orden de modelos]
        Conf --> M1[nemotron-3.5-bolt-e4b<br/>sin razonamiento · 1.4 s] -->|falla / borrador / cifra falsa / > 12 s| M2[nemotron-3.5-lightning-30b-a3b<br/>sin razonamiento] -->|falla| M3[gemma-4-31b-it<br/>respaldo]
        M1 & M2 & M3 --> Cif[ia/cifras.py<br/>verificador de montos]
        Serv --> Acc[ia/acciones.py<br/>lista blanca]
        Serv --> Reg[ia/registro.py<br/>opt-in, seudonimizado]
        Conf --> Lla[ia/llave_local.py<br/>DPAPI, si no hay variable]
    end
    subgraph Manana["Mañana: en el dispositivo"]
        Reg -. dataset .-> FT[Fine-tuning LoRA<br/>Gemma 4 pequeño · ADR-039]
        FT --> Ollama[Ollama / llama.cpp<br/>MI_PUESTITO_IA_PROVEEDOR=local]
    end
    Ollama -. misma API compatible OpenAI .-> Conf
```

- **Un solo cliente HTTP** (`httpx`, sin SDK de proveedores) para cualquier API compatible con OpenAI: NVIDIA NIM hoy;
  Ollama, llama.cpp, vLLM o LM Studio mañana. Cambiar de nube a local es cambiar `MI_PUESTITO_IA_PROVEEDOR`/`_URL`.
- **Modelos verificados:** `python -m ia.verificar` prueba los candidatos con la llave del operador y el prompt real,
  y escribe `ia_modelos.json` (solo nombres y latencias): primero los que responden bien, luego por velocidad. Los modelos
  de razonamiento llevan su ajuste para responder directo; una respuesta que sea un borrador se descarta. Gemma 4 es la
  familia objetivo del modelo local y queda de respaldo hasta que responda a tiempo en NVIDIA.
- **Acciones:** el modelo propone `ACCION: ir_a <pantalla>` (solo `caja`, `ventas`, `fiados`, `compras`, `inventario`) o
  `ACCION: resaltar <apartado>` (lista blanca `APARTADOS` de `data-ai-id` reales). La primera es `automatica` si el operador
  pidió ir o hacer algo o preguntó dónde está algo: la app abre la pantalla y marca la parte; si no, queda como botón
  (ADR-047). El Asistente nunca guarda ni cobra.
- **Orden llenada (ADR-049):** líneas `VENTA:` / `PARA:` → `ia/borrador.py` (precios solo del operador) →
  `RespuestaSalida.borrador` → `stores/borradorAsistente.ts` (en memoria, por negocio) → tarjeta
  `modules/ventas/BorradorAsistente.tsx`, que guarda con las acciones de siempre de `ventas/almacen.ts` (`abrirOrden`,
  `agregarItem`). `modules/inventario/nombres.ts` reconoce productos por nombre (plurales, tildes) para enlazar la orden
  y los enlaces de la conversación. Voz: `componentes/asistente/dictado.ts` (Web Speech API del navegador, `es-PE`).
- **Memoria (ADR-052):** `ia/memoria.py` (reglas: `RECORDAR`, `pide_recordar`, límite y consolidación) →
  `modules/asistente/recuerdos.py` (tabla `memorias_asistente`) → `RespuestaSalida.recordado`. El router da alias a todos
  los clientes y proveedores antes de ocultar los recuerdos. La conversación se guarda en `stores/conversacion.ts` (Dexie
  v6, `conversacion`); el panel es `componentes/asistente/Recuerdos.tsx`.
- **Evaluación:** `python -m ia.evaluar` mide cifras, navegación, memoria y honestidad con casos fijos, también qué abre solo, qué señala, qué orden llena y qué recuerda (cada caso empieza sin recuerdos); decide el orden
  de modelos junto con `ia.verificar`. Vigila además que ningún nombre real salga hacia el proveedor.
- **Design System (ADR-048, ADR-050, ADR-068):** todo vive en `docs/design-system/`. El frontend importa, en este orden,
  `tokens/tokens.css`, generado por el estándar desde `tokens/tokens.json` (colores, fuente y radios; **sin alias**: un solo
  nombre por significado, `--color-fondo`, `--color-tinta`, `--color-texto-suave`, `--color-accion`, `--color-aviso`,
  `--color-peligro`, `--color-superficie`, `--color-linea`, `--color-info`), y `producto/tokens-producto.css` (espaciado,
  escala tipográfica, tamaños táctiles, tintes `--tinte-accion|aviso|peligro|info`, sombras `--sombra-barra`,
  `--sombra-ventana` y `--velo`). `vite.config.ts` lee los colores de la PWA de `tokens.css`, y
  `frontend/src/pruebas/estilos-aislados.test.ts` falla si un CSS usa un token que no existe, si aparece un color literal en
  cualquier archivo del frontend, si dos variables de color comparten valor o si los íconos de `public/` quedaron viejos
  (se regeneran con `npm run iconos`, que corre `frontend/src/scripts/iconos.ts` y usa `@resvg/resvg-js`, desde
  `producto/assets/icono.plantilla.svg` + los tokens). El documento de diseño del producto está en
  `docs/design-system/producto/Design-System.md`; `ds-validar` revisa el núcleo en cada sync.
- **Contexto de desarrollo:** `AGENTS.md` (fuente de verdad) + `.ai-context/` + `docs/` + subagente revisor en
  `.claude/agents/revisor.md` (solo lectura, bajo demanda).

## 4. Seguridad por capas

| Capa | Mecanismo | Archivo |
|---|---|---|
| Red | Escritorio: solo `127.0.0.1`. Puesto (`MI_PUESTITO_RED=lan`): todas las interfaces, **siempre TLS**; no arranca sin certificado válido para el nombre; solo atiende al nombre del puesto (contra DNS rebinding) y agrega HSTS, `nosniff`, `X-Frame-Options` y `Permissions-Policy` (`camera=(self), microphone=(self)`) | `backend/escritorio.py`, `backend/red.py`, `backend/servidor_puesto.py` |
| Identidad | Usuario + PIN (PBKDF2-SHA256, 100k iteraciones, sal por usuario); 5 fallos → espera exponencial | `backend/seguridad.py` |
| Sesión | Token `proyecto:usuario:rol:vence:HMAC` de 12 h, firmado junto con la sal del PIN vigente (cambiar el PIN cierra las sesiones, D-68); en `production` el secreto es obligatorio; en local se conserva en `sesion.key` para sobrevivir al reinicio | `backend/seguridad.py` |
| Permisos | Rol escalonado `vendedor` < `gestor` < `dueno`, releído de `usuarios.json` en cada petición; `solo_gestor` / `solo_dueno` en cada router; la UI solo esconde lo que el servidor ya niega (ADR-059) | `backend/seguridad.py`, `backend/tests/test_rutas_protegidas.py` |
| Aislamiento de datos | Un SQLite y una IndexedDB por proyecto, elegidos por el token | `backend/database.py`, `frontend/src/sincronizacion/base-local.ts` |
| Datos personales hacia IA | Seudonimización de resumen, pregunta e historial | `backend/ia/privacidad.py` |
| Llave de IA | Variable de entorno, o guardada desde la pantalla con DPAPI (cuenta de Windows, solo desde el mismo equipo, ADR-043). Ningún endpoint la devuelve | `scripts/staging-con-ia.ps1`, `backend/ia/llave_local.py` |
| Copias de datos | Identifican su negocio; lo recibido se revisa antes de tocar nada y lo anterior se conserva (ADR-044) | `backend/modules/respaldo/servicio.py` |
| Repo público | `.gitignore` + `backend/tests/test_higiene_repo.py` + gitleaks sobre todo el historial en CI; permisos de Claude Code niegan leer `.env`, bases y registros | `.gitignore`, `.claude/settings.json` |
| Licencia | MIT (`LICENSE`); las dependencias conservan las suyas. Piper (GPL-3.0) solo como proceso aparte en `backend/ia/voz.py`, nunca importado ni empaquetado (ADR-073); al arrancar, `ciclo_de_vida` lo precalienta en un hilo aparte con una síntesis corta (la primera respuesta tardaba ~5 s) | `LICENSE`, `backend/ia/voz.py` |

## 5. Piloto en el puesto: red local, certificado y zonas **[implementado: roles, zonas, periféricos y red local con HTTPS; falta la prueba con equipos reales, D-71]**

Revisión del 2026-12-09/10 (ADR-053 a 067). La topología **D**: una laptop Linux cerrada es el servidor y los celulares
son la caja y la gestión.

```mermaid
flowchart LR
  ENT(("Torre 4G")) -. "opcional: IA en la nube, respaldo, PedidosYa" .-> RT
  subgraph P1["Puesto 1"]
    RT["Router 4G propio · DHCP entrega la laptop como DNS"] -- "cable" --> LAP
    subgraph LAP["Laptop Linux cerrada (systemd)"]
      DNS["dnsmasq: puesto.dominio → IP local"]
      API["FastAPI · MI_PUESTITO_RED=lan · TLS Let's Encrypt"]
      PER["perifericos: balanza RS-232, impresora ESC/POS/TSPL"]
      SQL[("SQLite por proyecto · disco cifrado")]
      API --> PER & SQL
    end
    CEL1["Celular vendedor · zona Vender"] -. "Wi-Fi + HTTPS" .-> API
  end
  subgraph P2["Puesto 2 (≤ 20 m)"]
    CEL2["Celular gestor · zona Gestionar"] -. "Wi-Fi + HTTPS" .-> API
  end
```

| Tema | Decisión | ADR |
|---|---|---|
| Servidor | Laptop cerrada, `systemd`, disco cifrado, respaldo automático cifrado | 056 |
| Red | Router 4G propio; los dos puestos en la misma red | 063, 064 |
| HTTPS | Subdominio + Let's Encrypt por DNS-01 + `dnsmasq` en la laptop; mkcert solo en desarrollo. **Implementado en la rama**: `red.py`, `servidor_puesto.py`, `scripts/puesto/` | 058, 067 |
| Nube para Staging | Render free con la demo; Vercel descartado (Hobby no admite uso comercial y no resuelve el certificado) | 054 |
| Periféricos | En el backend, no en el navegador | 057 |
| Roles y zonas | `dueno` > `gestor` > `vendedor`; zonas Vender, Gestionar y Del dueño; permisos en el servidor. **Implementado** | 059, 066 |

Seguridad (tabla de la sección 4): la capa **Red** ya tiene el modo "LAN explícita y siempre con TLS" (2026-12-11, en `main`
desde el 2026-12-12). La capa **Sesión** ya lleva usuario y rol en el token (2026-12-10).

### Modo red local: cómo arranca

```mermaid
flowchart TD
  SYS["systemd: mi-puestito.service<br/>usuario mipuestito · CAP_NET_BIND_SERVICE"] --> SP["servidor_puesto.py"]
  SP --> LC["red.leer_config()<br/>MI_PUESTITO_RED / NOMBRE / PUERTO / CERTIFICADO / LLAVE"]
  LC -->|"modo local"| X1["sale 78: usar escritorio.py"]
  LC -->|"modo lan"| V["red.validar()"]
  V -->|"sin nombre, IP, sin archivos, llave legible por otros,<br/>nombre no cubierto o vencido"| X2["sale 78 con el motivo<br/>(systemd no reintenta)"]
  V -->|"ok"| UV["uvicorn TLS en 0.0.0.0:443"]
  UV --> MW["TrustedHost(nombre, localhost) + cabeceras de seguridad"]
  MW --> APP["main.app · /api/salud.red = días del certificado"]
  T["mi-puestito-certificado.timer (diario)"] --> CS["certificado.sh renovar<br/>lego renew --dynamic (DNS-01)"]
  CS -->|"renovó"| INS["certificado.sh instalar<br/>tls/puesto.crt 644 · puesto.key 600"] --> R["systemctl restart mi-puestito"]
  APP -->|"≤ 10 días"| AV["Aviso al dueño en la barra superior"]
```

- `red.py`: configuración, validación del certificado (`cryptography`: vencimiento y SAN, comodín de una etiqueta) y
  middleware del modo LAN. `main.py` lo aplica al importar; en `local` no agrega nada.
- `servidor_puesto.py`: punto de entrada del puesto. Sale con 78 (`EX_CONFIG`) si la configuración no sirve, y
  `mi-puestito.service` tiene `RestartPreventExitStatus=78` para no reintentar en bucle.
- `scripts/puesto/`: servicio, timer de renovación, `certificado.sh` (lego v4.35.2, DuckDNS o Cloudflare,
  `staging`/`produccion`), `dnsmasq` con `host-record` + `bind-dynamic` y logind con la tapa cerrada.
