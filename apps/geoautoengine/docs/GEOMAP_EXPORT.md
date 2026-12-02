# Exportação de Polylines e blocos para o GeoMap

O comando `GEOAUTO3GEOMAPEXPORT` exporta as redes do desenho ativo para o contrato GeoMap (`*.geomap.json`), **uma rede por layer** (desde o M4.3e). Desde 02/12/2026 (DEC-039 do GeoMap), tudo sai num **pacote único `.geomap.zip`**: as redes em `redes/` e, quando há vídeo-inspeção recebida na sessão, as anomalias e as fotos. A versão é a menor que aceita o arquivo: 0.3 para os blocos (pontos), 0.2 para linhas com cor de layer e 0.1 para linhas sem cor. Ele está disponível no bundle do GeoAutoEngine para Civil 3D 2024, 2025 e 2026.

## Escopo desta versão

- entidades `Polyline` 2D (`LWPOLYLINE`), abertas ou fechadas;
- blocos (`INSERT`) como pontos, numa rede separada (desde o M4.3c, ver "Blocos");
- `LINE` e `ARC` (desde o M4.3d);
- seleção por layer, com curinga, e uma rede por layer (desde o M4.3e, ver "Redes por layer");
- diâmetro e material lidos do nome da layer `RD_<diâmetro>[_<material>]` e atributos dos blocos (desde o M4.3e, ver "Atributos");
- arcos (bulge) nas Polylines e o `ARC` viram trechos retos, com no máximo 5 mm de diferença (ver "Arcos");
- até 10.000 Polylines por arquivo e 100.000 posições por feição;
- código próprio de cada Polyline (`sourceId`), gravado no desenho (ver "Identidade das feições");
- preservação de handle (atributo `cadHandle`), layer, quantidade de vértices, fechamento e elevação CAD;
- coordenadas X/Y no CRS do desenho (ver "EPSG e projeto automáticos");
- unidade sempre `metre` (desde 02/12/2026).

`Polyline2d`, `Polyline3d`, `SPLINE`, `CIRCLE`, Feature Line, Pipe Network e Pressure Network não são exportados (decisão do usuário no M4.3d: só LINE, ARC e arcos de Polyline). Quando a seleção contém geometria não suportada, o comando cancela o arquivo inteiro e informa o handle ou o tipo problemático.

## Como usar

1. Instale ou atualize o bundle `GeoAutoEngine.bundle` normalmente.
2. Abra o DWG no Civil 3D. Se puder, configure o sistema de coordenadas do desenho (Configurações do desenho → Unidades e zona): o EPSG sai dele.
3. Execute `GEOAUTO3GEOMAPEXPORT` na linha de comando.
4. Em "Selecionar por [Layers/Objetos]", pressione Enter para **Layers** e digite as layers, por exemplo `RD_*,TÊ`. O comando pega todas as linhas e blocos dessas layers no espaço do modelo. Ou escolha **Objetos** e selecione na tela.
5. O comando lista as redes que vai criar, uma por layer. Confirme o projeto e o tipo das redes. O projeto vem da última exportação do desenho; o tipo é sugerido quando a layer pertence ao catálogo oficial do GeoAutoEngine.
6. O EPSG aparece sozinho na linha de comando (ver "EPSG e projeto automáticos"). Só na primeira exportação de um desenho sem sistema de coordenadas ele é perguntado, por exemplo `EPSG:31982` ou só `31982`.
7. Escolha onde gravar o pacote, por exemplo `obra.geomap.zip`. Dentro dele:
   - `redes/rede-<layer>.geomap.json` e, para os blocos, `redes/rede-<layer>-blocos.geomap.json`;
   - com a inspeção recebida do GAD nesta sessão do Civil 3D: `anomalias.geomap.json` e `imagens/` (como no `GEOAUTO3VIMAPEXPORT`), com o mesmo projeto e o mesmo EPSG. Os tubos da inspeção que não estiverem na seleção geram um aviso.
   No GeoMap, importe o `.zip` inteiro pelo botão **Importar**: as redes entram primeiro e as anomalias por último.
8. Importe os arquivos pelo botão **Importar** do site do GeoMap (aceita vários de uma vez) ou pelo importador do terminal.
9. **Salve o DWG** se o comando avisar que o desenho recebeu códigos novos.

## Identidade das feições (desde o M4.3a)
Cada Polyline exportada ganha um código próprio (GUID) na XData `GEOAUTOENGINE_FEATURE` (`SCHEMA_VERSION=1`, `FEATURE_ID=<guid>`), gravado pelo comando na primeira exportação. Esse código é o `sourceId` no GeoMap. Assim, reexportar a rede depois de mover ou editar as Polylines atualiza as mesmas feições, em vez de criar novas ([DEC-ECO-0003](../../../decisoes/DEC-ECO-0003-caminho-dwg-geomap-e-identidade.md)).

- **Reexportar** sem mudança, ou depois de mover ou editar: o código é mantido.
- **COPY ou BREAK:** a cópia leva a XData junto. Na exportação, a Polyline de handle mais antigo fica com o código e as outras recebem código novo.
- O comando informa quantos códigos foram criados, renovados e mantidos. Quando grava códigos, o desenho fica alterado e precisa ser salvo; senão, a próxima exportação cria códigos novos.
- O `sourceSystem` do arquivo é `GeoAutoEngine` (antes: `Civil 3D`).

## EPSG e projeto automáticos (desde 02/12/2026)

Pedido do usuário: o EPSG deve ser preenchido sozinho, e os desenhos são sempre em metros. Vale para o `GEOAUTO3GEOMAPEXPORT` e o `GEOAUTO3VIMAPEXPORT`.

- **EPSG**, nesta ordem:
  1. o sistema de coordenadas configurado no desenho: o do Civil 3D/Map 3D, a localização geográfica ou a variável `CGEOCS`;
  2. o EPSG da última exportação deste desenho;
  3. sem nenhum dos dois, o comando pergunta uma vez.
- **O que é convertido:** SIRGAS 2000, SAD69 e WGS 84 em UTM (fusos do Brasil; WGS 84 em todos), WKT com código EPSG e o próprio EPSG. Outro sistema não vira EPSG. O comando mostra o nome encontrado e segue para o passo 2.
- **A linha de comando sempre diz de onde veio o EPSG.** Para trocar um EPSG guardado, configure o sistema de coordenadas do desenho: ele vale antes do guardado.
- **Projeto:** o identificador e o nome da última exportação viram o padrão (Enter aceita). Assim as redes e o pacote de anomalias caem no mesmo projeto.
- **Onde fica:** no próprio DWG, XRecord `GEOAUTOENGINE_GEOMAP_EXPORT` no dicionário de objetos nomeados (`crs`, `projectId`, `projectName`). Quando muda, o comando pede para salvar o DWG.
- **Unidade:** sempre `metre`, sem pergunta. Se o `INSUNITS` do desenho estiver em pés, o comando avisa.

## Cor da rede (desde o M4.3b)

O comando lê a cor da layer das Polylines e grava em `network.color` (`#RRGGBB`, maiúsculas), no contrato 0.2. O GeoMap pinta a rede com essa cor.

- A rede tem uma cor só: vale a cor da layer com mais Polylines na seleção. Em empate, a primeira layer em ordem alfabética.
- True color e índice ACI usam a conversão do próprio AutoCAD. O ACI 7 (branco ou preto, conforme o fundo) vira preto (`#000000`), porque o mapa base é claro. É a mesma regra da ponte DXF.
- Se a layer escolhida não tem cor (ByLayer, ByBlock), o arquivo sai na versão 0.1, sem `color`.
- Só a cor da **layer** conta. A cor definida direto na Polyline é ignorada.
- O comando informa a cor e a layer de onde ela veio.

## Blocos (desde o M4.3c)

Os blocos (tês, registros, caps, poços de visita) vão para o GeoMap como pontos (`Point`), no contrato 0.3. Pela DEC-029 do GeoMap, eles ficam numa rede separada das linhas.

- Os blocos de cada layer vão numa rede e num arquivo próprios, com `-blocos` no nome (ver "Redes por layer").
- O nome do bloco vai em `properties.bloco`. No bloco dinâmico, é o nome do bloco, e não o nome interno `*U…`. Também vão a rotação em graus (`rotacao`), a escala (`escalaX`, `escalaY`), a elevação (`cadElevation`) e o handle (`cadHandle`). Os atributos do bloco também vão (ver "Atributos").
- Cada bloco também ganha o código próprio (`FEATURE_ID`), com as mesmas regras das Polylines.
- **Ficam de fora**, com a contagem por motivo na linha de comando: blocos em layers de levantamento `_TG*`, o símbolo de ponto levantado `SIMB_PONTO`, blocos anônimos, referências externas (xref) e `MINSERT`.
- **Posição:** o ponto é o ponto de inserção. Alguns blocos têm o desenho nas coordenadas reais e o ponto base em 0,0; neles, o ponto vai para o centro do símbolo, e `posicaoPeloSimbolo` fica verdadeiro. É a mesma regra da ponte DXF.
- Um bloco fora do plano XY (normal diferente de Z) cancela a exportação.

## Redes por layer (desde o M4.3e)

Cada layer vira uma rede, com a cor da própria layer, como fazia a ponte DXF (decisão do usuário, 16/11/2026). No mapa, cada uma pode ser ligada e desligada separadamente.

- Rede das linhas: identificador `<projeto>:<layer>` e nome `<layer>`, por exemplo `GF-CV-02:RD_150_PVC`.
- Se a layer também tem blocos, eles vão numa rede própria (DEC-029 do GeoMap): `<projeto>:<layer>:blocos` e `<layer> (blocos)`.
- Todas as redes saem com o mesmo projeto, tipo, CRS, unidade e data.
- Cada arquivo aceita até 10.000 feições. Uma layer com mais feições cancela a exportação com aviso.
- Exportações anteriores ao M4.3e usavam uma rede só (por exemplo, "Rede" e "Bloco"). Essas redes antigas continuam no GeoMap até o banco ser recriado.

## Atributos (desde o M4.3e)

- **Diâmetro e material:** numa layer `RD_<diâmetro>[_<material>]`, a feição ganha `diametroMm` e `material` (`RD_150_PVC` → 150 e `PVC`; `RD_200` → só 200). É a mesma convenção da validação com dados reais do GeoMap. Layers fora desse padrão ficam sem esses campos, sem erro.
- **Atributos dos blocos (ATTRIB):** cada atributo vira uma propriedade com o nome da tag, como na ponte DXF. Uma tag com o nome de um campo que o exportador já preenche (por exemplo, `material` ou `bloco`) ganha o prefixo `atributo_`. O atributo multilinha vai como texto simples.
- O contrato aceita até 4.096 caracteres por valor e 128 campos por feição. Um bloco fora disso cancela a exportação com aviso.

## Arcos (desde o M4.3d)

O contrato GeoMap só tem linhas retas. Por isso cada arco vira uma sequência de trechos retos (tesselação).

- **Precisão:** a maior distância entre o arco verdadeiro e os trechos retos é de **5 mm** (decisão do usuário). Em desenhos em pés, o limite é convertido para a mesma medida. Um arco de raio 10 m e 90° vira cerca de 25 trechos.
- Os vértices originais continuam no arquivo, exatamente como no desenho; os pontos novos ficam só entre eles. `vertexCount` continua sendo a quantidade de vértices do CAD.
- `arcosTesselados` informa quantos segmentos curvos a feição tinha. Ele só aparece quando há arco.
- **ARC** vira uma linha (`sourceType` = `Arc`) do ponto inicial ao final, já com os trechos retos.
- **LINE** vira uma linha de dois pontos (`sourceType` = `Line`), com a elevação de cada ponta em `cadStartElevation` e `cadEndElevation`, como na ponte DXF.
- Uma Polyline ou ARC espelhado (normal -Z) é aceito, e o sentido do arco é corrigido. Um arco fora do plano XY cancela a exportação.
- LINE e ARC também ganham o código próprio (`FEATURE_ID`).

## Profundidades dos pontos _TG (desde o M7.1, provisório)
Decisão proposta: [DEC-ECO-0005](../../../decisoes/DEC-ECO-0005-profundidades-pontos-tg.md).

- `GEOAUTO3DEPTHSCAN` analisa as tubulações escolhidas (por layer ou por objeto) contra todos os blocos das layers `_TG*` e mostra um resumo. **Não grava nada no desenho.** No fim, oferece salvar o diagnóstico em CSV.
- `GEOAUTO3GEOMAPEXPORT` pergunta "Levar as profundidades dos N pontos _TG?". Com Sim, cada linha com medição recebe um resumo: `profundidadeMediaM` (média simples dos pontos, ao centímetro), `profundidadeInicialM`, `profundidadeFinalM` e `quantidadePontosProfundidade`. O valor de cada ponto, com código e vértice, fica no CSV. O diagnóstico é salvo ao lado dos arquivos (`<nome>-profundidades-diagnostico.csv`).
- A posição de cada ponto é o ponto (DBPoint) de dentro do bloco, onde o OSNAP NODE prende. O ponto vale para a linha num vértice ou sobre um trecho, até 1 mm; de 1 mm a 10 cm, ele é só relatado.
- Só a informação da rede com profundidade (ex.: `AP1.20D300`) conta; caixas e PVs (`CXAP1.50`), a COTA e códigos desconhecidos não viram profundidade da tubulação.
- Valores: como estão no código, em metros, até a geratriz superior, sem interpolação. A média é só um resumo para o mapa.
- Ignorados de propósito: `G` e `PT` (também `G1`, `PT-2`…, mas não `GUIA`, `GAS` ou `PTIL`). Não aparecem no CSV; o resumo mostra só a quantidade.
- Estados no diagnóstico: `ASSOCIADO`, `ASSOCIADO_COMPARTILHADO`, `PROXIMO_NAO_ASSOCIADO`, `PAR_SINALIZACAO` (segundo ponto do par de campo, a até 10 cm de um ponto já associado com o mesmo valor), `SEM_TUBULACAO`, `AMBIGUO`, `CONFLITO_REDE`, `CONFLITO_DIAMETRO`, `CONFLITO_PONTOS`, `DUPLICADO`, `SEM_PROFUNDIDADE`, `PROFUNDIDADE_DE_OBJETO`, `CODIGO_DESCONHECIDO`, `PROFUNDIDADE_INVALIDA` e `SEM_CODIGO`.
- **Gravação no desenho (M7.2):** depois do resumo, o `GEOAUTO3DEPTHSCAN` mostra o que vai gravar e pergunta `[Gravar/Diagnostico/Sair]`.
  - As profundidades ficam na tabela Object Data `GEO_PROFUNDIDADE` de cada linha, que aparece na paleta Propriedades (Ctrl+1).
  - Para corrigir, edite os campos. O plugin percebe a mudança e marca `ORIGEM = MANUAL`, e não sobrescreve mais.
  - Para voltar ao cálculo automático, escreva `RECALCULAR` em `ORIGEM` e rode de novo.
  - U desfaz a gravação inteira.
- **Exportação:** se as linhas têm profundidade gravada, `GEOAUTO3GEOMAPEXPORT` leva esses valores, inclusive os manuais, com `profundidadeOrigem`. Sem nada gravado, ele oferece a associação provisória, que não fica no desenho.

## Tipo das peças (desde 19/11/2026)
- `GEOAUTO3FITTINGS`: escolha as layers dos blocos de peça. O tipo vem do nome do bloco. Os nomes reconhecidos são:
  - Tê: `TE`, `TEE`;
  - Registro: `RG`, `REG`, `REGISTRO`;
  - Cruzeta: `CZ`, `CRUZ`, `CRUZETA`;
  - Ventosa: `VT`, `VENT`, `VENTOSA`;
  - Curva: `CV`, `CURVA`;
  - Redução: `RED`, `REDUCAO`;
  - Cap: `CAP`, `TAMPAO`, `PLUG`;
  - Válvula: `VALV`, `VALVULA`;
  - Luva, Hidrante (`HID`), Descarga, Junção.

  Cada nome vale também seguido de número ou separador (`TE_100`).
- O resumo mostra quantas peças há de cada tipo e os nomes fora da lista. Com confirmação, o tipo é gravado na tabela Object Data `GEO_PECA` (`TIPO`, `ORIGEM`), visível na paleta Propriedades. Corrigir o `TIPO` à mão o torna `MANUAL`; `RECALCULAR` em `ORIGEM` volta ao automático.
- `GEOAUTO3GEOMAPEXPORT` leva `tipoPeca` nos blocos: o gravado no desenho, senão o da lista.

## Pacote de anomalias da vídeo-inspeção (M5.4)

Gera um `.geomap.zip` com as ocorrências de um relatório do GeoAutoDocs sobre os tubos associados no desenho, e com a foto principal de cada uma. O transporte está no `IMPORT_CONTRACT.md` do GeoMap, e a decisão na DEC-ECO-0004.

- **Comando:** `GEOAUTO3VIMAPEXPORT`, com a inspeção recebida do GAD na sessão atual do Civil 3D e os trechos associados aos tubos.
  1. Lê a associação de cada trecho, gravada no desenho, e o tubo dela (Polyline). Os arcos viram trechos retos, como na exportação das redes.
  2. Sugere o projeto e o nome da última exportação do desenho e pega o EPSG sozinho, como o `GEOAUTO3GEOMAPEXPORT` (ver "EPSG e projeto automáticos"). A unidade é sempre metro.
  3. Monta e confere o pacote, pergunta onde gravar e grava o `.geomap.zip`. Os avisos aparecem na linha de comando (até 25) e todos vão para o log.
  4. Tubo associado sem código próprio recebe um, como na exportação das redes. Nesse caso é preciso salvar o DWG e exportar as redes de novo.
- **Desde 02/12/2026**, o GeoMap importa o `.zip` pelo botão **Importar** (DEC-039); as fotos ainda não. Para levar redes e anomalias juntas, use o `GEOAUTO3GEOMAPEXPORT`, que gera o pacote único.
- **Montagem:** `InspectionMapPackageBuilder`, com a posição calculada por `InspectionMapPositioner` (M5.3), e `InspectionMapPackageWriter`. A camada Application é testada na CI; o comando, no roteiro do PC do usuário.
- **Rede:** `<código do relatório> (anomalias)`, com tipo `inspection-anomalies` e `externalId` `gae-inspecao-<reportId>`. Fica no mesmo projeto do mapa: o projeto e o CRS são os mesmos informados no `GEOAUTO3GEOMAPEXPORT`.
- **Feição:** uma por ocorrência, com `sourceId` = `occurrenceId`, para a reimportação atualizar sem duplicar. `sourceLayer` é a layer do tubo.
- **Propriedades**, nesta ordem, só quando há valor:

| Propriedade | Conteúdo |
|---|---|
| `relatorio`, `local`, `trecho` | código do relatório, local e nome do trecho no GAD |
| `diametroMm` | diâmetro do trecho no GAD |
| `metragemInspecionadaM` | metragem investigada do trecho no GAD (desde 02/12/2026; o GeoMap usa no resumo do tubo, DEC-038) |
| `descricao` | descrição efetiva (com as correções feitas no desenho) |
| `anomalias` | lista das anomalias; o texto próprio quando há (ex.: "Outro" → texto digitado) |
| `localizacao` | Ponto, Intervalo, Vários pontos, A partir de ou Trecho inteiro |
| `metragemM` / `metragemFinalM` / `metragensM` | metragens usadas, em metros desde o início da filmagem (3 casas) |
| `ajustadoNaPonta` | `true` quando alguma metragem passava do tubo e foi para a ponta |
| `grave`, `gravacaoInterrompida` | da ocorrência |
| `tempoVideo` | instante do vídeo (`hh:mm:ss`) |
| `featureId` | código próprio do tubo (`FEATURE_ID`), a ponte para o tubo no mapa |
| `foto` | caminho da foto **dentro do pacote** (`imagens/<captureId>.png`) |

- **O que vira aviso e não cancela o pacote:**
  - trecho sem tubo associado (as ocorrências dele ficam fora);
  - ocorrência sem posição;
  - metragem além do tubo;
  - foto que não existe mais;
  - evidência sem `captureFile` (GAD anterior à 1.2.0).
- **Foto:** é a evidência principal (`isPrimary`) ou, se não houver, a primeira. A mesma captura usada em duas ocorrências entra uma vez só no pacote.

## Política geométrica

Polylines abertas são exportadas como `LineString` com os vértices na ordem original. Em Polylines fechadas, a primeira posição é repetida no final para representar o fechamento. A coordenada Z não faz parte do contrato v0.1; a propriedade `projectedTo2D` registra quando os pontos CAD possuíam elevação diferente de zero, e `cadElevation` preserva a elevação original como metadado.

O arquivo é um snapshot completo da rede informada. Uma nova importação com o mesmo identificador externo substitui o snapshot anterior no GeoMap.
