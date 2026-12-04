# Padrão de escrita das profundidades em campo

Folha curta para a equipe de campo (pedido do usuário, 04/12/2026). O GeoAutoEngine lê a profundidade da descrição (DESC) do ponto. Quando a escrita foge do padrão, a profundidade se perde. Desde 04/12/2026, o relatório da exportação aponta esses casos como **PARECE_PROFUNDIDADE**.

## O formato

```
<REDE><PROFUNDIDADE>D<DIÂMETRO>
```

- **REDE:** o código da rede, da tabela abaixo.
- **PROFUNDIDADE:** em metros, com duas casas (`1.20` ou `1,20`).
- **D + DIÂMETRO:** em milímetros. É opcional, mas ajuda a escolher o tubo certo quando dois tubos se encontram.

| Escrito | O GAE entende |
|---|---|
| `AP1.20D300` | Águas pluviais, 1,20 m, diâmetro 300 |
| `ES0.85D150` | Esgoto sanitário, 0,85 m, diâmetro 150 |
| `AF0.60` | Água potável, 0,60 m |
| `NI0.83` | Rede não identificada, 0,83 m |
| `CXAP1.50` | Profundidade da **caixa** (não é do tubo) |

## Códigos das redes

| Código | Rede |
|---|---|
| `AP` | Águas pluviais |
| `ES` ou `E` | Esgoto sanitário |
| `EI` | Esgoto industrial |
| `AF` ou `AFT` | Água potável |
| `EL` | Rede elétrica |
| `TL` ou `TEL` | Telefone |
| `FB` | Fibra óptica |
| `GAS` | Gás |
| `NI` | Não identificada |

## O GAE já corrige sozinho

- Letra minúscula: `ap1.20d300`.
- Vírgula no lugar do ponto: `AP1,20D300`.
- Espaço depois do código da rede ou antes do D: `AP 1.20 D 300`.
- `Ø` no lugar do D (`AP1.20Ø300`) e `DN` separado por espaço (`AP1.20 DN300`).

## Evite (a profundidade se perde)

| Não escreva | Escreva |
|---|---|
| `TUBO AP 1.20` | `AP1.20` |
| `PROF=1.20` / `PROF AP 1.20` | `AP1.20` |
| `1.20 AP` (número antes da rede) | `AP1.20` |
| `E 1.20` (com espaço depois do E) | `E1.20` |
| `AP-1.20` | `AP1.20` |
| Duas profundidades no mesmo ponto | Um ponto para cada profundidade |

## Lembretes

- **A linha do tubo** tem que passar presa no **NODE** do ponto (OSNAP NODE), com um vértice ali. Ponto no meio de um trecho sem vértice não vale (`NO_TRECHO_SEM_VERTICE` no relatório).
- **`G` e `PT`** são ignorados de propósito.
- **Caixas e PVs** (`CXAP1.50`) guardam a profundidade da caixa, não a do tubo.
- **Onde conferir:** o arquivo `…-profundidades-diagnostico.csv`, gravado ao lado do pacote pelo `GEOAUTO3GEOMAPEXPORT`. As linhas `PARECE_PROFUNDIDADE` são as que precisam de correção na escrita.
