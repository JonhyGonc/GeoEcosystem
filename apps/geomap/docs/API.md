# API GeoMap

## Importação de arquivo (M4.5, DEC-033)

~~~http
POST /api/imports
Content-Type: application/json

<conteúdo do arquivo .geomap.json>
~~~

O corpo da requisição é o próprio `.geomap.json` (v0.1, v0.2 ou v0.3), com até 50 MiB. A rota usa o mesmo caminho do importador do terminal e responde com o mesmo resumo JSON: `success`, `received`, `imported`, `rejected`, `replaced`, `projectId`, `networkId`, `elapsedMilliseconds` e `errors` (`code`, `path`, `message`).

| Situação | HTTP |
|---|---|
| Importado; reimportar a mesma rede substitui o conteúdo, sem duplicar | 200 |
| Arquivo inválido: contrato (`GMC_*`), CRS desconhecido no PostGIS (`GMI_CRS_UNAVAILABLE`) ou corpo vazio (`GMI_FILE_INVALID`) | 400 |
| Mais de 50 MiB (`GMC_LIMIT_EXCEEDED`) | 413 |
| Falha no banco (`GMI_PERSISTENCE_FAILED`) | 500 |

A rota não tem autenticação. Ela serve ao uso local e não pode ir para um servidor público sem login (DEC-033). O NDJSON continua só pelo importador do terminal.

## Ortofoto do projeto (DEC-035)

~~~http
GET /api/projects/{projectId}/orthophoto
GET /api/projects/{projectId}/orthophoto/tiles/{z}/{x}/{y}
~~~

A primeira rota responde `available` e `fileName`: o nome do arquivo encontrado ou o nome esperado, `<nome do projeto>.mbtiles`. Quando há arquivo, ela também responde `tileUrl`, `format`, `bounds` (`[oeste, sul, leste, norte]`, em graus), `minZoom` e `maxZoom`. Um projeto que não existe dá 404.

A segunda rota devolve o tile raster XYZ do MBTiles (`image/webp`, `image/jpeg` ou `image/png`, com `Cache-Control: private, max-age=3600`). Ela responde 204 onde a ortofoto não tem imagem, 400 com z fora de 0–24 ou com x/y fora da grade, e 404 sem ortofoto.

## Catálogo de projetos

~~~http
GET /api/projects
~~~

Lista os projetos que podem ser abertos no visualizador. A resposta contém somente `id` e `name`, ordenados por nome (na collation do banco) e identificador. A consulta não lê redes nem feições, então projetos sem redes também aparecem. Uma base sem projetos retorna HTTP 200 com `projects: []`. A consulta tem timeout de 5 segundos.

Exemplo:

~~~json
{
  "projects": [
    {
      "id": "60000000-0000-4000-8000-000000000001",
      "name": "Drenagem — Bairro Centro"
    }
  ]
}
~~~

## Extensão e foco do projeto

~~~http
GET /api/projects/{projectId}/extent
~~~

Retorna a caixa envolvente, em EPSG:4326, de todas as feições do projeto, e um **ponto de foco**: o ponto da rede mais próximo do centro dessa caixa. O visualizador usa o foco quando enquadrar o projeto inteiro exigiria um zoom abaixo do mínimo das redes (14). Projeto sem feições ou inexistente retorna HTTP 200 com `extent` e `focus` nulos. Cada um dos dois comandos SQL tem timeout de 5 segundos.

A extensão é calculada sob demanda com `ST_Extent`, localizando as feições pelo índice de `network_id`. O foco usa a busca de vizinho mais próximo (`<->`) do índice GiST. O tempo com o dataset LARGE é medido na Backend CI (`PROJECT_EXTENT_BENCHMARK`).

~~~json
{
  "projectId": "60000000-0000-4000-8000-000000000001",
  "extent": {
    "minLongitude": -48.90,
    "minLatitude": -26.35,
    "maxLongitude": -48.71,
    "maxLatitude": -26.14
  },
  "focus": { "longitude": -48.80, "latitude": -26.25 }
}
~~~

## Catálogo de redes do projeto

~~~http
GET /api/projects/{projectId}/networks
~~~

Lista as camadas disponíveis no projeto atual sem consultar nem contar `network_features`. A resposta contém somente `id`, `name` e `type`, ordenados por nome e identificador. O frontend usa cada identificador para montar a fonte MVT regional correspondente.

Um projeto existente sem redes e um UUID de projeto sem correspondência retornam HTTP 200 com `networks: []`. O identificador na rota deve ser um UUID válido. A consulta possui timeout de 5 segundos e usa o índice relacional de `networks.project_id`.

Exemplo:

~~~json
{
  "projectId": "60000000-0000-4000-8000-000000000001",
  "networks": [
    {
      "id": "61000000-0000-4000-8000-000000000001",
      "name": "Drenagem principal",
      "type": "stormwater"
    }
  ]
}
~~~

## Tiles vetoriais da rede

~~~http
GET /api/projects/{projectId}/networks/{networkId}/tiles/{z}/{x}/{y}.mvt
~~~

O endpoint entrega uma camada MVT chamada `network_features`, pronta para ser configurada como fonte vetorial do MapLibre. Cada feição contém a geometria recortada ao tile e a propriedade textual `id`. Desde o M5.5 (01/12/2026), também contém `severe: true` quando a feição tem a propriedade `grave` igual a `true`, o que acontece nas anomalias graves da vídeo-inspeção. Nas demais feições, o campo fica ausente, e o tile das redes de tubulação não aumenta. Os outros atributos continuam fora do tile.

Nas redes `inspection-anomalies`, as ocorrências com `localizacao` igual a "Trecho inteiro" não entram no tile (DEC-038, 02/12/2026). Elas aparecem só no resumo do tubo (`.../features/{featureId}/inspection`).

O frontend usa `id` como identificador estável da seleção e como futuro token para consultar uma única feição. O clique e o destaque não criam chamada adicional a este endpoint; a consulta detalhada permanece reservada à Issue #13.

### Regras

| Entrada ou comportamento | Regra |
|---|---|
| `projectId` e `networkId` | UUIDs obrigatórios; a rede precisa pertencer ao projeto |
| `z` | inteiro entre 14 e 22 |
| `x` e `y` | inteiros dentro da grade `0` a `2^z - 1` |
| projeção do tile | Web Mercator, EPSG:3857 |
| extensão MVT | 4.096 unidades |
| buffer | 64 unidades, com recorte da geometria |
| conteúdo | propriedade `id` e geometria linear |
| timeout do banco | 5 segundos |
| cache | `Cache-Control: public, max-age=60` |

Um tile válido com feições retorna HTTP 200 e `Content-Type: application/vnd.mapbox-vector-tile`. Um tile válido sem feições, inclusive quando projeto e rede não correspondem, retorna HTTP 204. Coordenadas inválidas retornam HTTP 400.

O zoom mínimo 14 impede pedidos continentais que agregariam uma rede extensa em um único tile. A futura fonte MapLibre deve declarar o mesmo `minzoom`. Não existe fallback para carregar a rede inteira.

Exemplo para a região do dataset sintético:

~~~http
GET /api/projects/{projectId}/networks/{networkId}/tiles/15/11938/18866.mvt
~~~

## Detalhe da feição selecionada

~~~http
GET /api/projects/{projectId}/networks/{networkId}/features/{featureId}
~~~

Retorna os atributos básicos de uma única feição selecionada. Os três identificadores são UUIDs obrigatórios e devem corresponder ao mesmo contexto. Uma feição inexistente, pertencente a outra rede ou vinculada a outro projeto retorna HTTP 404.

Exemplo resumido:

~~~json
{
  "projectId": "60000000-0000-4000-8000-000000000001",
  "id": "62000000-0000-4000-8000-000000000001",
  "networkId": "61000000-0000-4000-8000-000000000001",
  "networkName": "Drenagem principal",
  "networkType": "stormwater",
  "sourceId": "DREN-001",
  "sourceLayer": "DRENAGEM",
  "sourceType": "Polyline",
  "properties": {
    "material": "PVC",
    "diameter": 300
  },
  "createdAt": "2026-09-08T12:00:00Z",
  "lengthMetres": 48.37
}
~~~

A resposta não repete a geometria. `lengthMetres` é a extensão da linha em metros, medida sobre o elipsoide (`ST_Length` em `geography`) e arredondada em 2 casas; é `null` para pontos. O campo foi acrescentado em 30/11/2026 (DEC-036) e é opcional para quem lê. `properties` é sempre um objeto JSON, podendo estar vazio; `sourceId` e `sourceLayer` podem ser nulos. O timeout do banco é de 5 segundos. Não existe endpoint para percorrer os atributos de uma rede inteira.

## Vídeo-inspeção do tubo selecionado (DEC-038)

~~~http
GET /api/projects/{projectId}/networks/{networkId}/features/{featureId}/inspection
~~~

Resumo da vídeo-inspeção mais recente do tubo, montado a partir das ocorrências das redes `inspection-anomalies` do mesmo projeto cujo `properties.featureId` é o `sourceId` do tubo. Vale só a rede de anomalias importada por último. Tubo inexistente, de outra rede ou de outro projeto retorna HTTP 404; tubo sem inspeção retorna `{"inspection": null}`.

~~~json
{
  "inspection": {
    "anomalyNetworkId": "71000000-0000-4000-8000-000000000001",
    "anomalyNetworkName": "RL-EXEMPLO-001 (anomalias)",
    "importedAt": "2026-12-02T10:00:00Z",
    "report": "RL-EXEMPLO-001",
    "section": "Trecho 01",
    "location": "Rua Exemplo",
    "investigatedMetres": 40,
    "diameterMm": 600,
    "occurrences": 4,
    "severeOccurrences": 1,
    "summary": "Acumulo de sedimentos em todo trecho filmado.",
    "mostFrequentAnomaly": "Fissura",
    "mostFrequentAnomalyCount": 1
  }
}
~~~

- `occurrences` conta ocorrências, não anomalias; `severeOccurrences`, as marcadas como graves.
- `summary` junta as descrições das ocorrências em "Trecho inteiro"; é `null` quando não há, e então vale `mostFrequentAnomaly` (empate: a que aparece primeiro).
- `investigatedMetres` só vem de pacotes exportados a partir de 02/12/2026 (`metragemInspecionadaM`).
- Lê no máximo 5.000 ocorrências por tubo; o timeout do banco é de 5 segundos.

## Fotos das anomalias (DEC-040)

~~~http
PUT /api/projects/{projectId}/inspection-images/{fileName}
GET /api/projects/{projectId}/inspection-images/{fileName}
~~~

`fileName` é o nome da foto no pacote `.geomap.zip`, sem a pasta `imagens/`: 32 letras e números minúsculos (o `captureId` sem hífens) mais `.png`, `.jpg` ou `.jpeg`. O `PUT` recebe a imagem crua no corpo (até 20 MiB), confere a assinatura PNG/JPG e grava na pasta do projeto, substituindo a anterior: HTTP 204. Erros: 400 (`GMI_NAME_INVALID`, `GMI_CONTENT_INVALID`), 404 (projeto inexistente), 413 (`GMI_TOO_LARGE`) e 503 (`GMI_STORAGE_NOT_CONFIGURED`), com `{"code", "message"}`. O `GET` devolve a foto com `image/png` ou `image/jpeg` e `Cache-Control: private, max-age=86400`, ou 404.

## Consulta espacial por região

~~~http
GET /api/projects/{projectId}/networks/{networkId}/features
    ?minLongitude={valor}
    &minLatitude={valor}
    &maxLongitude={valor}
    &maxLatitude={valor}
    [&limit={valor}]
~~~

A consulta retorna somente feições da rede informada, pertencente ao projeto informado, que intersectam a bounding box obrigatória.

### Regras de entrada

| Entrada | Regra |
|---|---|
| `projectId` | UUID obrigatório na rota |
| `networkId` | UUID obrigatório na rota |
| `minLongitude`, `maxLongitude` | números finitos entre -180 e 180 |
| `minLatitude`, `maxLatitude` | números finitos entre -90 e 90 |
| ordem | mínimos estritamente menores que máximos |
| extensão | no máximo 1 grau de longitude por 1 grau de latitude |
| `limit` | opcional; padrão 500; mínimo 1; máximo 2.000 |

As coordenadas da API usam o CRS canônico **EPSG:4326**. O limite de um grau é uma proteção de escopo da consulta, não uma medida métrica: graus não devem ser interpretados como metros.

A consulta ao banco possui timeout de 5 segundos. Entradas inválidas retornam HTTP 400 com os campos problemáticos. UUIDs válidos sem correspondência entre projeto e rede retornam uma lista vazia, sem executar uma consulta de carga integral alternativa.

### Exemplo

~~~http
GET /api/projects/60000000-0000-4000-8000-000000000001/networks/61000000-0000-4000-8000-000000000001/features?minLongitude=-48.90&minLatitude=-26.35&maxLongitude=-48.85&maxLatitude=-26.30&limit=500
~~~

Resposta resumida:

~~~json
{
  "projectId": "60000000-0000-4000-8000-000000000001",
  "networkId": "61000000-0000-4000-8000-000000000001",
  "boundingBox": {
    "minLongitude": -48.90,
    "minLatitude": -26.35,
    "maxLongitude": -48.85,
    "maxLatitude": -26.30
  },
  "limit": 500,
  "returned": 2,
  "hasMore": false,
  "features": [
    {
      "id": "62000000-0000-4000-8000-000000000001",
      "networkId": "61000000-0000-4000-8000-000000000001",
      "geometry": {
        "type": "LineString",
        "coordinates": [[-48.85, -26.30], [-48.84, -26.29]]
      }
    }
  ]
}
~~~

`hasMore: true` indica que ao menos uma feição adicional intersecta a região. O consumidor deve reduzir a bounding box ou aguardar o fluxo MVT da Issue #7; não existe paginação que permita baixar silenciosamente uma rede inteira.

As propriedades JSONB detalhadas não são repetidas nesta resposta. A consulta de atributos pertence à Issue #13.
