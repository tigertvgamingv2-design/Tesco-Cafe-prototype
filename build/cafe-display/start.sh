#!/bin/sh
# Start the Café Display server (Linux / macOS). Set PORT to change the port, e.g. PORT=80 ./start.sh
cd "$(dirname "$0")"
exec node server.js
