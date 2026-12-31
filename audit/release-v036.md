# Multiverse-D616 v0.3.6 — Agarrões e vínculos telepáticos
Base: v0.3.5, validada pelo mantenedor. Data: 28/12/2026.

## Ocorrência da auditoria v0.3.1

A auditoria identificou falta de conferência da contenção anterior em Crushing Grip, Telekinetic Crush e Spin & Throw; Telekinetic Toss servia de referência. Também apontou Mind Reading e Mind Interrogation sem verificação de vínculo ou da proteção de Indecipherable. O escopo desta versão é exclusivamente essa etapa. Os compêndios, regras de mesa e demais automações foram preservados.

## Implementação e decisões

| Poder | Regra de verificação |
| --- | --- |
| Crushing Grip (Martial Arts / Super-Strength) | Um alvo sob agarrão físico próprio. Reação, 5 Focus, Melee vs Resilience. Mantida a aplicação de Imobilizado no Sucesso Fantástico somente após confirmação de dano. |
| Spin & Throw | Um alvo sob agarrão físico próprio que o personagem possa levantar (confirmação do Mestre). Reação, 5 Focus, Melee vs Melee. Mantidas as condições existentes; o Mestre decide a posição livre final dentro do alcance mesmo em falha. Não foi criada regra de soltura automática nem inferida capacidade de levantamento. |
| Telekinetic Crush | Um alvo sob Telekinetic Grab próprio, ativo, concentração transitória válida. Reação, 10 Focus, Logic vs Resilience. Imobilizado no Fantástico vinculado à contenção original, com a mesma fuga (M / TN 20), sem alterar identidade da rolagem de dano. |
| Telekinetic Toss | Mantido o fluxo da v0.2.274 e reforçada a identificação exata de origem, item e concentração. Pode liberar o Imobilizado do mesmo Grab criado por Telekinetic Crush; não libera contenções independentes de outro personagem. |
| Mind Reading | Telepathic Link próprio ativo e alvo original, sem Indecipherable ativo. Ação Padrão, 0 Focus, Logic vs Logic. Sucesso: pensamentos superficiais; Fantástico: pergunta simples adicional. |
| Mind Interrogation | Mesmo vínculo/proteção. Ação Padrão, 5 Focus, Logic vs Logic. Sucesso: pergunta simples; Fantástico: informação mais complexa. |

- Autoridade no Mestre ativo: um jogador recebe um pedido privado de aprovação; o gasto da Reação é conferido novamente na fila serializada do Controle de Turno. O comprovante interno é único, ligado ao jogador, item, tokens, posição do combate e efeitos atuais. Uma aprovação expirada, já usada, ou cuja contenção foi removida/alterada não autoriza gasto. A reserva antecede Focus. Sem combate rastreado ou com a automação de turnos desligada, permanece a aprovação prévia, e o recurso do turno é tratado manualmente.
- Agarrado manual é aceito mediante confirmação do Mestre de que o solicitante é o controlador. Um poder remoto, Imobilizado isolado ou agarrão de outro personagem não substitui agarrão físico próprio. Não se infere o controlador por proximidade. Para efeitos antigos, usa-se a origem do card original ou, se inexistente, o único token do Actor na cena, desde que não haja ambiguidade. Efeitos novos registram a origem exata do token.
- Telekinetic Crush conserva a identidade da rolagem no registro de condições; a identidade da contenção original é separada, usada para fuga, limpeza de concentração e arremesso. Se o vínculo já terminou na confirmação tardia do dano, o sistema não recria Imobilizado. Cards antigos sem o novo comprovante não sofrem migração silenciosa. Dano e Edge/Trouble seguem o resolvedor de ataque existente.
- Mind Reading/Interrogation são testes independentes de dano, com defesa favorecida no empate; não recebem as regras de Edge histórico de Command/Orders/Domination, nem criam Domination ou outros estados. O Mestre informa verbalmente a informação durante a rodada. Quando a proteção Indecipherable ativa é detectada, a solicitação é recusada antes de gastar recursos. Se vínculo ou imunidade mudarem durante a confirmação, a reserva é devolvida. Nenhuma leitura de conteúdo da ficha é automatizada.

## Validação

- 14 testes específicos em `tests/linked-attacks-v036.test.mjs`.
- 9 testes de Mind Reading / Mind Interrogation adicionados em `tests/native-priority-lot35-v278.test.mjs`.
- 4 casos de validação de alvo e alcance adicionados à auditoria v033.
- Regressão integral: **2.161 aprovados / 0 falhas / 0 ignorados**; 27 novos testes.
- Sintaxe JavaScript/MJS e integridade do arquivo ZIP verificadas. Compêndios, README, estilos, ícones e templates preservados byte a byte.

## Testes recomendados no Foundry VTT v14

1. Com personagem e dois inimigos, tentar Crushing Grip (as duas versões) e Spin & Throw antes do agarrão, com Imobilizado isolado ou com agarrão produzido por outro personagem. Confirmar a recusa sem Focus nem Reação consumidos.
2. Aplicar Grappling Technique ou Agarrado manual. Confirmar o dono do agarrão pelo Mestre quando necessário. Efetuar o ataque; conferir rolagem, dano e efeitos como na versão anterior. Para Spin & Throw, validar capacidade de levantar e decidir posição final no resultado de sucesso e falha.
3. Usar Telekinetic Grab e Telekinetic Crush. Conferir a defesa Resilience, Sucesso Fantástico, estado Imobilizado e um único vínculo de fuga M / TN 20. Testar a fuga bem-sucedida e Telekinetic Toss em cenários separados, preservando efeitos não relacionados. Encerrar a concentração antes de confirmar o dano do Crush e conferir que não reaparece Imobilizado.
4. Com jogadores conectados, aprovar a solicitação após remover a contenção, alterar o token alvo, avançar o turno ou trocar o token do mesmo Actor. Confirmar recusa sem débito e ausência de erro novo no console.
5. Usar Mind Reading e Mind Interrogation antes do Telepathic Link; com vínculo ativo, testar falha, sucesso e Fantástico; conferir que apenas o alvo do vínculo é elegível e não há dano ou estados indevidos. Validar Indecipherable ativo, inclusive após ganhar a proteção durante a resolução. Confirmar que a recusa não consome recursos.
6. Confirmar que resistência ao Telepathic Link ou Telepathic Network pelo M, custos e controles dos outros poderes continuam iguais.

Não foi iniciada instância real do Foundry nesta validação. ZIP pronto para publicação manual pelo mantenedor, sem alteração remota.

Próxima etapa: decisões da mesa da auditoria — preservar Lightning Actions original, barreiras e ordens verbais; revisar Speed Blast e Sign Language sem inventar TN.
