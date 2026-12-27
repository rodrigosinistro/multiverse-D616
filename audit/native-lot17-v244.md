# Lote 17 — Multiverse-D616 v0.2.244

Base v0.2.243 aprovada pelo usuário. Escopo: oito candidatos pendentes e doze registros passivos relacionados à nova simulação. Esta é uma auditoria dirigida de 20 registros, não 20 novas automações nem 20 validações individuais no Foundry.

| Registro | Resultado | Evidência e limite |
|---|---|---|
| Power Slider | Nova integração | `native-priority-lot17.mjs`, `power-control-rules.mjs`: três estados, confirmação GM, expiração, fatores, DM e benefícios de Fantástico nos mecanismos integrados. |
| Resize Object | Nova integração delimitada | Seleção de Tile dentro de Reach; limites de Grow/Shrink e categoria inicial confirmada pelo GM. Escala proporcional, centro preservado, alteração permanente. |
| Disrupt Electronics | Integração parcial | Confirmação GM, seleção de poderes eletrônicos próprios, bloqueio de Item.roll e efeitos transferidos, expiração no fim do turno do alvo. |
| Power Cosmic | Integração parcial | Simulação passiva numerada de Basic com Rank e custo; cópia temporária ligada à Concentração real. |
| Powerful Hex | Integração parcial | Mesmo controlador, custo numerado; Rank 2 mínimo do usuário. |
| Stick Around | Pendente | Ligação entre duas entidades, liberação intencional e fuga Melee TN 16. |
| Repulse | Pendente | Resistência Melee TN 16, regras de arremesso, salto e suspensão. |
| Telekinetic Manipulation | Pendente | Objetos, linha de visão, alcance 5×Rank e Logic contra Agility quando houver oposição. |
| Mighty 1 | Efeito existente identificado | DM Melee e non-combat +1; transferido. |
| Mighty 2 | Efeito existente identificado | DM Melee e non-combat +2; transferido. |
| Mighty 3 | Efeito existente identificado | DM Melee e non-combat +3; transferido, custo simulado 15 Focus. |
| Mighty 4 | Efeito existente identificado | DM Melee e non-combat +4; transferido. |
| Brilliance 1 | Efeito existente identificado | DM Logic e non-combat +1; transferido. |
| Brilliance 2 | Efeito existente identificado | DM Logic e non-combat +2; transferido. |
| Brilliance 3 | Efeito existente identificado | DM Logic e non-combat +3; transferido. Custo 15 mesmo com numbered=0 no catálogo. |
| Brilliance 4 | Efeito existente identificado | DM Logic e non-combat +4; transferido. |
| Sturdy 1 | Efeito existente identificado | RD Health 1; transferido. |
| Sturdy 2 | Efeito existente identificado | RD Health 2; transferido. |
| Uncanny 1 | Efeito existente identificado | RD Focus 1; transferido. |
| Flight 1 | Efeito existente identificado | Ativação, cálculo por Rank e fator de velocidade fora de combate; transferidos. |

## Escopo da simulação

O menu de Power Cosmic/Powerful Hex aceita 26 registros do catálogo (condicionados ao Rank e à ausência de duplicata), das famílias Mighty, Accuracy, Brilliance, Discipline, Sturdy, Uncanny e Flight. O efeito é concedido a partir de uma cópia temporária do poder e dos seus efeitos transferidos. O controlador de Copy Power remove a cópia quando a Concentração do poder de origem termina. O Rank é validado pelo pré-requisito textual. A cobrança é 5 × o número no nome, inclusive quando o campo `numbered` do catálogo está incorreto. Requer Concentração disponível. Não simula ainda poderes de ataque, ações especiais ou outros permanentes. Seus efeitos narrativos e controladores que leiam propriedades diretamente devem ser conferidos pelo Mestre. Os demais usos continuam manuais. Não foi feita alteração no catálogo.

## Limitações / decisões

- Power Slider: mudança significativa de critério decidida pelo Mestre, não inferida de toda rolagem. A janela não gasta ação nem Focus, pois registra o estado passivo. A expiração fora de combate usa o tempo do mundo do Foundry (86.400 segundos). O efeito oposto externo neutraliza, não duplica bônus. Efeitos especializados fora do controlador Power Control permanecem manuais.
- Resize Object: apenas Tiles separados do cenário, sem modificar Actors ou o mapa de fundo. O Mestre confirma o objeto e sua categoria inicial; a escala usa a tabela visual de tamanhos do sistema, não a medida física exata do objeto. Custo e ação reservados na confirmação. Tiles bloqueados ou limites de cena podem exigir ajuste do Mestre.
- Disrupt Electronics: o Mestre confirma passagem pelo eletrônico e quais poderes dependem da tecnologia. Em combate, o reinício vai até o fim do próximo turno do alvo (ou do atual, se for o seu turno). Bloqueia rolagem direta e efeitos transferidos, mas não remove automaticamente poderes concedidos por equipamentos, efeitos já ativados ou passivos calculados exclusivamente por outros controladores. Fora de combate, o Mestre resolve.
- As solicitações usam confirmação GM, sem custo antes da confirmação. O fluxo não concede propriedade de tokens. Erros de atualização tentam devolver Focus e Ação; falhas de rede após a aplicação e antes de marcar o card ainda exigem revisão manual.

## Validação

`node --import ./tests/bootstrap-v234.mjs --test tests/*.test.mjs`: 1.415 aprovados, 0 falhas, 8 novos testes. As expectativas antigas de número de versão e da presença de Power Slider no HUD foram atualizadas. Testes simulam documentos do Foundry; validação com dois clientes reais ainda necessária. README, packs e dados do Charactermancer conferidos byte a byte. Não publicado no GitHub.

## Aceitação no Foundry

1. Power Slider: ativar pelo HUD, confirmar potencializado, atacar com Elemental Blast, testar Dampen sobre ele; alterar estado e encerrar combate.
2. Resize Object: colocar um Tile separado próximo ao personagem com Grow 2, selecionar categoria e confirmar; conferir proporção e centro, custo 10 e permanência.
3. Disrupt Electronics: escolher um poder de ataque tecnológico e outro passivo transferido; confirmar; conferir bloqueio e restauração após turno; cancelar outra solicitação sem custo.
4. Power Cosmic/Powerful Hex: simular Mighty 3 ou Brilliance 3 com Rank suficiente, confirmar 15 Focus e uma Ação Padrão; conferir multiplicador e remoção da cópia quando encerrar Concentração.
