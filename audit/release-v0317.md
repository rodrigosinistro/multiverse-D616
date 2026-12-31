# v0.3.17 — Lote 07: validação integrada e correções aprovadas

Data: 30/12/2026. Base exclusiva: `multiverse-d616-v0.3.16.zip`
(SHA-256 `a885e765e6566ff9dc70740225c3b86ea6d52b513ae512025d62e23040c34eb1`).
O ZIP anterior e seus 858 arquivos foram conferidos antes da implementação. Não há publicação, commit ou release remoto.

## Ocorrências reproduzidas e corrigidas

Os testes abaixo utilizam os módulos do sistema, os itens do compêndio e documentos/transportes simulados. As operações concorrentes são controladas por barreiras de teste para reproduzir as condições de corrida, não por espera aleatória.

| Nº | Cenário | Gravidade | v0.3.16 observada | v0.3.17 esperada e validada | Teste |
|---|---|---|---|---|---|
| 01 | Estorno de Focus após troca de Mestre (risco registrado desde v0.3.11) | Alta | 6 Focus | 10 Focus | INT-04 |
| 02 | Reentrega do mesmo identificador de débito após troca de Mestre | Alta | 2 Focus | 6 Focus | INT-10 |
| 03 | Healing Factor de fim do turno + ataque confirmado | Alta | 54 Health | 44 Health | INT-08 |
| 04 | Flames of the Faltine de fim da rodada + ataque confirmado | Alta | 45 Health | 35 Health | INT-09 |
| 05 | Energy Absorption (15 Focus) + outro débito (5 Focus) | Alta | 25 Focus | 20 Focus | INT-14 |
| 06 | Healing Factor narrativo + dano confirmado | Média | 54 Health | 44 Health | INT-11 |
| 07 | Restoring Factor narrativo + débito | Média | 34 Focus | 29 Focus | INT-07 |

## Implementação

- `scripts/focus-transactions.mjs`: filas independentes de Health e Focus por identidade do Actor, com remoção do trabalho concluído inclusive em erro. Recibo genérico de Focus (identificador, valor, solicitante e indicação de estorno) persistido em `flags.multiverse-d616.focusTransactionReceipts` junto ao valor em uma atualização do documento. A validação utiliza o Actor atual. Mantêm-se os últimos 2.048 recibos por Actor, inclusive estornados, para evitar crescimento indefinido. Um estorno desconhecido/repetido é recusado; pedidos não são repetidos automaticamente. Pedido que ainda espera na fila não começa se o cliente perdeu a autoridade.
- `scripts/damage-reduction-helper.js`: aplica Health através da fila compartilhada. Preserva a fila global de confirmação de dano/proteções, fontes, permissões, categorias, redução, absorção e recibos existentes. Os candidatos de Brace/Reinforcement da via não direta usam os valores efetivamente escritos pelo ataque.
- `scripts/ongoing-power-effects.mjs`: Healing Factor e Faltine compartilham a fila de Health; Restoring Factor narrativo usa a fila de Focus. A recuperação narrativa do jogador proprietário ou Assistente, com Mestre disponível, usa o canal privado existente de autoridade por documento. O Mestre confere identidade, permissão, poder e ausência de combate e calcula o valor a partir do Actor; não aceita quantidade fornecida pelo usuário. Sem Mestre, mantém a operação manual local do proprietário. Limites, momentos de recuperação/dano, DR e os recibos periódicos permanecem iguais.
- `scripts/energy-absorption-custom.mjs`: débito e compensação de 15 Focus acessam a fila de Focus e revalidam o saldo. Não mantém a fila bloqueada enquanto espera autorização de Reação. Assistentes encaminham sua solicitação ao Mestre principal pela ponte autenticada existente; os demais controles e efeitos continuam iguais. Não modifica a regra de Focus absorvido ou o limite de capacidade do poder.
- Nenhuma alteração de regra, interface, compêndio, CSS, template, README, manual ou migração de mundo. O novo flag só é criado quando o Actor executa uma transação de Focus.

## Validação automatizada

Suíte da v0.3.16 antes da correção: 2.342 testes aprovados; 13 testes integrados adicionais (6 aprovados, 7 falhas reproduzidas). Na v0.3.17 os 13 foram incorporados à suíte e passaram. Foram acrescentados 14 cenários de regressão/permissão/rollback. Total: **2.369 testes aprovados, zero falhas e zero ignorados**.

- INT-01, INT-02 e INT-03: Lightning Actions, conversões, Rodada Bônus, troca de Mestre, Time-Out e HUD com quatro clientes isolados.
- INT-05/06: dano e gasto de Focus / Restoring Factor no combate; uma única aplicação da recuperação.
- INT-12: Charactermancer cria personagem cujo poder real é lido pelo Controle de Turno, HUD e iniciativa, sem duplicar a regra antiga da Central.
- Testes complementares: rejeição atômica de atualização, retomada após reload do código, estorno único, permissões, isolamento por Actor/recurso, troca de autoridade durante espera, recuperação manual sem Mestre e através da autoridade, espera por dano, início de combate durante solicitação, validação e compensação de Energy Absorption, autorização do Assistente.
- Fixtures antigas passaram a simular a gravação/replicação do flag de recibo, sem enfraquecer suas asserções; testes de manifesto/CHANGELOG atualizados para o número da release.

Comando (a partir da raiz do sistema):
```sh
node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs
```

## Aceite no Foundry VTT v14 real (independente)

Recomenda-se usar um mundo de teste ou clone/backup e todos os clientes atualizados para a mesma versão. Não interromper uma ativação em andamento para instalar a atualização.

1. Mestre + Assistente + jogadores: dois clientes gastam Focus do mesmo Actor; conferir saldo, recusa de gasto insuficiente e console.
2. Com um débito confirmado, desconectar o Mestre principal e conferir estorno no fluxo de falha da ativação autorizado pelo Assistente; confirmar que a mesma operação não cobra/estorna duas vezes.
3. Em combate, resolver um ataque de 10 Health próximo à cura de 4 por Healing Factor; começando em 50 (sem RD ou teto interferente), o resultado deve ser 44. Testar ataque e 5 de dano das Chamas de Faltine no fim da rodada (50 → 35).
4. Fora do combate, proprietário clica na recuperação narrativa de Healing/Restoring Factor; confirmar recursos, card e permissão de outro jogador/Assistente. Com 30 Focus, recuperação de 4 e débito de 5 resultam em 29, sem teto interferente.
5. Energy Absorption com 40 Focus: preparação e débito de outro poder de 5 resultam em 20, uma Reação gasta, um efeito Preparado. Recusa por Reação indisponível ou falha de preparação não deve devolver o gasto do outro poder. Confirmar absorção e consumo posterior.
6. Regressão breve dos fluxos integrados já validados: Lightning Actions em Rodada Bônus e rodada normal; Time-Out Bubble; controle por jogador/Assistente, cartas de iniciativa e HUD. Criar um personagem pelo Charactermancer, conferir os poderes concedidos e o saldo das ações.
7. Verificar os consoles de todos os clientes e os recursos após reconectar.

## Limites

Não foi executada uma sessão em servidor Foundry VTT real, nem testada renderização em navegador nesta release. A tentativa de Chromium na auditoria anterior foi bloqueada pela ausência do executável; testes de DOM são simulados. A transferência de autoridade testada ocorre após o débito salvo e sincronizado (ou antes de começar uma operação aguardando a fila). Uma perda de rede exatamente durante a gravação/ACK, entre documentos de uma ativação, ou uma falha do próprio armazenamento pode exigir conferência manual. Recibos exclusivamente de memória da versão anterior não podem ser recuperados; atualizar fora de transações em curso. A proteção de repetição é delimitada pelos últimos 2.048 recibos por Actor; recibos removidos não permitem estorno. Sem Mestre online, operações locais de múltiplos proprietários simultâneos não estão cobertas pela serialização entre clientes. Edições manuais de documentos e outros fluxos de recursos não incluídos nos sete achados não receberam mudanças de regra/reescrita geral. Esses pontos não significam problemas reproduzidos nesta versão.
