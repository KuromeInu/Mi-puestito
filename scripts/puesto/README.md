# Preparar la laptop del puesto (modo red local con HTTPS)

## Qué es

Archivos para que una laptop Linux **cerrada** sea el servidor del puesto y los celulares usen la app por el Wi-Fi
(ADR-056, ADR-058, ADR-067). La vendedora solo toca su celular; la laptop guarda los datos, lee la balanza e imprime.

| Archivo                            | Va en                                         | Para qué                                                                |
| ---------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------- |
| `puesto.env.example`               | `/etc/mi-puestito/puesto.env`                 | Modo `lan`, nombre del puesto, carpeta de datos. Sin secretos           |
| `certificado.env.example`          | `/etc/mi-puestito/certificado.env` (600)      | **Secreto**: token del DNS y correo para Let's Encrypt                  |
| `certificado.sh`                   | se usa desde `/opt/mi-puestito/scripts/...`   | Pide, renueva e instala el certificado con lego (DNS-01)                |
| `mi-puestito.service`              | `/etc/systemd/system/`                        | Arranca el servidor al prender la laptop y lo reinicia si se cae (D-48) |
| `mi-puestito-certificado.service`  | `/etc/systemd/system/`                        | Corre `certificado.sh renovar`                                          |
| `mi-puestito-certificado.timer`    | `/etc/systemd/system/`                        | Lo dispara una vez al día; lego renueva solo cuando toca                |
| `logind-tapa-cerrada.conf`         | `/etc/systemd/logind.conf.d/mi-puestito.conf` | Cerrar la tapa no suspende la laptop (D-48)                             |
| `dnsmasq-mi-puestito.conf.example` | `/etc/dnsmasq.d/mi-puestito.conf`             | DNS local: el nombre del puesto responde sin internet                   |

## Cómo funciona, en simple

1. **El celular solo confía en páginas seguras (HTTPS)** para instalar la app, guardar ventas sin red y usar la cámara.
   `http://192.168.1.20` no sirve. Por eso el puesto tiene un **nombre** (por ejemplo `mipuesto.duckdns.org`) y un
   **certificado** gratuito de Let's Encrypt para ese nombre.
2. **La laptop pide el certificado sola, por DNS-01**: escribe un registro de prueba en el DNS del nombre (con un token)
   y Let's Encrypt lo comprueba. No se abre ningún puerto hacia internet y la llave privada nunca sale de la laptop.
3. **Sin internet también funciona**: la laptop corre un DNS chiquito (`dnsmasq`) que responde "el puesto soy yo". El
   router les dice a los celulares que pregunten primero a la laptop.
4. **Internet solo hace falta para renovar** (cada ~2 meses, lego lo intenta todos los días). Si faltan 10 días y no
   renovó, el dueño ve un aviso en la app.
5. **Si algo está mal, el servidor no arranca** (sale con código 78 y dice qué falta): mejor sin servidor que sin
   cifrar.

## Paso a paso

Todo se escribe en la terminal de la laptop. Donde dice `puesto.ejemplo.pe` va tu nombre y donde dice `192.168.1.20`,
la IP de la laptop.

### 1. Sistema

- Instala **Ubuntu 24.04 LTS** y marca **cifrar el disco** durante la instalación (D-51: si se roban la laptop, los
  datos de ventas y fiados no se pueden leer).
- Conéctala al router **por cable** si se puede.

```bash
sudo apt update && sudo apt install -y git python3-venv dnsmasq curl
```

**Node 22** para construir la app (el de Ubuntu es 18 y la parte que arma el modo sin red pide 20 o más). Con el
instalador de NodeSource:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x -o nodesource_setup.sh
less nodesource_setup.sh                         # míralo antes de correrlo
sudo bash nodesource_setup.sh && sudo apt install -y nodejs
node --version                                   # debe decir v22.algo
```

### 2. IP fija para la laptop

En la página del router, busca **Reserva de direcciones** (en inglés _Address Reservation_) y fija una IP para la
laptop, por ejemplo `192.168.1.20`. El nombre del puesto siempre apuntará ahí.

### 3. Usuario del servicio, carpetas y código

```bash
sudo useradd --system --home /var/lib/mi-puestito --shell /usr/sbin/nologin mipuestito
sudo install -d -o mipuestito -g mipuestito -m 0700 /var/lib/mi-puestito
sudo install -d -m 0755 /etc/mi-puestito

sudo git clone https://github.com/KuromeInu/Mi-puestito.git /opt/mi-puestito
cd /opt/mi-puestito
sudo python3 -m venv backend/.venv
sudo backend/.venv/bin/pip install -r backend/requirements.txt
cd frontend && sudo npm ci && sudo npm run build && cd ..
```

El servicio solo **lee** `/opt/mi-puestito` y solo **escribe** en `/var/lib/mi-puestito`.

### 4. lego (pide el certificado)

Descarga **lego v4.35.2** para `linux_amd64` desde la página de _releases_ de `go-acme/lego` en GitHub, comprueba su
suma con el archivo de _checksums_ de esa misma página, y déjalo en `/usr/local/bin/lego`:

```bash
sudo tar -xzf lego_*_linux_amd64.tar.gz -C /usr/local/bin lego
lego --version   # debe decir v4.35.2
```

Otra forma, si tienes Go 1.24 o más: `go install github.com/go-acme/lego/v4/cmd/lego@v4.35.2`.

### 5. El nombre del puesto

Elige uno de los dos:

- **Gratis, DuckDNS**: crea una cuenta en duckdns.org, agrega un subdominio (queda `mipuesto.duckdns.org`) y en el
  campo de IP escribe la IP de la laptop (`192.168.1.20`). Copia el **token** que aparece arriba de la página.
- **Dominio propio** (≈ USD 10 al año) con el DNS en Cloudflare: crea un registro `A` `puesto` → `192.168.1.20` y un
  **token de API** con permiso _Zone · DNS · Edit_ **solo para esa zona** (D-37).

En los dos casos el registro público apunta a la IP privada: desde internet no lleva a ningún lado, y en el puesto es
el respaldo del DNS local.

### 6. Configuración

```bash
sudo cp scripts/puesto/puesto.env.example /etc/mi-puestito/puesto.env
sudo nano /etc/mi-puestito/puesto.env            # MI_PUESTITO_NOMBRE=tu nombre

sudo install -m 0600 scripts/puesto/certificado.env.example /etc/mi-puestito/certificado.env
sudo nano /etc/mi-puestito/certificado.env       # PUESTO_DNS, PUESTO_CORREO y el token
```

`certificado.env` es un secreto: solo root lo lee, nunca va al repositorio ni a otro equipo.

### 7. Pedir el certificado: primero de práctica, después el real

```bash
sudo /opt/mi-puestito/scripts/puesto/certificado.sh pedir    # con PUESTO_ACME=staging
```

Si termina con "Certificado … instalado", cambia `PUESTO_ACME=produccion` en `certificado.env` y vuelve a pedirlo. El
de práctica **no** sirve en el celular (no es de confianza); existe para no gastar los límites de Let's Encrypt
mientras se prueba.

### 8. DNS local

```bash
sudo cp scripts/puesto/dnsmasq-mi-puestito.conf.example /etc/dnsmasq.d/mi-puestito.conf
sudo nano /etc/dnsmasq.d/mi-puestito.conf        # IP_DE_LA_LAPTOP y NOMBRE_DEL_PUESTO
sudo dnsmasq --test -C /etc/dnsmasq.d/mi-puestito.conf && sudo systemctl restart dnsmasq
dig +short @192.168.1.20 puesto.ejemplo.pe       # debe responder 192.168.1.20
```

En el router, en la configuración de **DHCP**, pon como **DNS primario la IP de la laptop** y como secundario la del
router. Así los celulares preguntan primero a la laptop. Si el router no permite cambiar el DNS, el nombre igual
funciona mientras haya internet (por el registro público), pero **no** sin internet: anótalo y avísanos.

### 9. Servicio, tapa cerrada y sin suspensión

```bash
sudo cp scripts/puesto/mi-puestito.service scripts/puesto/mi-puestito-certificado.* /etc/systemd/system/
sudo install -d /etc/systemd/logind.conf.d
sudo cp scripts/puesto/logind-tapa-cerrada.conf /etc/systemd/logind.conf.d/mi-puestito.conf
sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
sudo systemctl daemon-reload
sudo systemctl enable --now mi-puestito.service mi-puestito-certificado.timer
sudo systemctl restart systemd-logind            # cierra la sesión gráfica si hay una abierta
```

Con la tapa cerrada, revisa una vez que la laptop no se caliente demasiado (que tenga por dónde respirar).

### 10. Probar

```bash
systemctl status mi-puestito                     # "active (running)"
curl https://puesto.ejemplo.pe/api/salud         # "modo":"lan" y los días del certificado
```

**Primer ingreso.** La cuenta del negocio se crea con un PIN al azar que solo aparece una vez, en el registro del
servicio:

```bash
sudo journalctl -u mi-puestito | grep -A1 "PIN de ingreso"
```

Entra con ese PIN y **cámbialo enseguida** en **Usuarios → Cambiar rol o PIN → Guardar PIN nuevo**. Después borra el
registro viejo para que el PIN no quede guardado en la laptop:

```bash
sudo journalctl --rotate && sudo journalctl --vacuum-time=1s
```

En el celular:

1. Conéctalo al Wi-Fi del puesto.
2. En **Ajustes → Red → DNS privado**, deja **Automático** (si está en un proveedor fijo, el celular no pregunta a la
   laptop y sin internet no encuentra el puesto).
3. Abre Chrome en `https://puesto.ejemplo.pe`, entra y toca **Instalar app** (o _Agregar a la pantalla principal_).
4. Prueba completa: desconecta el internet del router y haz una venta desde el celular. Debe guardarse.

## Si algo falla

| Qué ves                                                 | Qué hacer                                                                                |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `systemctl status` dice `status=78`                     | Mal configurado: `journalctl -u mi-puestito -n 20` dice qué falta (nombre, certificado…) |
| "No encuentro el certificado"                           | Paso 7                                                                                   |
| "La llave … la pueden leer otros usuarios"              | `sudo chmod 600 /var/lib/mi-puestito/tls/puesto.key`                                     |
| El celular dice "no se puede acceder al sitio"          | `dig` del paso 8 desde la laptop; DNS del router; DNS privado del celular en Automático  |
| El celular dice "la conexión no es privada"             | Quedó el certificado de práctica: paso 7 con `PUESTO_ACME=produccion`                    |
| Aviso en la app: "El certificado del puesto vence en …" | Conecta la laptop a internet; mira `journalctl -u mi-puestito-certificado -n 50`         |

**Respaldo de emergencia** (ADR-067): si Let's Encrypt o el DNS fallan por días, `mkcert` puede crear un certificado
propio, pero hay que instalar su "autoridad" en cada celular y Android mostrará un aviso de red supervisada. Úsalo solo
para salir del paso y vuelve al certificado normal.

## Actualizar la app

```bash
cd /opt/mi-puestito && sudo git pull
sudo backend/.venv/bin/pip install -r backend/requirements.txt
cd frontend && sudo npm ci && sudo npm run build && cd ..
sudo systemctl restart mi-puestito
```

## Cómo interactúa la IA

- El Asistente **no** cambia nada de esto: son archivos del sistema de la laptop, fuera de la app.
- Si el dueño pregunta por el aviso del certificado (`barra.certificado` en la barra superior), la IA explica que no es
  un error de la app: la laptop necesita internet un momento para renovar, y si sigue, revisar el paso "Si algo falla".
- `GET /api/salud` → `red` dice el modo (`local` o `lan`), el nombre y cuántos días le quedan al certificado.

## Seguridad en la red del puesto

- Solo responde por **HTTPS** y solo al **nombre del puesto**: una petición sin cifrar recibe 421 y un nombre ajeno, 400.
- Si falta el certificado, venció, no es del nombre o la llave no corresponde, el servidor no arranca (78). Esto vale
  también si alguien levanta `main:app` a mano con `puesto.env`.
- Las cuentas de **práctica** (PIN público 0000) se pueden usar para aprender, pero **no imprimen** en la impresora
  del puesto: cualquiera en el Wi-Fi podría gastar el papel.
- La clave del Wi-Fi es del negocio: no la compartas con clientes (D-54).

## Pendiente

- La sesión del celular todavía pide el PIN cada vez que se abre la app (D-31).
- `/api/auth/cuentas` lista los nombres de las personas en la pantalla de ingreso; en la red del puesto es aceptable,
  en una red abierta no (D-69).
- La impresora USB se ve como `/dev/usb/lp0` y la balanza como `/dev/ttyUSB0`; falta la regla `udev` con nombres fijos
  cuando estén los equipos (D-39).
