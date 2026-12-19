#!/bin/sh
# Gera os certificados HTTPS do HelpMind (correr no Git Bash, dentro da pasta certs):
#   sh gerar-certificados.sh
# 1) Uma autoridade de certificação própria (HelpMind CA), que se instala uma vez no Windows.
# 2) Um certificado para localhost assinado por essa CA, usado pelos dois balanceadores Nginx.
# As chaves privadas (*.key) nunca vão para o GitHub (estão no .gitignore).
set -e
cd "$(dirname "$0")"

# Autoridade de certificação (válida 5 anos)
openssl req -x509 -new -nodes -newkey rsa:4096 -sha256 -days 1825 \
  -keyout ca.key -out ca.crt \
  -subj "/C=PT/O=HelpMind/CN=HelpMind CA"

# Pedido de certificado do servidor
openssl req -new -nodes -newkey rsa:2048 \
  -keyout servidor.key -out servidor.csr \
  -subj "/C=PT/O=HelpMind/CN=localhost"

# Extensões: nomes aceites (SAN) e uso só para servidor web
cat > servidor.ext <<FIM
basicConstraints = CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = DNS:localhost, IP:127.0.0.1
FIM

# Certificado do servidor assinado pela CA (válido 825 dias, o máximo aceite pelos browsers)
openssl x509 -req -in servidor.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out servidor.crt -days 825 -sha256 -extfile servidor.ext

rm -f servidor.csr servidor.ext ca.srl
echo "Certificados criados: ca.crt, servidor.crt e servidor.key"
