#!/bin/sh
# Copies BoSip's signing key into band/sign/ in the format the band build tool reads (git-ignored).
set -eu
cd "$(dirname "$0")/.."
key=../keystore/app.keystore
umask 077
mkdir -p band/sign/release band/sign/debug
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
keytool -importkeystore -srckeystore "$key" -srcstorepass android -destkeystore "$tmp/k.p12" -deststoretype PKCS12 -deststorepass android 2>/dev/null
openssl pkcs12 -in "$tmp/k.p12" -passin pass:android -nocerts -nodes 2>/dev/null | openssl rsa -out band/sign/release/private.pem 2>/dev/null
keytool -exportcert -rfc -keystore "$key" -storepass android -alias androiddebugkey 2>/dev/null > band/sign/release/certificate.pem
cp band/sign/release/*.pem band/sign/debug/
