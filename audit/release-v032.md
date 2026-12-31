# Multiverse-D616 v0.3.2 — retorno da auditoria

Data da release: 27/12/2026. Base integral: v0.3.1.
Objetivo: resolver as **17 ocorrências confirmadas**, agrupadas em seis causas
técnicas, sem introduzir novas regras de RPG ou publicar no GitHub.

## Registro individual da validação

Os IDs são dos documentos do compêndio de Powers. Cada um foi exercitado
nos testes automatizados da versão 0.3.2. As duas variantes de Banging Heads
são documentos distintos.

| # | Poder | Conjunto | ID | Correção |
|---:|---|---|---|---|
| 1 | Telepathic Network | Telepathy | 6xMTrUYWuhTRP3Jq | Clique M no HUD |
| 2 | ESP | Telepathy | lbIak9xp5RO0clFP | Logic vs Vigilance, teste opcional |
| 3 | Brawling | Basic | oNOWEQjs8ThfNr6O | Defesa e supressão |
| 4 | Evasion | Basic | DEpW2tZg8a68twPH | Defesa e supressão |
| 5 | Integrity | Basic | PGRJz0tbu73b76as | Defesa e supressão |
| 6 | Wisdom | Basic | IHiJS6dFPLqNbLrl | Defesa e supressão |
| 7 | Banging Heads | Martial Arts | 3YPAuV8JaTpZ0cEy | Efeito em multi-alvo |
| 8 | Flying Double Kick | Martial Arts | zwMNsvxAe63Xdw8S | Efeito em multi-alvo |
| 9 | Dance of Death | Ranged Weapons | 491xrGpqoQAbGdGo | Efeito em multi-alvo |
| 10 | Orchestra of Overkill | Ranged Weapons | LZGpOUPnHc7wRNKe | Efeito em multi-alvo |
| 11 | Snap Shooting | Ranged Weapons | UTTdPifPgsvPH09T | Efeito em multi-alvo |
| 12 | Banging Heads | Super-Strength | m7vO6YxeKIWBYlXf | Efeito em multi-alvo |
| 13 | Ground-Shaking Stomp | Super-Strength | x6SFDLzVRg3TuLvv | Efeito em multi-alvo |
| 14 | Unrelenting Smash | Super-Strength | XzTh6gejjmBpBDJk | Efeito em multi-alvo |
| 15 | Coiling Crush | Plasticity | RYfaKNoA6JPVpTEc | M sem card de origem |
| 16 | Understand Spoken Language | Translation | qtuUPTjtGj4sm5Kb | Logic TN 13 |
| 17 | Understand Written Language | Translation | iuKh0lxRZYt8SKKf | Logic TN 13 |

## Implementação

- Telepathic Network: inclusão no seletor de eventos que encaminha ações
  da grade de poderes ao handler já existente. Preservada a aprovação
  exclusiva pelo Mestre ativo, ação do alvo e custo de Focus.
- ESP: corrigidos `system.attackTarget` e `system.powerCheck` no compêndio.
  O resolvedor identifica a combinação original Logic/Logic da família
  Telepathy, quando não é um ataque, e a corrige para Logic/Vigilance.
  Mantém o teste situacional e não sobrescreve uma defesa alternativa
  personalizada ou outro conjunto de poderes.
- Brawling/Evasion/Integrity/Wisdom: a prévia do card chama a função
  `normalizeConditionDefense` compartilhada com dano/condições. Foi mantido
  o suporte do chat a nomes com sufixo. Poderes suprimidos não alteram a
  defesa, poderes permanentes anexados continuam reconhecidos e a defesa do
  alvo não é revelada ao jogador na prévia.
- Multi-alvo: a flag `powerConditionApplication` do ChatMessage registra
  assinatura da rolagem e identidades de regras efetivamente aplicadas por
  destinatário. Confirmações parciais da mesma rolagem preservam destinatários
  confirmados sem alteração. Repetir o card não ressuscita efeitos já
  eliminados, mesmo se o documento for relido. Uma nova rolagem ou novo ataque
  permite novos efeitos; mudanças reais de confirmação/decisão continuam
  conciliáveis. Para cards anteriores à atualização, a primeira confirmação
  parcial assume que os efeitos dos alvos anteriormente confirmados já foram
  tratados, protegendo contra recriação de efeitos antigos. Não há migração
  retroativa nem preenchimento de condições históricas ausentes. A fusão dos
  comprovantes e a conciliação estão dentro da fila do ataque, no Mestre ativo.
  Mantida a proteção específica de Spider-Strike da v0.3.1.
- Coiling Crush: o UUID do controlador registrado na condição é resolvido
  quando a mensagem original não existe ou sua fonte não corresponde ao
  UUID. O mesmo caminho determina a defesa na tentativa e na confirmação.
  Se a defesa não estiver disponível no momento da tentativa, ela é bloqueada
  antes de gasto; se a fonte desaparecer depois do clique, a confirmação não
  inventa uma defesa. O Mestre deve resolver o caso em mesa.
- Translation: atualizados `system.rollTargetNumber=13` e
  `system.powerCheck=true` dos dois documentos. Cópias antigas canônicas com
  defesa vazia e TN 0 (valor inicial do modelo) são compatibilizadas no
  resolvedor; valores positivos personalizados e testes contra defesa
  explícita permanecem respeitados. Nenhum documento de ator é regravado.

## Validação automatizada

Comando executado offline no pacote extraído:

```sh
node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs
```

Resultados: 2.050 aprovados, 0 falhas, 0 ignorados. A suíte anterior de
2.026 testes foi preservada e 24 novos cenários foram adicionados.
Asserções de versão/CHANGELOG foram atualizadas. O teste histórico do
Lote 20 conserva sua fonte congelada e espera a reclassificação explícita
de três rolagens antigas como testes sem dano.

- `tests/native-priority-lot39-v289.test.mjs`: criação de rede real na fixture,
  clique renderizado no ícone e texto em ambos os HUDs, pedido único,
  cancelamento sem gasto e desligamento só do participante.
- `tests/audit-v032-rolls-defenses.test.mjs`: documentos reais de ESP,
  os dois testes de língua e os quatro defensivos. Método real da prévia
  do chat e trecho real de adjudicação de dano executados em contexto
  controlado. Asserções de sigilo, poderes anexados, supressão,
  restauração, defesa/TN personalizado, falha 12 e sucesso 13.
- `tests/spider-strike-v031.test.mjs`: oito documentos de multi-alvo,
  novo ataque, nova rolagem, remoção e expiração, confirmação concorrente,
  card legado, mudança real de decisão, preservação de condição manual e
  proteção específica da teia. Coiling Crush sem mensagem, falha e sucesso
  via M, token sintético, exclusão entre clique e confirmação e controlador
  ausente antes de gastar.
- Compêndios: 400 Powers, 79 Traits, 62 Tags, 41 Origins, 18 Occupations,
  13 Items e 162 Macros (775 registros principais). Leitura offline do
  LevelDB com CRC32C, comparando todos os documentos e IDs com a v0.3.1.
  Apenas ESP e os dois documentos de idioma receberam alterações de
  metadados. Os restantes compêndios, README, licença, CSS, ícones,
  templates e configurações do mundo foram preservados.

## Conferência no Foundry v14

Esta é uma versão corrigida e validada por testes automatizados. Não foi
executada na instância Foundry do mantenedor; o console real e as interações
com módulos opcionais precisam de conferência própria.

1. Fazer backup do mundo e do sistema antes de instalar o ZIP. Confirmar
   a versão 0.3.2 no Foundry. Ativar as automações usadas pelo teste.
2. Abrir uma sessão com Mestre e jogador proprietário. Criar uma rede com
   um membro forçado e um voluntário; no HUD clássico e persistente, clicar
   no ícone e no texto, cancelar uma solicitação e aprovar outra. Conferir
   que apenas o membro que resistiu sai e que uma única ação foi usada.
3. Testar ESP de Logic com Vigilance 18 e Logic 12, total 15; inverter
   valores e testar o caso sem oposição. Usar um poder importado e uma
   cópia antiga da ficha.
4. Testar os quatro poderes defensivos com alternância de supressão e
   defesa base 18, alternativa 12 e total 15. Conferir chat do Mestre,
   dano real, condições e sigilo no cliente do jogador.
5. Para cada um dos oito registros multi-alvo, confirmar A após acerto
   Fantástico, remover/expirar a condição, confirmar B e verificar que A
   permanece livre. Repetir com outra rolagem e efeito manual independente.
6. Para Coiling Crush, apagar apenas o card original com a concentração
   ativa; clicar em M, falhar e ter sucesso. Repetir com token sintético.
   Testar sem acesso ao controlador e confirmar o aviso sem gasto antes
   da rolagem.
7. Para os dois idiomas, rolar Logic com totais 12 e 13, sem marcar alvo,
   e verificar falha e sucesso sem DAMAGE. Repetir com um token marcado.
8. Repetir Spider-Strike em dois alvos, confirmar teia somente no
   Fantástico e escapar com Melee TN 20; confirmar B depois que A escapou.
9. Monitorar o console. Se encontrar exceção, registrar a primeira pilha
   completa, cliente, poder, rodada, efeito e sequência de ações. Comparar
   também com módulos opcionais desativados em uma cópia do mundo.

## Fora do escopo desta release

As automações parciais e decisões a confirmar apontadas na auditoria,
incluindo limites de alcance/quantidade de alvos, deslocamentos opcionais,
movimento forçado, regra fora do turno de Coiling Crush e TN de Understand
Sign Language, permanecem para etapas próprias. Nenhuma nova decisão de
regra foi tomada nesta release.

## Distribuição manual

ZIP integral contendo a pasta `multiverse-d616/`, com o manifesto
`system.json` versão 0.3.2 e URL de download apontando para a release
`v0.3.2`. Preservadas URL do manifesto na branch main e compatibilidade
declarada com Foundry v14. Publicação no GitHub é de responsabilidade do
mantenedor. Não foi realizada automaticamente.
