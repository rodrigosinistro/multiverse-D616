# v0.3.19 — Autorização de recursos esgotados no combate

Base: Multiverse-D616 v0.3.18 (Foundry VTT 14).

## Comportamento

- O gasto normal continua sendo validado e serializado pelo Mestre ativo.
- Quando uma tentativa válida encontra Ação Padrão, Reação (inclusive a modalidade específica exigida) ou Movimento sem saldo suficiente, o Mestre recebe um cartão privado com Autorizar/Recusar. Quando a origem do pedido é identificável, o solicitante também vê a mensagem, sem os controles do Mestre.
- A tentativa aguarda por até 120 segundos; a aprovação é específica para aquele pedido, nunca cria um saldo genérico reutilizável. O turno, as permissões e os recursos são revalidados antes de consumi-los.
- Se parte dos recursos ainda estiver disponível, apenas essa parte é debitada. A exceção gera um recibo autenticado (inclusive com débito zero quando aplicável), impedindo estorno de recursos que nunca foram debitados.
- O deslocamento comum continua usando os créditos gratuitos e a conversão da Ação Padrão em segundo Movimento quando permitida. Um excesso real de distância exige decisão do Mestre; o token já movido volta à origem na recusa quando não houve outro deslocamento. Se a posição não puder ser restaurada seguramente, há aviso para revisão manual.
- O fluxo não ignora as regras independentes de alvo, posse, gatilhos, condições, Time-Out, Focus ou concentração. Pedidos expirados não são executados.
- As automações que consumiam recursos via Controle de Turno deixam de rejeitar um saldo esgotado antecipadamente; o controle central arbitra a exceção. Energy Absorption reserva a Reação antes de descontar Focus.

## Verificação automatizada e teste manual recomendado

Testes Node com clientes GM/jogador isolados verificam decisão afirmativa e negativa, exclusividade e privacidade dos controles, repetição/replay, alteração de turno, conservação do saldo, estorno de recibos de débito zero, reações restritas e deslocamento real medido com restauração de posição.

Na mesa (Foundry VTT 14):

1. Inicie combate como Mestre com um jogador conectado. Use a Ação Padrão e tente outra jogada de atributo ou poder. Confira que o chat do Mestre mostra Autorizar/Recusar.
2. Recuse: verifique que não houve nova rolagem publicada, consumo de Focus ou de recurso. Tente de novo e autorize: verifique que a tentativa original continua e a Ação não aumenta seu uso.
3. Repita com Reação e Ação de Movimento (inclusive Teleport 1). Teste com NPC controlado pelo Mestre.
4. Esgote Ação e Movimento, arraste o token além da distância disponível, recuse e confirme o retorno à origem. Repita, autorizando.
5. Confira Lightning Actions, reações com escopo e deslocamentos gratuitos, que continuam seguindo os limites normais.
6. Abra uma solicitação, avance o turno antes de autorizar e confira que o pedido expira.

A suíte automatizada não substitui a validação em uma sessão real do Foundry. README, compêndios e assets originais foram preservados. Nenhuma publicação automática no GitHub.

Resultado final (2027-01-02): **2.385 testes aprovados**, zero falhas, ignorados ou cancelados.

Comando: `node --import ./tests/bootstrap-v234.mjs --test --test-reporter=tap --test-concurrency=12 tests/*.test.mjs`.
