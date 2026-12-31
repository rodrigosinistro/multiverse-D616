# Auditoria — Multiverse-D616 v0.3.7
Data: 29/12/2026 | Base aprovada: v0.3.6 | Foundry VTT v14.

## Escopo
Apenas os dois ajustes solicitados antes da próxima fase do planejamento.

- Centralização de testes de atributos em `scripts/attribute-rolls.mjs`.
  As duas fichas legadas também atendem as fichas V2 de personagem, NPC e veículo.
  HUD clássico/persistente e macros de atributos usam a mesma rotina.
- Combate iniciado na cena: Melee, Agility, Logic e Ego normais exigem exatamente
  um alvo por meio da janela já existente de Seleção de Alvos. Preservação dos
  alvos do Foundry em caso de cancelamento. A seleção confirmada é registrada
  no card por UUID e congelada; o resolvedor de defesas existente continua
  aplicando Brawling, Evasion, Wisdom e Integrity, bem como os resultados e
  confirmações já existentes. Os poderes e armas retêm suas próprias regras.
- Testes de atributos fora do combate, Resilience, Vigilance e testes
  explicitamente Non-Combat não têm alvo obrigatório nem dano; ignoram alvos
  previamente marcados sem os apagar. O coletor de alvos no preCreate do
  redutor de dano respeita a seleção vazia congelada.
- Privacidade da iniciativa na criação do documento ChatMessage: após
  processamento nativo do modo de mensagem, os destinatários são Mestres e
  usuários OWNER da ficha exata do combatente. O token sintético é resolvido
  pela cena ou combatente, nunca por uma ficha base quando o token não existe.
  Um marcador novo impede que placeholders sejam mostrados aos não
  destinatários; cards anteriores à atualização permanecem inalterados.
- Preservação do fluxo de iniciativa, ordenação, modificadores, rerrolagens e
  Rodada Bônus. Nenhuma nova regra de dano, custo de ação ou alteração de
  compêndios. Pacote preparado para publicação manual; sem mudanças no GitHub.

## Validação de mesa recomendada (Foundry v14 real, não executada aqui)
1. Fora de combate, marque um token e role os seis atributos pela ficha e pelo
   HUD. Nenhuma janela de alvo, nome do alvo ou botão de dano deve aparecer;
   a marcação do mapa permanece.
2. Inicie o combate. Em cada uma das fichas, HUD e macro, role MLE/AGL/LOG/EGO.
   Confirme o alvo já marcado ou escolha no mapa. Cancelar precisa preservar o
   estado anterior e não criar rolagem.
3. Verificar defesa Brawling (AGL contra MLE), Evasion (MLE contra AGL), Wisdom
   (LOG contra EGO), Integrity (EGO contra LOG); verificar empate e o card do
   Mestre. A defesa e o resultado do alvo continuam ocultos ao jogador até a
   confirmação normal do Mestre.
4. Role RES/VIG e NON-COMBAT CHECK no combate: sem janela de alvo.
5. Com dois jogadores conectados e um Mestre, incluir um personagem de cada,
   criatura de propriedade compartilhada, NPC/veículo sem OWNER de jogador,
   e criatura sintética com OWNER distinto da ficha base. Role iniciativas
   pela janela do sistema e pelo rastreador nativo; confirmar que cada jogador
   vê só as suas, que ambos veem a criatura compartilhada e que o Mestre vê
   todas. Rerrolar e avançar Rodada Bônus/Rodada 1; confirmar ordem e controles.
6. Repetir com modo de rolagem cego ou privado e confirmar a política exclusiva
   da iniciativa; demais mensagens devem preservar o próprio modo de rolagem.

## Resultado automatizado
2.185 testes Node aprovados (24 novos), nenhum erro ou ignorado. Checagem
sintática dos scripts e verificação de integridade do pacote completo.
