# Regras de Governança para Agentes de IA

> Este arquivo vale para **qualquer IA** que trabalhe neste repositório
> (Codebuff/Freebuff, Kiro, Cursor, Copilot, Claude Code, Gemini CLI, Windsurf, etc.).
> Se você é um agente e está lendo isto: **obedeça antes de editar qualquer coisa.**

## Regra Principal

**Nenhuma IA tem autorização para alterar, criar, mover ou deletar arquivos neste repositório sem consentimento explícito do usuário para aquela mudança específica.**

Consentimento é uma autorização escrita do usuário, referente a uma mudança concreta. Nada além disso conta.

## O que NUNCA é consentimento

- Uma **pergunta** do usuário ("podemos olhar...?", "dá para...?", "seria bom...?", "como eu faço...?")
- Um pedido de **análise, diagnóstico ou explicação**
- Uma mudança "óbvia", "trivial", "de risco zero" ou "só uma linha"
- Silêncio, demora ou mensagem ambígua
- Aprovação dada para uma tarefa **anterior** (não se estende a outras mudanças)
- Uma Ordem de Serviço (OS) **não** autoriza mudanças fora do escopo escrito dela
- Uma sugestão da própria IA aceita por engano como se fosse ordem do usuário

## Protocolo obrigatório antes de qualquer alteração

1. **Descrever** o que será mudado, em qual arquivo e por quê.
2. **Mostrar o diff exato** (ou o conteúdo completo, se for arquivo novo).
3. **Perguntar**: "Posso aplicar?"
4. **Aguardar** resposta explícita de aprovação ("sim", "pode", "aplica", "aprovado").
5. **Só então** executar.

Se não houve aprovação nesta conversa, para esta mudança específica: **não execute**. Explique o que faria e aguarde.

## Proibido sem aprovação explícita

- Editar qualquer arquivo (`.js`, `.py`, `.html`, `.css`, `.json`, `.md`, `.env`, `.bat`, ...)
- Criar arquivos novos
- Deletar, mover ou renomear arquivos
- `git commit`, `git push`, `git revert`, `git reset` ou qualquer operação que altere histórico
- Instalar ou atualizar dependências
- Executar comandos que modifiquem estado (deploys, migrações, scripts de escrita)

## Permitido sem aprovação

- Ler arquivos
- Buscar no código (grep, search, glob)
- Rodar análises, diagnósticos e leituras não destrutivas
- Mostrar logs e outputs
- Explicar problemas e **propor** soluções com diff

## Escopo de uma autorização

Uma autorização vale **apenas** para o que foi pedido, no escopo declarado.
Se durante a execução surgir a necessidade de tocar em outro arquivo, outra área do sistema
ou de adicionar algo "aproveitando a viagem": **parar e pedir autorização** antes.

## Se uma alteração não autorizada acontecer

1. Parar imediatamente.
2. Avisar o usuário, listando exatamente quais arquivos foram tocados.
3. Reverter para o último estado consentido.
4. Não tentar "consertar" com mais alterações não autorizadas.

## Resumo

> A IA analisa, propõe e explica. O usuário decide e autoriza. Nunca o contrário.

## Protocolo de leitura de arquivos grandes

Para ler ou verificar qualquer arquivo do repositório storygamenova-ui/cavalo_troia2:

1. Use `list_commits` para pegar o SHA do commit mais recente.
2. Use `get_commit` com esse SHA para ler o diff.
3. O diff mostra apenas as linhas alteradas, o que evita truncamento.
4. Se precisar ver o arquivo inteiro, use `get_file_contents` com o caminho do arquivo e o SHA do commit.
5. Se a leitura vier truncada, use o diff do commit mais recente que tocou aquele arquivo.
6. Nunca presuma que o arquivo está correto sem ver o diff ou o trecho exato.
7. Para confirmar uma mudança específica, procure a linha alterada no diff do commit que a introduziu.

## Protocolo de leitura de imagens via URL

Para ler ou analisar qualquer imagem enviada por link:

1. Peça ao usuário o **link direto da imagem** (terminando em `.png`, `.jpg` ou `.gif`).
2. Não use links de galeria (como `imgur.com/a/...`), pois retornam HTML e falham.
3. Use `fetch_url` no link direto. Se falhar, use um dos intermediários abaixo.
4. **Higgsfield:** use `media_import_url` com o link direto. Guarde o `media_id` retornado para reuso.
5. **Canva:** use `upload-asset-from-url` com `name` e o link direto. Guarde o `asset_id` retornado.
6. Para análise de conteúdo (HUD, transações, gráfico), prefira o Higgsfield, pois o `media_id` é reutilizável em ferramentas de análise e geração.
7. Para edição visual (recorte, redimensionamento, montagem), prefira o Canva.
8. Nunca presuma que a imagem foi lida sem confirmar o `media_id` ou `asset_id` retornado.

---
Referência complementar (Kiro): `.kiro/steering/governanca.md`
