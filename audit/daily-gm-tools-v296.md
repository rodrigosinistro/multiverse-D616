# v0.2.296 — Recuperação dos Jogadores e Novo Dia de Jogo

Base: v0.2.295, SHA-256 966010596e1a0a707cc02e23a0e6094acfd699cf1f59709a34ed979c16fca9cd.
Escopo: incorporar as duas macros fornecidas pelo usuário, sem alterações na lógica de combate, poderes, catálogo ou compêndios.

## Implementação
- Novo módulo `scripts/combat/daily-gm-tools.mjs` importado pelo controlador de turno existente. Os botões do tipo SceneControlTool, com `button: true`, são adicionados ao controle Tokens, em ordem imediatamente após `m616TurnTracker`. Ícones Font Awesome coração/pulso e sol; não mudam ferramenta ativa, camada ou CSS.
- `game.user.isGM` verificado tanto na criação quanto em cada execução. A API do Foundry v14 define isGM para os papéis GAMEMASTER e ASSISTANT; jogadores e Trusted não recebem os botões. Se um cliente perder a função de Mestre, uma chamada por referência antiga não realiza a operação.
- Recuperação: mesma seleção e atualização em lote da macro Recuperação Diária: Actors mundiais character com hasPlayerOwner, inclusive fora da cena e donos desconectados, Health e Focus no máximo; nenhuma outra propriedade escrita diretamente, nenhum avanço de tempo nem mensagem adicional no chat. Mesmo aviso com nomes e caso sem personagens.
- Novo Dia: game.time.advance(86400), aviso no chat e notificação iguais à macro original. Não altera flags de telepatia ou quaisquer poderes diretamente; efeitos cotidianos continuam sendo processados pelo relógio e hooks existentes. Não executa a recuperação diária.
- Sem diálogo extra, segundo o fluxo original. Bloqueio de clique simultâneo no mesmo cliente por operação; erros de escrita/avanço são notificados, e falha isolada no aviso do chat informa que o tempo já avançou para evitar repetir a ação por engano.
- Referências oficiais de API v14: https://foundryvtt.com/api/classes/foundry.documents.User.html (isGM), https://foundryvtt.com/api/v14/interfaces/foundry.SceneControlTool.html (button, order, onChange), https://foundryvtt.com/api/v14/classes/foundry.helpers.GameTime.html (advance).

## Validação
- 10 testes novos, todos aprovados. Incluem hook real de controle de cena em fixture, permissões de todos os papéis, cliques de referência antiga após rebaixamento, seleção de personagens, operações independentes, mudança de dia com regra original de Telepathic Link, duplicação durante execução e erros.
- Suíte integral Node com stubs do Foundry: 1.924 aprovados, 0 falhas, 0 ignorados, 0 cancelados.
- Comando: node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs
- ZIP original mantido; compêndios, Charactermancer, README, restantes controladores e recursos gráficos intactos.

## Roteiro de teste real no Foundry v14
1. Como Mestre, abrir controle de Tokens: botão cronômetro seguido por coração (Recuperação dos Jogadores) e sol (Novo Dia de Jogo). Confirmar que continuar selecionando e movimentando tokens funciona.
2. Selecionar nenhum token; com Health/Focus reduzidos em personagens de jogadores, clicar coração. Confirmar recuperação até os máximos inclusive nos personagens fora da cena, sem alterar NPCs, Karma ou o relógio. Conferir aviso com nomes. (O escopo é a coleção de Actors do mundo, não tokens sintéticos individuais, igual à macro.)
3. Clicar sol. O relógio avança exatamente 24 horas, publica novo dia; não faz recuperação diária automaticamente. Conferir a opção de resistência diária de Telepathic Link/Network conforme as regras existentes.
4. Repetir ambos com um Mestre Assistente. Em seguida entrar como Player e Trusted Player: apenas o botão de Controle de Turno anterior permanece; nenhum acesso aos dois novos.
5. Não é necessário importar as macros já incorporadas. Caso as macros antigas permaneçam na hotbar, continuam independentes; não as executar juntamente com os botões se não desejar repetir a operação.

Validação visual e permissões no servidor real ainda dependem do usuário.
