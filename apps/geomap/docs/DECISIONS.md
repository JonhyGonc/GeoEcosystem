# Registro de decisões

As decisões aprovadas são vinculantes até serem substituídas por nova decisão documentada.

## DEC-001 — PostgreSQL + PostGIS

Status: aprovada.

PostgreSQL com PostGIS será o armazenamento espacial. Motivo: consultas geográficas, índices espaciais, transformações de CRS e geração eficiente de dados para mapa.

## DEC-002 — MapLibre GL JS

Status: aprovada.

MapLibre será o visualizador web. Evita dependência obrigatória de um provedor comercial e suporta tiles vetoriais.

## DEC-003 — ASP.NET Core / .NET 10 (LTS)

Status: aprovada; revisada em 9 de novembro de 2026 (Issue #38).

O backend e as ferramentas usam ASP.NET Core em C#, mantendo alinhamento com a experiência e os projetos existentes da equipe. A versão original era o .NET 8. Ela foi substituída pelo .NET 10 LTS porque o .NET 8 deixa de receber correções de segurança em 10 de novembro de 2026, e o .NET 10 tem suporte até novembro de 2028.

A migração altera somente o target framework, as imagens Docker, a CI e os pacotes de teste ligados à versão do ASP.NET Core. O Npgsql continua na série 8.0.x. Uma atualização major dele exige Issue própria.

## DEC-004 — React + TypeScript

Status: aprovada.

O frontend inicial usará React e TypeScript.

## DEC-005 — Geometria criada no Civil 3D

Status: aprovada.

O GeoMap web é visualizador e não editor CAD. Desenho, movimento e edição de vértices permanecem no Civil 3D.

## DEC-006 — Entrega espacialmente segmentada

Status: aprovada.

Redes grandes serão entregues por região e zoom, preferencialmente em MVT. Não haverá carga integral por padrão.

## DEC-007 — Mapa base desacoplado

Status: aprovada.

A fonte de mapa base será configurável. Google Maps, MapTiler pago ou qualquer fornecedor específico não será requisito arquitetural.

## DEC-008 — Modelo GeoMap normalizado

Status: aprovada.

Banco, backend e frontend não dependem de tipos internos do Civil 3D. Um exportador converte diferentes objetos para o contrato GeoMap.

## DEC-009 — Monólito modular para o MVP

Status: aprovada.

O MVP usará frontend, backend, banco e ferramentas claramente separados, sem microserviços ou infraestrutura distribuída.

## DEC-010 — Provar o fluxo web antes do exportador

Status: aprovada.

Primeiro será validado PostGIS → API → MVT → MapLibre com dados artificiais grandes. O exportador Civil 3D será implementado depois.

## DEC-011 — EPSG:4326 como CRS canônico de armazenamento

Status: aprovada.

As geometrias normalizadas serão armazenadas em EPSG:4326. Toda importação deverá declarar o CRS de origem e transformá-lo para o CRS canônico. Para tiles web, o envelope será transformado de EPSG:3857 para EPSG:4326 antes do filtro espacial, permitindo que o índice GiST da coluna armazenada seja utilizado; a geometria resultante poderá então ser transformada para EPSG:3857.

Cálculos de distância ou comprimento não devem tratar graus como metros. Quando necessários, deverão usar CRS projetado adequado ou estratégia geodésica documentada.

## DEC-012 — Migrations SQL versionadas no protótipo

Status: aprovada.

O modelo físico será evoluído por scripts SQL up/down numerados em database/migrations e executados com psql usando ON_ERROR_STOP. Esta escolha mantém o protótipo simples, torna PostGIS e índices explícitos e evita acoplar a evolução inicial do banco a um ORM. Uma ferramenta de migration poderá substituir esse processo futuramente mediante decisão registrada.

## DEC-013 — Consultas espaciais obrigatoriamente regionais e limitadas

Status: aprovada.

A consulta de feições exige projeto, rede e bounding box em EPSG:4326. O envelope deve possuir no máximo 1 grau de longitude por 1 grau de latitude. A resposta retorna 500 feições por padrão e no máximo 2.000, usando `hasMore` para indicar que a região deve ser reduzida. O comando no banco possui timeout de 5 segundos.

O endpoint retorna apenas identificadores e geometria necessários para validar a consulta regional. Não fornece paginação para percorrer uma rede inteira nem inclui o JSONB detalhado. MVT e consulta de atributos permanecem nas Issues #7 e #13.

## DEC-014 — Tiles vetoriais MVT recortados e com conteúdo mínimo

Status: aprovada.

As redes serão entregues por `GET /api/projects/{projectId}/networks/{networkId}/tiles/{z}/{x}/{y}.mvt`, em uma camada `network_features`. O PostGIS converte o envelope XYZ para Web Mercator, filtra candidatos no CRS canônico EPSG:4326 com o índice GiST e produz o tile com `ST_AsMVTGeom` e `ST_AsMVT`.

O protótipo aceita zoom de 14 a 22, extensão MVT 4.096, buffer 64, recorte habilitado e timeout de banco de 5 segundos. Cada feição carrega apenas `id`; os atributos detalhados permanecem em consulta separada. Tiles vazios retornam HTTP 204 e respostas válidas recebem `Cache-Control: public, max-age=60`. Não haverá Redis ou CDN nesta etapa.

O zoom mínimo evita agregar uma rede extensa em um tile de área excessiva. Esse limite poderá ser revisto quando existirem níveis de detalhe ou camadas generalizadas medidos, sem criar fallback de carga integral.

## DEC-015 — Guardas quantitativas iniciais para MVT

Status: aprovada.

Com base no baseline da Issue #7, o cenário LARGE no tile de referência em zoom 15 deve manter payload de até 512 KiB e p95 HTTP de até 100 ms em 30 chamadas aquecidas, executadas em ambiente equivalente à CI. A verificação automatizada falha ao ultrapassar esses valores.

As guardas detectam regressões grosseiras e não constituem SLA de produção. O baseline observado foi 171.200 bytes e p95 de 32,423 ms, deixando margem para variação de runner e evolução moderada. Metas de experiência do mapa completo serão revistas após o frontend e uma rede CAD real.

## DEC-016 — OpenStreetMap Standard como mapa base inicial

Status: aprovada.

O Protótipo 0.1 usará inicialmente os tiles raster XYZ do OpenStreetMap Standard em `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, sem chave ou assinatura. A atribuição visível `© OpenStreetMap contributors`, vinculada à página de copyright, é obrigatória.

A escolha vale apenas para desenvolvimento e demonstração interna de baixo tráfego. O serviço público é oferecido sem SLA, exige respeito ao cache e não permite download em massa, varredura, prefetch ou uso offline. Uma implantação pública ou de alto tráfego deverá usar provedor compatível ou fonte própria após nova avaliação dos termos.

URL, nome, tamanho de tile, limites de zoom e atribuição ficam centralizados em configuração validada. Fontes personalizadas exigem atribuição explícita. IDs `basemap-*` são reservados ao fundo e `geomap-*` às redes, permitindo trocar apenas a fonte base sem remover camadas GeoMap.

Somente raster XYZ está implementado. WMS, WMTS e COG permanecem extensões previstas, condicionadas a necessidade, licença e medições futuras. A ortofoto própria de cada projeto entrou pela DEC-035.

Referências: [Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/), [Copyright e licença do OpenStreetMap](https://www.openstreetmap.org/copyright) e [fonte raster no MapLibre](https://maplibre.org/maplibre-gl-js/docs/examples/add-a-raster-tile-source/).

## DEC-017 — Uma rede MVT configurada como primeira integração MapLibre

Status: aprovada.

A primeira integração completa PostGIS → API → MVT → MapLibre exibirá uma rede identificada por `VITE_GEOMAP_PROJECT_ID` e `VITE_GEOMAP_NETWORK_ID`. A fonte vetorial `geomap-network` usa diretamente o endpoint regional de tiles, a source-layer `network_features` e zoom de 14 a 22; a camada de linhas `geomap-network-lines` referencia essa fonte.

O MapLibre decide os tiles necessários a cada viewport, pan e zoom. Não há carregamento integral, prefetch ou fallback pelo endpoint de feições. Estados de carregamento, região vazia e falha são derivados dos eventos da fonte, e uma falha da rede não remove nem bloqueia o mapa base.

Esta etapa limita deliberadamente a interface a uma rede configurada. Seleção de projetos, múltiplas redes e controles completos de camadas pertencem às Issues posteriores.

## DEC-018 — Catálogo por projeto e visibilidade local das camadas

Status: aprovada.

As redes disponíveis serão obtidas por `GET /api/projects/{projectId}/networks`. O endpoint retorna somente `id`, `name` e `type`, filtra no banco pelo projeto e não conta nem lê `network_features`. Um projeto sem redes retorna uma lista vazia.

Cada rede recebe fonte e camada MapLibre próprias, com IDs derivados de seu UUID e cor simples determinística. Ligar ou desligar uma rede altera apenas a propriedade `visibility`; fontes não são recriadas durante zoom, pan ou alternância normal. O estado permanece apenas na sessão atual e não constitui preferência persistida.

`VITE_GEOMAP_PROJECT_ID` define o projeto atual. `VITE_GEOMAP_NETWORK_ID` passa a ser opcional e, quando pertence ao catálogo, indica a única camada inicialmente visível; sem ela, todas começam visíveis. A troca futura do projeto reutiliza o mesmo fluxo, removendo as camadas anteriores antes de instalar as novas.

## DEC-019 — Seleção local pela ordem visual do MapLibre

Status: aprovada.

O clique consulta somente as camadas de rede visíveis no ponto indicado e aceita apenas feições cujo `id` MVT seja um UUID válido. Quando houver sobreposição, a primeira feição retornada por `queryRenderedFeatures` é escolhida, acompanhando a ordem visual do MapLibre. Um clique sem feição válida limpa a seleção.

O destaque usa uma camada de linha adicional por rede sobre a mesma fonte MVT e filtra pelo `id` selecionado. A seleção fica no estado local da sessão, sobrevive a zoom e pan e é limpa quando sua rede é ocultada, o projeto muda ou o estilo é reinstalado. Nenhuma geometria é editada e nenhum atributo detalhado é carregado nesta etapa.

## DEC-020 — Atributos sob demanda e isolados pelo contexto completo

Status: aprovada.

Os atributos básicos de uma feição serão obtidos por `GET /api/projects/{projectId}/networks/{networkId}/features/{featureId}`. A consulta exige correspondência simultânea entre projeto, rede e feição; ausência ou combinação cruzada retorna HTTP 404 para não revelar a existência de dados fora do contexto solicitado.

A resposta inclui identificadores, nome e tipo da rede, metadados de origem, data de registro e o objeto JSONB `properties`. A geometria não é repetida e os tiles continuam contendo apenas `id`. O frontend consulta somente após a seleção, cancela requisições obsoletas e oferece visualização sem edição.

## DEC-021 — Contrato v0.1 em JSON estrito, 2D e limitado

Status: aprovada.

A importação inicial usa um documento JSON UTF-8 com extensão `.geomap.json`, media type `application/vnd.geomap.v0.1+json` e `contractVersion` exata `0.1`. O contrato aceita somente `LineString` e `MultiLineString`, exige CRS no formato EPSG e unidade declarada, e usa tipos neutros sem classes Autodesk.

Cada posição contém exatamente `[x, y]`. Coordenadas Z são rejeitadas, sem descarte implícito. O produtor só pode projetar para 2D antes da exportação quando essa perda for uma decisão explícita fora do contrato.

A versão inicial limita o documento a 50 MiB e 10.000 feições, além de limites por geometria e `properties`. Campos estruturais desconhecidos são rejeitados; apenas o conteúdo de `properties` é extensível. Versões futuras exigem validador próprio e não sofrem downgrade silencioso. A Issue #16 poderá adicionar transporte por streaming preservando o modelo lógico.

## DEC-022 — Reimportação como substituição atômica do snapshot da rede

Status: aprovada.

O arquivo `.geomap.json` v0.1 representa o estado completo de uma rede. O importador valida o documento integralmente antes de abrir a persistência e, em uma única transação, cria ou atualiza o projeto e a rede, substitui as feições anteriores e insere o novo snapshot. Um advisory lock transacional derivado do ID da rede impede duas substituições concorrentes da mesma rede.

Projeto e rede recebem UUIDs determinísticos derivados de `sourceSystem` e dos respectivos `externalId` *(substituído pela DEC-032: o projeto passa a depender só do `externalId`)*. Feições com `sourceId` usam rede + `sourceType` + `sourceId`; feições anônimas usam sua posição no documento. Assim, a reimportação idêntica mantém IDs e quantidade, enquanto qualquer falha provoca rollback e preserva o snapshot anterior. A transformação espacial usa o EPSG declarado e as definições instaladas no PostGIS, armazenando sempre EPSG:4326.

## DEC-023 — NDJSON com staging temporário para importação escalável

Status: aprovada.

Grandes volumes usam o transporte UTF-8 `.geomap.ndjson`, media type `application/vnd.geomap.v0.1+ndjson`. A primeira linha contém os metadados do documento sem `features`; cada linha seguinte contém uma única feição do mesmo modelo lógico v0.1. Isso permite validação e leitura sequenciais sem materializar milhões de objetos no processo.

O tamanho padrão do lote é 10.000 feições, configurável entre 100 e 50.000. Cada lote recebe commit em uma tabela temporária exclusiva da sessão; nenhum desses commits altera a rede publicada. Após validar e carregar todas as linhas, uma transação final atualiza os contêineres e substitui o snapshot. Falha, duplicata ou cancelamento antes do commit final preserva integralmente a rede anterior. Um lock de sessão por rede impede concorrência entre importações durante todos os lotes.

## DEC-024 — Primeiro dataset real privado e ponte DXF descartável

Status: aprovada.

O primeiro dataset real é uma rede pluvial proveniente de um desenho Civil 3D
autorizado pelo fornecedor em 9 de setembro de 2026 para desenvolvimento e
validação privados. A origem declara SIRGAS 2000 / UTM zona 22S
(`EPSG:31982`) e metros. Arquivos DWG/DXF, o contrato gerado e coordenadas
precisas não serão versionados; somente resultados agregados e fixtures
sintéticas podem entrar no repositório.

Até o exportador da Issue #18, uma ponte provisória sem Autodesk converte DXF
ASCII para o contrato GeoMap v0.1. Ela considera somente o Model Space, aceita
`LINE` e `LWPOLYLINE`, preserva handles e elevações como atributos e exige
consentimento explícito para projetar geometria em 2D. Bulges, extrusões e
geometrias lineares não suportadas são rejeitados. A ponte é descartável e não
se torna uma segunda arquitetura de importação: sua saída passa integralmente
pelo validador e importador existentes.

## DEC-025 — Exportador de Polyline hospedado no GeoAutoEngine

Status: aprovada.

O exportador inicial do Civil 3D será um comando do aplicativo existente GeoAutoEngine, em vez de um segundo plugin Autodesk. Essa escolha preserva uma única instalação compatível com Civil 3D 2024, 2025 e 2026 e mantém o código dependente da Autodesk fora do GeoMap.

O comando `GEOAUTO3GEOMAPEXPORT` seleciona apenas `LWPOLYLINE`, lê o desenho sem modificá-lo e produz o contrato GeoMap v0.1. A primeira versão aceita Polylines abertas ou fechadas com segmentos retos; `Polyline2d`, `Polyline3d`, Feature Line, Pipe Network, Pressure Network e bulges permanecem fora do escopo. Tipos não suportados interrompem a exportação com diagnóstico, sem aproximação silenciosa.

Handle, layer, fechamento, quantidade de vértices e elevação são preservados. CRS e unidade são explícitos. Quando existe elevação, a geometria é projetada para X/Y pelo produtor e essa perda fica declarada em `projectedTo2D`, com `cadElevation` preservado em propriedades.

O GeoAutoEngine mantém implementação, build e instruções de instalação. O GeoMap mantém uma fixture sintética produzida pelo mesmo serializador e a executa pelo validador, importador, PostGIS, catálogo, detalhe de atributos e MVT. A integração entre repositórios continua sendo o contrato v0.1, sem referência binária ou classe Autodesk.

## DEC-026 — Seleção de projeto pela interface

Status: aprovada (Issue #40).

O frontend lista os projetos por `GET /api/projects`, que retorna somente `id` e `name` sem ler redes ou feições, e oferece um seletor no cabeçalho. `VITE_GEOMAP_PROJECT_ID` deixa de ser obrigatório e passa a indicar apenas o projeto aberto na inicialização. Quando a variável não é informada ou aponta para um projeto inexistente, a interface abre o primeiro projeto da lista. `VITE_GEOMAP_NETWORK_ID` só vale para esse projeto inicial e é descartado na primeira troca feita pelo usuário.

A troca de projeto reutiliza o fluxo da DEC-018: as requisições pendentes são canceladas, as camadas e a seleção anteriores são removidas e o catálogo do novo projeto é instalado. A escolha vale somente para a sessão atual. Criar ou editar projetos pela interface, paginação, permissões e enquadramento automático do mapa ficam fora do protótipo, porque os projetos continuam nascendo da importação.

## DEC-027 — Localizar o projeto no mapa

Status: aprovada (Issue #47).

Um botão "Localizar projeto" fica ao lado do seletor de projeto, como pedido pelo responsável. Ao abrir ou trocar de projeto, o mapa também é enquadrado automaticamente. O teste com um projeto real em outro estado mostrou que, com o centro fixo, a rede ficava a mais de 1.000 km da área exibida.

A API calcula sob demanda a extensão (`ST_Extent`) e um ponto de foco (o ponto da rede mais próximo do centro da extensão, pelo KNN do GiST). Quando o projeto inteiro cabe na tela com zoom de pelo menos 14, o mapa enquadra a extensão. Quando não cabe, o mapa vai até o ponto de foco no zoom 15. Enquadrar tudo abaixo do zoom 14 mostraria um mapa sem nenhuma rede, porque os tiles só existem a partir desse nível. Guardar a extensão durante a importação ficará reservado para o caso de a medição do LARGE indicar necessidade, porque exigiria mudar o esquema.

## DEC-028 — Cor da layer do CAD e contrato v0.2

Status: aprovada (Issue #52).

O responsável definiu que cada camada deve aparecer "com a coloração correta", isto é, com a cor da layer no CAD, que a equipe já reconhece. O contrato ganha a versão 0.2 com `network.color` opcional (`#RRGGBB`), e a migration 002 adiciona `networks.color`, opcional e validada por CHECK. A 0.1 continua aceita, para não quebrar o exportador do GeoAutoEngine nem arquivos já gerados. Sem cor, o frontend mantém a paleta automática. Só a cor da layer (ByLayer) é considerada; cores por entidade, espessura e tipo de linha ficam fora do escopo.

## DEC-029 — Blocos do CAD como pontos e contrato v0.3

Status: aprovada (Issue #49).

O responsável pediu que os blocos (tê, cap, registro, cruzeta, poço de visita, poste) apareçam em camadas separadas das linhas e que a descrição seja o próprio nome do bloco, porque "o nome dos blocos já fala o que são". O contrato ganha a versão 0.3, que aceita `Point` e `MultiPoint` além das linhas; a 0.1 e a 0.2 continuam válidas e continuam rejeitando pontos. A migration 003 amplia a restrição geométrica de `network_features` sem alterar dados nem a tabela, e o rollback falha se houver pontos.

Cada layer de blocos é importada como uma rede própria, com a cor da layer, convertida pela ponte DXF com `--blocks`. O nome do bloco fica em `properties.bloco` e os atributos (`ATTRIB`) viram propriedades. No mapa, cada rede ganha uma camada de círculos filtrada por tipo geométrico, porque uma camada de círculos desenharia também os vértices das linhas; o tile MVT, a seleção e a visibilidade continuam os mesmos. Na validação com o projeto grande, os blocos de tê, cruzeta, registro, descarga e ventosa tinham o desenho nas coordenadas reais e o ponto base em 0,0, então o ponto de inserção ficava longe da obra. Nesses casos, a ponte posiciona o ponto no centro do símbolo como o AutoCAD o desenha (inserção + escala × rotação × centro do desenho). Isso só vale quando o desenho está a mais de 50 vezes o próprio tamanho do ponto base. Os demais blocos mantêm o ponto de inserção. Conferência: 487 de 487 tês ficaram a no máximo 5 m de um vértice da tubulação (mediana de 0,09 m).

Símbolos específicos por tipo de bloco, rótulos com o nome no mapa e blocos dinâmicos (que o DXF grava com nome anônimo `*U…`) ficam fora do escopo desta Issue. Para que eles não entrem com um nome sem significado, a ponte DXF descarta as inserções `*U…` e as conta no resumo como `INSERT anonymous block` (Issue #60). Por decisão do responsável, os pontos de levantamento topográfico ficam sempre de fora do GeoMap. A ponte DXF recusa as layers `_TG*` e, nas layers de rede, descarta o bloco `SIMB_PONTO`, que é o símbolo do ponto levantado. Assim, as conexões que estão misturadas com esses pontos nas layers RD_* podem ser importadas sem trazer o levantamento.

## DEC-030 — Registro das migrations aplicadas no banco

Status: aprovada (Issue #62; melhoria interna autorizada pelo roadmap do GeoEcosystem de 11/11/2026).

Complementa a DEC-012 sem substituí-la: as migrations continuam sendo SQL up/down aplicados com psql. A migration 004 cria a tabela `schema_migrations`, confere que os objetos das 001 a 003 existem e as registra; a partir da 005, cada migration insere a sua linha no up e a remove no down, na mesma transação. Assim, um banco desatualizado é identificado por uma consulta, e não por um erro da API ou do importador. A verificação automática da versão do banco pela API ou pelo importador fica para uma decisão futura.

## DEC-031 — Origem de cada importação

Status: aprovada (Issue #64; melhoria interna autorizada pelo roadmap do GeoEcosystem de 11/11/2026).

Cada importação concluída grava uma linha em `network_imports`, na mesma transação que troca o snapshot da rede: versão do contrato, sistema de origem, SRID, unidade, `exportedAt`, feições importadas e substituídas e o SHA-256 dos bytes do arquivo. A tabela só recebe inserções; uma reimportação acrescenta uma linha, e uma importação que falha não deixa nenhuma. O contrato não muda: os campos já eram obrigatórios e validados, mas não chegavam ao banco. O nome e o caminho do arquivo ficam de fora, porque podem conter nomes de cliente; o hash basta para confirmar se um arquivo é o que foi importado. No NDJSON, o hash custa uma leitura sequencial a mais do arquivo, sem mudar o pico de memória. Preservar o `created_at` das feições entre reimportações e expor a origem na API ficam para decisões futuras.

## DEC-032 — Identidade do projeto independente do sistema de origem

Status: aprovada (M4.2 do roadmap do GeoEcosystem; [DEC-ECO-0003](https://github.com/JonhyGonc/GeoEcosystem/blob/main/decisoes/DEC-ECO-0003-caminho-dwg-geomap-e-identidade.md)).

Revisa a DEC-022 em um ponto: o UUID do projeto passa a ser derivado só de `project.externalId`. O `sourceSystem` deixa de entrar na identidade. Antes, a mesma obra exportada pela ponte DXF (`"Civil 3D DXF"`) e pelo GeoAutoEngine (`"Civil 3D"`) virava dois projetos (GM-05). O `sourceSystem` continua obrigatório no contrato e gravado em `network_imports` (DEC-031), como registro de qual programa gerou cada importação. A rede continua derivada do projeto + `network.externalId`, e a feição da rede + `sourceType` + `sourceId`.

Consequências: os UUIDs de projeto mudam uma vez (novo prefixo de nome, `project-v2`). Uma reimportação num banco antigo cria o projeto de novo, e o antigo fica órfão. Isso é aceitável porque o GeoMap ainda não tem produção (Q-B do roadmap): os bancos de desenvolvimento podem ser recriados. Dois produtores que usem o mesmo `project.externalId` passam a escrever no mesmo projeto, e esse é o objetivo. O produtor oficial (GeoAutoEngine) passa a usar `sourceSystem` = `"GeoAutoEngine"` no M4.3a.

## DEC-033 — Importação pelo site

Status: aprovada pelo usuário em 16/11/2026 (M4.5 do roadmap do GeoEcosystem: "Criar o botão no site"; "Aprovo, mas sempre ligado").

O site ganha o botão **Importar**, que envia um ou mais `.geomap.json` para `POST /api/imports`. A rota usa o mesmo caminho do importador do terminal (`GeoMapDocumentImporter`): limite de 50 MiB, validação estrita do contrato, hash do arquivo (DEC-031), transformação de CRS e troca atômica do snapshot da rede. Por isso, os códigos de erro e a regra de reimportação sem duplicar são os mesmos. O NDJSON, usado para redes muito grandes, continua só pelo terminal, porque o envio pelo navegador teria de guardar o arquivo inteiro na memória da API.

Isso não contraria a regra de que "a geometria nasce no CAD; o navegador apenas visualiza e consulta": o navegador só entrega um arquivo que já foi gerado pelo CAD. Ele não cria nem edita feições.

**Risco aceito pelo usuário:** a API não tem login, e a rota fica sempre ligada. No uso local, isso não é problema. Antes de qualquer hospedagem fora da máquina do usuário (PEND-007), a rota precisa de autenticação ou precisa ser desligada; qualquer pessoa com acesso à API poderia substituir redes.

## DEC-034 — Ponte DXF aposentada

Status: aprovada pelo usuário em 16/11/2026 (M4 do roadmap do GeoEcosystem; D-03 (b) da [DEC-ECO-0003](https://github.com/JonhyGonc/GeoEcosystem/blob/main/decisoes/DEC-ECO-0003-caminho-dwg-geomap-e-identidade.md)).

Encerra a ponte DXF provisória da DEC-024 (`tools/dxf-converter`), seus testes em Python, o DXF sintético da CI e a verificação `verify-dxf-import.sql`. O exportador do GeoAutoEngine passou a cobrir tudo o que ela fazia: cor da layer (0.2), blocos como pontos com a mesma regra de posição e exclusões (0.3), `LINE` e curvas (tesseladas, coisa que a ponte não fazia), uma rede por layer, atributos dos blocos, e diâmetro e material do nome da layer. Cada passo foi testado pelo usuário no Civil 3D e no mapa. O usuário dispensou a comparação final ponte × exportador no mesmo desenho.

O script privado que juntava as camadas `RD_` numa só rede na validação de 10/11/2026 (GM-09) foi descartado, também por decisão do usuário: o caminho reproduzível passa a ser o exportador do GeoAutoEngine com o botão **Importar** do site (DEC-033). Os exemplos `valid-network-color` (0.2) e `valid-block-points` (0.3), com `sourceSystem` `"Civil 3D DXF"`, continuam como exemplos do contrato. O registro da validação com dados reais (`REAL_DATA_VALIDATION.md`) fica como histórico.

## DEC-035 — Ortofoto do projeto em MBTiles

Status: aprovada pelo usuário em 16/11/2026 (prioridade antes do M5: "meu chefe quer ver com a orto"; o usuário aceita converter à mão, desde que seja gratuito e fácil de associar ao projeto).

As ortofotos vêm do levantamento de drone da empresa, em ECW ou JPEG2000, com 1 a 10 GB por projeto. O ECW é proprietário: ler ECW no servidor exige licença. Por isso, cada ortofoto é convertida **uma vez**, no PC do usuário, com o GDAL que vem no QGIS (gratuito), para **MBTiles**: tiles raster XYZ prontos num único arquivo SQLite. O GeoMap nunca lê ECW nem JP2.

- **Associação ao projeto:** o arquivo fica numa pasta fora do Git (`GEOMAP_ORTHOPHOTO_DIR`, padrão `private-data/ortofotos`), montada só para leitura na API, com o nome do projeto como aparece no site: `<nome do projeto>.mbtiles`. Caracteres que o Windows não aceita viram `-`. O nome `<id do projeto>.mbtiles` também é aceito. O site mostra o nome exato esperado quando não encontra o arquivo.
- **API:** `GET /api/projects/{id}/orthophoto` diz se há ortofoto, o zoom mínimo e máximo e os limites. `GET /api/projects/{id}/orthophoto/tiles/{z}/{x}/{y}` lê o tile direto do SQLite (`Microsoft.Data.Sqlite`, modo só leitura; linha TMS invertida para XYZ) e responde 204 onde não há imagem. A busca do arquivo fica em memória por 30 segundos. A resposta traz `version` (data da última gravação do arquivo), que o site põe na URL dos tiles: trocar a ortofoto não exige limpar o cache do navegador.
- **Site:** camada raster acima do mapa base e abaixo das redes, com liga/desliga e opacidade. Depois do zoom máximo do arquivo, o MapLibre amplia os últimos tiles.
- **Conversão (17/11/2026):** a ferramenta "Gerar tiles XYZ" do QGIS grava o que está desenhado na tela, e no primeiro teste real deixou borda branca em volta da foto. O script `tools/ortofoto/converter-ortofoto.bat` usa o GDAL direto (`gdal_translate` para MBTiles com PNG e `gdaladdo`), tratando a banda 4 como transparência.
- **Alternativa recusada por ora:** COG com um serviço de tiles dinâmico (TiTiler). Ele acrescentaria um serviço Python ao Docker e custaria processamento a cada visualização.

**Pendência:** para o cliente (proprietário) ver a ortofoto, o GeoMap precisa ser hospedado (PEND-007) e ganhar login antes, pela DEC-033. Um MBTiles de vários GB também precisa de um lugar no servidor. Hoje tudo roda só no PC do usuário.

## DEC-036 — Modo apresentação

Status: pedido pelo usuário em 30/11/2026, para mostrar o protótipo ao cliente no mesmo dia, pela tela compartilhada do PC dele ("meu chefe pediu pra mostrarmos o protótipo para o cliente"). O desenvolvimento do roadmap ficou pausado para isso.

- **Como liga:** abra o site com `?apresentacao` no fim do endereço ou use `VITE_GEOMAP_PRESENTATION=true` no `.env.local`. Sem isso, o site fica igual a antes.
- **Cabeçalho:** mostra o nome da empresa (`VITE_GEOMAP_COMPANY_NAME`, padrão "Geofran Engenharia") ou um logo (`VITE_GEOMAP_COMPANY_LOGO_URL`), o nome do cliente (`VITE_GEOMAP_CLIENT_NAME`) e um subtítulo. Continuam a escolha do projeto e a ortofoto. O botão de importar some, e a barra de status só aparece quando há algo a avisar.
- **Painel do clique:** mostra o tipo da rede em português e só os dados que o cliente entende, em ordem fixa e com unidade: tipo da peça, diâmetro, material, profundidades média, inicial e final, e pontos medidos em campo. Também mostra os atributos próprios dos blocos. Os campos do CAD (handle, tipo de entidade, escala, rotação, nome do bloco, origem da profundidade) e os IDs ficam escondidos.
- **Extensão e rede sem tipo (30/11/2026, pedido do usuário depois de ver o painel):** a API de detalhe passou a devolver `lengthMetres`, a extensão da linha em metros calculada pelo PostGIS. É um campo novo, e quem não o conhece pode ignorá-lo. Na apresentação, uma rede "Não identificada" ganha o tipo e o nome pela camada do CAD: por exemplo, "GF-Rede Esgoto" vira "Rede de esgoto" e "Rede Esgoto". O painel também mostra "Tubulação" ou "Peça" e a data do cadastro. É só exibição: o dado gravado não muda.
- **Lista antiga de medições (30/11/2026, pedido do usuário):** importações feitas com versões de teste do M7 têm `medicoesProfundidade`, uma lista com cada ponto medido. O site resume essa lista nos dois modos, sem mostrar o JSON: média de todos os pontos (2 casas), profundidade inicial e final pela distância desde o início da linha, e quantidade de pontos. A regra é a mesma da DEC-ECO-0005. Campos de resumo que já vieram na exportação nunca são trocados. O banco não muda.
- **Dados do cliente:** o nome do cliente e o logo ficam só no `.env.local` e em `public/marca/`, fora do Git (o `.gitignore` já exclui `.env.*`). Nenhum valor real fica no repositório.
- **Fora daqui:** hospedagem e login para o cliente acessar sozinho (PEND-007, DEC-033) continuam pendentes.

## DEC-037 — Anomalias da vídeo-inspeção no mapa: visual e painel

Status: M5.5, parte 1 (01/12/2026). O usuário testou a rede de anomalias do M5.4 e achou o visual confuso, o painel do clique ruim e difícil separar anomalia de rede. É o item 5 da DEC-ECO-0004, já aprovado.

- **Como o site reconhece a rede:** uma rede com `type` `inspection-anomalies`, gerada pelo `GEOAUTO3VIMAPEXPORT` do GeoAutoEngine, é de anomalias.
- **No mapa:**
  - círculos maiores com borda branca, e trechos destacados como uma faixa larga semitransparente, para o tubo continuar visível por baixo;
  - vermelho (`#d62828`) quando grave e laranja (`#f08c00`) nas demais, pelo campo `severe` do tile;
  - as anomalias são desenhadas depois das redes, sempre por cima.
- **Lista de camadas:** grupo próprio, "Anomalias da inspeção", com a legenda "vermelho: grave · laranja: demais".
- **Painel do clique**, o mesmo nos dois modos:
  - "Anomalia da inspeção" e a marca **Grave**;
  - as anomalias como título e a descrição;
  - local, trecho, posição por extenso (ex.: "De 4 m a 6 m do início da filmagem", "Todo o trecho filmado (0 a 38 m)"), diâmetro, instante do vídeo, gravação interrompida e relatório;
  - os códigos internos ficam escondidos.
- **Fica para a parte 2 do M5.5:** importar o `.geomap.zip`, guardar as fotos e mostrar a foto no painel.

## DEC-038 — Resumo da vídeo-inspeção ao clicar no tubo

Status: pedido do usuário em 02/12/2026, dentro do M5.5 (painel do clique). Escolhas do usuário: contar **ocorrências**; mostrar **inspeção + dados do tubo**; em reinspeção, **só a mais recente**.

- **Ligação tubo ↔ inspeção:** as anomalias guardam em `featureId` o código próprio do tubo, que é o `sourceId` do tubo no GeoMap. A API procura, no mesmo projeto, as redes `inspection-anomalies` com ocorrências desse tubo e usa a importada por último.
- **Painel do tubo**, nesta ordem e igual nos dois modos:
  - "Vídeo inspeção robotizada de redes de drenagem pluvial" (ou "de esgoto"), pelo tipo da rede do tubo ou, se o tipo não disser, pelo nome da rede ou da layer;
  - o trecho;
  - entre traços, a descrição das ocorrências em todo o trecho filmado; quando não há, "Anomalia mais frequente: X (N ocorrências)";
  - local, metragem inspecionada, diâmetro, quantidade de anomalias (ocorrências) com as graves em vermelho, e relatório;
  - abaixo, "Dados do tubo", com o que o painel já mostrava.
- **Metragem inspecionada:** o pacote do GeoAutoEngine ganhou `metragemInspecionadaM` (metragem investigada do trecho no GAD). Pacotes antigos não têm o campo e a linha some; basta exportar e importar de novo.
- **Sem inspeção:** o painel do tubo fica como antes.
- **Escolha do clique** (02/12/2026, depois de três testes do usuário; substitui a prioridade fixa por tipo, que fazia uma bolinha "roubar" o clique de outra):
  - vale o elemento desenhado mais perto do ponteiro, medido até a borda do desenho (raio do círculo, meia largura da linha, com as mesmas larguras do estilo);
  - há uma folga de 5 px, para não exigir pontaria em linha fina;
  - quando o clique cai dentro de mais de um desenho, fica o que está por cima na tela (bolinha de anomalia, faixa de anomalia, peça, tubo) e, depois, o de centro mais perto.
- **Anomalia de trecho inteiro fica só no tubo** (pedido do usuário, 02/12/2026). Nesse projeto todos os tubos têm "deslocamento das juntas em todo trecho filmado", e a faixa pintava a rede inteira. Agora:
  - as ocorrências em "Trecho inteiro" não são mais desenhadas: ficam fora do tile das redes de anomalias e não podem ser clicadas;
  - a descrição delas aparece entre os traços do resumo do tubo, como antes;
  - elas continuam contando na quantidade de anomalias e nas graves.

  O GAE não muda, e os dados já importados valem sem reimportar. Isso substitui, para esse caso, o "tubo inteiro destacado" da DEC-037.

## DEC-039 — Pacote único `.geomap.zip`

Status: pedido do usuário em 02/12/2026 ("um pacote só"). Antes eram dois comandos no GAE, dois arquivos e duas importações, que precisavam cair no mesmo projeto. Faz parte da parte 2 do M5.5.

- **GeoMap (esta etapa):** o botão Importar aceita `.zip`. O site abre o pacote no navegador, sem biblioteca nova (só `DecompressionStream`), e manda cada `.geomap.json` de dentro pelo mesmo `POST /api/imports`: as redes primeiro e a rede `inspection-anomalies` por último. Cada arquivo aparece no resultado como `pacote.zip › caminho`.
- **GAE (próxima etapa):** o `GEOAUTO3GEOMAPEXPORT` grava um único `.geomap.zip` com as redes e, se houver inspeção carregada no desenho, as anomalias e as fotos.
- **Fotos (`imagens/`):** ainda não são importadas; ficam para a etapa das fotos no painel da anomalia.
- O formato de cada `.geomap.json` não muda (contrato 0.3).

## DEC-040 — Fotos das anomalias

Status: M5.5, última parte (03/12/2026). Fecha o "lugar das fotos" que o contrato deixou para o M5.5.

- **Onde ficam:** numa pasta do GeoMap, uma subpasta por projeto (`<pasta>/<projectId>/<captureId>.png`), fora do Git e do banco. Configuração `InspectionImages:Directory`; no Docker, `/data/fotos-inspecao`, no volume `geomap_inspection_images`.
- **Como chegam:** o site importa o pacote (DEC-039) e, depois dos `.geomap.json`, manda cada foto de `imagens/` por `PUT /api/projects/{projectId}/inspection-images/{nome}` para o projeto das anomalias. Mandar de novo substitui a foto.
- **O que é aceito:** só o nome do pacote (32 letras e números minúsculos + `.png`, `.jpg` ou `.jpeg`), só PNG ou JPG conferidos pelo conteúdo, até 20 MiB. A gravação é feita num arquivo temporário e trocada de uma vez.
- **Painel da anomalia:** mostra a foto da propriedade `foto` em cima da descrição; um clique abre a foto inteira numa aba nova. Sem a foto na API, por exemplo num pacote importado antes do M5.5, o painel avisa para importar o `.zip` de novo.
- **Fora desta etapa:** apagar as fotos quando uma rede ou um projeto é removido (hoje isso é feito por SQL); o importador do terminal não envia fotos.

## DEC-041 — Visual novo do site (protótipo do Figma)

Status: pedido do usuário em 04/12/2026, que enviou o protótipo feito no Figma Make. Escolhas dele: "Visual + recursos" (primeiro só o visual nos painéis que já existem; os recursos novos depois, em PRs menores) e criticidade como "N graves · N outras", só com grave sim/não.

- **Esta etapa (só visual):** barra no topo (marca, projeto atual com "Centralizar", "Importar dados"); painel de camadas à direita com os grupos "Redes de tubulação" e "Inspeção robotizada" e a legenda da anomalia; painel do elemento à esquerda com eyebrow, título grande, selo "Inspecionado", resumo, três números (extensão filmada, diâmetro, anomalias), lista de dados e "Dados do tubo" recolhível; painel da anomalia com a foto, o instante do vídeo e o selo "Grave"; status das redes e ortofoto embaixo, no centro; zoom, bússola e escala no canto de baixo à direita.
- **Cores e fontes:** as do protótipo (verde-petróleo `#087f75`, texto `#173b45`, laranja `#ed7b2e`, vermelho `#d54638`); DM Sans no texto e Manrope nos títulos, carregadas do Google Fonts. Sem internet, o site usa as fontes do sistema.
- **O que não muda:** API, contrato, dados, regras de clique e o modo apresentação (o nome e a logo do cliente continuam só no `.env.local` e em `public/marca/`).
- **Projetos de mapeamento (04/12/2026, segundo protótipo do Figma):** o tubo ou a peça sem vídeo inspeção ganha o mesmo visual. Tubo: título "Rede de água · Ø 300 mm", números (extensão, diâmetro, profundidade média), selo da profundidade ("Medida em campo", "Ajustada no projeto" para `MANUAL`, "Provisória" quando a origem diz provisória, "Sem profundidade" sem valor ou com `SEM_MEDICAO`) e lista curta (material, início, fim, referência, pontos medidos). Peça: título pelo tipo ou nome do bloco e a faixa "Elemento pontual". Os campos do CAD ficam em "Dados técnicos", recolhível, com nomes em português e fora do modo apresentação. Carregando e erro ganham um painel próprio. Os tipos de rede que o GAE grava (`potable_water`, `sanitary_sewer` e outros) passam a ter nome em português.
- **Próximas etapas (uma de cada vez):** lista "Ver anomalias deste trecho" com busca e filtro, foto ampliada na própria tela, km e quantidade por camada, botões de zoom e tela cheia do protótipo e o botão "Modo apresentação" na barra do topo.

## Decisões pendentes

| ID provisório | Decisão | Momento esperado |
|---|---|---|
| PEND-007 | Estratégia de hospedagem do protótipo | após fluxo local |

Uma decisão pendente não deve ser resolvida silenciosamente. A Issue indicada deve registrar a conclusão neste documento.
