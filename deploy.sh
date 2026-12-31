#!/bin/sh
# Sends the code to the server and starts the new version. The old one keeps running if the build or its tests fail.
set -e
cd "$(dirname "$0")"
rsync -az --delete --exclude node_modules --exclude dist --exclude .git --exclude .data --exclude '.env*' --exclude front ./ aws:aerolink/
ssh aws 'cd aerolink && docker compose build -q app && docker compose up -d && sleep 3 && docker compose ps --format "{{.Name}} {{.Status}}" && docker image prune -f >/dev/null'
