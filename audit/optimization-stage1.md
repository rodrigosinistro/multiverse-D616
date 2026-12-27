# Multiverse-D616 0.3.0 — otimização, etapa 1 (em desenvolvimento)

**Base aprovada e mantida:** v0.2.302 — SHA256 do ZIP original:
`d3296cff19eb8978ac8a82e433d0b6f9a188946c119d82f7aea835adfd70a5b2`.
Sem release, ZIP novo, publicação ou alteração de versão. Sem alterações em compêndios, regras de combate, efeitos ou layout de HUD.

## Objetivo cumprido

- Cinco compêndios oficiais são a fonte de dados do Charactermancer: Powers (400), Traits (79), Tags (62), Origins (41), Occupations (18): 600 registros. Items (13) permanece instalado, mas não precisa ser carregado pelo assistente.
- Repositório de sessão único; chamadas concorrentes compartilhadas; carregamento de documentos completos uma vez. Compêndios adicionais acessíveis consultados por índice e IDs relevantes; itens do mundo visíveis preservados com prioridade, sem acesso a compêndios privados.
- Cache granular invalidado por atualização do compêndio ou alteração de Item de mundo; mudanças de propriedade/visibilidade reavaliadas nas renderizações; hooks removidos ao encerrar.
- Atores mantêm o modelo JSON próprio. Catálogo incompleto em compêndio oficial gera erro explícito em vez de criação com conteúdo faltando.
- Seis JSONs antigos deslocados, sem alterações de bytes, para `tests/fixtures/catalog-v302/`: referências históricas de regressão, não mais fontes de dados do motor. Os testes de compêndio atuais leem os próprios packs e os efeitos incorporados. Não atualizar snapshots históricos a cada mudança futura; decidir empacotamento de fixtures/testes antes do ZIP final.
- Diagnóstico usa lista de identidades (ID, tipo, nome) gerada dos packs, sem duplicar descrições, requisitos ou regras. Atualizar manifesto somente por `python tools/build-catalog-integrity.py` ao modificar compêndios.

## Verificação

Executado: `node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs`.
1971 testes herdados + 9 específicos = **1980 aprovados, 0 falhas**.
Verificação de todos os 400 poderes: pré-requisitos, resolução de rolagem e efeitos idênticos ao resultado da conciliação anterior. Mantidas variantes homônimas, origens com poderes/traços/tags concedidos, Weakness: Cadmium e Animal Control com ícone do tigre. Comparação de dados detectou uma diferença na ausência do campo legado `powerCheck` de Flare (Magic) no compêndio; o resolvedor já trata o poder corretamente, confirmado pelo teste de paridade. Nenhum poder foi alterado por isso.

### Contagem de operações lógicas — ambiente simulado com os packs reais, sem conteúdo personalizado

| Operação | v0.2.302 inicial | etapa 1 inicial | v0.2.302 visita única às 6 páginas | etapa 1 6 páginas |
|---|---:|---:|---:|---:|
| fetch de JSON | 7 | 1 | 7 | 1 |
| getIndex | 6 | 0 | 12 | 0 |
| getDocuments | 7 | 5 | 19 | 5 |
| Total chamadas | 20 | 6 | 38 | 6 |
| Documentos retornados | 1013 | 600 | 2239 | 600 |

Redução de 70% das chamadas na carga inicial e 84,2% no percurso mínimo. Não é benchmark de latência, FPS ou tráfego real do Foundry; não inclui pesquisas, seleção de itens, renderizações adicionais ou packs de módulos. O arquivo `opt030/benchmark-stage1.mjs` no workspace compara os métodos das duas versões com mocks. Os seis JSONs somavam 1.185.311 bytes; permanecem congelados somente no ambiente de testes, fora dos carregamentos do cliente.

## Proposta de etapas seguintes (validar antes de consolidar)
1. Catálogo único e cache — implementação/testes offline concluídos nesta etapa.
2. Charactermancer — indexar consultas de poderes e pré-requisitos; reduzir renderizações e reconstruções de listas; preservar experiência, seis passos e regras de construção.
3. HUD e combate — medir excesso de hooks, renders e consultas; restringir atualizações ao documento/token relevante; sem revisar automações já aprovadas.
4. Operações de turno e efeitos, mensagens, sockets e inicialização — eliminar trabalho redundante, medir alterações e preservar sincronização entre Mestre, Assistente e jogadores.
5. Revisão de compatibilidade Foundry v14, teste real Mestre/jogador, testes integrados e empacotamento otimizado.
6. Somente após a aprovação, atualizar changelog e versão, gerar ZIP completo v0.3.0 sem publicar automaticamente.

A validação em uma instância Foundry de verdade ainda está pendente. Não houve alteração em arquivos da versão aprovada.
