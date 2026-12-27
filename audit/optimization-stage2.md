# Multiverse-D616 0.3.0 — otimização, etapa 2 (em desenvolvimento)

Base: v0.2.302 aprovada + etapa 1. Sem alterar a versão do system.json, compêndios, ícones, regras ou CSS, sem ZIP e sem publicação.

## Mudanças

- Conciliação de poderes indexada por ID e pela identidade/conteúdo já existentes. Índices preservam o primeiro registro coincidente mesmo quando dois critérios apontam para registros distintos; atualizam chaves após cada fusão. Mantém prioridade de fontes, variantes e efeitos.
- Preparação de fatos de pré-requisitos uma vez por render da página de poderes; revalidação independente no clique. Parser de requisitos, alternativas, Rank, atributos, traços, tags, origem e mensagens de bloqueio preservados. Removida duplicação da mesma lista de poderes na preparação. A busca não revalida a mesma linha já criada.
- Pesquisa de poderes agora atualiza diretamente as duas listas, sem render integral da ApplicationV2 nem temporizador de 500 ms. Mantém filtro de conjunto e busca por nome, Escape limpa, preserva foco e posição do cursor.
- Buscas de origem, ocupação, traço e tag mantêm pesquisa por nome/descrição e ordem, com normalização única e linhas criadas sob demanda, reutilizadas durante pesquisa e descartadas em um novo render. Consulta de ID/nome via Map; listeners delegados por ação, sem duplicação a cada busca. Se a sequência visível não mudou, não há escrita na lista. Botões obsoletos após troca do snapshot não atuam. Adição de poder reaplica bloqueio de duplicidade que já existia na UI (inclusive em cliques rápidos).
- Mantidas renderizações completas quando escolhas, conjunto, elemento ou Rank alteram o estado/regras e quando a navegação muda de etapa, por segurança. Reduzida duplicação da obtenção de poderes concedidos numa mesma renderização. Estado de scroll inicializado no construtor.
- Arquivos novos: helper de busca, testes específicos, simulação DOM, referência congelada do algoritmo anterior e roteiro opcional para smoke test em Chromium.

## Validação

`node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs`

- 2.460 comparações de pré-requisitos: cada um dos 400 poderes mais dez situações adicionais em Ranks 1 a 6. Resultados e mensagens idênticos à referência anterior.
- Comparação de reconciliação dos 400 poderes e 100 catálogos sintéticos com colisões e alterações de ID/chaves.
- Simulações de UI com classe real do assistente e DOM mínimo: pesquisa, reutilização de linhas, botão de efeito, Rank/seleção/remoção, dependência entre poderes, bloqueio de seleção após troca de catálogo, origem/ocupação, concessões e entradas repetíveis.
- Suite completa: 1990 testes aprovados, 0 falhas.
- Compêndios e ícones idênticos à v0.2.302; ZIP aprovado intacto.

### Medição isolada de código (não é FPS, latência ou desempenho real do Foundry)

Varredura simulada dos 400 poderes, sem conteúdo adicional:
- Construções do índice completo de pré-requisitos: 314 antes e 1 depois (redução de 99,68%).
- Uma execução isolada: validação ~124 ms antes, ~4 ms depois; conciliação de catálogo ~94 ms antes e ~4 ms depois. Tempos dependem de ambiente e carga; não são garantia.
- Busca local: nenhuma renderização integral provocada pela digitação, nenhuma espera artificial de 500 ms, nenhuma recriação de linha já construída até a próxima mudança de estado da ficha.

O navegador Chromium local possui apenas um launcher com binário ausente; a tentativa de executar `tests/browser/optimization-stage2.py` falhou no lançamento. O roteiro está disponível para execução futura com Chromium instalado, mas ainda não validado. Teste visual e integração real Foundry v14 (Mestre/jogador) permanecem pendentes. Nenhuma alteração em mecânicas de poder.

## Próximo passo

Etapa 3: diagnóstico de eventos e renderizações do HUD e da interface de combate. Medir antes de editar; reduzir trabalho redundante, sem refazer as automações de combate, sem modificar aparência e sem regressão.

