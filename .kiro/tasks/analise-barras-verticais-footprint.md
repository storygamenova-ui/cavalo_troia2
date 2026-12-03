# Análise — Barras Verticais (Footprint), Clusters e Ticks

> Escopo: análise por leitura de código + aplicação dos pacotes autorizados.
> Data: 2026-11-27 (análise) · 2026-12-02 (P0 e P1 aplicados)
> Fonte principal: `VA MOD Garimpeir0_FK_Trader/js/javas_MOD_vanilla.js` (3917 linhas)
>
> Estado: **P0 e P1 aplicados.** P2–P4 aguardando autorização e serão expostos como
> preferências do usuário no modal de configurações.

Objetivo: registrar como as barras verticais com clusters (colunas do footprint com
tijolos Bid×Ask e mini profile lateral) são construídas, quais defeitos existem e qual
o raio de alcance de cada correção antes de autorizar qualquer mudança.

---

## 1. Pipeline de dados

```
preprocessData()            → normaliza candles do feed
  └─ processCandle()        → data[0].tick.unshift(tick)  + localStorage (3053)
       └─ indi() (2958)     → orquestra o frame
            ├─ drawVerticalVolume()   (826)  → profile esquerdo
            ├─ drawCandles()          (1052) → velas / eixo
            └─ drawHorizontalVolume() (1171) → tijolos + clusters laterais
                 ├─ produce candlesdata[] (por vela) e all_cd_info[]
                 ├─ renderDOMPanel()            (2510) → ladder / heatmap
                 ├─ renderOrderFlowAnalytics()          → CD / VWAP / Naked POC
                 └─ renderSignalHUD()                   → motor de sinais
```

Ponto central: `drawHorizontalVolume()` **não é só desenho** — é a camada de cálculo.
Ela produz `candlesdata`, `all_cd_info`, `pocmaxx`, `delta`, `candleAbsorptionType`,
`tickszero` e `odList`, consumidos por quatro módulos fora do footprint.

---

## 2. Achados

### A1 — "Volume" é contagem de cotações, não volume negociado
Cada item de `data[j].tick[]` é uma **cotação** (mensagem do websocket), não um negócio.
Não carrega quantidade nem lado. Todo nível do footprint soma `+1` por observação
(`convertedData[bucketKey].total++`, ~1249). Logo o histograma é TPO / tempo no preço,
e o POC significa "preço onde o fluxo de cotações passou mais tempo".
O servidor **já grava `bid` e `ask`** em `data/cryptoidx_ticks.jsonl` (bloco `record`
de `log_market_message` em `vamod_server.py`); o browser descarta, porque `newCandle`
guarda apenas `open/high/low/close`.

### A2 — Tick Rule aplicado no objeto errado
O algoritmo em ~1219-1252 é a regra correta (uptick/downtick/zero-tick, estilo Lee-Ready),
mas roda sobre cotações:
- preço repetido = ausência de negócio, e herda a direção anterior → viés artificial em
  mercado lateral;
- o primeiro tick usa regra diferente (`rawPrice >= open ? buy : sell`), misturando duas
  metodologias no mesmo candle;
- `provider_time` granular a ~200 ms: queda do stream reduz a contagem por nível sem que o
  mercado mude (a barra mede a conexão).

### A3 — Buy/Sell do profile esquerdo invertido no tempo
Em `indi()`, `allPrices` é montado percorrendo `data[i].tick[0..n]`, ou seja do **mais novo
para o mais antigo**. A comparação `p > allPrices[k-1]` compara cada preço com o tick
**mais novo**, não com o anterior — inverte o sinal. Além disso o primeiro tick do array
não entra em buy nem em sell. O resultado do profile divergência estruturalmente do
footprint, que percorre `i = dataticks-1 → 0` (ordem cronológica correta).

### A4 — Granularidade divergente entre os dois painéis
`effectiveTargetLevels` (~1214) força **14 níveis** no footprint quando
`details === 1 && (targetLevels === 0 || targetLevels > 20)`. As opções 40, 60 e
custom(100) colapsam em 14 no footprint, enquanto `indi()` usa `getTargetLevels()` cru
(~2982) e desenha 40/60/100 no profile. O comentário em `indi()` afirmando que os dois
displays são idênticos é falso.

### A5 — Não existe eixo de preço comum
- footprint: cada coluna normaliza o próprio `[high…low]` para `candleHeightPct`
  (`candleRowHeight`, 1349) → escala por vela;
- profile esquerdo: mapeia o range global do período (`rowHeight`, ~830-961);
- Naked POC: usa a escala de `all_cd_info[0]` para toda a largura
  (`orderflow_analytics.js:149`);
- VWAP: conecta pontos vindos de escalas diferentes (~186).

Consequência: as linhas de POC/VWAP/Naked POC são decorativas — não há Y compartilhado.

### A6 — Profile esquerdo encoberto por telas largas ✅ (corrigido no P1)
`volumeBarWidth = (W/100)*15/100` (807/831) e as colunas começam em
`leftMargin = 120` fixo (1071/1305), enquanto `drawVerticalVolume` roda **antes**
(ordem no `indi()`). Acima de ~800 px a barra máxima (15% de W) ultrapassa a margem e os
tijolos cobrem o profile. Os rótulos em `0.152·W` e `0.22·W` caem dentro da 1ª coluna.

### A7 — `cellH` quebra a altura fixa
`const cellH = Math.max(12, candleRowHeight - 1)` (1630). Quando `rowH < 13` (ex.: 10% de
900 px / 14 níveis ≈ 6,4 px), o mínimo de 12 px estoura a coluna. O `-1` deixa faixas de
1 px com a cor do corpo.

### A8 — Bugs pontuais
| Local | Problema |
|---|---|
| 841 | `minLength` compara com `maxLength` em vez do próprio `minLength` |
| 975 | `priceData[index][0] === data[0].close` compara string (`fmtPrice`) com number → a linha de preço atual nunca é desenhada |
| 3053 | `localStorage.setItem` sem `try/catch` com até 200 velas de ticks → risco de `QuotaExceededError` |
| ~1240 | `bucketSize` recalculado a cada frame → a coluna "pula" de largura |
| 1400-1402 | desempate de POC com `>=` deixa o POC no menor preço do nível empatado |

---

## 3. Raio de alcance (o que NÃO fica no footprint)

| Mudança | Também afeta |
|---|---|
| forma do `candlesdata` (níveis/buckets) | `dom_panel.js` (217, 300-345, 872), `signal_hud.js` (1788, 1966), `floating_chart.js` (690), recorder (~2059) |
| `all_cd_info` (delta, totalVol, stacked/trapped) | `signal_hud.js` (1845-1954), `orderflow_analytics.js`, `floating_chart.js` |
| `fmtPrice` / `getEffectivePrecision` (115/125) | chaves do profile **e** do DOM, `central_indicators.js:67`, `floating_chart.js:81` |
| `candleHeightPct` | `dom_panel.js:872` recalcula a linha do destaque do ladder a partir de `candlesdata[0].length` — qualquer mudança de `cellY`/`cellH` exige ajuste espelhado lá |
| `delta` / imbalance | motor de sinais → `/api/signal` → clicker da Binomo |
| `bid`/`ask` no tick | payload do `localStorage` (piora o risco de quota) e snapshot `/api/save-tick` → `data/vamod_backtest.jsonl` |

`data/cryptoidx_ticks.jsonl` (fonte do `backtest_engine.py` e do `signal_logger.py`)
**não** é afetado por mudanças no browser: ele é escrito pelo servidor a partir do stream
do proxy e já contém `bid`/`ask`.

---

## 4. Propostas priorizadas

Status: **P0 e P1 aplicados** · P2–P4 aguardando autorização
(AGENTS.md — nenhuma linha é alterada sem aprovação).

Regra de produto definida pelo usuário (2026-12-02): **P0 não é opcional** — são bugs, e
dois caminhos criariam divergência entre backtest e ladder. **P1–P4 são preferências** e
cada uma ganha um controle próprio no modal, para o usuário escolher o que usar.

### P0 — Pacote de risco baixo (não altera semântica de dados)
- [x] `841` — corrigir `minLength`
- [x] `975` — `Number(priceData[index][0]) === Number(data[0].close)`
- [x] `indi()` — inverter a comparação temporal do Buy/Sell (A3)
- [x] `1630` + `dom_panel.js:872` — `cellH` sem mínimo fixo, com o destaque do ladder ajustado no mesmo patch
- [x] `3053` — `try/catch` no `setItem`
Não toca em `delta`, POC, imbalance nem sinais.

### P1 — Layout do profile esquerdo (A6) — ✅ APLICADO (2026-12-02)
`leftMargin` passou a derivar da largura real do profile; rótulos reposicionados.
- [x] `vamodProfileGutter(viewW)` (~190) — fonte única de `barUnit`, `labelMax` e `gutter`
- [x] `drawVerticalVolume` (~976) e `mousemove` (~949) usam `barUnit`; o gatilho de hover usa `labelMax`
- [x] rótulos do POC (~1095-1102) e tooltip de hover (~1192-1206) presos a `labelMax`
- [x] `leftMargin` em `drawCandles` (~1243) e `drawHorizontalVolume` (~1606)
- [x] controles no modal: **Largura Profile (%)** (`profile_width_pct`, 8–30, default 15) e
      **Margem Automática** (`profile_auto_margin`, default ligado; desligado = 120 px legado)

Antes: barra máx. = 0,15·W com margem fixa de 120 px → overlap a partir de ~800 px.
Depois (W=1200, 15%): barra máx. 180 px, gutter 322 px. Com 8%: gutter 196 px.

#### Contrato de preferências — `vamodOpts`
Um único JSON em `localStorage['vamod_opts']`, lido na carga e gravado por
`saveVamodOpts()`. Chaves futuras não exigem migração.
Expõe `window.vamodOpts`, `window.saveVamodOpts`, `window.vamodProfileGutter`.

| Chave | Status | Valores |
|---|---|---|
| `profileWidthPct` | ✅ P1 | 8–30, default 15 |
| `profileAutoMargin` | ✅ P1 | bool, default `true` |
| `priceAxis` | pendente P2 | `'candle'` / `'global'` |
| `granularity` | pendente P3 | `'fixed14'` / `'config'` |
| `tickSide` | pendente P4 | `'tickRule'` / `'quoteRule'` |

Sem carimbo do modo ativo nos sinais/candles gravados, backtests de P4 não são
comparáveis entre si.

### P2 — Eixo de preço global (A5)
Grid único compartilhado entre footprint, profile, POC, VWAP e Naked POC.
Maior ganho analítico e maior superfície de mudança.

### P3 — Unificar granularidade (A4)
Duas direções com escopos muito diferentes:
- profile seguir os 14 níveis do footprint → efeito apenas visual;
- footprint seguir `getTargetLevels()` → `candlesdata` passa a ter centenas de níveis e
  contamina DOM, HUD, gráfico flutuante e detecção de absorção.

### P4 — Bid/Ask real (A1/A2)
Gravar `bid`/`ask` no tick e trocar o Tick Rule pela quote rule onde houver book.
Muda `delta`/imbalance → muda quando o HUD dispara sinal.

---

## 5. Não verificado

- Nenhum build, teste automatizado ou execução do app foi rodado nesta análise.
- P1: só verificação estática (`node --check`, `grep` de literais remanescentes e a
  aritmética do gutter em Node). O resultado **visual no browser não foi inspecionado**.
- P1: `candleWidth` tem piso de 28 px — com gutter grande e `periodValue` alto as velas
  podem encostar na borda direita (pré-existente, agora mais visível).
- Números de linha conferem com o arquivo no estado atual; podem deslocar com edições.
- Não foram medidos CPU/FPS do `drawHorizontalVolume` nem o tamanho real do payload no
  `localStorage`.
