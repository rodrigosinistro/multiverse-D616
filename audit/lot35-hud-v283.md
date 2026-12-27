# v0.2.283 — Atalho M de resistência ao Telepathic Link
Base: v0.2.282 aprovada; ajuste pedido por Rodrigo depois de confirmar que o botão original existia no chat. Lote 35, não Lote 36.

A entrada sintética no HUD usa o mesmo ícone M de Escapar/Remover outras condições. A fonte é o card original resolvido, com identidade do efeito, alvo e TN; o Mestre ativo valida a Concentração real. O índice local guarda IDs de mensagens e é invalidado apenas por alterações relevantes ao vínculo/pedido, não por movimentação. A captura do arquivo do usuário atestava sucesso comum com total 15 e botão no chat. Não houve mudança em regra, estado, permissões ou automação do poder.

## Roteiro de validação
1. Zima força Telepathic Link contra Sentinel (sucesso comum). Selecione o Sentinel como Mestre: M em POWERS com Logic TN igual ao resultado confirmado. Teste proprietário do alvo, terceiro jogador, ficha privada do telepata e NPC controlado pelo Mestre.
2. No turno do alvo, clique em M. Mestre aprova no diálogo existente; jogadores criam pedido no chat. Confirme que o gasto é a Ação Padrão do alvo. Falha mantém o atalho e vínculo, mas desabilita o uso caso não haja ação restante. Sucesso remove só o vínculo e M.
3. Teste o Fantástico: M visível porém desabilitado; passe um dia pela macro `game.time.advance(86400)` mantendo Concentração; M volta a estar disponível no turno pertinente. Fora do turno, indica motivo. Vínculos voluntários e legados sem TN não têm atalho.
4. Teste recusa, cancelamento, pedidos pendentes, remoção do efeito/status e mais de um vínculo forçado de telepatas diferentes. Os demais atalhos e as regras do card original permanecem.
5. Verifique HUD clássico POWERS e retrato persistente, em recarga do mundo e durante avanço de rodada. O atalho depende do registro original persistente do chat; a exclusão desse registro mantém a limitação da v0.2.282, não inventa TN nem cria nova concentração.

Testes simulados: `node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs`. Validação real multiplayer ainda necessária.

Resultado da suíte: 1.741/1.741 aprovados, 10 testes adicionais em relação à v0.2.282 (1.731/1.731).
