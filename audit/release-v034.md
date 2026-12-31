# Multiverse-D616 v0.3.4 — Movimento posterior aos poderes

27/12/2026. Base integral: v0.3.3 aprovada pelo mantenedor.
Escopo: os dois casos de movimento posterior da auditoria v0.3.1.
Fonte de regras: documentos Spider-Strike e Spider-Dodge do compêndio Powers já aprovado. Nenhuma errata externa ou alteração de documentos do compêndio.

## Comportamento

### Spider-Strike (ID awztSZyX0TbL3rZt)
- A rolagem guarda a identidade do item, do combatente e dos alvos revisados da v0.3.3, bem como posição atual da iniciativa. O Mestre confirma o resultado no card original (DANO ou 1/2 DANO). Erro de todos os alvos também libera o movimento; o efeito não exige acerto.
- Um crédito por rolagem confirmada, separado da Ação de Movimento normal. Corrida, Salto e Escalada: metade da velocidade atual de um dos modos disponíveis. A primeira movimentação elegível seleciona e fixa o modo desse crédito. Pode ser utilizada em trajetos parciais desse mesmo modo dentro do turno, nunca duplicada por alvo ou confirmação do card. Dois ataques distintos podem gerar dois créditos legítimos, mas um único deslocamento só utiliza um crédito Spider.
- Ex.: Run 10, Jump 8, Climb 6; opções 5 corrida, 4 salto ou 3 escalada. Se escolher Salto e mover 2 espaços, ainda restam 2 de salto. Movimento em outro modo não gasta esse crédito. O excesso de distância é registrado como movimento normal.
- Mantém a fuga de cada alvo da teia (Melee TN 20), o limite 1–2 alvos e as regras de dano da v0.3.1–3.

### Spider-Dodge (ID xcAIS7tsxb4uo29Z)
- Ao clicar o poder, selecione o ataque original de Agility ainda pendente, contra o token exato. O Mestre valida item/autor, ataque, alvo, cena, turno e disponibilidade da Reação no rastreador. O vínculo e o consumo da Reação são gravados juntos; repetição da mesma declaração não consome outra Reação.
- O atacante ou Mestre ainda aplica TROUBLE no card original, sem nova rolagem de ataque. O resultado final é adjudicado pelo Mestre, inclusive quando Edge/Trouble se anularem. A automação não força reroll nem presume resultado a partir de dados não confirmados.
- Se o resultado daquele defensor for ERROU ou FALHA FANTÁSTICA, ganha um único salto gratuito até sua Jump Speed, mesmo durante o turno de outro combatente. Acerto não concede salto. O modo deve ser Salto. Não pode usar o crédito para corrida/voo, nem guardar sobra para um segundo salto. Ex.: Jump Speed 8, saltar 5 espaços de graça consome a oportunidade de salto; os 3 restantes não são um segundo crédito.
- Se a declaração estiver oculta/narrativa, não houver card original reconhecível ou a automação não puder relacionar o token, a opção explícita "Declaração manual (sem crédito automático)" permite seguir com a adjudicação do Mestre. Cancelar a janela não consome reação. Falha de postagem tenta estornar vínculo e reação, desde que ainda pendentes.

## Rastreador, interfaces e limites

- O rastreador do Mestre registra créditos separados em flags do combatente, com transação serializada. Movimento efetivamente medido utiliza o crédito antes do gasto ordinário. Não muda máximos normais de movimento nem contadores de ação/reação pelo simples ato de conceder um crédito. A aplicação preserva Hit n Run e Teleporte; saldos gratuitos não são debitados em duplicidade. Deslocamentos mistos sem modo único reconhecível são tratados conservadoramente como movimento normal; faça trajetos separados. Deslocamento forçado identificado pelo sistema, embarque, teleporte e undo/config não usam crédito Spider.
- O dono do token recebe aviso do saldo; os dois HUDs mostram o saldo no tooltip de Movimento, sem adicionar setas normais. O medidor prevê a parte gratuita. A medição geométrica de contingência considera elevação. Nenhum token é deslocado automaticamente e nenhuma regra nova sobre colisão/terreno/obstáculo é criada.
- Créditos válidos somente na posição de iniciativa da concessão (combate, rodada, turno, combatente ativo e fase). Ao mudar de posição, expiram; inclusive rodadas bônus e transições de Time-Out. Fora de combate/Time-Out, poderes narrativos ou deslocamentos sem identificação suficiente requerem Mestre. Se o Mestre mover um token manualmente sem informar ao sistema que é deslocamento forçado, pode ser tratado como deslocamento voluntário; use as automações próprias para movimento forçado ou adjudique manualmente. A detecção depende das informações que o Foundry fornece sobre o movimento.
- As automações respeitam a Central de Automações / Controle de Turnos. O conjunto de configurações e os compêndios permanecem iguais. Não é necessário recriar itens.

## Testes

24 novos casos automatizados, total 2.112; zero falhas e zero ignorados na suíte. Casos usam documentos do compêndio real, créditos parcial/total, troca de modo, multiplicidade de alvos e ataques, confirmação de acerto e erro total, vínculo com Agility, reação/transação do rastreador, visibilidade, cancelamento e estorno, limite do salto, expiração e retrocesso, teleporte/movimento forçado identificado, medição geométrica em 3D, regras de integração no dano e movimento real via funções do runtime. São simulações isoladas: nenhuma sessão Foundry v14 com clientes reais foi executada nesta etapa e não houve nova captura do console do mantenedor.

## Roteiro recomendado no Foundry VTT v14

1. Faça backup, instale em mundo de teste e recarregue Mestre e jogador; inicie combate com três personagens na mesma cena. Mantenha Controle de Turnos ativo. Prepare personagem com Run 10, Jump 8 e Climb 6.
2. Spider-Strike: use um ou dois alvos, confirme DANO e teste sucesso normal, Fantástico e erro em todos. Veja o crédito único do atacante; em Fantástico, confirme o botão M em cada vítima e teste TN 20. Selecione Salto, mova 2 + 2 espaços, confirme que não consome a reserva normal. Mova mais 1 espaço: esse espaço deve contar normalmente. Repita em Corrida (5) e Escalada (3).
3. Na concessão, passe o cursor sobre as quatro setas de Movimento do HUD; confira saldos e prévia do medidor. Tente mudar de modo depois de consumir parte do crédito: deve guardar saldo do modo inicial até o fim do turno. Tente voo e teleporte: não devem debitar o crédito Spider.
4. Em turno de outro combatente, faça ataque de Agility contra o defensor com Spider-Dodge. Clique Spider-Dodge para vincular reação ao card, aplique TROUBLE manualmente e confirme DANO. Se errar contra o defensor, escolha Salto e mova dentro de Jump Speed sem gasto normal; se acertar, verifique que não ganhou salto. Se houver mais de um alvo, confirme que só o defensor que declarou reação e sofreu erro ganha movimento.
5. Tente repetir declaração para o mesmo ataque, cancelar seleção, selecionar ataque de outra habilidade, alvo incorreto ou card já confirmado. Confirme que não há crédito ilegítimo nem consumo adicional. Teste um ataque sem card visível e a opção manual. Examine os dois clientes.
6. Avance o turno com crédito remanescente e retorne pela iniciativa: crédito deve continuar vencido. Teste Hit n Run e Teleporte como controles. Verifique prévia em cena sem grade, salto com elevação e movimento forçado do próprio sistema.
7. Abra o console do Mestre e do jogador para conferir erros novos; registre versão, poder, modo de movimento, ação e log caso algum comportamento seja diferente.

## Distribuição
ZIP integral v0.3.4, manifesto e changelog atualizados, README e 7 compêndios (775 registros) idênticos byte a byte à v0.3.3. Nenhuma publicação GitHub automática. Próximo bloco previsto: separar mudança voluntária e forçada na concentração de Shield Wall e Operations Center.
