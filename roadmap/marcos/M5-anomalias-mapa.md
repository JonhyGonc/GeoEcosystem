# M5 — Anomalias da inspeção no mapa do GeoMap

- **Estado:** M5.1 (PR #31), M5.2 (PR #42, homologado pelo usuário em 01/12/2026) e M5.3 (PR #43) concluídos; M5.4 concluído e homologado pelo usuário em 03/12/2026 (PRs #45, #46 e #56). M5.5 em andamento: falta só a foto no painel (DEC-037 a DEC-039 do GeoMap). Acompanhamento: Issue [#30](https://github.com/JonhyGonc/GeoEcosystem/issues/30).
- **Decisão:** [DEC-ECO-0004](../../decisoes/DEC-ECO-0004-anomalias-no-mapa.md)
- **Dono:** agente único (Emenda 2); decisões, merge e testes no Civil 3D, no GAD e no mapa: usuário
- **Objetivo:** cada anomalia aparece sobre o tubo, na metragem do GeoAutoDocs; ao clicar, o mapa mostra a foto.

## Passos
| Passo | Entrega | Verificação | Estado |
|---|---|---|---|
| M5.1 | DEC-ECO-0004: posição pelo GAE, pacote `.zip` com fotos, intervalo como trecho destacado, vínculo por códigos próprios | Decisão registrada (usuário escolheu as quatro recomendações) | ✅ PR #31 |
| M5.2 | GADX 1.2: `captureFile` opcional em `evidence`; GAD preenche; biblioteca, especificação e fixtures | CI da biblioteca, do GAD e do GAE; fixture antiga (sem o campo) continua válida | ✅ PR #42 (30/11/2026); homologado em 01/12/2026: num relatório real, as 123 evidências saíram com `captureFile` apontando para as capturas, e o GAE aceitou a inspeção |
| M5.3 | GAE: posição da ocorrência sobre a Polyline (ponto, intervalo, vários pontos; sentido da filmagem; metragem além do tubo) | ✅ PR #43 (`InspectionMapPositioner`, 30/11/2026) |
| M5.4 | GAE: comando que gera o pacote `.zip` (rede de anomalias 0.3 + `imagens/`) | Amostra de pacote gerada pelo GAE; roteiro no Civil 3D com uma inspeção real | ✅ PR #45 (formato e montagem), PR #46 (`GEOAUTO3VIMAPEXPORT`) e PR #56 (pacote único: o `GEOAUTO3GEOMAPEXPORT` leva redes, anomalias e fotos num só `.geomap.zip`, DEC-039). EPSG e projeto automáticos no PR #49. Homologado pelo usuário em 03/12/2026 ("encaixou certinho") |
| M5.5 | GeoMap: importar o `.zip` (site e terminal), guardar as imagens, rota da imagem, foto no painel, destaque das graves | Testes da API e do site; a CI importa a amostra do GAE e lê uma imagem pela API; roteiro no navegador | 🔄 feito: visual das anomalias com graves em vermelho (PR #47, DEC-037); resumo da inspeção no clique do tubo (PRs #48 e #53, DEC-038); clique no desenho mais perto (PRs #50, #51, #54 e #57); importar o `.zip` pelo site (PR #55, DEC-039). Homologado pelo usuário em 03/12/2026. Fotos: guardadas por projeto e mostradas no painel da anomalia (DEC-040), em revisão |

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
