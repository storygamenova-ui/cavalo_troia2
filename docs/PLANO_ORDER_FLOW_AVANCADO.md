# Plano de Implementação — Order Flow Avançado (Absorção, Divergência, Stacked Imbalance)

## Objetivo
Melhorar a leitura da vela no VAMOD adicionando três métricas de order flow
usadas pelos players avançados, sem depender de dados que a Binomo pode não expor:

1. Absorção orientada a resultado (volume alto + preço não anda).
2. Divergência delta × preço (topo/fundo sem confirmação de delta).
3. Stacked imbalance diagonal (3:1 entre níveis adjacentes).

## Princípios
- Uma tarefa por vez, com aprovação explícita antes de cada uma.
- Arquiteto define spec; agente implementa; revisão antes de commit.
- Nada altera score/timing existente sem aprovação separada.
- Tudo em shadow mode primeiro (telemetria, sem impacto operacional).

## Fase 1 — Absorção Orientada a Resultado
- Arquiteto: define regra (volume >= X * média E |preço final - preço inicial| <= Y pips).
- Agente: implementa em javas_MOD_vanilla.js, flag `absorptionResult`.
- Critério de aceite: flag aparece no HUD quando condição é atendida.
- Status: pendente.

## Fase 2 — Divergência Delta × Preço
- Arquiteto: define regra (novo high/low mas delta não confirma).
- Agente: implementa detecção de divergência bearish/bullish.
- Critério de aceite: flag visual (⚠️) quando divergência detectada.
- Status: pendente.

## Fase 3 — Stacked Imbalance Diagonal
- Arquiteto: define regra (ask nível N vs bid nível N+1, ratio >= 3:1, 3+ níveis).
- Agente: implementa cálculo diagonal e flag "stacked".
- Critério de aceite: flag aparece quando 3+ níveis consecutivos atendem.
- Status: pendente.

## Ordem de Execução
1. Fase 1 → 2. Fase 2 → 3. Fase 3
Cada fase só inicia após aprovação explícita da anterior concluída.

## Riscos
- Sem Bid/Ask real, absorção e imbalance usam fallback por posição de preço (menos preciso).
- Heatmap de liquidez e iceberg/MBO ficam fora do escopo (dependem de dados de book).
