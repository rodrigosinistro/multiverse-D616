# v0.3.11 — Lote 01: integridade dos recursos de combate

Base exclusiva: ZIP v0.3.10 aprovado (SHA-256
`9e559c9021b9c82551c2fc901f346793fb8d785f9a7f69c34f1aa4d2a81f3a4b`).
Escopo aprovado após a auditoria direcionada. Sem publicação ou commits no GitHub.

## Matriz de consolidação

| Ocorrência da auditoria | Correção aplicada | Evidência de regressão |
|---|---|---|
| 01 Ação confirmada antes da autorização | Todos os gastos aguardam ACK do GM primário; API booleana preservada, recibo opcional para transações | L01-01 |
| 02 Renovação por jogador | Renovação manual autorizada no processador, somente GM/Assistente | L01-02 |
| 03 Pedido atrasado | Posição do combate/rodada/fase registrada e validada no processamento | L01-03 |
| 04 Estorno repetido | Recibo individual gravado no mesmo banco do combatente; cancelamento por origem Spider-Dodge e restauro do slot de Reação correspondente; invalidar recibos antigos nos resets; estorno manual GM separado | L01-04, recibos e resets |
| 05 Movimento integral esgotado | Validar saldo, inclusive a segunda reserva já autorizada; preservar créditos e distância parcial; finalizar encerramento de concentração após confirmação do uso de item, não no mero pedido de reserva | L01-05, movimento parcial, concentração |
| 06 Reserva de Teleport | Poder real do actor/Rank/modificadores, gasto correspondente e uma única finalização por recibo; tamanho do crédito calculado pelo GM | L01-06 |
| 07 Mestre e Assistente simultâneos | Fila existente do Mestre primário usada também pelas alterações do Assistente; failover continua pelo Mestre ativo | L01-07 e Stage 5 |
| 08 Focus em concorrência | Fila por Actor para débito genérico no GM primário, compartilhada com manutenção e suporte. Recibo do Focus liga devolução ao débito original | L01-08, permissões |
| 09 Falha ao iniciar manutenção | Devolver Focus e reserva de turno, remover somente a nova Concentração pertinente, jamais apagar as anteriores indiscriminadamente | L01-09 |
| 10 Manutenção sem pagamento | Débito antes de confirmar o turno pago, sob fila do Actor; erro na marcação devolve o débito sem avançar a duração | L01-10, falha de marcação |
| 11 Política aprovada | Reservar recursos antes de Focus/efeitos no fluxo genérico; uso excepcional do GM somente após diálogo explícito quando recurso esgotado. Sem autorização genérica não se gasta Focus. Exceções legítimas de ações adicionais, passivos e uso fora de combate preservadas. Suporte não executa uma solicitação de jogador rejeitada | L01-11, fluxo genérico, suporte |

Os controladores nativos que já estornavam recursos passam a fornecer o recibo individual presente na própria execução. Não foram reconstruídas as regras dos poderes nem alterados compêndios, README, templates, CSS ou manuais. O tratamento de uso excepcional não ignora a necessidade de vínculo/gatilho nos controladores especializados; nesses casos continuam as validações aprovadas. Para um uso excepcional de teleporte sem recurso, o Mestre conduz o movimento manualmente. Cards antigos de Catch Bullets sem recibo anterior à atualização podem exigir estorno manual pelo Mestre.

## Validação

Comando: `node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs`.
**2.238 aprovados, zero falhas, zero cancelados, zero ignorados.**
18 novos testes de regressão em relação à v0.3.10 (2.220); inclui quatro clientes Node isolados, broker com remetente autenticado, validação de Focus concorrente e falhas simuladas em atualizações de documentos. Expectativas de versão e verificações estáticas de caminhos alterados foram atualizadas; mocks de suporte agora retornam autorização explicitamente, em vez de retorno vazio antes ignorado. Testes existentes continuam cobrindo os 400 poderes, integridade do catálogo, Charactermancer, HUD, Lightning Actions, iniciativa e demais mecânicas.
 
## Limites e teste obrigatório no Foundry real

Os testes usam documentos e tráfego simulados, não executam um servidor Foundry VTT real. A infraestrutura do socket existente, a sincronização das atualizações de Actors e Combatants e a troca de Mestre primário ainda devem ser verificadas em uma sessão real. Quando há Mestre conectado, o débito genérico de Focus aguarda sua confirmação. Sem Mestre online, o débito fora de combate continua com fila local no proprietário; múltiplos proprietários simultâneos sem autoridade conectada não foram validados. Não foi feita migração destrutiva nem alterada a estrutura de personagens. O banco recebe recibos temporários de turno; recibos de Focus vivem no cliente autorizador e podem exigir conferência manual após desconexão/reload durante uma operação. Perda de confirmação por rede indisponível, falha simultânea no pagamento e rollback ou substituição de uma Concentração anterior seguida de uma segunda falha exigem conferência manual; não se recriam efeitos dependentes antigos às cegas.

Roteiro de aceite, preferencialmente em cópia do mundo:
1. Mestre, Assistente e dois jogadores conectados: gastar Ações Padrão, Reações, recuperar condição e usar Karma; conferir HUD e rejeição sem gasto de Focus quando saldo esgotado. Mestre deve receber confirmação explícita para exceção genérica.
2. Fazer uma ação concorrente com o Assistente, repetir após desconectar o Mestre primário; conferir que apenas uma alteração válida é contabilizada. Mudar a rodada durante uma solicitação.
3. Verificar Lightning Actions (todos os modos e M na iniciativa), Rodada Bônus, ataques por atributo sem alvo e Reações restritas. Confirmar que nenhuma alteração de regra foi introduzida.
4. Teleport 1 via Ação Padrão e Movimento em turnos diferentes; não renovar um crédito consumido utilizando recurso esgotado. Conferir medidas parciais normais, conversão legítima de Ação em Movimento, créditos Spider/Hit n Run e deslocamento forçado. Usar e cancelar um poder de Movimento com Shield Wall/Operations Center ativo.
5. Venom Sword ou outro poder com manutenção: ativação com Focus suficiente, Focus insuficiente, encerramento, troca de rodada; confirmar que cobrança ocorre uma vez.
6. Usar Healing Hands e Jinx You com e sem recurso; conferir ausência de Focus/efeito quando negado e funcionamento fora do combate. Conferir Catch Bullets/Kill Zone e estornos legítimos.
7. Repetir testes com a Central de Automações desligada quando aplicável. Conferir acesso de jogadores e criaturas controladas, disponibilidade de poderes no HUD e console.
