# Multiverse-D616 v0.3.9 — revisão de regras

Base: ZIP v0.3.8 aprovado. Escopo deliberadamente restrito: não substituir automações funcionais por novas implementações.

## Correções de produção
- `custom-automations.mjs`: impedir que duplicidades de Lightning Actions (inclusive cópias importadas) elevem os recursos além de +1 Ação Padrão e +1 Reação do mesmo poder. Regras configuradas, status exigidos, interruptores, outras fontes de recursos e opção independente de Edge mantidos. M continua condicionado à regra da Central, não uma automação nativa concorrente. Não aplicar a errata de conversão.
- `movement-concentration.mjs` e `spider-movement.mjs`: a flag legada `forced` só é consultada se for um valor próprio explícito, sem invocar accessors do Foundry (inclusive herdados). Preservadas flags D616, classificação pelo método e decisão do Mestre nos casos incertos. API de referência: https://foundryvtt.com/api/v14/functions/hookEvents.moveToken.html.
- `power-rolls.mjs` e `multiverse-d616.mjs`: o teste canônico de Understand Sign Language sem defesa oposta congela a seleção vazia. Não lê alvos antigos, não altera as marcações do jogador, não cria TN arbitrário. Se o Mestre configurar uma defesa, a seleção normal permanece; se configurar TN, seu valor continua válido.

## Revisão sem alteração de produção
- Barreiras: defesas do criador (Ego/Logic), limiar antes da RD pessoal, absorção total por padrão, destruição somente quando dano excede o limiar e remoção da concentração/Wall correspondente. Opção explícita de excesso não modificada. Regra antiga aprovada.
- Command/Orders/Domination: ordens verbalizadas ao Mestre, decisão do Mestre conforme gravidade, verificação de vínculo e resistência, alvo usa suas ações; não automatizar a execução da ordem ou mudar propriedade do ator. Mantidas perdas de recursos, Edge de resistência, sucesso fantástico e desempate favorável à defesa conforme controladores existentes.
- Speed Blast: teste de Agility vs Agility sem dano; aplica Atordoado no sucesso, acrescenta Caído no fantástico apenas ao alvo. Não atordoa/derruba o atacante.
- Permissões de rerrolagem: o jogador não pode editar o card de outro autor (inclusive do Mestre). O comportamento relatado foi confirmado como esperado pelo usuário.

## Validação automatizada
9 regressões novas: duplicidades, passivas independentes, regras ausentes/desligadas, accessors próprios/herdados, movimentos explícitos e indeterminados, TN configurável, congelamento dos alvos de Sign Language, limiares/consumo de barreiras, efeitos de Speed Blast. Os testes anteriores de Walls/Telekinetic Barrier, Speed Blast, link/Command/Orders/Domination, iniciativa, recursos, atributos e permissão de chat fazem parte da execução completa.

## Aceite no Foundry v14 (pendente, ambiente do usuário)
1. Com a regra original ativa, comparar personagem com e sem Lightning Actions durante a iniciativa e o início do turno: conferir +1 Ação/+1 Reação e M; duplicar temporariamente a regra e confirmar que não dobra recursos. Desativar duplicata, preservar configuração original.
2. Com Elemental/Telekinetic Barrier ativa, disparar ataques de dano abaixo, igual e acima do limiar. Confirmar absorção integral por padrão e que apenas a última ultrapassa o limiar e remove sua Wall. Conferir Ego/Logic do criador.
3. Ativar link e Command/Orders/Domination; conferir janela/decisão de ordem verbal, resistência, recursos e controle do alvo pelo dono.
4. Speed Blast: falha, sucesso normal e fantástico; somente o alvo recebe condições pertinentes. Nenhum dano automático.
5. Understand Sign Language com outro token marcado: roll Logic sem defesa, sem TN inventado e sem alvo no card; marcação continua intacta. Mestre pode adjudicar o resultado.
6. Mover token por arraste, teclado, movimento voluntário e deslocamento forçado; conferir os créditos Spider e concentração Shield Wall/Operations Center. No console, procurar o aviso específico DatabaseUpdateOperation#forced; não esperar que dependências externas deixem de emitir outros avisos.
7. Validar ação de atributo com/sem alvo, Health/Focus, privacidade de iniciativa e Edge/Trouble no card do próprio jogador; o card de outro autor segue bloqueado.

A versão é entregue em ZIP completo, sem publicação automática no GitHub. README, compêndios e recursos visuais preservados.
