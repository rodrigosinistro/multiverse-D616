# Revisão do Lote 22 — v0.2.257

Base: ZIP v0.2.256. Escopo: retorno do Mestre de 07/12/2026, sem iniciar Lote 23.

## Possuído
- Nova condição `mmrpg.possessed` no catálogo. Possession e Telepathic Possession temporárias criam efeito separado no alvo ao obter sucesso. Vínculo identifica a cena, origem, alvo, Actor possuidor e efeito de concentração específico.
- Limpeza no fim da concentração (incluindo exclusão/disable do efeito e remoção de status de concentração), encerramento pelo card, Exorcism normal/Fantástico e exclusão do token de origem. Efeitos manuais ou vínculos de outros possuidores não são removidos por essa rotina. Transferência mental permanente e possessão narrativa permanecem arbitradas pelo Mestre.
- A condição é indicativa; não concede propriedade ao possuidor nem substitui regras de fuga. Efeitos iniciados em versões anteriores não são retroativamente recriados; encerre e reative para visualizar a condição.

## Time-Out Tag
- Nova condição `mmrpg.time-out-tag` no ActiveEffect do alvo, cuja flag existente controla o congelamento e duração. Tile usa flag, sem condição de Actor.
- Interceptação do avanço normal de iniciativa: procura o próximo destino não congelado, calcula expiração na posição pretendida (inclusive ao virar rodada), respeita o sentido da navegação e não retira o combatente da lista. Rodada Bônus também exclui participantes congelados. Se a aplicação por Reação congela o combatente ativo, solicita avanço do turno. Nenhuma reposição de recursos em turno ainda congelado.
- Condição criada em nova ativação; expiração, encerramento antecipado e limpeza de fim de combate usam a rotina de Tag já existente. Time-Out e Bubble não foram reimplementados.
- Status manuais sem flag não simulam um Tag ativo. As duas condições são estados de controle e não foram adicionadas à lista de efeitos genéricos da Central de Automações.

## Logs
- Jogador: 24 ocorrências textuais de `performance warning: READ-usage buffer was written...`.
- Mestre: 54 ocorrências textuais do mesmo aviso.
- O aviso é emitido durante o desenho/inicialização do canvas, sem stack apontando para o sistema. A mensagem descreve uma cópia de leitura de buffer descartada por reescrita. Não foi possível isolar o responsável (Foundry/driver/navegador/módulo) com esses logs. Não ocultar o aviso, alterar o renderizador ou atribuir ganho de FPS não medido.
- Também existem erros do Force Client Settings, aviso de janela abaixo de 1024×768 e, no jogador, ausência de contexto seguro para Spritesheet Generator. São diagnósticos separados, não corrigidos neste pacote.

## Validação
Comando: `node --import ./tests/bootstrap-v234.mjs --test tests/*.test.mjs`.
1.474 testes de base + 4 novos = 1.478 testes. Testes Node.js com mocks, sem Foundry real.

Roteiro prático Mestre/jogador:
1. Possession em alvo Focus 0, confirmar sucesso: alvo deve exibir Possuído e possuidor deve manter Concentração. Encerrar pelo card ou remover a concentração: condição vinculada desaparece; condições independentes ficam.
2. Exorcism normal, falha e Fantástico: verificar marcador e efeito correto; repetir com Telepathic Possession.
3. Tag de duas rodadas: alvo entre outros combatentes, depois como último da iniciativa. Avançar pelo controle nativo e HUD D616. O alvo não recebe turno enquanto congelado e volta à posição original na iniciativa ao expirar. Testar Reação sobre combatente ativo e encerramento antecipado.
4. Testar Rodada Bônus, Time-Out original e Time-Out Bubble sem alteração de seu comportamento. Verificar atualização dos ícones no cliente jogador, inclusive sem selecionar token.
5. Para isolar warnings gráficos, comparar a mesma cena no mesmo cliente com módulos desativados em mundo de teste e, se persistir, comparar renderização em outro navegador/driver. Não alterar o mundo de produção para diagnosticar.

Sem publicação no GitHub; README e compêndios preservados.
