#!/usr/bin/env bash
# Resumo da vídeo-inspeção de um tubo (DEC-038): a rede de anomalias de exemplo do GeoAutoEngine
# (contracts/geomap/0.3/examples/valid-geoautoengine-anomalies.geomap.json) aponta para o tubo
# 7c1e4b2a-… do exemplo 0.1 (valid-geoautoengine-polyline), no mesmo projeto.
set -euo pipefail

base_url="${1:-http://localhost:8080}"
response_file="$(mktemp)"
trap 'rm -f "$response_file"' EXIT

ids="$(docker compose exec -T database sh -ec \
  'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA' <<'SQL'
SELECT project.id::text || '|' || network.id::text || '|' || feature.id::text
FROM projects project
JOIN networks network ON network.project_id = project.id
JOIN network_features feature ON feature.network_id = network.id
WHERE project.name = 'Projeto exemplo'
  AND network.name = 'Águas pluviais'
  AND feature.source_id = '7c1e4b2a-3d5f-4a6b-9c8d-0e1f2a3b4c5d';
SQL
)"
IFS='|' read -r project_id network_id feature_id <<< "$ids"
if [[ -z "$project_id" || -z "$network_id" || -z "$feature_id" ]]; then
  echo "Could not resolve the example pipe" >&2
  exit 1
fi

curl --fail-with-body --silent --show-error \
  "$base_url/api/projects/$project_id/networks/$network_id/features/$feature_id/inspection" \
  > "$response_file"
jq --exit-status '
  .inspection.report == "RL-EXEMPLO-001"
  and .inspection.section == "Trecho 01"
  and .inspection.location == "Rua Exemplo"
  and .inspection.investigatedMetres == 40
  and .inspection.diameterMm == 600
  and .inspection.occurrences == 4
  and .inspection.severeOccurrences == 1
  and .inspection.summary == "Acumulo de sedimentos em todo trecho filmado."
  and .inspection.anomalyNetworkName == "RL-EXEMPLO-001 (anomalias)"
' "$response_file" > /dev/null

# A rede de anomalias não tem inspeção própria: a resposta é vazia, não erro.
anomaly_ids="$(docker compose exec -T database sh -ec \
  'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA' <<'SQL'
SELECT network.id::text || '|' || feature.id::text
FROM networks network
JOIN network_features feature ON feature.network_id = network.id
WHERE network.type = 'inspection-anomalies'
LIMIT 1;
SQL
)"
IFS='|' read -r anomaly_network_id anomaly_feature_id <<< "$anomaly_ids"
curl --fail-with-body --silent --show-error \
  "$base_url/api/projects/$project_id/networks/$anomaly_network_id/features/$anomaly_feature_id/inspection" \
  > "$response_file"
jq --exit-status '.inspection == null' "$response_file" > /dev/null

status="$(curl --silent --output /dev/null --write-out '%{http_code}' \
  "$base_url/api/projects/$project_id/networks/$network_id/features/00000000-0000-4000-8000-000000000000/inspection")"
[[ "$status" == "404" ]] || { echo "Expected 404 for an unknown feature, received $status" >&2; exit 1; }

echo "Feature inspection API verified."
