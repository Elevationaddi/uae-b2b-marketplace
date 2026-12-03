#!/bin/sh
# Starts clamd (with freshclam signature updates) through the image's own init, then the gateway.
# clamd binds to 127.0.0.1 only (CLAMD_CONF_TCPAddr); the gateway on $PORT is the only way in.
set -eu
/init &
exec node /app/main.js
