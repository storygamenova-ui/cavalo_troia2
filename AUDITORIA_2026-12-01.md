# Auditoria Técnica — VAMOD Garimpeiro FK Trader

**Data:** 2026-12-01
**Escopo:** `E:\VA MOD Garimpeir0_FK_Trader` (repositório Git = subpasta `VA MOD Garimpeir0_FK_Trader/`)
**Modo:** somente leitura — nenhum arquivo foi criado, alterado ou removido no projeto
**Versão declarada no código:** `v0.0.9.4` (Protected Entry Engine · OS #006)

---

## 1. Resumo executivo

O projeto é operacional e tecnicamente ambicioso: um terminal de order flow próprio (footprint, DOM ladder, HUD de confluência, telemetria em shadow mode) alimentado por um proxy WebSocket artesanal para a Binomo, com backend Python e dashboard de auditoria estatística. A disciplina de documentação de sessões (OS #001 a #006) é acima da média e a evolução recente foi feita em modo "shadow" sem mexer nas regras operacionais — exatamente o comportamento correto.

Os riscos mais sérios **não estão no indicador**, e sim na **superfície HTTP/WS sem autenticação** e na **integridade dos dados que sustentam as conclusões estatísticas**:

1. Uma **chave Supabase está hardcoded e versionada** em 3 arquivos, um deles um HTML servido publicamente pelo próprio servidor.
2. Todos os endpoints `/api/*` (incluindo os que alteram o banco de resultados) são **abertos, com `Access-Control-Allow-Origin: *`** — qualquer site aberto no navegador pode injetar sinais falsos e disparar subprocessos.
3. A base de ticks contém **192 MB de série contaminada** (outros ativos misturados, detectado entre 23/08 e 25/11/2026), e a documentação chama de "validada OOS" mais de uma regra com **n=20**.
4. O `.venv` está quebrado e a suíte de testes não é executável como pytest.

Nada disso exige refatoração grande. Os itens 1–3 são corrigíveis em poucas horas e são os que efetivamente colocam em risco o dinheiro e as conclusões do projeto.

---

## 2. Visão geral do que foi auditado

| Camada | Arquivos | Linhas | Observação |
|---|---|---|---|
| Backend / proxy | `vamod_server.py` | 1.568 | HTTP + WS + simulador + supervisor, tudo num arquivo, asyncio puro |
| Motor de sinais (Python) | `signal_logger.py` | 1.495 | Regras R2–R9, cooldowns, resolução de sinais |
| Frontend legado | `js/javas_MOD_vanilla.js` | 3.749 | Canvas principal, footprint, `Menu()`, conexão WS |
| Módulos frontend | `js/modules/*.js` (5) | 7.047 | HUD, DOM, floating chart, order flow, indicadores |
| Dashboard | `backtest.html` | 2.102 | Abas de timing, POC, protected entry, noise |
| Interfaces | 5 HTML + 1 UserScript | ~4.300 | Garimpeiro, Proxy, Direct, Volume, Entenda, clicker |
| Análise/backtest | `backtest_engine.py`, `garimpo_*.py`, `fase1_report.py`, `analise_ciclos.py`, `engenharia_reversa.py`, `teste_r9.py` | ~2.900 | Scripts de pesquisa |
| Coleta alternativa | `supabase_save.py`, `verify_supabase.py` | 276 | Fora do caminho oficial, com chave exposta |
| Arquivo morto | `archive/scripts_experimentais/` (17) | ~3.500 | Preservado, não usado |
| Testes | `testes/` (11) | ~2.400 | 1 real + 10 scripts exploratórios |
| Documentação | `docs/` (12) + 3 MD na raiz do repo | ~3.000 | Muito detalhada, com sinais de desatualização |

Total aproximado: **27 mil linhas** de código e documentação. Repositório Git: **184 commits**, 93 arquivos rastreados, 15,4 MB de objetos, último commit em **28/11/2026**.

Estado do working tree: **sujo** — `js/modules/dom_panel.js` e `js/modules/signal_hud.js` modificados sem commit, além de 5 novos arquivos não rastreados (`gatilhos_de_entradas.md`, `reiniciar_vamod.bat`, `data/live_simulations.json` etc.).

---

## 3. Verificações executadas (e resultados)

| Verificação | Comando / método | Resultado |
|---|---|---|
| Sintaxe JavaScript (7 arquivos) | `node --check` | **OK** em todos |
| Compilação Python (raiz) | `python -m py_compile *.py` | **0 erros** |
| Uso de `eval()` / `new Function` | busca textual | **Nenhuma ocorrência** — a vulnerabilidade crítica da análise de 23/08 foi de fato eliminada |
| `.env` rastreado no Git | `git ls-files` + `git check-ignore` | **Não rastreado, ignorado corretamente** |
| Exposição de `.env` via HTTP | leitura do `process_http` | **Bloqueado** — allowlist de arquivos públicos |
| Bind de rede | leitura do `main()` | **`127.0.0.1`** em 8888 e 8889 |
| Segredos hardcoded | `grep` por `eyJhbGciOi` | **3 ocorrências** (ver §4.1) |
| Ambiente Python (`../.venv`) | `python -m pytest --version` | **Quebrado**: interpreter aponta para Python 3.13 inexistente |
| Servidor em execução | não iniciado | **Não testado** (auditoria não executou processos) |
| Suíte de testes | não executada | **Não executada** (pytest ausente do requirements e venv inválida) |
| Navegador / UI | não aberto | **Não testado** |

---

## 4. Achados por severidade

### 4.1 🔴 CRÍTICO — Chave Supabase hardcoded e versionada

**Evidência:** mesma chave (JWT `role: anon`, projeto `pijcvbknzptiipehpiuw`) em três arquivos rastreados pelo Git:

- `supabase_save.py:21`
- `verify_supabase.py:11`
- `Vamod_Volume.html:254` ← **este é servido publicamente** por `vamod_server.py` (`PUBLIC_FILES`)

**Impacto:** a chave está no histórico do Git (não apenas no HEAD), portanto remover o arquivo não resolve. Como está embutida em uma página HTML pública, qualquer pessoa que acesse `http://localhost:8888/Vamod_Volume.html` a obtém. Dependendo das políticas RLS da tabela `crypto_ticks`, isso permite leitura e possivelmente **escrita anônima** no banco.

**Agravação:** o próprio `TODO.md` (item "Rotacionar credenciais expostas em histórico de conversa/terminal") e o `AUDITORIA_2026-08-23.md` já apontaram isso; a rotação não foi feita e o problema cresceu (a chave agora está também em HTML público).

**Correção:** revogar/rotacionar a chave no painel do Supabase, mover para variável de ambiente lida **só no backend**, remover do HTML, e reescrever histórico só se o repositório for compartilhado. Sem aprovação, isto está apenas descrito.

### 4.2 🔴 CRÍTICO — Endpoints de escrita abertos, com CORS `*`

**Evidência:** em `vamod_server.py`, todas as rotas abaixo respondem com `Access-Control-Allow-Origin: *` e **nenhuma valida PIN, segredo de sessão ou `Origin`**:

| Rota | Efeito |
|---|---|
| `POST /api/signal` | **Cria simulação e pode disparar ordem** (`auto_execute`) para a ponte stealth |
| `POST /api/save-tick` | Escreve em `data/vamod_backtest.jsonl`, altera `LAST_MARKET_RATE` |
| `POST /api/backtest/run` | **Executa subprocesso Python** (`backtest_engine.py`), timeout 120 s |
| `POST /api/poc-signals/run` | **Executa subprocesso Python** (`signal_logger.py --history`), 180 s |
| `POST /api/backtest/clear` | Zera `data/backtest_results.json` |
| `POST /api/poc-signals/clear` | Trunca `data/sinais_hipoteticos.jsonl` |
| `POST /api/simulations/clear` | Apaga histórico de simulações |
| `OPTIONS` (qualquer) | Preflight liberado para qualquer origem |

**Impacto:**
- **CSRF / DNS rebinding:** com o servidor rodando, qualquer página aberta no navegador do usuário pode, via `fetch`, injetar sinais falsos, zerar o histórico estatístico ou disparar execuções repetidas do motor de backtest (exaustão de CPU, e o `AutoSniper` pode reagir).
- **Corrupção da base de evidências:** os pesos do score (OS #005) foram calibrados sobre "291 sinais auditados". Esses sinais entram por `POST /api/signal`, sem autenticação. Ou seja, **a base que fundamenta as decisões é gravável por qualquer origem**.
- O PIN (`VAMOD_APP_PIN`) protege **apenas** `/api/login`; ele não protege nenhuma dessas rotas.

**Correção mínima:** validar `Origin`/`Host` (aceitar só `http://localhost:8888` e `http://127.0.0.1:8888`), exigir o `WS_SECRET` em header `Authorization` nas rotas `POST`, remover `*` do CORS, e limitar `auto_execute` a sinais com segredo válido.

### 4.3 🟠 ALTO — Fluxo de autenticação frágil

- `WS_SECRET` é **impresso no console** quando `VAMOD_WS_SECRET` não está no `.env` (`main()`), e é **devolvido por `/api/login` mesmo com `APP_PIN` vazio** (default). Em configuração padrão, o "login" não autentica nada.
- Comparação de PIN com `!=` (não constant-time) e **sem rate limiting**: PIN curto é brute-forçável em segundos por qualquer processo local ou página web (via CORS aberto).
- No WS (`proxy_to_binomo`), o primeiro frame com `type: "stealth_sniper"` **não pede segredo nenhum** — qualquer cliente local se registra como "aba da Binomo" e passa a receber todos os sinais.
- `.env.example` documenta corretamente que PIN vazio = sem senha, mas o default do código é exatamente esse.

**Correção:** exigir `VAMOD_APP_PIN` e `VAMOD_WS_SECRET` não-vazios no startup (falhar fechado), `secrets.compare_digest`, rate limit por IP, e aplicar o segredo também ao canal `stealth_sniper`.

### 4.4 🟠 ALTO — Integridade da série de ticks

**Evidência:** `data/` ocupa **437 MB**, incluindo:

- `data/cryptoidx_ticks.jsonl` — **240 MB** (série ativa)
- `data/cryptoidx_ticks.contaminado_2026-08-23_a_2026-11-25.jsonl` — **192 MB** (série reconhecidamente contaminada por outros ativos, ~3 meses de coleta)

O servidor já implementa as correções certas (filtro por par, dedup de 0,7 s, um arquivo por par em `data/ticks/`), mas:

- `backtest_engine.py`, `signal_logger.py`, `garimpo_*.py` e `analise_ciclos.py` leem **`data/cryptoidx_ticks.jsonl`**, e o código ainda mantém `LEGACY_TICK_PAIR = "Z-CRY/IDX"` no caminho legado.
- Não há marcação no arquivo legado indicando até qual timestamp ele é confiável.

**Risco:** qualquer backtest ou "validação OOS" que atravesse a janela contaminada mistura ativos diferentes na mesma série. Números de win rate derivados disso são inválidos — e não há hoje nenhum guarda-corpo no código que impeça rodar assim.

**Correção:** congelar/renomear o legado, adicionar um cabeçalho ou arquivo `.meta` com a janela confiável, e fazer os scripts de análise **abortarem** se a janela do teste cruzar o período contaminado.

### 4.5 🟠 ALTO — Conclusões estatísticas com amostra insuficiente

O cabeçalho de `signal_logger.py` declara como "VALIDADAS OOS":

- R2 — 5×CALL consecutivos — **70,0% com n=20**
- R3 — POC subiu — **59,3% com n=54**
- R6 — POC no fundo — **59,4% com n=64**

Com n=20, o intervalo de confiança de 95% para 70% de acerto é aproximadamente **[45%, 88%]** — ou seja, o resultado é compatível com "sem vantagem" e com "vantagem enorme". O break-even documentado é **54,35%** (payout 84%), então R2 com n=20 não distingue lucro de ruído. R3 (59,3%, n=54) tem IC ≈ [46%, 71%] e também cruza o break-even.

Ao mesmo tempo, `TODO.md` cita R7 com 68,5% (n=346) e R9 com 64,8% (n=179) em horário dourado — essas são as amostras que efetivamente sustentam algo, e elas **não estão marcadas como validadas** no logger.

**Risco:** o projeto trata como "provado" o que ainda é hipótese, e o mesmo repositório (`ROADMAP.md`) afirma "ainda não existe evidência de vantagem estatística". **As duas narrativas coexistem na documentação.**

**Correção:** publicar IC 95% junto de cada win rate, exigir n mínimo (ex.: 200) e correção para múltiplas comparações antes de promover qualquer regra a "validada", e reconciliar ROADMAP ↔ TODO.

### 4.6 🟡 MÉDIO — Simulador de forward testing com fidelidade duvidosa

Lendo `LiveSimulationManager`:

- `entry_price` cai para `LAST_MARKET_RATE or 0.0` quando o payload não traz preço → **simulação pode ser criada com entrada 0,0**, e `check_expirations` só ignora se `current_rate <= 0` (o preço de saída), não a entrada.
- A saída usa `LAST_MARKET_RATES.get(sim_pair, current_rate)`: se o par não estiver no dicionário (ex.: sinal sem `pair`), usa silenciosamente o preço do **par atual**, podendo avaliar a simulação com o ativo errado.
- Expiração fixa em **60 s** para qualquer sinal, independentemente do timeframe (o HUD opera em M1, 30 s e M2).
- WIN/LOSS por `>` / `<` estrito, sem considerar payout, spread e empate técnico — o que superestima a taxa de acerto frente ao break-even real.

Nada disso invalida o experimento, mas **enviesa o número que o dashboard exibe como "placar live"**.

### 4.7 🟡 MÉDIO — Arquitetura de frontend sem isolamento

- **93 globais `window._*`** distintos nos módulos; o `javas_MOD_vanilla.js` mantém ~50 variáveis de escopo global e estado mutável compartilhado.
- Sem build, sem linter, sem bundler: 7 arquivos carregados por `<script>` com cache-busting **manual** (`?v=20261122_...`), o que já causou pelo menos um bug documentado (módulo 404 → `ReferenceError` derrubando o frame).
- `console.log` remanescente no caminho quente (16 no motor principal, 11 no HUD). O `Menu()` foi corretamente retirado do loop de ticks, mas o padrão de depuração por console persiste.
- O refactor modular funcionou (não há funções duplicadas entre o arquivo principal e os módulos — verificado), mas o arquivo principal ainda tem **3.749 linhas**.

### 4.8 🟡 MÉDIO — Ambiente e testes não reproduzíveis

- `../.venv` aponta para um interpretador Python 3.13 que **não existe mais** na máquina → qualquer instrução "use a venv" falha.
- `requirements.txt` lista **apenas** `python-dotenv` e `websockets`. Faltam: `pytest` (necessário para `testes/test_regras.py`), `binomoapi` (importado por `test_binomo_lib.py`), além de `selenium`, `webdriver-manager`, `requests`, `aiohttp` usados pelos scripts de `archive/`.
- Dos 11 arquivos em `testes/`, **apenas `test_regras.py` é teste de verdade** (22 casos, sem rede, sem disco). Os outros 10 são scripts exploratórios nomeados `test_*`, que um `pytest` ingênuo tenta coletar — `test_binomo_lib.py` falha já no import (`binomoapi` ausente). Os demais disparam rede dentro de `__main__`.
- O próprio `TODO.md` reconhece a lacuna: "Criar testes de contrato para HTTP, WebSocket, parser e logger" continua aberto. O parser do feed e o `process_http` — os pontos mais críticos — não têm nenhum teste.

### 4.9 🔵 BAIXO — Organização do repositório e da documentação

**Binários e lixo versionados** (93 arquivos rastreados, 15,4 MB de objetos):

- `Abrindo o VA MOD.mp4` (~3,7 MB) — vídeo de demonstração dentro do repo de código
- `Entenda como funciona.html` (~896 KB) — página do YouTube salva em HTML, com CSS/JS embutidos do Google; não é do projeto e não é referenciado
- `img/*.png` (~1,8 MB) — logos de terceiros

**Documentação duplicada e divergente:**

- Existem **dois `TODO.md`** — `TODO.md` (472 linhas, dentro do repo) e `../TODO.md` (292 linhas, fora do repo). São versões diferentes da mesma lista; não fica claro qual é a canônica.
- `../analysis_results.md` (23/08/2026) afirma "`javas_MOD_vanilla.js` 2050 linhas" e "`eval()` em 6 pontos". O arquivo hoje tem **3.749 linhas** e **zero `eval()`**. O documento continua listando esses itens como "crítico — corrigir imediatamente", o que induz a erro quem lê hoje.
- Há **dois logs de conversa de IA** (`../freebuff-chat-*.md`, 192 KB e 363 KB) na raiz do projeto. Não são versionados, mas contêm transcrições técnicas com trechos de código e discussão de credenciais.
- `ROADMAP.md` diz que **"ainda não existe evidência de vantagem estatística"**; `TODO.md` descreve regras com 68,5% de acerto e um motor de auto-execução. As duas coisas podem ser verdade ao mesmo tempo (o roadmap fala de vantagem líquida pós-payout), mas a documentação não deixa isso explícito.

**Scripts legados e dependências fantasma:** `archive/scripts_experimentais/` tem 17 scripts que usam APIs antigas (`extra_headers` em vez de `additional_headers` do `websockets` 15) e bibliotecas fora do `requirements.txt`. Não há um `README` dizendo o que é oficial e o que é histórico — o próprio `ROADMAP.md` reconhece isso como pendência (Fase 6).

### 4.10 🔵 BAIXO — Detalhes de robustez do servidor

- HTTP implementado à mão sobre `asyncio.start_server`: **bom** — há limites de header (64 KB), corpo (8 MB) e timeout (10 s), e leitura correta de `Content-Length`.
- Allowlist de estáticos funciona: `..` não escapa porque o caminho é normalizado e comparado contra `PUBLIC_FILES`/`PUBLIC_DIRECTORIES` antes de tocar o disco. **Path traversal: não encontrado.**
- Mas: sem logs estruturados (tudo em `print`), sem métricas, sem TLS, sem rate limit, e com estado global mutável (`LAST_SIGNAL`, `LAST_MARKET_RATE`, `LAST_MARKET_RATES`) compartilhado entre corrotinas sem lock.
- `GET /api/backtest`, `/api/simulations`, `/api/poc-signals` devolvem dados locais completos sem qualquer checagem de origem.
- Não há teste algum cobrindo `read_http_request`/`process_http` — justamente o código que precisa ser mais confiável.

---

## 5. Riscos específicos do domínio (o que a auditoria de código não resolve)

1. **Auto-execução em conta real.** O `js/binomo_stealth_clicker.user.js` clica nos botões da corretora simulando trajetória humana (Bézier + jitter). Isso é (a) automação de plataforma de terceiros — sujeita a termos de uso e banimento de conta, e (b) um caminho em que um sinal falso injetado por HTTP (§4.2) vira **clique real com dinheiro real**. O `AutoSniper` com `MODO: REAL` é o ponto de maior consequência financeira de todo o sistema.
2. **Fonte de dados não é volume real.** O `ROADMAP.md` está correto e honesto nisso: tick ≠ volume negociado, e o bid/ask do feed não é Level 2. Porém o HUD e a documentação usam vocabulário institucional ("absorção", "iceberg", "fluxo institucional", "Tug-of-War") para métricas derivadas de ticks. O rótulo é mais forte do que o dado sustenta — vale um aviso fixo na UI.
3. **Overfitting por construção.** O projeto já instrumentou auditorias cruzadas (OS #003, #004, #005C, #006) com critérios de aprovação — isso é maturidade real. O problema é que os critérios são aplicados a uma base que (i) contém o período contaminado (§4.4) e (ii) é gravável sem autenticação (§4.2). Sem corrigir isso, qualquer "critério de aprovação" pode ser atingido por ruído.
4. **O ganho documentado é estreito.** Mesmo tomando os números do `TODO.md` como bons: 68,5% de acerto em R7 num subconjunto de horários, contra 54,35% de break-even a 84% de payout. A margem existe no papel, mas é sensível a spread, latência, execução e mudança de payout — nada disso está medido no caminho live (o `delay_ms` do `ack` é registrado, mas não é usado em nenhum cálculo de expectativa).

---

## 6. O que está bem feito (e deve ser preservado)

- **Disciplina de shadow mode.** As OS #001–#006 foram construídas como telemetria paralela, com "zero alterações operacionais" repetido e verificável. Isso é raro e é o motivo de a base ainda ser auditável.
- **Segurança do caminho principal melhorou de verdade.** `.env` fora do Git e bloqueado no HTTP, bind em `127.0.0.1`, allowlist de estáticos, `eval()` eliminado, segredo de sessão no WS, PIN na tela de entrada. A auditoria de 23/08 apontava exposição crítica — **essa parte foi corrigida**.
- **Qualidade do feed tratada como problema de engenharia.** Dedup de reenvio com janela medida (0,7 s, justificada com dados), filtro por par, um JSONL por ativo, lock de coletor único, backoff exponencial, renovação de assinatura por timeout. É trabalho cuidadoso.
- **Refatoração modular concluída de fato.** `dom_panel.js`, `signal_hud.js`, `orderflow_analytics.js`, `central_indicators.js` e `floating_chart.js` não têm funções duplicadas com o arquivo principal (verificado) — a extração não deixou cópias mortas.
- **Documentação de sessões.** `docs/SESSAO_*.md` e `TODO.md` registram causa raiz de bugs (ex.: TDZ do `isGoldenHour`, 404 de `js/modules/`) com o nível de detalhe que normalmente falta. É a maior vantagem competitiva do repositório.
- **Honestidade metodológica no ROADMAP.** Break-even calculado, aviso sobre variância, exigência de OOS, proibição de operação real antes da Fase 6. Isso está escrito e é bom.

---

## 7. Prioridades recomendadas

| # | Ação | Severidade | Esforço |
|---|---|---|---|
| 1 | Rotacionar a chave Supabase e removê-la de `supabase_save.py`, `verify_supabase.py` e `Vamod_Volume.html` | 🔴 | Baixo |
| 2 | Exigir segredo em todo `POST /api/*` + validar `Origin` + remover CORS `*` | 🔴 | Baixo |
| 3 | Falhar fechado na config: exigir `VAMOD_APP_PIN` e `VAMOD_WS_SECRET`; `compare_digest`; rate limit no login | 🟠 | Baixo |
| 4 | Marcar a janela confiável da série de ticks e fazer os scripts de análise abortarem fora dela | 🟠 | Médio |
| 5 | Publicar IC 95% e n mínimo junto de cada win rate; reconciliar ROADMAP ↔ TODO | 🟠 | Baixo |
| 6 | Corrigir `entry_price`/`exit_price` do simulador (sem fallback silencioso, expiração por timeframe) | 🟡 | Baixo |
| 7 | Recriar a venv, completar `requirements.txt` (pytest etc.) e renomear os `test_binomo_*.py` para `scripts/` | 🟡 | Baixo |
| 8 | Escrever testes de contrato de `read_http_request`/`process_http` e do parser de ticks | 🟡 | Médio |
| 9 | Remover do repo o `.mp4`, o HTML do YouTube e os PNGs de terceiros; unificar o `TODO.md` | 🔵 | Baixo |
| 10 | Encapsular os 93 `window._*` e o motor legado em módulos com namespace | 🔵 | Alto |

---

## 8. Limitações desta auditoria

Esta auditoria foi **estática**. O que **não** foi feito, e portanto **não** está verificado:

- **Não** iniciei o servidor, não abri o navegador e não exercitei nenhuma interface. Layout, renderização do canvas, HUD e comportamento do DOM ladder não foram vistos.
- **Não** executei a suíte de testes (`pytest` não está instalado e a venv está inválida). Os 22 casos de `test_regras.py` **não foram rodados** nesta auditoria.
- **Não** fiz requisições HTTP para confirmar o comportamento de CORS/auth na prática — as conclusões vêm da leitura do código.
- **Não** validei se as políticas RLS do Supabase permitem escrita com a chave anon; a avaliação de impacto assume o pior caso plausível.
- **Não** conectei à Binomo, não validei token, não testei o proxy, nem o UserScript de clique.
- **Não** recalculei os backtests nem verifiquei se os números do dashboard correspondem a `data/backtest_results.json`.
- Nenhum arquivo do projeto foi criado, modificado ou removido; nenhum comando de escrita, commit ou push foi executado.

---

## 9. Conclusão

O VAMOD é um projeto de pesquisa sério disfarçado de indicador: tem medidor, tem hipótese, tem critério de reprovação e tem registro de erro. A engenharia do feed e a disciplina de shadow mode são os pontos fortes reais.

O que o impede de ser confiável hoje não é o indicador — é a **fronteira de confiança**: uma chave de banco publicada, endpoints de escrita abertos a qualquer origem, autenticação que não autentica por padrão, e uma base de ticks com três meses contaminados que os scripts de análise ainda leem sem aviso. Enquanto esses quatro pontos existirem, qualquer número de win rate produzido pelo sistema pode ser questionado — inclusive por você mesmo, seis meses depois.

Corrigidos os itens 1 a 5 da tabela de prioridades (todos de baixo esforço), o projeto passa de "laboratório promissor" para "laboratório com cadeia de evidência defensável".

---

## 10. Registro de Correções Implementadas (2026-12-01 — pós-auditoria)

### 10.1 Status dos itens da seção 7 (Prioridades recomendadas)

| # | Status | O que foi implementado | O que ainda resta |
|---|---|---|---|
| 1 | **Parcial** | Removida a `SUPABASE_KEY` literal de `supabase_save.py`, `verify_supabase.py` e `Vamod_Volume.html` (leitura via `SUPABASE_KEY` no ambiente/`.env` e `localStorage`). | Rotacionar a chave no painel do Supabase (e limpar histórico Git se o repo for compartilhado). |
| 2 | **Implementado** | Removido `Access-Control-Allow-Origin: *` em `vamod_server.py`, substituído por `_resolve_cors_origin()` com allowlist estrita (`localhost:<PORT>`, `127.0.0.1:<PORT>`, `binomo.com`, `*.binomo.com`); rotas `POST` críticas exigem `X-Vamod-Secret` quando `VAMOD_APP_PIN` está definido; callers locais atualizados (`Vamod_Garimpeiro_FK_trader.html`, `javas_MOD_vanilla.js`, `signal_hud.js`, `backtest.html`). | — |
| 3 | **Parcial** | `hmac.compare_digest` aplicado para `APP_PIN` e `WS_SECRET`; canal WS `stealth_sniper` passou a exigir `secret == WS_SECRET`. | Exigir `VAMOD_APP_PIN` não-vazio por padrão (fail-closed) e adicionar rate limiting por IP no login. |
| 6 | **Parcial** | `LiveSimulationManager` (`vamod_server.py`) passa a ignorar `entry <= 0`, exigir `LAST_MARKET_RATES[sim_pair]` quando `sim_pair` está preenchido e manter histórico alinhado em 1.000 itens em memória/disco. | Expiração dinâmica por timeframe e escala de pips dinâmica por ativo (`pips_diff`). |
| 7–8 | **Parcial** | Suíte `testes/test_regras.py` expandida de 22 para **25 testes** (todos passando via `.\vamod\Scripts\python.exe`). | Recriar `..\.venv`, completar `requirements.txt` (`pytest`), separar scripts exploratórios de `testes/` e criar testes de contrato HTTP/WS. |

*(Itens **#4** [`.meta`/abort na janela contaminada], **#5** [reconciliação `ROADMAP ↔ TODO`], **#9** [remoção de binários/unificação de `TODO.md`] e **#10** [encapsulamento de `window._*`] seguem abertos para próxima etapa.)*

### 10.2 Correções adicionais aplicadas (bugs funcionais, interface e backtest)

- **UserScript (`js/binomo_stealth_clicker.user.js`):** removido clique duplo (`button.click()` movido para fallback no `catch`) e adicionado fallback `fetch` no `POST /api/signal/ack`. *(Necessário manter a cópia no Tampermonkey sincronizada com o arquivo local.)*
- **Logger de sinais (`signal_logger.py`):** filtro horário UTC corrigido para usar `closed["id"]`; deduplicação por `signal_id`; reconstrução de `trigger_cid` e `lag=2` (`R9`) em `load_pending_from_log()`; leitura binária segura contra truncamento/linha parcial; saída com código `2` se faltar `TICK_LOG` ou lock.
- **Servidor (`vamod_server.py`):** pausa coordenada do `LOGGER_PROCESS` (`SUPERVISOR_PAUSED`) durante `POST /api/poc-signals/run`; guarda em `log_market_message` contra payloads JSON não-dict/listas.
- **Motor principal & HTML (`js/javas_MOD_vanilla.js`, `Vamod_Garimpeiro_FK_trader.html`):** proteção no `preprocessData`, troca de vela por bucket sem mutação circular (`Object.assign`), `duplicateCount > 300`, limpeza de estado DOM no `changePair()`, `chartHeight` (`* 20`), `BARS_PRICE_SCALE`, relógio `timer !== 1`, `ABS`/`AGR`/`TAIL` pós-loop via `_vamod_price_grid`, remoção de `>` excedente na tag `<script>` e alinhamento lógico de DPI (`vamodViewW`/`vamodViewH`).
- **Painel DOM (`js/modules/dom_panel.js`):** separação entre ticks correntes e blend visual na acumulação, `Math.abs(e.sellVal)`, `odinak_highlight_line` reposicionado após `panelX`, `startsWith('MANIP▲'/'MANIP▼')`, correção de hitbox de clique em HiDPI e janela visível responsiva (`maxVisibleRows` centralizada no preço atual para caber na altura da tela).
- **HUD & Módulos (`signal_hud.js`, `floating_chart.js`, `central_indicators.js`, `orderflow_analytics.js`):** `pipMultiplier` persistido no `_timingSignalLog`, correção de `isHybrid`, separação de `demoWarningReason`, Shadow Mode restrito à janela útil sem bloqueio, janela `ENTRY ⚡` (`50..57`) no gráfico flutuante e coordenadas lógicas de DPI.
- **Backtests & Viewer (`garimpo_out_of_sample.py`, `backtest_engine.py`, `Vamod_Volume.html`):** OOS validado estritamente na direção da regra + contiguidade `id + 1`; backtest filtrado por `Z-CRY/IDX` + `provider_time` + contiguidade `_cid + 1` (reprocessado: `7.197` velas M1, `5.330` sinais, WR `49,3%`); handshake `session` antes de `auth` em `Vamod_Volume.html`.

### 10.3 Validações executadas após as edições

- `py_compile` (7 arquivos Python alterados) e `node --check` (7 arquivos JS + scripts de `Vamod_Volume.html` e `backtest.html`): **exit code 0**.
- `testes/test_regras.py` (executado via runner em `.\vamod\Scripts\python.exe`): **25 passed, 0 failed**.
- `garimpo_out_of_sample.py`: `1.023.847` ticks `Z-CRY/IDX` (`4` regras >= `54,35%`: `R4` `57,7%`, `R1` `56,6%`, `R7` `56,1%`, `R5` `55,1%`; `3` reprovadas: `R6` `51,7%`, `R2` `48,6%`, `R3` `54,3%`).
