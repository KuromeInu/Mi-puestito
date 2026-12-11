#!/usr/bin/env bash
# Certificado HTTPS del puesto con Let's Encrypt por DNS-01 (ADR-067). Corre como root.
#
#   sudo certificado.sh pedir      la primera vez (y si cambias el nombre del puesto)
#   sudo certificado.sh renovar    lo llama el timer cada día; lego renueva solo si toca
#   certificado.sh instalar        lo llama lego al obtener uno nuevo (no se usa a mano)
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
DESTINO="$MI_PUESTITO_DATOS/tls"

# Copia el certificado nuevo a la carpeta del servicio y lo reinicia para que lo use
instalar() {
  : "${LEGO_CERT_PATH:?instalar lo llama lego después de pedir o renovar}"
  : "${LEGO_CERT_KEY_PATH:?instalar lo llama lego después de pedir o renovar}"
  install -d -o "$USUARIO_SERVICIO" -g "$USUARIO_SERVICIO" -m 0700 "$DESTINO"
  # A un temporal y luego mv: el servicio nunca lee un archivo a medio copiar
  install -o "$USUARIO_SERVICIO" -g "$USUARIO_SERVICIO" -m 0644 "$LEGO_CERT_PATH" "$DESTINO/.puesto.crt.nuevo"
  install -o "$USUARIO_SERVICIO" -g "$USUARIO_SERVICIO" -m 0600 "$LEGO_CERT_KEY_PATH" "$DESTINO/.puesto.key.nuevo"
  mv -f "$DESTINO/.puesto.key.nuevo" "$DESTINO/puesto.key"
  mv -f "$DESTINO/.puesto.crt.nuevo" "$DESTINO/puesto.crt"
  echo "Certificado de $MI_PUESTITO_NOMBRE instalado en $DESTINO"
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
    echo "Uso: sudo $0 pedir | renovar" >&2
    exit 2
    ;;
esac
