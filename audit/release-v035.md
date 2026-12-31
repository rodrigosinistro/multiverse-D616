# Multiverse-D616 v0.3.5 — Interrupção de concentração por Ação de Movimento

Base: v0.3.4, validada pelo mantenedor. Data: 28/12/2026.

## Ocorrência da auditoria

A auditoria da v0.3.1 identificou que Shield Wall (Shield Bearer) e Operations Center (Tactics) perdiam concentração em qualquer atualização de coordenadas X/Y, inclusive deslocamento forçado. O campo de regras dos dois poderes no compêndio vincula o encerramento à utilização de uma Ação de Movimento. O compêndio permanece inalterado.

## Implementação

- Excluídos os dois hooks de encerramento por coordenadas. O Controle de Turno registra a ação e só depois encerra efeitos transitórios ativos vinculados aos itens dos dois poderes. A ativação de Shield Wall exclui somente o próprio item do encerramento, pois o efeito é criado antes de contabilizar a ação.
- Permanecem intactos os demais mecanismos de concentração, cobrança de Focus e remoção dos marcadores dependentes de Operations Center quando a concentração correspondente termina.
- Crédito Spider-Strike, Spider-Dodge, Hit n Run e Advance integralmente gratuito não encerra concentração; sobra cobrada do saldo normal encerra. Teleporte acionado com Ação Padrão ou Reação não interrompe; a escolha de Ação de Movimento interrompe por seu custo explícito. Mover o token com sinalizadores de movimento forçado ou sincronização veicular não debita saldos nem créditos.
- Classificação explícita de método e flags de deslocamento em uma única rotina compartilhada pelo evento nativo e medição alternativa. Configuração, colagem e desfazer são administrativos. Deslocamento por usuário jogador proprietário por arrasto/teclado/HUD é registrado normalmente. Casos ambíguos (por exemplo, arrasto pelo Mestre ou atualização via API sem indicação de intenção) só pedem revisão se houver concentração afetada. O Mestre escolhe registrar como voluntário — respeitando os créditos existentes — ou preservar todos os saldos sem cobrar movimento. Fechar o diálogo também preserva. Se o turno mudar durante a revisão, o sistema alerta para ajuste manual, evitando debitar um banco renovado.
- Ajuste manual positivo da distância usada e cobrança explícita de uma Ação de Movimento também encerram; estorno e reset não encerram e não recriam efeitos. As configurações de automação de Concentração e de Controle de Turno são respeitadas.

A API nativa do Foundry VTT v14 informa o método de movimentação, não a intenção de regra do usuário; referência: https://foundryvtt.com/api/functions/hookEvents.moveToken.html . Fora de um combate rastreado, ou quando uma das automações estiver desativada, o encerramento pode ser feito manualmente pelo Mestre. A escolha em deslocamentos ambíguos é deliberadamente conservadora. Nenhum servidor Foundry real foi iniciado nesta validação.

## Evidências de validação

- 22 testes específicos em `tests/movement-concentration-v035.test.mjs` incluindo efeitos e dependências, mesma ativação de Shield Wall, movimento pago e gratuito, créditos combinados, teleporte, Advance, ação manual, flags de movimento forçado, autoridade do Mestre, descarte seguro de eventos administrativos, deduplicação e revisão.
- Regressões de Fortune, Spider, movimento de grupos e veículos mantidas e atualizadas para a nova fonte de classificação.
- Regressão integral: **2.134 aprovados / 0 falhas / 0 ignorados**.
- Verificação de sintaxe de todos os arquivos JavaScript/MJS e integridade de ZIP; README, 21 arquivos de compêndios, estilos, templates e ícones preservados byte a byte.

## Roteiro para validação na instância v14

1. Iniciar combate com um personagem com Shield Wall e um com Operations Center. Ativar ambos. Verificar o efeito de concentração; Shield Wall mantém a própria postura após seu custo. Operations Center concede seu benefício conforme a regra.
2. Em outro turno, mover voluntariamente um dos personagens por um espaço com saldo normal. Verificar débito único e encerramento apenas da concentração pertinente; verificar que um poder concentrado não relacionado permanece.
3. Reativar um poder. Empurrar o token com um poder de deslocamento forçado automatizado. Verificar preservação de concentração e saldo do movimento. Mover como Mestre sem sinalização explícita; selecionar “Forçado / sem gasto” e verificar os mesmos resultados. Repetir com “Voluntário — registrar”.
4. Validar um deslocamento coberto por Spider-Strike, Spider-Dodge ou Hit n Run (e um Advance válido), depois deslocar além do crédito gratuito em cenário separado. Preservar concentração somente quando o deslocamento inteiro for gratuito.
5. Testar Teleport que permita escolha de recurso: Ação Padrão preserva; Ação de Movimento encerra. Confirmar no Controle de Turno. Conferir também deslocamento administrativo de token e sincronização de passageiro veicular.
6. Repetir com jogador conectado, acompanhando o console de Mestre e de jogador. Verificar que os efeitos não são deletados duas vezes e o movimento não é contabilizado duas vezes. Confirmar ausência de erros novos.

Etapa seguinte da auditoria: vínculos de agarrão e leitura/interrogação mental. A versão é preparada para publicação manual; não houve alteração de repositório remoto.
