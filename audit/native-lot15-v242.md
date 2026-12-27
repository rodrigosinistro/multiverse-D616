# Lote 15 — v0.2.242 | Controle de ataques e efeitos especiais

Base: v0.2.241 validada pelo usuário. Quatro registros tiveram alterações mecânicas; Molecular Destabilization recebeu uma simplificação de interface. Outros 16 registros tiveram uma triagem estática por descrição do catálogo e procura de controladores explícitos, sem implementação ou teste funcional individual. Não são 20 novas automações.

## Integrações e correção

| Poder | Alteração | Evidência / limite |
|---|---|---|
| Telespot | Reação ligada ao ataque original, desvio normal sem rolagem, redirecionamento por Agility inclusive para atacante original; falha mantém ataque original | `native-priority-lot13.mjs`, `multiverse-d616.mjs`, `combat/turn-tracker.mjs`. Mestre confirma ataque físico; ataque de alvo único, atual e ainda não resolvido; snapshot de DM/dado/bônus verificável. Dano baseado na fórmula original e RD do novo alvo; efeito especial de arma, modificadores personalizados por alvo, ataques sem snapshot e uso ofensivo por Standard são manuais. Fantástico original mantém seu fator; Fantástico do redirecionamento dobra o resultado. Ação Padrão abre portal e publica regra sem rolar, com custo normal e resolução manual do efeito ofensivo. Se o Mestre recusar uma reação já paga, revisar recursos manualmente. |
| Penance Stare | Metade do dano de Focus contra Tag Heroic em qualquer sucesso | `power-fantastic-damage.mjs`, `multiverse-d616.mjs`: fator por alvo, inclui dano bruto e após RD; arredondamento para cima conforme meio dano existente. Consequência narrativa manual. |
| Snap Shooting | Um ou dois alvos distintos, teste único, rejeita mais alvos antes de gastar recursos e na resolução do dano | `power-target-rules.mjs`, `multiverse-d616.mjs`. Mantém fator metade/dano total e Sangrando no Fantástico, inclusive no ataque focado; texto do catálogo não especifica outro fator para o modo único. |
| Razorwebs | Fantástico confirmado aplica Sangrando mesmo com RD reduzindo dano a zero | `power-conditions.mjs`; proteção que bloqueia a aplicação do golpe permanece no fluxo geral de bloqueio. |
| Molecular Destabilization | Somente botão Selecionar centro no mapa e Cancelar; não lista atores como objetos | `native-priority-lot13.mjs`. Defesa, prévia de vítimas, Reach, raio, Fantástico, Dampen e confirmação do Mestre preservados; suporte a cards antigos com token de objeto permanece para compatibilidade. |

## Triagem adicional: 16 registros (não validados individualmente)

Consulta ao catálogo `apps/charactermancer/data/powers.json`, busca literal dos nomes em `scripts/*.mjs` e inspeção de `native-power-control.mjs`/`power-control-rules.mjs`. Ausência de nome no código não demonstra ausência de toda automação: podem usar rotinas genéricas. Os itens seguintes são candidatos de investigação; não declarados concluídos.

| Poder | Power Set | Próxima auditoria |
|---|---|---|
| Repulse | Spider-Powers | Teste não-combate Melee TN16 e deslocamento/arremesso; verificar reaproveitamento de movimento forçado. |
| Stick Around | Spider-Powers | Ligação entre objetos/personagens e fuga Melee TN16; estudar condições e liberação. |
| Disrupt Electronics | Phasing | Bloqueio temporário de poderes tecnológicos; identificar quais itens são tecnológicos com o Mestre. |
| Boost Powers | Power Control | Ampliar todos os poderes do alvo, custos e Fantásticos; reutilizar os estados de Dampen sem duplicar o motor. |
| Bump Power | Power Control | Mesmo mecanismo de amplificação, mas de um único poder; verificar custo mínimo e seleção. |
| Resize Object | Resize | HUD já identifica ação de tamanho; investigar alcance e tamanho de objetos sem Actor. |
| Telekinetic Manipulation | Telekinesis | Manipulação e oposição Logic vs Agility; objetos e decisões narrativas do Mestre. |
| Blink Barrage | Teleportation | Teleporte de até Rank e Trouble por rodada; verificar integração com movimento e Blur. |
| Power Cosmic | Basic | Uso temporário de poder elegível por Rank, custo e concentração de permanentes; reutilizar Copy Power com restrições próprias. |
| Power Slider | Power Control | Estados potencializado/normal/enfraquecido; combinação com Dampen e critérios narrativos. |
| Powerful Hex | Magic | Uso temporário de poder por Rank; mesma família de Power Cosmic, sem presumir regras de custo idênticas sem verificar. |
| Astral Form | Magic | Corpo físico e avatar simultâneos, intangibilidade/visibilidade e movimento; permissões e retorno. |
| Astral Form | Telepathy | Mesmo núcleo astral, verificar requisitos e custo próprios. |
| Possess Vehicle | Magic | Integração com Veículos 2.0, controle remoto e testes de Ego; dano por contato requer validação. |
| Possession | Magic | Controle temporário e testes de resistência condicionais; preservar propriedade e corpo original. |
| Telepathic Possession | Telepathy | Elo Telepático, Focus zero e oposição Logic; reutilizar controle temporário sem transferir propriedade permanentemente. |

## Aceitação no Foundry v14

- Molecular: abrir o poder com vários alvos marcados e confirmar que nenhum ator aparece no diálogo; escolher centro no mapa, defesa e aplicar dano; cancelar antes do custo.
- Telespot: ataque físico de alvo único no turno atual, ainda sem dano; selecionar Reação, desviar acerto comum e confirmar com Mestre. Em outro ataque, redirecionar ao atacante ou terceiro, verificar Agility, Edge/Trouble, dano com dado original e RD do novo alvo; testar falha e Fantástico. Testar modo Standard separadamente, sem ataque automático.
- Penance Stare: comparar Heroic e não Heroic com mesma RD, acerto comum e Fantástico. Conferir card e Focus.
- Snap Shooting: testar 1/2/3 alvos e duplicidade; resultado de dano e Sangrando por alvo.
- Razorwebs: Fantástico confirmado com dano positivo e com RD total; ataque comum não aplica Sangrando; proteção bloqueadora mantém regra geral.

Regressão Node (Hooks simulados): `node --import ./tests/bootstrap-v234.mjs --test tests/*.test.mjs` — 1.400 testes aprovados, 0 falhas, 6 testes acrescentados e um cenário de Razorwebs atualizado. Testes estruturais de versão e de reserva de recursos atualizados para os novos caminhos. Não substitui teste em dois clientes Foundry. Não publicado no GitHub.
