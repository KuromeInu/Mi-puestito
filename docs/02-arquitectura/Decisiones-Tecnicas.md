# Registro de Decisiones Técnicas

#arquitectura

> Registro histórico. Cada decisión nueva se agrega aquí con alternativas consideradas y razón.

| # | Decisión | Alternativas | Razón |
|---|---|---|---|
| 1 | React sobre Vue | Vue, HTML vanilla | Ecosistema AI-first más maduro; asistentes generan React más preciso; más datos de entrenamiento para una IA local futura |
| 2 | TypeScript | JavaScript puro | Tipado explícito = mayor legibilidad para IA y menos errores |
| 3 | FastAPI sobre Django | Django, Flask | Ligero, async nativo, OpenAPI automático |
| 4 | SQLite → PostgreSQL | MySQL, MongoDB | Desarrollo local sin infraestructura; mismo ORM (SQLAlchemy) al migrar a nube |
| 5 | Offline-first con IndexedDB | Solo cloud | Conectividad variable en mercados. Ver [[Sincronizacion-Offline]] |
| 6 | Documentación en Markdown | JSDoc, solo Swagger | El MD es contexto directo para la IA ([[AI-Companion]] y agentes de desarrollo) |
| 7 | AGENTS.md + Claude Code como base de desarrollo | BMAD-METHOD, Spec Kit total | Mínimo overhead para 1 dev; estándar portable cross-tool. Ver [[Metodologia-Desarrollo]] |
| 8 | Spec Kit solo selectivo | Spec Kit como flujo total | Útil en módulos grandes; pesado para fixes pequeños |
| 9 | LangGraph para runtime de IA | CrewAI, llamadas directas | Menor consumo de tokens, checkpointing, mejor soporte de modelos locales. Ver [[Orquestacion-IA]] |
| 10 | Conexión agnóstica al modelo | Acoplarse a un proveedor | Cualquier modelo debe poder ejecutarse junto al programa. Ver [[Conexion-Agnostica]] |
| 11 | Paleta "A — Mercado" (cálida) | Paleta C austera, B fría | Calidez familiar, bajo brillo bajo luz natural; validada en preview. Ver [[Design-System]] |
| 12 | Tipografía Lexend | Inter, system fonts | Diseñada para baja fluidez lectora ([[Publico-Objetivo]]) |
| 13 | Escala tipográfica en rem desde raíz | px fijos | Permite re-escalar toda la UI con un solo cambio (selector de letra) |
| 14 | Selector de tamaño de letra siempre visible y persistente | Enterrarlo en configuración | Decisión de UX para adulto mayor. Ver [[Design-System]] |
| 15 | Texto sobre íconos (regla dura) | Íconos | El usuario no descifra significados por logo |
| 16 | Teclado nativo de la tablet | Teclado propio | El nativo respeta accesibilidad del SO; uno propio complicaría al usuario |
| 17 | Barra superior fija (no lateral) | Barra lateral flotante | La lateral tapaba contenido y caía en zona de pulgares |
| 18 | Zustand para estado global del frontend | Redux, Context API | Mínimo boilerplate para 1 dev; middleware `persist` resuelve la persistencia por sesión del selector de letra. Ver [[Stack-Tecnologico]] |
| 19 | `tokens.css` se importa directo desde `docs/06-diseno/` (alias de Vite; desde ADR-050, `docs/design-system/`) | Copiarlo al frontend | Una sola fuente de verdad visual: si se copiara, las versiones se desviarían. Ver [[Design-System]] |
| 20 | Fuente Lexend empaquetada localmente (`@fontsource/lexend`) | Google Fonts CDN | Offline-first: la app debe verse igual sin internet |
| 21 | Tipo propio `FechaHoraUTC` para todas las fechas | `DateTime(timezone=True)` a secas | SQLite ignora la zona y devuelve fechas "ingenuas"; mezclarlas con fechas con zona rompe al sincronizar con PostgreSQL. Ver [[Sincronizacion-Offline]] |
| 22 | Límite de errores por módulo (React error boundary) | Un solo límite global | Materializa la regla "el fallo de un módulo no derriba otro": el resto de la app sigue viva |
| 23 | Zona horaria fija `America/Lima` al presentar fechas | Zona del dispositivo | Una tablet mal configurada no debe cambiar qué día muestra la caja |
| 24 | Ejecutable de escritorio con PyInstaller (backend + frontend en un archivo) | Electron, Tauri, instalador MSI | Sin segundo runtime ni segunda copia de la UI: reusa el backend y el build que ya existen. Ver [[Distribucion-Escritorio]] |
| 25 | Datos en la carpeta del usuario, no junto al ejecutable | Base de datos al lado del .exe | El .exe puede estar en una carpeta protegida; así los datos sobreviven a actualizar la app |
| 26 | Puerto recordado entre arranques (`puerto.txt`) | Puerto nuevo cada vez, puerto fijo a la fuerza | El puerto es parte del origen del navegador: si cambiara, IndexedDB y las preferencias quedarían huérfanas en cada arranque. Ver [[Distribucion-Escritorio]] |
| 27 | Restricciones e índices en el esquema desde el inicio | Añadirlos al llegar el volumen | Con datos reales exigirían migraciones; hoy son gratis y evitan pagos sin destino, filas huérfanas y proveedores duplicados |
| 28 | `tzdata` y `httpx` como dependencias de runtime; CI de backend también en Windows | Confiar en la base de zonas del SO | Windows no trae la base IANA: sin `tzdata`, Dashboard y Asistente quedaban degradados en la PC del puesto. Ver `.ai-context/04-decisiones.md` |
| 29 | El ejecutable recoge los módulos con `collect_submodules` y el humo exige `modulos_degradados == []` | Lista `hiddenimports` a mano | La lista se desvió y el `.exe` arrancaba sin login; `/api/salud` decía "ok" igual. Ver [[Distribucion-Escritorio]] |
| 30 | Higiene del repo público: `.gitignore` por categorías + `test_higiene_repo.py` + `.ai-context/` solo técnico | Confiar en el `.gitignore` | El repo es público: un secreto o dato del vendedor publicado no se puede despublicar. El test rompe CI antes |
| 31 | Inventario como libro mayor de movimientos con incremento atómico | Stock como columna con LWW, bloqueo optimista | Con LWW la cola offline pierde descuentos; los deltas son conmutativos e idempotentes. Ver [[Modulo-Inventario]] |
| 32 | Idempotencia por `uuid` generado en el dispositivo + cola FIFO en IndexedDB | Tabla `operaciones_aplicadas` | Más simple: el uuid ya es la identidad pública; reenviar no duplica. Ver [[Sincronizacion-Offline]] |
| 33 | Dinero como string decimal en el JSON y céntimos enteros en el frontend | `float` en el cable | El float redondea céntimos; una sola frontera de conversión (`api/contrato.ts`) |
| 34 | Seudonimizar nombres en todo lo que sale hacia un proveedor de IA | Enviar el resumen tal cual | Ley 29733: el Asistente sirve sin transferir datos identificables. Ver [[AI-Companion]] |
| 35 | Dinero en céntimos enteros en la base (tipos `Dinero` y `Cantidad`) | `NUMERIC` | SQLite guarda NUMERIC como coma flotante; la decisión estaba aplazada hasta Ventas real |
| 36 | Proveedor de IA genérico compatible con OpenAI y orden de modelos verificado con la llave | Cliente propio de NVIDIA, lista fija | Los modelos por defecto ya no existían en el catálogo; pasar a un modelo local es cambiar la URL. Ver [[Conexion-Agnostica]] |
| 37 | El Asistente sugiere acciones con una línea de lista blanca y nunca las ejecuta | Tool calling, ejecución automática | Los modelos pequeños siguen mejor una línea; el operador decide. Ver [[AI-Companion]] |
| 38 | Registro opt-in y seudonimizado de intercambios para entrenar un modelo propio | Sin registro, registro con datos reales | Base para un modelo local sin exponer datos personales |
| 39 | *(Propuesta)* Fine-tuning LoRA de un Gemma 4 pequeño para correr en el dispositivo | Depender siempre de la nube | El puesto puede no tener red; pendiente de decidir tamaño y licencia |
| 40 | Estilos aislados con CSS Modules y piezas base en `frontend/src/ui` | Prefijo obligatorio por módulo | Un módulo ya no puede reestilar a otro; un test lo vigila. Ver [[Design-System]] |
| 41 | Migraciones con Alembic, una base por proyecto, claves foráneas apagadas durante la migración | `create_all` | Con datos reales hay que migrar sin perder ventas; el modo batch de SQLite dispararía CASCADE |
| 42 | Verificador de cifras en el servidor: un monto fuera del contexto descarta la respuesta | Confiar en las reglas del prompt | Nemotron inventó montos con las reglas puestas; en una caja es peor que no responder. Ver [[Conexion-Agnostica]] |
| 43 | Llave de IA guardada desde la pantalla, cifrada con DPAPI y solo desde el mismo equipo | Solo variable de entorno, archivo en claro | Un vendedor no configura variables; el PIN de demo es público |
| 44 | Respaldo con la API de SQLite; cada copia sabe de qué negocio es y se revisa antes de restaurar | Copiar el archivo a mano | Con WAL una copia simple puede perder lo último; restaurar la práctica borraría ventas reales |
| 45 | Recepción de compras inmutable; el stock sube solo con cantidad explícita | Reescribir la recepción, deducir unidades del texto | La cola puede reenviar; "2 packs" no dice cuántas unidades son. Ver [[Modulo-Compras]] |
| 46 | Asistente en dos formas, apartado propio y ventana flotante que sigue abierta al navegar, con una sola conversación | Panel que empuja el contenido, solo pantalla completa | El usuario debe poder ver la app mientras el Asistente lo guía o, más adelante, actúa. Ver [[AI-Companion]] |
| 47 | El Asistente abre la pantalla que se le pide y marca partes de ella (`data-ai-id` de una lista blanca); lo decide una regla fija sobre el mensaje del operador | Solo sugerir botones; dejar que el modelo decida cuándo navegar | El operador quiere llenar datos mientras conversa; el modelo no debe decidir solo qué se abre. Ver [[AI-Companion]] |
| 48 | Núcleo de marca en `docs/design-system/` con el estándar del workspace (`tokens.json` W3C DTCG + `marca/`), como copia: `06-diseno/` sigue siendo lo que importa el frontend | Mover `06-diseno/` ya; seguir solo con el formato de Obsidian | El Estudio y los agentes leen el mismo formato en todos los proyectos sin tocar el frontend; el validador vigila que coincidan. Ver [[Design-System]] |
| 49 | El Asistente llena órdenes de venta (líneas `VENTA`/`PARA`) que el operador revisa y guarda; precios solo del operador o del inventario; voz con el dictado del navegador | Guardar directo con "Deshacer"; voz por NVIDIA o Whisper local | Un error del modelo debe verse antes de contar en caja; el dictado del navegador no suma dependencias. Ver [[AI-Companion]] |
| 50 | `docs/06-diseno/` pasa a `docs/design-system/producto/`; los colores salen solo de `tokens.json` (vía `tokens/tokens.css` generado) | Mantener dos copias de los colores vigiladas por el validador | Una sola fuente: un cambio de color no puede quedar a medias. Ver [[Design-System]] |
| 51 | Caja con saldo inicial en efectivo y en Yape; Gastos como módulo propio; "Ya le pagué" pide el medio y Compras avisa a Gastos por evento | Restar los pagos dentro de Compras o del Dashboard | Cada módulo independiente; la caja dice cuánto hay en la gaveta y en el Yape. Ver [[Modulo-Gastos]] |
| 52 | La conversación se guarda en el dispositivo (últimos 40 mensajes) y el Asistente recuerda hechos que el operador le pide recordar (líneas `RECORDAR`, máx. 20, se repiensan en 15), seudonimizados y olvidables uno por uno | Solo memoria de sesión; guardar todo lo que el modelo proponga | No perder el hilo al recargar y atender mejor con el tiempo, sin crecer sin límite ni guardar lo que el operador no pidió. Ver [[AI-Companion]] |
| 56 | Piloto: laptop Linux cerrada como servidor del puesto y celular como caja | PC Windows con el `.exe`, todo en la nube | La vendedora solo quiere el celular; los datos quedan en el puesto y funcionan sin internet. Ver [[Despliegue-En-El-Puesto]] |
| 59 | Roles dueño, gestor y vendedor (escalonados) en el token, validados en el servidor. Hecho el 2026-12-10 | Un solo operador, roles solo en la pantalla | Las pérdidas y la gestión no deben llegarle a quien solo vende; esconder un botón no es seguridad |
| 60 | Puestos intercambiables (vende / almacena), estantes con QR de código fijo y traslados como dos movimientos. Hecho el 2026-12-10 | Tipo de puesto fijo, QR con la IP o el puesto | Los puestos cambian de función; la etiqueta debe sobrevivir a cambios de red y de puesto. Ver [[Modulo-Inventario]] |
| 62 | Impresoras por fases: una XP-365B (tickets; etiquetas por tandas) y después una de tickets dedicada | Dos impresoras desde el inicio, una sola 2 en 1 para siempre | Presupuesto ajustado sin perder nada al crecer; el cambio de rollo lo hace solo el dueño |
| 63 | Internet por 4G con chip en un router propio; la fibra se evalúa con PedidosYa, con el 4G de respaldo | Fibra desde el inicio, Wi-Fi de la laptop | Offline-first: internet es opcional hoy; el router propio deja cambiar de proveedor sin cambiar la red. Ver [[Despliegue-En-El-Puesto]] |
| 64 | Dos puestos cercanos, una red y un solo servidor | Un servidor por puesto con sincronización | A 20 m no justifica sincronizar; si cae internet, los dos siguen |
| 66 | Zonas **Vender** y **Gestionar** según el rol; la gestión agrupa ingresos, salidas sin venta, traslados y conteos. Hecho el 2026-12-10 | Todo el menú para todos | La vendedora no se confunde ni cambia stock por error; los módulos del backend siguen independientes. Ver [[Modulo-Inventario]] |
| 67 | *(Propuesta, implementada)* HTTPS del puesto con subdominio + Let's Encrypt por DNS-01 y DNS en la laptop; mkcert solo en desarrollo | CA propia en cada celular; alojar la PWA en Vercel | Sin instalar nada en los celulares y sin depender de la nube para operar. Ver [[Despliegue-En-El-Puesto]] |
