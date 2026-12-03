#!/usr/bin/env bash
# Fotos das anomalias (M5.5, DEC-040): grava uma foto no projeto de exemplo, lê de volta e confere as recusas.
set -euo pipefail

base_url="${1:-http://localhost:8080}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

project_id="$(docker compose exec -T database sh -ec \
  'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA' <<'SQL'
SELECT id::text FROM projects WHERE name = 'Projeto exemplo';
SQL
)"
[[ -n "$project_id" ]] || { echo "Example project not found" >&2; exit 1; }

# PNG de 1x1 pixel.
printf '%s' 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' \
  | base64 -d > "$work/foto.png"
name="0e0c00000000400080000000000000c1.png"
url="$base_url/api/projects/$project_id/inspection-images/$name"

status="$(curl --silent --output /dev/null --write-out '%{http_code}' -X PUT \
  -H 'Content-Type: image/png' --data-binary "@$work/foto.png" "$url")"
[[ "$status" == "204" ]] || { echo "Expected 204 storing the photo, received $status" >&2; exit 1; }

curl --fail-with-body --silent --show-error --dump-header "$work/headers" "$url" > "$work/back.png"
cmp "$work/foto.png" "$work/back.png"
grep -qi '^content-type: image/png' "$work/headers"

status="$(curl --silent --output "$work/error.json" --write-out '%{http_code}' -X PUT \
  -H 'Content-Type: image/png' --data-binary 'not an image' \
  "$base_url/api/projects/$project_id/inspection-images/0e0c00000000400080000000000000c2.png")"
[[ "$status" == "400" ]] || { echo "Expected 400 for a non-image, received $status" >&2; exit 1; }
jq --exit-status '.code == "GMI_CONTENT_INVALID"' "$work/error.json" > /dev/null

status="$(curl --silent --output /dev/null --write-out '%{http_code}' \
  "$base_url/api/projects/00000000-0000-4000-8000-000000000000/inspection-images/$name")"
[[ "$status" == "404" ]] || { echo "Expected 404 for another project, received $status" >&2; exit 1; }

echo "Inspection images API verified."
