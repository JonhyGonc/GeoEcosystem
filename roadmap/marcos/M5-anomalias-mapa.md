# M5 — Anomalias da inspeção no mapa do GeoMap

- **Estado:** M5.1 (PR #31), M5.2 (PR #42, homologado pelo usuário em 01/12/2026) e M5.3 (PR #43) concluídos; M5.4 em andamento (parte 1: formato e montagem do pacote). Acompanhamento: Issue [#30](https://github.com/JonhyGonc/GeoEcosystem/issues/30).
- **Decisão:** [DEC-ECO-0004](../../decisoes/DEC-ECO-0004-anomalias-no-mapa.md)
- **Dono:** agente único (Emenda 2); decisões, merge e testes no Civil 3D, no GAD e no mapa: usuário
- **Objetivo:** cada anomalia aparece sobre o tubo, na metragem do GeoAutoDocs; ao clicar, o mapa mostra a foto.

## Passos
| Passo | Entrega | Verificação | Estado |
|---|---|---|---|
| M5.1 | DEC-ECO-0004: posição pelo GAE, pacote `.zip` com fotos, intervalo como trecho destacado, vínculo por códigos próprios | Decisão registrada (usuário escolheu as quatro recomendações) | ✅ PR #31 |
| M5.2 | GADX 1.2: `captureFile` opcional em `evidence`; GAD preenche; biblioteca, especificação e fixtures | CI da biblioteca, do GAD e do GAE; fixture antiga (sem o campo) continua válida | ✅ PR #42 (30/11/2026); homologado em 01/12/2026: num relatório real, as 123 evidências saíram com `captureFile` apontando para as capturas, e o GAE aceitou a inspeção |
| M5.3 | GAE: posição da ocorrência sobre a Polyline (ponto, intervalo, vários pontos; sentido da filmagem; metragem além do tubo) | ✅ PR #43 (`InspectionMapPositioner`, 30/11/2026) |
| M5.4 | GAE: comando que gera o pacote `.zip` (rede de anomalias 0.3 + `imagens/`) | Amostra de pacote gerada pelo GAE; roteiro no Civil 3D com uma inspeção real | 🔄 parte 1 (formato do `.geomap.zip` no CT-01, montagem e gravação do pacote, amostra validada pelo GeoMap); parte 2: comando no Civil 3D |
| M5.5 | GeoMap: importar o `.zip` (site e terminal), guardar as imagens, rota da imagem, foto no painel, destaque das graves | Testes da API e do site; a CI importa a amostra do GAE e lê uma imagem pela API; roteiro no navegador | 🔄 parte 1, visual e painel (DEC-037 do GeoMap, pedido do usuário em 01/12/2026 depois do teste do M5.4); parte 2: importar o `.zip` e mostrar a foto |

**Critério de aceitação:** numa inspeção real, cada anomalia cai sobre o tubo certo, na metragem do GAD (conferida no CAD); ao clicar, aparece a foto principal; reimportar o pacote não duplica.

## Decisões tomadas neste marco
| Data | Decisão | Quem |
|---|---|---|
| 16/11/2026 | As quatro decisões da DEC-ECO-0004 (opções recomendadas) | Usuário |
| 30/11/2026 | Começar o M5 pelo M5.2, depois do M6.2 | Usuário |
| 30/11/2026 | O caminho da foto (`captureFile`) vai no envio direto ao GAE e no `.geoadocs.json`, **nunca** no manifesto dentro do `.docx`, que vai ao cliente | Usuário |
| 30/11/2026 | Ocorrência no trecho inteiro aparece como o tubo inteiro destacado | Usuário |

## Pontos de atenção
- A CI não compila o plugin. O cálculo da posição fica na camada Application, que a CI testa; a leitura do DWG precisa de roteiro no Civil 3D.
- As fotos são dados do cliente: ficam fora do Git, em pasta própria do GeoMap, como as ortofotos.
- Mostrar ao cliente depende de hospedagem e login, pendentes (PEND-007, DEC-033 do GeoMap).
