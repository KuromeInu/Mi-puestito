#!/usr/bin/env bash
# Certificado HTTPS del puesto con Let's Encrypt por DNS-01 (ADR-067). Corre como root.
#
#   sudo certificado.sh pedir      la primera vez (y si cambias el nombre del puesto)
#   sudo certificado.sh renovar    lo llama el timer cada día; lego renueva solo si toca
#   sudo certificado.sh instalar   lo llama lego al obtener uno nuevo; a mano, reinstala el
#                                  último que bajó lego (sin pedir otro a Let's Encrypt)
#
# DNS-01: la laptop prueba que el nombre es suyo escribiendo un registro TXT con la API del
# DNS (DuckDNS o Cloudflare). No abre puertos hacia internet y la llave nunca sale de aquí.
# Probado con lego v4.35.2.
set -euo pipefail

CONFIG_PUESTO=${CONFIG_PUESTO:-/etc/mi-puestito/puesto.env}
CONFIG_CERTIFICADO=${CONFIG_CERTIFICADO:-/etc/mi-puestito/certificado.env}
CARPETA_LEGO=${CARPETA_LEGO:-/var/lib/mi-puestito-certificado}
USUARIO_SERVICIO=${USUARIO_SERVICIO:-mipuestito}
SERVICIO=${SERVICIO:-mi-puestito.service}
LEGO=${LEGO:-/usr/local/bin/lego}
ESTE_SCRIPT=$(readlink -f "$0")

falla() {
  echo "certificado.sh: $*" >&2
  exit 1
}

cargar() {
  [[ -r $1 ]] || falla "no puedo leer $1"
  set -a
  # shellcheck disable=SC1090
  source "$1"
  set +a
}

cargar "$CONFIG_PUESTO"
: "${MI_PUESTITO_NOMBRE:?falta MI_PUESTITO_NOMBRE en $CONFIG_PUESTO}"
: "${MI_PUESTITO_DATOS:?falta MI_PUESTITO_DATOS en $CONFIG_PUESTO}"
# Las mismas rutas que lee el servidor (red.py): si puesto.env las cambia, se instala ahí
CERTIFICADO="${MI_PUESTITO_CERTIFICADO:-$MI_PUESTITO_DATOS/tls/puesto.crt}"
LLAVE="${MI_PUESTITO_LLAVE:-$MI_PUESTITO_DATOS/tls/puesto.key}"

# Copia el certificado a donde lo lee el servicio y lo reinicia para que lo use
instalar() {
  # Desde lego llegan las rutas; a mano se toma lo último que lego guardó
  local origen_cert="${LEGO_CERT_PATH:-$CARPETA_LEGO/certificates/$MI_PUESTITO_NOMBRE.crt}"
  local origen_llave="${LEGO_CERT_KEY_PATH:-$CARPETA_LEGO/certificates/$MI_PUESTITO_NOMBRE.key}"
  [[ -r $origen_cert && -r $origen_llave ]] || falla "no hay certificado de lego para $MI_PUESTITO_NOMBRE: usa 'pedir'"
  local carpeta
  for carpeta in "$(dirname "$CERTIFICADO")" "$(dirname "$LLAVE")"; do
    [[ -d $carpeta ]] || install -d -o "$USUARIO_SERVICIO" -g "$USUARIO_SERVICIO" -m 0700 "$carpeta"
  done
  # A un temporal en la misma carpeta y luego mv: el servicio nunca lee un archivo a medias
  install -o "$USUARIO_SERVICIO" -g "$USUARIO_SERVICIO" -m 0644 "$origen_cert" "$CERTIFICADO.nuevo"
  install -o "$USUARIO_SERVICIO" -g "$USUARIO_SERVICIO" -m 0600 "$origen_llave" "$LLAVE.nuevo"
  mv -f "$LLAVE.nuevo" "$LLAVE"
  mv -f "$CERTIFICADO.nuevo" "$CERTIFICADO"
  echo "Certificado de $MI_PUESTITO_NOMBRE instalado en $CERTIFICADO"
  if systemctl is-enabled --quiet "$SERVICIO" 2>/dev/null; then
    systemctl restart "$SERVICIO"
    echo "Servicio $SERVICIO reiniciado con el certificado nuevo"
  fi
}

opciones_lego() {
  cargar "$CONFIG_CERTIFICADO"
  : "${PUESTO_CORREO:?falta PUESTO_CORREO en $CONFIG_CERTIFICADO}"
  case "${PUESTO_DNS:-}" in
    duckdns) : "${DUCKDNS_TOKEN:?falta DUCKDNS_TOKEN en $CONFIG_CERTIFICADO}" ;;
    cloudflare) : "${CF_DNS_API_TOKEN:?falta CF_DNS_API_TOKEN en $CONFIG_CERTIFICADO}" ;;
    *) falla "PUESTO_DNS debe ser duckdns o cloudflare (es '${PUESTO_DNS:-}')" ;;
  esac
  case "${PUESTO_ACME:-staging}" in
    produccion) servidor=https://acme-v02.api.letsencrypt.org/directory ;;
    staging) servidor=https://acme-staging-v02.api.letsencrypt.org/directory ;;
    *) falla "PUESTO_ACME debe ser staging o produccion" ;;
  esac
  [[ -x $LEGO ]] || falla "no encuentro lego en $LEGO (ver README, paso 4)"
  install -d -m 0700 "$CARPETA_LEGO"
  OPCIONES=(
    --accept-tos
    --email "$PUESTO_CORREO"
    --server "$servidor"
    --dns "$PUESTO_DNS"
    --domains "$MI_PUESTITO_NOMBRE"
    --path "$CARPETA_LEGO"
    # El DNS de la laptop (dnsmasq) responde el nombre del puesto por su cuenta: para
    # comprobar el registro TXT se pregunta a DNS públicos
    --dns.resolvers 1.1.1.1:53
    --dns.resolvers 8.8.8.8:53
  )
}

case "${1:-}" in
  pedir)
    opciones_lego
    "$LEGO" "${OPCIONES[@]}" run --run-hook "$ESTE_SCRIPT instalar"
    ;;
  renovar)
    opciones_lego
    # --dynamic: renueva cuando le queda 1/3 de su vida (ADR-067); sigue sirviendo cuando
    # Let's Encrypt acorte los certificados a 64 y 45 días
    "$LEGO" "${OPCIONES[@]}" renew --dynamic --renew-hook "$ESTE_SCRIPT instalar"
    ;;
  instalar)
    instalar
    ;;
  *)
    echo "Uso: sudo $0 pedir | renovar | instalar" >&2
    exit 2
    ;;
esac
