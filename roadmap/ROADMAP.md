# Roadmap

> **Estado: APROVADO pelo usuário em 11/11/2026 08:34** (resposta explícita "Roadmap aprovado", após o merge do PR #2). Aprovação inclui M1–M5, o monorepo com a regra 6 por pasta (M2), D-01 (a), D-02 (a + c), D-03 (b) e as melhorias internas da seção 6. Cada marco ganha um arquivo em [`marcos/`](marcos/) e uma Issue de acompanhamento quando começa.
>
> | Marco | Estado |
> |---|---|
> | M1 — Versão oficial completa | ✅ concluído em 12/11/2026 ([marcos/M1](marcos/M1-versao-oficial.md)) |
> | M2 — Monorepo | ✅ concluído em 16/11/2026 ([marcos/M2](marcos/M2-monorepo.md)) |
> | M3 — Contrato GADX | ✅ concluído em 16/11/2026; instalação na equipe adiada para o fim do projeto, exceto o instalador `.exe` do GAE 3.3.0 (adiantado pelo usuário em 30/11/2026; PR #35, levado à `main` pelo PR #36) ([marcos/M3](marcos/M3-contrato-gadx.md)) |
> | M4 — Exportador GAE → GeoMap | ✅ M4.1 a M4.5 concluídos em 16/11/2026; ponte DXF aposentada; M4.6 (ortofoto, pedido do usuário) mesclado (PRs #29 e #32) e em uso pelo usuário com ortofoto real; modo apresentação do GeoMap (pausa pedida pelo usuário em 30/11/2026, PRs #37 e #38) ([marcos/M4](marcos/M4-dwg-geomap.md)) |
> | M5 — Anomalias no mapa | 🔄 decisões tomadas em 16/11/2026 ([marcos/M5](marcos/M5-anomalias-mapa.md), [DEC-ECO-0004](../decisoes/DEC-ECO-0004-anomalias-no-mapa.md)); a ortofoto (M4.6), o Civil 3D 2027 (M6) e as profundidades (M7) vieram antes, por prioridade do usuário; **próximo: M5.2** |
> | M6 — GAE no Civil 3D 2027 | 🔄 acrescentado pelo usuário em 17/11/2026 (a empresa vai migrar); feito **antes do M5**; M6.1 (PR #33) e M6.2 (GAD 1.2.0 e biblioteca no .NET 10, PR #39) mesclados em 30/11/2026; faltam o roteiro do M6.2 no PC do usuário e o do M6.1 no 2027 ([marcos/M6](marcos/M6-civil3d-2027.md)) |
> | M7 — Profundidades pelos pontos _TG | ✅ homologado em 25/11/2026 e mesclado em 30/11/2026 (PR #34); **emergencial**, pedido do usuário em 17/11/2026 ([marcos/M7](marcos/M7-profundidades-tg.md), [DEC-ECO-0005](../decisoes/DEC-ECO-0005-profundidades-pontos-tg.md) proposta) |

- **Autor:** Chat 00
- **Data:** 11/11/2026
- **Base:** [`auditorias/2026-11-etapa1/`](../auditorias/2026-11-etapa1/), [`status/`](../status/), [`contratos/REGISTRO.md`](../contratos/REGISTRO.md)
- **Commits de referência:** inalterados desde a auditoria (revalidados em 11/11/2026): `Geomap@b9be25c`, `GeoAutoEngine@3acab63`, `GeoAutoDocs@073191a`

## 1. Diagnóstico em uma página
| Situação | Evidência | Consequência |
|---|---|---|
| Ninguém sabe qual versão cada desenhista tem | Versões fixas (3.1.1 / 1.0.4), sem commit registrado; instalações em épocas diferentes | Impossível diagnosticar erro em campo (R-04) |
| A `main` do GAE e do GAD não é o que está instalado | Máquina do usuário: GAE `main` + `feature/atualizar-textos-anomalias`; GAD da `fix` (319 commits fora da `main`) | Trabalho real fora da linha oficial; branches em conflito |
| O Civil 3D provavelmente trava enquanto o usuário revisa correções | Espera síncrona de 5 min na `main` do GAE (GAE-05); a correção está numa branch não instalada | Risco operacional diário (R-03) |
| A comunicação GAE ↔ GAD tem duas variantes sob a mesma versão | Enum 1–5 × 1–7; sem negociação; payload de correção com semântica divergente | Ruptura silenciosa (R-03, R-09) |
| O GeoMap recebe dados CAD por uma ponte "descartável" | Todos os dados reais vieram da ponte DXF; o exportador do GAE nunca foi usado | Caminho oficial indefinido (R-05, R-07) |
| Nenhum teste atravessa projetos | Fixtures copiadas à mão; contratos duplicados | Qualquer mudança pode quebrar o vizinho sem aviso (R-08) |

## 2. Arquitetura atual (resumo)
Três aplicações independentes, com integração pontual e local:
- GAD ⇄ GAE por Named Pipe (GADX) e arquivo `.geoadocs.json`;
- DWG → GeoMap por arquivo `.geomap.json`, gerado pela ponte DXF (real) ou pelo GAE (só testado com dados fictícios).

Não há identificador comum além do handle CAD. Detalhes: [matriz de integração](../auditorias/2026-11-etapa1/ETAPA_2_CONSOLIDACAO.md#5-matriz-de-integração).

## 3. Princípios deste roadmap
1. **Primeiro estabilizar o que já é usado, depois integrar mais.** Os marcos M1 a M3 não adicionam nenhuma integração nova.
2. **Passos pequenos e reversíveis**, cada um com verificação objetiva.
3. **Nenhum mecanismo de integração novo é escolhido sem alternativas** (regra 12): as decisões abaixo trazem opções e recomendação, e quem decide está indicado.
4. **Compatibilidade retroativa** em todo contrato (regra 8).
5. **O usuário é o testador no Civil 3D e quem instala na equipe:** nenhuma sessão de agente tem Windows, .NET ou Civil 3D.

## 4. Pré-requisitos de execução
| ID | Pré-requisito | Dono | Por quê |
|---|---|---|---|
| P-1 | Os Chats 02 e 03 conseguirem escrever nos seus repositórios | Usuário | A política das sessões negou acesso de escrita na Etapa 1. Funcionou no GeoEcosystem quando o usuário pediu explicitamente: "conecte o <repositório> com permissão de escrita para …". |
| P-2 | Roteiro de teste manual no Civil 3D para cada entrega do GAE/GAD | Chat 02/03 escrevem; usuário executa | A CI não testa a camada CAD nem a UI WPF |
| P-3 | Instalação na equipe só com autorização do usuário | Usuário | Regra 14: alterar a operação real exige autorização humana |

## 5. Marcos

### ~~M0 — Rastreabilidade de builds~~ — retirado pelo usuário em 11/11/2026
O usuário prefere não ter um marco separado: basta uma versão oficial completa, instalada em todos (M1). Dois itens do M0 foram absorvidos pelo M1, porque o M1 depende deles:
- **CI do GAD** → M1.0: sem ela, nenhum agente consegue compilar e testar o GAD antes do merge;
- **número de versão novo** → M1.4: GAE `3.2.0` e GAD `1.1.0`, só trocando o número. É o que permite saber, no futuro, se alguém ficou com uma versão antiga.

### M1 — Versão oficial completa (D-01; resolve R-04 e parte de R-03)
**Objetivo:** juntar todo o trabalho de cada projeto numa versão oficial completa, que todos os desenhistas usam.

| Passo | Projeto / dono | Entrega | Verificação |
|---|---|---|---|
| M1.0 | GAD / Chat 03 | CI permanente no GitHub (`windows-latest`, `dotnet build` + `dotnet test`); hoje não há nenhuma | CI verde no PR |
| M1.1 | GAD / Chat 03 | Mesclar `fix/section-edit-save-stability` na `main` (PR #1 do GAD), resolvendo o conflito em `MainWindow.xaml.cs` para manter a renumeração de `073191a` | CI (M1.0) verde; 240+ testes; roteiro manual executado pelo usuário |
| M1.2 | GAE / Chat 02 | Mesclar `sync-section-names` na `main`. Ela traz a correção do travamento de 5 min (`559d8b1`) e o `GEOAUTO3VISYNC`; adicionar o comando ao `PackageContents.xml` | CI verde; usuário confirma no Civil 3D que revisar correções não trava mais |
| M1.3 | GAE / Chat 02 | Mesclar `feature/atualizar-textos-anomalias` sobre a nova `main`, resolvendo os conflitos nos 5 arquivos | CI verde; 213+ testes; `GEOAUTO3VIUPDATETEXTS` e `GEOAUTO3VISYNC` funcionam juntos |
| M1.4 | GAE / Chat 02; GAD / Chat 03; usuário | Versão oficial: GAE `3.2.0` e GAD `1.1.0` (só o número muda), tag `v3.2.0` / `v1.1.0` no commit da `main`. O usuário instala primeiro na própria máquina (homologação) e, aprovada, em todos os desenhistas | O usuário confirma em cada máquina os comandos `GEOAUTO3VISYNC` e `GEOAUTO3VIUPDATETEXTS` e a janela de revisão do GAD; `status/COMPATIBILIDADE.md` com a mesma versão para todos |
| M1.5 | GAD / Chat 03; GAE / Chat 02 | Arquivar `Testes-ChatGPT`, `ChatGPT` e `backup-main` como tags `arquivo/<nome>` e apagar as branches (autorizado em 11/11/2026) | Tags existem e apontam para os SHAs originais; branches removidas |

**Alternativas para o GAD (D-01):**
- (a) **mesclar a fix na `main`** — recomendado: a fix é o que está instalado, e o conflito é de 1 arquivo;
- (b) recriar a `main` a partir da fix e reaplicar `073191a` — reescreve histórico, então é destrutivo;
- (c) manter as duas — perpetua a divergência.

**Ordem no GAE:** `sync-section-names` primeiro, porque carrega a correção do travamento (o risco mais alto) e é a mais antiga. A alternativa inversa deixaria o travamento ativo por mais tempo.

**Branches residuais:** `Testes-ChatGPT` (GAD; 4 commits só de UI que não estão na fix), `ChatGPT` e `backup-main` (GAE; já contidas na `main`). **Autorizado pelo usuário em 11/11/2026 (Q-C):** depois do M1, arquivá-las como tag (`arquivo/<nome>`) e apagar as branches. Passo **M1.5** (Chats 02/03), executado só depois que o M1.4 for confirmado.

**Critério de aceitação:** a versão oficial (tag) é a instalada em todos os desenhistas; nenhuma branch funcional fora da `main`.

### M2 — Repositório único (monorepo) no GeoEcosystem (D-08; resolve R-08 e a duplicação de contratos)
**Decisão do usuário (11/11/2026):** juntar os três repositórios dentro do `GeoEcosystem` (opção c, entre manter três repositórios, juntar só GAE + GAD ou juntar os três). O código do GeoMap pode ficar público.

**Por quê:**
- um desenvolvedor, uma conta;
- o contrato GADX duplicado (GAD-12b) e as fixtures copiadas à mão (GM-10) só existem por causa da separação;
- M3, M4 e M5 atravessam projetos, e num repositório único cada um vira um único PR testado em conjunto.

**Pré-condição:** M1 concluído. Nenhuma branch funcional pode ficar fora da `main` nos repositórios de origem.

**Estrutura alvo:**
```
GeoEcosystem/
├── apps/geomap/           # = JonhyGonc/Geomap (com histórico)
├── apps/geoautoengine/    # = JonhyGonc/GeoAutoEngine (com histórico)
├── apps/geoautodocs/      # = JonhyGonc/GeoAutoDocs (com histórico)
├── libs/                  # código compartilhado (nasce no M3)
├── contratos/ decisoes/ governanca/ roadmap/ status/ auditorias/   # como hoje
└── .github/workflows/     # uma CI por aplicação, disparada só pela pasta dela
```

| Passo | Dono | Entrega | Verificação |
|---|---|---|---|
| M2.1 | Chat 00 | `DEC-ECO-0001` (monorepo) + emenda do protocolo: a regra 6 passa a valer **por pasta** (`apps/geomap` = Chat 01, `apps/geoautoengine` = Chat 02, `apps/geoautodocs` = Chat 03; o resto = Chat 00). Os `AGENTS.md` de cada aplicação continuam valendo na pasta dela | PR aprovado pelo usuário |
| M2.2 | Chat 01 | Varredura do histórico do GeoMap antes de ele ficar público: credenciais, connection strings, dados reais (o Q7 da auditoria do GeoMap apontou só agregados em `docs/REAL_DATA_VALIDATION.md`) | Relatório "nada sensível" ou lista do que tratar antes |
| M2.3 | Chat 00 | Importação dos três repositórios **com histórico** (`git subtree add`, sem squash) numa branch do GeoEcosystem. CIs movidas para `.github/workflows/` com filtro por pasta e caminhos ajustados. Nenhuma mudança de código além de caminhos | Árvore de cada `apps/*` idêntica à `main` de origem (diff vazio); histórico visível com `git log -- apps/<app>` |
| M2.4 | Chats 01–03 | Cada especialista valida a sua pasta: CI verde; scripts que usam caminhos relativos (`scripts/test.ps1`, gerador de bundle do GAE, instalador do GAD, `docker-compose` do GeoMap) funcionando no novo local | CI das três aplicações verde no PR; o usuário gera o bundle do GAE e o instalador do GAD a partir do monorepo |
| M2.5 | Usuário | Merge. Os repositórios antigos são **arquivados** (somente leitura, nunca apagados) com aviso no README apontando o monorepo. O `Geomap` antigo continua privado, com as suas Issues e PRs #1–#57 | Repositórios antigos arquivados; trabalho novo só no monorepo |

**Congelamento:** do início do M2.3 até o M2.5, nenhum merge nos repositórios antigos.

**Riscos e mitigação:**

| Risco | Mitigação |
|---|---|
| Algo sensível no histórico do GeoMap fica público | M2.2 antes do M2.3. O histórico publicado não pode ser despublicado com segurança, então a varredura é obrigatória |
| CI ou script quebra pela mudança de caminho | M2.4 com validação pelos especialistas e pelo usuário antes do merge |
| Os agentes perdem a separação por repositório | A emenda da regra 6 (M2.1) + revisão do Chat 00 em PR que toque mais de uma pasta |
| Links antigos (Issues e PRs do GeoMap) | Os repositórios antigos ficam arquivados, não apagados; o `status/STATUS.md` aponta para eles |

### M3 — Contrato GADX estável (D-02, D-06; resolve R-03, R-08 parcial, R-09)
**Objetivo:** a comunicação GAE ↔ GAD tem uma especificação única, compatível com versões antigas e testada nos dois lados.

**Decisão D-02 — como versionar** (Chat 00 decide após aprovação; registrada como `DEC-ECO-0002`):

| Opção | Como funciona | Compatibilidade | Custo |
|---|---|---|---|
| **(a) Capacidades no `Hello`** — recomendada, junto com (c) | O `Hello` ganha um campo opcional `capabilities` (ex.: `["corrections"]`). O GAE só envia 6/7 a quem declarou a capacidade. Clientes antigos, sem o campo, continuam funcionando sem correções. | Total, nos dois sentidos | Baixo: campo aditivo |
| (b) Protocolo v2 | 6/7 passam a existir só na v2; o servidor aceita v1 e v2 | Boa, mas exige manter dois caminhos no servidor | Médio |
| **(c) Projeto de contrato compartilhado em `libs/`** — recomendada junto com (a), graças ao M2 | Um único projeto `netstandard2.0`, referenciado pelo GAE (inclusive net48 do Civil 3D 2024) e pelo GAD, sem publicar pacote | Elimina a duplicação; o GAE já usa `System.Text.Json` via pacote em `netstandard2.0` | Alto |

**Semântica das correções (R-09):** registrar na especificação que o GAE envia o **estado completo** da ocorrência. Alternativas:
- (i) o GAD aplica como estado completo — recomendado: alinha com o produtor real;
- (ii) o GAE passa a omitir campos não alterados — exige mudar o produtor.

| Passo | Dono | Entrega | Verificação |
|---|---|---|---|
| M3.1 | Chat 00 | Especificação **normativa** GADX v1.1 em `contratos/gadx-inspecao/SPEC.md` + `DEC-ECO-0002`, via Issue `mudanca-de-contrato` | PR aprovado pelo usuário |
| M3.2 | Chat 00 | Fixtures de referência em `contratos/gadx-inspecao/fixtures/`: frames binários e JSON de cada mensagem, inclusive `Hello` com e sem capacidades | Fixtures validadas contra o código atual dos dois lados |
| M3.3 | GAE / Chat 02 + Chat 03 | Criar `libs/GeoEcosystem.Contracts.Inspection` (frame, mensagens, schema) a partir das duas cópias, com testes contra as fixtures; GAE e GAD passam a referenciá-lo e apagam a cópia local. Servidor aceita `Hello` com e sem `capabilities`; só envia 6/7 a quem declarou | CI verde com as fixtures |
| M3.4 | GAD / Chat 03 | Cliente declara `capabilities`; aplica as correções como estado completo; testes com as mesmas fixtures | CI verde; roteiro manual: correção de metragem e descrição chega ao GAD sem apagar campos |
| M3.5 | Usuário | ~~Instalação coordenada~~ **Adiada:** decisão do usuário em 16/11/2026, a instalação na equipe fica para o fim do projeto (ver abaixo). No M3, o usuário só homologa na própria máquina | Correções funcionando no Civil 3D 2026 do usuário, com GAD 1.1.0 e com o GAD novo |

**Critério de aceitação:** as duas CIs testam contra as mesmas fixtures; nenhuma combinação de builds instaladas produz falha silenciosa.

**Instalação na equipe — decisão do usuário (16/11/2026):** a equipe quase não usa o GeoAutoDocs. Por isso, só se instala na equipe quando o projeto inteiro estiver terminado (depois do M5), numa única rodada com as versões finais do GAE e do GAD. Até lá, os marcos são homologados só na máquina do usuário. A instalação pendente do M1.4 (GAD 1.1.0 / GAE 3.2.0 na equipe) entra nessa mesma rodada.

### M4 — Caminho oficial DWG → GeoMap (D-03, D-04; resolve R-05, R-07)
**Objetivo:** um único caminho reproduzível para levar a rede do DWG ao GeoMap.

**Decisão D-03.** O requisito de negócio foi respondido em 11/11/2026 (Q-A, seção 7): anomalias devem aparecer no mapa, na metragem do trecho. **Recomendação: opção (b)**, porque só o GAE conhece a associação trecho ↔ Polyline e a direção do trecho, necessárias para posicionar a metragem. A ponte DXF segue em uso até o exportador do GAE cobrir o que ela faz; depois é aposentada.

| Opção | Vantagens | Desvantagens | Quando faz sentido |
|---|---|---|---|
| (a) Ponte DXF vira oficial (revisar a DEC-024) | Já funciona com dados reais e já gera 0.2/0.3; custo mínimo | Python fora do CAD; não tem acesso aos vínculos de inspeção (XData/NOD); repete regras que o GAE já conhece | Se o GeoMap só precisa mostrar a rede (descartada pelo requisito) |
| (b) Exportador do GAE ganha 0.2, 0.3 e curvas; ponte aposentada | Alinhado à regra 13; tem acesso a `SectionId` ↔ handle, base para levar inspeções ao mapa | Maior esforço (cor, blocos, ATTRIB, tesselação, seleção por layer) | **Recomendada**: anomalias no mapa confirmadas |
| (c) Coexistência com `sourceSystem` e identidade unificados | Transição gradual | Duas implementações das mesmas regras | Como transição de (a) para (b) |

| Passo | Dono | Entrega | Verificação |
|---|---|---|---|
| M4.1 | Usuário + Chat 00 | Decisão D-03 e D-04 (`DEC-ECO-0003`) | Decisão registrada |
| M4.2 | Chat 01 | Política única de `sourceSystem` (GM-05). Como o GeoMap ainda não é usado (Q-B), não há migração de dados de produção: os bancos de desenvolvimento podem ser recriados | Teste: reimportar a mesma rede gera o mesmo UUID |
| M4.3 | Chat 02 | Exportador do GAE com 0.2 (cor), 0.3 (blocos/ATTRIB), LINE e curvas (tesselação), seleção por layer e atributos técnicos; em passos pequenos, um por capacidade | Para cada capacidade: fixture gerada pelo GAE validada pelo validador do GeoMap na CI; comparação com a saída da ponte DXF para o mesmo desenho |
| M4.5 | Agente | Importar `.geomap.json` pelo site do GeoMap (acrescentado pelo usuário em 16/11/2026, para testar visualmente) | Testes da rota e do botão; CI importa pelo HTTP |
| M4.4 | Chat 01 | Destino do script privado da 3ª rede (GM-09): versionar ou descartar | Dado reproduzível ou descarte registrado |

**Critério de aceitação:** reimportar a mesma rede pelo caminho oficial não cria projeto duplicado; o teste cruzado roda na CI.

### M5 — Anomalias no mapa do GeoMap (D-07) — **confirmado, último na fila**
**Requisito do usuário (11/11/2026):**
- cada anomalia aparece como uma marcação sobre a rede, na **metragem** registrada no GeoAutoDocs (ex.: "a 5 m, tubo deslocado" → marcação a 5 m do início do trecho);
- ao clicar na marcação, o GeoMap mostra a **imagem da anomalia** capturada no GeoAutoDocs;
- **sem prazo**: começa depois que M1–M4 estiverem prontos.

**O que já existe e o que falta** (da auditoria):
- O GAE sabe ligar trecho ↔ Polyline (`CadSectionAssociation`, com direção) e já posiciona metragens no desenho. É a base para calcular a coordenada da anomalia.
- O GAD tem a metragem, a descrição e as capturas PNG das ocorrências (evidência `isPrimary`). As imagens ficam em pastas locais do GAD e não trafegam hoje para lugar nenhum.
- O GeoMap só aceita geometria pelo contrato de importação e não tem armazenamento de imagens nem endpoint de escrita.

**Decidido em 16/11/2026** ([DEC-ECO-0004](../decisoes/DEC-ECO-0004-anomalias-no-mapa.md)): posição calculada pelo GAE; pacote `.zip` com pontos e fotos, importado pelo botão do site (GADX 1.2 com `captureFile` opcional); intervalo como trecho destacado; vínculo pelo `occurrenceId` e pelo `FEATURE_ID` do tubo. Perguntas originais:
- quem calcula a coordenada;
- como a anomalia e a imagem chegam ao GeoMap (contrato novo ou versão nova do contrato atual);
- onde as imagens ficam guardadas;
- o identificador que liga anomalia, trecho e feição (D-04).

## 6. Melhorias internas autorizadas com o roadmap (autonomia, regra 5)
Pequenas, seguras e restritas a cada projeto. Cada uma vira uma Issue no repositório do projeto. Não dependem dos marcos.

| Projeto | Itens |
|---|---|
| GeoMap (Chat 01) | Atualizar a documentação desatualizada do contrato (GM-12); tabela de controle de migrations aplicadas (GM-03); persistir a origem da importação (GM-04); filtrar blocos anônimos `*U` na ponte (GM-15) |
| GAE (Chat 02) | Corrigir o README sobre compatibilidade 2024–2026 (GAE-02); remover caminhos de usuário Windows de `docs/evidence` (R-01) |
| GAD (Chat 03) | Criar README e documentação mínima (GAD-19); incluir `Cache\` no backup (GAD-11); tabela de versão de esquema SQLite (GAD-07) |

**Não autorizados sem nova decisão:**
- hospedagem e autenticação do GeoMap (GM-16, PEND-007);
- Shapefile (#50);
- curvas na ponte (#48), que depende de D-03;
- correção da pasta compartilhada do GAD (R-02), só se ela for adotada.

## 7. Sequência e dependências
```
M1 (GAD ‖ GAE) ──► M2 (monorepo) ──► M3 (spec → lib compartilhada → GAE/GAD → instalação)
                                         │
M4.1 decisão (pode correr em paralelo) ──┴──► M4.2 (Chat 01, em paralelo) / M4.3 (Chat 02, após M3) / M4.4
                                                                        │
                                                                        └──► M5 (anomalias no mapa; último)
Melhorias internas: em paralelo, a qualquer momento
```
O GAE e o GAD avançam em paralelo dentro do M1. O M2 exige M1 concluído nos três repositórios; o M3 exige o M2.

**Respostas do usuário (11/11/2026):**
- **Q-A:** sim, as anomalias devem aparecer no mapa (marcação na metragem; clique mostra a imagem do GeoAutoDocs). Sem prazo; fazer por último. → D-03 (b), M5 confirmado.
- **Q-B:** ninguém usa o GeoMap ainda; ele não está pronto. → M4 sem migração de dados de produção; R-07 cai para baixa.
- **Q-C:** pode arquivar as branches residuais. → passo M1.5.

## 8. Riscos do próprio roadmap
| Risco | Mitigação |
|---|---|
| Os agentes não conseguem escrever nos repositórios (P-1) | Autorização explícita do usuário em cada chat; plano B: o agente entrega patch e o usuário aplica |
| Teste manual no Civil 3D vira gargalo | Roteiros curtos (até 10 passos) por entrega; agrupar M1.2 + M1.3 numa única sessão de teste |
| Mesclar a fix do GAD (319 commits) introduz regressão | CI (M1.0) antes do merge; o usuário já usa essa build, então o risco real é o conflito de 1 arquivo |
| Instalação parcial na equipe recria combinações incompatíveis | M1.4 instala a mesma versão oficial em todos; M3 com capacidades torna seguras as combinações que sobrarem |

## 9. Como aprovar
Responda ao Chat 00 com uma das opções:
- **"Roadmap aprovado"** — aprova M1–M5 nesta ordem (M0 retirado), o monorepo com a emenda da regra 6 do protocolo (M2), as recomendações (D-01 opção a; D-02 opções a + c, com semântica de estado completo; D-03 opção b) e as melhorias internas da seção 6;
- **"Aprovado com ajustes: …"**;
- **"Não aprovado: …"**.

Em seguida faça o merge deste PR. O merge sozinho não conta como aprovação: a regra 3 exige aprovação explícita.
