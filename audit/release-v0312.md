# v0.3.12 — Lote 02: ciclo de vida dos efeitos

Base exclusiva: ZIP v0.3.11 aprovado, SHA-256
`f2a876f337946f144253901ed5365e6c3b5396dbb7e32928c806d44964310233`.
Escopo: as 11 ocorrências aprovadas após auditoria direcionada. Sem publicação,
criação de release ou commit no GitHub.

## Matriz de consolidação

| Ocorrência | Correção | Regressão |
|---|---|---|
| 01 Condição encerrada reaparece | Recibo persistente também para condições que não exigem confirmação de dano; nova rolagem continua válida | L02-01 |
| 02 Hellfire Chains se vincula à ativação errada | Snapshot do ID da Concentração no card original; tanto o agarramento fantástico quanto a limpeza de um resultado normal dependem do mesmo vínculo | L02-02, 02b, 02c |
| 03 Healing Factor com Health máximo não registra o turno | Recibo mesmo sem alteração de Health | L02-03 |
| 04 Faltine ativo fica associado ao combate antigo | Reassocia apenas a vítima participante depois do fim do encontro anterior; chamas apagadas não voltam | L02-04, 04b |
| 05 Healing Factor perde recuperação se falha a atualização | Health e recibo no mesmo update do Actor | L02-05 |
| 06 Faltine perde dano se falha a atualização | Health e recibo no mesmo update; flag secundária do ActiveEffect não pode duplicar dano | L02-06, 06b |
| 07 Restoring Factor perde recuperação se falha a atualização | Focus e recibo no mesmo update e sob a fila de Focus existente | L02-07 |
| 08 Healing Factor continua curando quando suprimido | Verifica supressão, empréstimo e validade da cópia, como Restoring Factor; mantém poderes de equipamento | L02-08 |
| 09 Falha de um personagem interrompe os demais | Isolamento por recuperação/efeito; erros agregados e alerta ao Mestre após os demais processamentos | L02-09 |
| 10 Excluir o poder deixa Concentração e dependentes | Encerramento do ID exato do Item/Power associado, preservando outras ativações | L02-10 |
| 11 Desativar a Concentração deixa slot ocupado | Desativação do efeito transitório encerra a ativação, libera a vaga e impede reativação sem passar pelo fluxo normal; efeitos manuais preservados | L02-11, 11b |

A lógica de Power Conditions compartilha o mecanismo de recibo existente, sem
reconstruir as automações. A modificação do recurso e seu recibo periódico são
enviados em uma atualização única do Actor. A identificação secundária de
Faltine continua disponível no próprio ActiveEffect para compatibilidade. A
remoção de efeitos dependentes de Concentração é serializada por origem.

## Validação

Comando: `node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs`.
**2.254 aprovados, zero falhas, zero cancelados, zero ignorados**; 16 novas
regressões sobre a v0.3.11 (2.238). Também foram atualizadas as expectativas
de versão e os mocks de Actor.update para reproduzir a atualização conjunta
de campos system/flags. A suíte abrange os compêndios, catálogo, regras e
controladores previamente testados. README, manuais, compêndios, CSS e
templates não foram alterados.

## Compatibilidade e decisões

- Sem migração destrutiva. Os registros de aplicação utilizam as flags
  existentes ou novos recibos persistentes no Actor. Para cards anteriores à
  atualização, condições já expiradas e ainda não registradas não têm histórico
  recuperável; evite reprocessar cards antigos. Hellfire Chains legado sem
  vínculo exato não cria/encerra Concentração via confirmação; dano continua
  adjudicado normalmente e condições já presentes são preservadas. O Mestre
  decide as consequências pendentes desses cards antigos.
- Desativar um efeito transitório de Concentração equivale a encerrar aquela
  ativação (o efeito é removido). Voltar a usar o poder segue o fluxo normal
  com seus requisitos/custos. Não altera condições manuais nem outras reservas.
- Os erros de update não registram a operação separadamente do recurso. Se
  a falha persiste, o Mestre recebe alerta: confira o console e os recursos
  antes de avançar. Repetir a mesma transição permite concluir as operações
  ainda sem recibo e não repete as já gravadas. Não há tentativa cega de
  recuperar um turno histórico depois de avançar outras rodadas. Comprometimento
  de conexão/resposta após uma gravação e troca de GM no meio da atualização
  exigem conferência real, conforme a validação multiplayer futura. O histórico
  de recibos tem limite de 500 entradas por tipo, preservando a janela existente.
- Permanecem em observação R01 (alvo entra na iniciativa após a condição),
  R02 (timing de poderes recorrentes na Rodada Bônus) e R03 (replay do
  controlador de ignição após extinção, protegido pelo fluxo normal de dano).
  Nenhuma alteração deliberada nesses três comportamentos.

## Roteiro de aceite no Foundry VTT v14

Os testes automatizados usam documentos simulados, não um servidor real.
Recomenda-se instalar em uma cópia do mundo antes da publicação.

1. Flare e Webcasting: aplicar, expirar/remover, sincronizar o card anterior
   sem nova rolagem. Confirmar que um novo ataque e EDGE/TROUBLE legítimos
   continuam funcionais. Preservar condições aplicadas manualmente.
2. Hellfire Chains: confirmar dano fantástico com a Concentração original.
   Encerrar aquela Concentração, usar novamente o poder, confirmar o card
   anterior (normal e fantástico). Confirmar que apenas a origem válida
   interfere nas condições e que os testes subsequentes continuam funcionando.
3. Healing Factor e Restoring Factor: testar recurso cheio, parcialmente
   preenchido, retroceder/avançar, supressão e liberação. Usar também fora
   de combate e com equipamento portador de poder.
4. Faltine: efeito ativo e dano no fim de cada rodada, redução de dano,
   extinção, fim do encontro e novo combate. Verificar que não causa dano
   num encontro simultâneo não relacionado. Observe o console e a gravação
   de recibos com dois clientes; se uma atualização falhar, conferir recursos
   antes de avançar.
5. Mestre/Assistente/proprietário: criar duas Concentrações, remover apenas
   uma das fontes ou desativar seu efeito, conferir alvo, HUD e slot. Usar
   novamente para testar custo e limite por Rank; testar equipamento com
   poderes anexados e efeitos manuais.
6. Repetir smoke test de Lightning Actions, barreiras, ataques de atributo,
   HUD, Spider-Strike, Concentração e regras da Central conforme v0.3.11.
