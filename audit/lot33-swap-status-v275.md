# v0.2.275 — Revisão de Swap Status (Lote 33)

## Diagnóstico

No cenário informado, Darkstep recebeu Em Chamas (Ablaze) por um Sucesso Fantástico de Fire de Thermal Prime. O produtor real `replaceElementalEffect` anota a origem do ataque no namespace `elementalFantastic`. Na v0.2.274, o filtro de Swap Status interpretava essa anotação como vínculo especial proibido. A condição apareceu na lista de bloqueadas mesmo sendo independente da concentração ou de outro efeito.

## Correção

- Aceitar a proveniência elemental conhecida quando a condição simples coincide com a regra do elemento (inclusive a proveniência combinada de condição aplicada em rolagem). A origem do ataque não é copiada; os documentos originais continuam reservados.
- Se a condição elemental possuir duração gerenciada pela iniciativa, guardar somente a contagem necessária no documento temporário, transferir os turnos futuros restantes para o combatente que recebeu o status e, quando necessário, devolvê-los sem iniciar nova duração. Sem relógio seguro, manter arbitragem.
- Não ressuscitar condições removidas ou expiradas durante a troca. Novos ataques elementais independentes não podem reativar, apagar ou consumir como seu o documento reservado ou a cópia emprestada. Remoção explícita de condições protege os originais reservados.
- Continuam excluídos efeitos especiais, estados compostos, vínculos de concentração, condições dependentes de outros poderes e equipamentos. A lista permanece com as 19 condições anteriormente elegíveis; o Mestre continua validando a operação.
- Nenhuma alteração nos poderes Elemental Form, Slip Free, Telekinetic Toss ou Swap Items. O catálogo, compêndios e README permanecem inalterados.

## Validação

`node --import ./tests/bootstrap-v234.mjs --test tests/*.test.mjs`

1672 testes, 1672 aprovados, zero falhas (1662 preexistentes e 10 novas regressões). As regressões usam o produtor real de efeitos elementais com documentos simulados, incluem Fire fantástico aplicado via toggleStatusEffect, confirmação pelo Mestre, mudança de status de um personagem para o outro, listagem de condição por turno, devolução, remoção durante a troca, novo ataque durante a troca nos dois personagens, proveniência combinada e bloqueios, expiração por turno, devolução com duração restante e rollback.

## Roteiro no Foundry VTT v14

1. Atualizar para v0.2.275; recarregar as conexões do Mestre e do Jogador.
2. Thermal Prime acerta Darkstep com Fire em Sucesso Fantástico. Verificar Em Chamas no token/HUD e usar Swap Status de Darkstep com Thermal Prime selecionado.
3. Na lista Enviar, selecionar Em Chamas (Ablaze) e solicitar ao Mestre. Aprovar a troca. Verificar a retirada de Em Chamas de Darkstep e a presença em Thermal Prime, inclusive nas condições de início do turno, tooltip e processamento habitual de dano no fim do turno.
4. Em um teste, terminar a concentração sem remover Ablaze de Thermal: o status deve retornar a Darkstep. Em outro, extinguir Ablaze de Thermal antes de terminar a concentração: o status não retorna.
5. Repetir com condição elemental temporária, por exemplo Surdo (Sound), com ambos na iniciativa; conferir a duração remanescente. Os demais poderes do lote devem manter o comportamento validado.

A suíte automatizada não inicia o Foundry VTT nem simula a interface gráfica real. Validação do Mestre/Jogador e da representação visual dos tokens pendente.
