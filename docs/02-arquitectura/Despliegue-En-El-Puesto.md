# Despliegue en el puesto (piloto)

#arquitectura

> Cómo corre la app en un puesto real: una laptop cerrada hace de servidor y los celulares son la caja y la gestión.
> Decisiones completas en `.ai-context/04-decisiones.md` (ADR-053 a 067) y resumen en [[Decisiones-Tecnicas]].
> Estado: roles, zonas, puestos, periféricos y **modo red local con HTTPS** implementados (en `main` desde el
> 2026-12-12). Falta la prueba con los equipos reales (D-71). Pendientes y orden en `.ai-context/05-deuda-tecnica-higiene.md`.

## La idea en una frase

La laptop vive cerrada en el puesto con el programa encendido. La vendedora usa solo su celular, conectado al Wi-Fi del
puesto. Vender, pesar e imprimir **no necesitan internet** ([[Sincronizacion-Offline]]); internet solo suma el
Asistente en la nube, los respaldos fuera del puesto y, a futuro, PedidosYa.

## Equipos

| Equipo | Para qué | Notas |
|---|---|---|
| Laptop Linux (i3, 12 GB, SSD) | Servidor: datos, balanza, impresora, IA local opcional | Servicio `systemd`, no se suspende al cerrarla, disco cifrado, respaldo automático cifrado |
| Celular Android con Chrome | Caja, lector de QR y códigos con la cámara, avisos con voz | PWA instalada |
| Balanza con salida RS-232 | Sugiere el peso; la vendedora lo confirma | Verificada por INACAL. Si falla, el peso se escribe |
| Impresora Xprinter XP-365B | Fase 1: tickets; etiquetas por tandas | Fase 2: una impresora de tickets dedicada y la XP-365B solo para etiquetas |
| Router 4G propio | Wi-Fi de los dos puestos e internet opcional | La laptop va por cable |

Lector de barras y parlantes no hacen falta: los reemplazan la cámara y el celular. La balanza y la impresora las maneja
el servidor, no el navegador, para que funcionen igual desde cualquier celular.

## Red y dos puestos

Los dos puestos están a menos de 20 m y comparten la misma red y el mismo servidor. Si el Wi-Fi no llega al segundo,
se suma un punto de acceso en malla o un cable. Si se cae internet, los dos siguen trabajando.

## Certificado (HTTPS)

El celular solo instala la app, guarda datos sin red y usa la cámara si la página es segura (HTTPS). Por eso:

1. El puesto usa un nombre propio, por ejemplo `puesto.<dominio>`, con un certificado gratuito de Let's Encrypt que la
   laptop pide y renueva sola (por DNS, sin abrir puertos).
2. La laptop responde ese nombre en la red local, así que funciona sin internet. Solo necesita internet de vez en
   cuando para renovar; si no logra renovar, avisa al dueño con 10 días de margen.
3. Alojar la app en Vercel u otra nube **no** reemplaza esto: la laptop igual necesitaría su certificado, y el plan
   gratis de Vercel no admite uso comercial.
4. El nombre puede ser un subdominio propio (DNS en Cloudflare, ≈ USD 10 al año) o uno gratis de DuckDNS. El token
   del DNS vive solo en la laptop (`/etc/mi-puestito/certificado.env`, solo root).
5. Si al arrancar falta el certificado, venció o no es del nombre del puesto, el servidor **no arranca** y dice qué
   falta. Mejor un puesto sin servidor que uno que entrega datos sin cifrar.

**Cómo se prepara la laptop:** paso a paso en `scripts/puesto/README.md` (sistema, usuario del servicio, lego, nombre,
certificado de práctica y real, DNS local, servicio con la tapa cerrada y prueba desde el celular).

## Puestos, estantes y zonas

- Cada **puesto** puede vender, almacenar o las dos cosas; el dueño lo cambia cuando quiera. Cada **estante** pertenece a
  un puesto y lleva un QR. Ver [[Modulo-Inventario]].
- La app tiene dos zonas: **Vender** (la vendedora) y **Gestionar** (gestor y dueño): ingresos de proveedor, salidas sin
  venta, traslados, conteos, puestos y estantes. Ver [[Modulo-Inventario]] y [[Modulo-Compras]].

## Relación con el ejecutable

El [[Distribucion-Escritorio|ejecutable de escritorio]] sigue escuchando solo en `127.0.0.1`. El puesto usa otro punto
de entrada, `backend/servidor_puesto.py`, con `MI_PUESTITO_RED=lan`: escucha en la red, siempre con HTTPS, y solo
atiende al nombre del puesto. El modo de una sola PC no cambia.
