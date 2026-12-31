# Auditoria — Multiverse-D616 v0.3.8
Data: 29/12/2026 | Base aprovada: v0.3.7 | Foundry VTT v14.

## Escopo solicitado
- Janela original de Seleção de Alvos de atributos normais durante o combate:
  usar alvo marcado (se exatamente um), Selecionar no mapa, Sem alvo, Cancelar.
  Zero ou um alvo. Sem alvo confirma o ataque, limpa a marcação anterior e
  grava uma lista de alvos vazia congelada; cancelar deixa a marcação intacta.
  O card de cálculo de dano também preserva a lista e não pode adquirir um
  destinatário por marcação posterior ou por resolução de nomes.
- Todos os caminhos (ficha de personagem, NPC e veículo, HUD clássico e
  persistente e macro de atributo) reservam uma Ação Padrão antes de publicar
  um ataque de atributo. Usa o mesmo banco do Controle de Turno, inclusive
  Ações adicionais; valida a propriedade, combatente/token e posição atual.
  Para veículos, preservada a regra do tripulante responsável. O Mestre
  autoriza a reserva na fila serial e responde ao solicitante. Sem Ação,
  sem combatente ou sem confirmação, a rolagem não é publicada. O interruptor
  de automação permanece respeitado. Em caso de falha confirmada na geração
  do card, tenta devolver a Ação no mesmo banco/posição; se não for possível,
  o sistema avisa para conferir manualmente. Uma falha de comunicação que
  impeça confirmar a reserva requer conferência do saldo antes de repetir.
- Ataques de atributo Melee/Agility causam Health; Logic/Ego causam Focus.
  A categoria é gravada no card e usada pelo fluxo existente de dano, RD
  e aplicação. A defesa segue o resolvedor atual (Brawling, Evasion,
  Wisdom, Integrity), e não altera a categoria de dano. As automações e
  categorias específicas de poderes/armas permanecem intactas.
- Fora de combate, Resilience/Vigilance e NON-COMBAT CHECK explícito não
  exigem alvo nem gastam Ação. A seleção de 0 alvos durante um ataque de
  combate continua sendo um ataque e consome a Ação Padrão.
- Privacidade da iniciativa, histórico e README/compêndios preservados.
  ZIP preparado para publicação manual.

## Roteiro de validação real no Foundry (pendente)
1. Com Ação disponível, ataque usando Agility. Verifique que a janela apresenta
   "Sem alvo" ao lado de "Selecionar no mapa". Cancele: nenhuma rolagem e
   nenhum gasto. Repita selecionando um alvo: exatamente uma Ação gasta.
2. Avance ao próximo turno do personagem; use "Sem alvo". Verifique o gasto
   de uma Ação, o card sem destinatários, e que marcar um token antes de
   calcular/confirmar o dano não faz o token receber dano.
3. Confirme que uma segunda tentativa quando não há Ações é bloqueada;
   com Lightning Actions, teste as duas Ações existentes. Edge/Trouble e
   confirmação do dano da primeira jogada não gastam outra Ação.
4. Teste MELEE e AGILITY contra HEALTH e EGO e LOGIC contra FOCUS, inclusive RD,
   defesa trocada por trait, Sucesso Fantástico e empate. A regra de dano
   dos poderes permanece como antes.
5. Repita pela ficha, HUD, macro, NPC e veículo; com veículo, o débito
   permanece no tripulante responsável. Teste com jogador e Mestre conectados.
6. Verifique NON-COMBAT CHECK, RES, VIG e rolagens fora de combate; nenhuma
   Ação gasta. Role iniciativas com mais de um jogador; privacidade preservada.
7. Verifique que o log do console permanece sem novos erros durante os fluxos.

## Validação automatizada
Inclui seleção opcional, cancelamento, categorias de dano, ausência de
reaproveitamento de alvos, reservas/refunds, limites de Ações, turno mudando,
propriedade e sincronização em quatro clientes Node isolados (Mestre,
Assistente, proprietário e outro jogador). Não substitui a validação real
no Foundry VTT. Resultado: 2.204 testes aprovados (19 novos), zero falhas ou ignorados.
