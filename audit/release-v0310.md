# v0.3.10 — Lightning Actions (errata oficial)

Base exclusiva: ZIP v0.3.9 entregue pelo Mestre, preservado sem alterações.
Fonte da alteração de regra: errata oficial de 20/12/2024, página 106 do Core Rulebook:
https://cdn.marvel.com/u/prod/marvel/i/pdf/MMRPG_Errata_20241220.pdf

## Implementação
- Um quadro DialogV2 por combatente/rodada: Sem Conversão (1/1), Priorizar Ataques (2/0), Priorizar Reação (0/2). O quadro calcula os totais reais, inclusive bônus independentes de Ações/Reações. Reações restritas de Always Ready e Fast Hands não são convertidas.
- Escolha registrada no banco do combatente pelo mesmo protocolo e fila de escrita do Controle de Turno. O primeiro proprietário ativo recebe o quadro; Mestre/Assistente primário para NPCs, tokens ocultos ou ausência de proprietário ativo. Sem escolha registrada, usam-se os limites normais. Fechar o quadro não congela a escolha, que pode ser aberta pela ficha. Confirmar 'Sem Conversão' congela a opção. Não há gasto de Focus ou Reação pelo próprio poder.
- Chaves por encontro, fase e rodada. Rodada Bônus elegível, rodada normal e rodadas exclusivas Time-Out têm escolhas distintas. Reações consumidas antes da vez do próprio combatente não são repostas ao chegar sua vez. Escolhas expiradas/repetidas, conversão que anule recurso já utilizado e solicitações sem propriedade são recusadas.
- M na iniciativa automaticamente, usando a classe da rolagem nativa e o fluxo de iniciativa já existente. Edge adicional independente não é criado. Não exige regra personalizada na Central; o interruptor geral do Controle de Turno continua respeitado.
- As regras antigas de Lightning Actions permanecem cadastradas, mas seus efeitos +Ação/+Reação/M são ignorados. Outras regras e efeitos continuam funcionando.
- O compêndio Powers e a referência Macros_D616 foram alterados somente nos documentos de Lightning Actions, com os mesmos IDs e Rank 4. Migração idempotente conservadora das descrições antigas reconhecíveis em itens mundiais, Actors e tokens sintéticos no carregamento pelo Mestre, bem como importações novas. Textos personalizados não são sobrescritos.
- O README e manuais permanecem intactos. A auditoria geral foi adiada para depois desta atualização pontual.

## Testes
- Comando: `node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs`
- 2.220 aprovados, zero falhas, zero ignorados. 7 regressões novas (incluindo simulação integrada de quatro clientes). As expectativas antigas de Lightning Actions foram substituídas pela errata aprovada; invariantes de outras regras preservadas. Testes históricos de manifesto atualizados para a versão nova. 
- Benchmarks sintéticos de HUD/Controle de Turno mantêm os resultados da v0.3.9; não representam FPS ou latência real.
- Ainda não foi executado um Foundry VTT real. A migração e a entrega dos diálogos dependem do teste na instância com jogadores conectados.

## Roteiro de aceite real
1. Fazer backup do mundo e instalar em cópia de teste. Verificar o texto de Lightning Actions na ficha antiga e no compêndio.
2. Com personagem jogador dono do poder e Mestre conectados, iniciar um combate novo. Conferir Marvel M na iniciativa (sem Central personalizada), a privacidade do card e a possível Rodada Bônus.
3. Conferir os três modos em rodadas sucessivas e os saldos exibidos no HUD: 1/1, 2/0, 0/2 (sem outros bônus). Tentar ultrapassar ou gastar um recurso indisponível e conferir que não há Focus descontado.
4. Confirmar Sem Conversão: não reabrir escolha para alterar a mesma rodada. Fechar sem confirmar: clicar no poder e escolher posteriormente, desde que não converta um recurso já gasto.
5. Conferir reação antes do próprio turno, mudança de turno e nova rodada; não renovar recursos pela segunda vez. Repetir com Combat Reflexes/Reações restritas, se disponíveis.
6. Conferir NPC sem proprietário conectado, jogador desconectado, reconexão e assistente. Configuração antiga da Central não pode duplicar recursos.
7. Conferir transição da Rodada Bônus para rodada 1 mesmo com índice de turno igual e, quando aplicável, Time-Out. Registrar console se houver divergência.
