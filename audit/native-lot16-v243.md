# Lote 16 — v0.2.243 | Power Control, Blink Barrage e interface

Base: v0.2.242, validada pelo usuário. Revisão de 20 registros do catálogo `apps/charactermancer/data/powers.json` e dos controladores correspondentes. Três integrações novas, nove registros com suporte existente identificado, oito pendências. Não são 20 novas automações, nem 20 testes individuais no Foundry.

## Ajustes de interface

- Confirmações especiais do Mestre (Lotes 2–4, 13–14 e Power Control): classe visual `m616-gm-confirm` compartilhada, fundo azul, texto branco centralizado, largura total, estilo semelhante ao botão Damage. Não se usa a classe `.damage`, para não disparar seu manipulador de dano. Os botões continuam exclusivos do Mestre nos respectivos fluxos.
- Iniciativa: `initiative-message.mjs` identifica flags, opções e flavor PT/EN. `MarvelMultiverseRoll.toMessage`, `preCreateChatMessage` do MMDR e `_enrichAttackTargets` deixam de capturar/exibir alvos para a iniciativa. A seleção real no canvas não é alterada. O render de cards de iniciativa antigos também ignora alvos eventualmente salvos. Mantém dados, Edge/Trouble e rastreamento da Rodada Bônus.

## Inventário dirigido

| Poder | Power Set | Classificação | Evidência / pendência |
|---|---|---|---|
| Bump Power | Power Control | Nova integração | `native-power-control.mjs`, `power-control-rules.mjs`: alvo a 5 espaços, um poder, maior entre custo do poder e 5 Focus; concentração, escalonamento e sucesso aprimorado. |
| Boost Powers | Power Control | Nova integração | Mesmo controlador, todos os poderes do aliado, maior custo aplicável ou 15 Focus; nenhuma rolagem de ataque adicional. |
| Blink Barrage | Teleportation | Nova integração | `native-power-blur.mjs`, `turn-tracker-core.mjs`: reserva de teleporte por Rank e Trouble defensivo por uma rodada; gatilho e destino sob arbitragem. |
| Blink | Teleportation | Existente | `teleportPowerGrant` reconhece o poder e cria reserva igual ao Rank. |
| Blur | Super-Speed | Existente | `native-power-blur.mjs` aplica defesa temporária e expiração; mantém sua duração anterior. |
| Grow 1 | Resize | Existente | `grow-size.mjs`, `token-size.mjs`: escolhas de tamanho, efeitos e sincronização do token. |
| Grow 2 | Resize | Existente | Mesmo controlador, limite correspondente ao nível. |
| Shrink 1 | Resize | Existente | `shrink-size.mjs`, `token-size.mjs`: opções e alterações de tamanho. |
| Shrink 2 | Resize | Existente | Mesmo controlador, limite correspondente ao nível. |
| Resize Other | Resize | Existente | `resize-other.mjs`: toque, alvo voluntário/agarrado, autorização GM, tamanho por nível. Não confundir com Resize Object. |
| Copy Power | Power Control | Existente | `native-power-control.mjs`: cópia de Item temporária, remoção por Concentração. |
| Dampen Power | Power Control | Existente | `power-control-rules.mjs`: redução de alcance/área nos controladores integrados, DM e supressão de Fantástico. |
| Power Cosmic | Basic | Pendente | Seleção do catálogo por Rank, uso temporário sem dupla ação/custo; permanentes precisam converter duração e efeitos. |
| Powerful Hex | Magic | Pendente | Mesmo mecanismo de simulação temporária; custo específico de poderes numerados. |
| Power Slider | Power Control | Pendente | Critério narrativo e estados normal/potencializado/enfraquecido, expiração por combate/dia. A nova amplificação pode ser reutilizada. |
| Disrupt Electronics | Phasing | Pendente | Identificação de poderes tecnológicos e bloqueio por um turno; exige seleção/validação do Mestre, inclusive efeitos passivos. |
| Resize Object | Resize | Pendente | Objeto sem Actor e tamanho/Reach; o controlador de Resize Other exige personagem. |
| Stick Around | Spider-Powers | Pendente | Ligação entre dois elementos, liberação intencional e fuga Melee TN 16. |
| Repulse | Spider-Powers | Pendente | Resistência Melee TN 16, arremesso, salto e suspensão. Não é simplesmente knockback. |
| Telekinetic Manipulation | Telekinesis | Pendente | Manipulação de objetos e oposição; distinguir alvos/objetos e manter decisões do Mestre. |

## Limitações e decisões desta versão

- Amplificação: escopo limitado aos poderes próprios do Actor, não a poderes armazenados exclusivamente em equipamentos. O custo é validado e cobrado pelo Mestre na resolução, após a ação e Concentração do fluxo de ativação; se cancelar a resolução, pode encerrar a Concentração sem cobrar Focus (revisar ação com o Mestre). Variáveis são declaradas com o Mestre. A interação de Dampen simultâneo com amplificação não tem uma resolução universal: a aplicação sobreposta é recusada para arbitragem; se coexistirem flags de ambos, não há bônus/penalidade duplicados. Não altera itens originais. O bônus de DM em ataques diretos segue a convenção já aprovada para Dampen Power. O motor usa os benefícios Fantásticos somente após sucesso; não altera o dado nem cria 6-M-6. Durações/áreas já existentes, efeitos especializados e ações subsequentes que não consultem o motor comum precisam de arbitragem. A leitura do maior custo de Boost usa os custos dos poderes disponíveis na ficha, com confirmação do Mestre para valores variáveis. Não se afirma cobertura integral dos 398 poderes.
- Blink Barrage: ativa o Trouble sem rerrolagem automática do ataque já publicado. O Mestre ainda verifica o gatilho e o destino livre, visível ou conhecido; o jogador pode precisar de movimento autorizado do Mestre para transpor obstáculos. A reserva utiliza a infraestrutura de Blink, que alerta se o destino ultrapassa o limite; não é um bloqueio absoluto do canvas. A automação de duração exige combate ativo; o controle de deslocamento exige rastreador de turno habilitado. Se o servidor falhar após a reserva do recurso, revisar a ação/movimento com o Mestre. A duração padrão defensiva é uma rodada; ajustes fracionários/especializados de Power Control permanecem manuais.
- O visual final e o comportamento de sincronização entre Mestre/Jogador ainda precisam de teste real em Foundry v14.

## Testes de aceitação

1. Telespot: confirmar efeito no card, conferir botão azul/branco de largura total e confirmação original; não mostrar botão para Jogador.
2. Iniciativa: manter um token marcado e rolar iniciativa de Mestre e Jogador. Dados e modificadores normais; não aparece ALVO, ATAQUE REALIZADO ou DANO; o alvo continua marcado no mapa para ataques seguintes.
3. Bump: selecionar Elemental Blast de aliado a 5 espaços; confirmar, validar custo, alcance 10→20, DM +1 e efeito Fantástico em sucesso comum; falha continua falha. Testar poder não selecionado, Dampen conflitante e fim da Concentração.
4. Boost: selecionar aliado com vários poderes; confirmar custo mínimo 15 ou maior, checar alcance/DM de mais de um poder, sem afetar arma comum ou terceiros, e limpeza de Concentração. Testar custo variável e cancelamento.
5. Blink Barrage: com Ação Padrão, Movimento e Reação em testes distintos, conferir 5 Focus, reserva de teleporte por Rank e Trouble por uma rodada. Não repetir consumo de recursos. Testar rejeição por recurso indisponível e término do efeito.

Regressão Node com Hooks simulados: `node --import ./tests/bootstrap-v234.mjs --test tests/*.test.mjs` — 1.407 testes aprovados, 0 falhas, sete novos cenários. Verificações antigas de versão e dos pontos de reserva foram atualizadas para a nova estrutura. Testes automatizados não equivalem a teste em Foundry com dois clientes. README, packs e dados do Charactermancer conferidos byte a byte em relação à v0.2.242. Nenhuma publicação no GitHub.
