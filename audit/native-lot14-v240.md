# Lote 14 — Contra-ataques e dano persistente | v0.2.240

Base: v0.2.239 aprovada. Auditoria estática de 20 registros; quatro registros com novas integrações (três nomes distintos), 12 com mecanismos existentes identificados, três com cobertura parcial, um pendente. Não equivale a 20 automações inéditas, nem a testes individuais em dois clientes Foundry.

| Poder | Power Set | Estado | Evidência e limites |
|---|---|---|---|
| Riposte | Melee Weapons | Integração nova | `native-priority-lot14.mjs`: ataque Melee anterior que errou, Reach, alvo vinculado, Reação, rolagem normal; bônus de arma equipada opcional e não cumulativo; efeito especial/Adamantium da arma permanece manual. |
| Point-Blank Parry | Ranged Weapons | Integração nova | Mesmo mecanismo, distância de até 2 espaços, 5 Focus, Reação, ataque de Agility, Sangrando no Fantástico pela regra existente de `power-conditions.mjs`. |
| Brace for Impact | Martial Arts | Integração nova | Reação, Focus variável mínimo 5, card de origem; Mestre confirma a natureza física; subtrai do Health após RD/proteção, antes de Energy Absorption. |
| Brace for Impact | Shield Bearer | Integração nova | Mesmo mecanismo, sem criar RD ou escudo persistente. |
| Telespot | Teleportation | Pendente | `power-rolls.mjs`: teste de Agility situacional; desvio e redirecionamento com preservação do dano original ainda manuais. Standard e Reaction precisam de tratamento distinto. |
| Flames of the Faltine | Magic | Existente | `ongoing-power-effects.mjs`: Fantástico confirmado, 5 dano ao fim da rodada; ação para extinguir, RD na rotina de dano recorrente. |
| Healing Factor | Basic | Existente | `ongoing-power-effects.mjs`: Resilience no fim do próprio turno, Health máximo e avanço manual fora de combate. |
| Hellfire Chains | Magic | Existente | `power-conditions.mjs`, `repeat-power-attacks.mjs`, `power-escapes.mjs`: agarrar/paralisar, ataque posterior Health e Focus, fuga TN20. |
| Elemental Suffocation | Elemental Control | Existente | `elemental-advanced.mjs`, `power-conditions.mjs`: alvo agarrado pelo usuário, Ego vs Resilience, dano, Imobilizado e efeito elemental no Fantástico. |
| Elemental Push | Elemental Control | Existente | `elemental-advanced.mjs`: movimento após sucesso até Rank, dano normal e Caído/efeito elemental no Fantástico. |
| Elemental Grab | Elemental Control | Existente | `power-conditions.mjs`, `power-escapes.mjs`: Agarrado e Imobilizado, Concentração, efeito elemental e fuga TN20. |
| Telekinetic Grab | Telekinesis | Existente | `power-conditions.mjs`, `power-escapes.mjs`: Logic vs Melee, Agarrado/Imobilizado, fuga TN20. |
| Crimson Bands of Cyttorak | Magic | Existente | `power-rolls.mjs`, `power-conditions.mjs`, `power-escapes.mjs`: Ego vs Melee com Edge, Paralisado/Imobilizado, fuga TN20. |
| Webgrabbing | Spider-Powers | Existente | `power-conditions.mjs`, `power-escapes.mjs`: Agarrado/Imobilizado, fuga TN16 conforme cadastro atual. |
| Venom Sword | Spider-Powers | Existente | `native-priority-lot1.mjs`, `power-conditions.mjs`: arma temporária, DM +2 não cumulativo, Atordoado após dano real, limpeza da Concentração. |
| Dance of Death | Ranged Weapons | Existente | `power-fantastic-damage.mjs`, `power-conditions.mjs`: fator metade/total, Sangrando. Mestre confirma inclusão de todos os inimigos elegíveis. |
| Orchestra of Overkill | Ranged Weapons | Existente | Mesmos fatores e condição; seleção de todos os inimigos elegíveis requer Mestre. |
| Razorwebs | Spider-Powers | Parcial | `power-conditions.mjs`: Sangrando condicionado a dano real; verificar se a exigência é desejada, pois texto não a explicita. |
| Snap Shooting | Ranged Weapons | Parcial | `power-fantastic-damage.mjs`: fatores metade/total; conferir escolha de ataque focado em um único alvo. |
| Penance Stare | Magic | Parcial | `power-rolls.mjs`, `power-conditions.mjs`: Focus e Paralisado no Fantástico; não encontrei tratamento específico de metade para Heroic. Consequência narrativa de destruição fica com Mestre. |

## Testes de aceitação no Foundry v14
- Riposte: atacante Melee erra; usuário seleciona card e, se desejado, arma; rola contra o atacante. Verificar EDGE/TROUBLE, reação única e rejeição de origem de outro turno/ataque que acertou. Mestre decide efeitos especiais da arma.
- Point-Blank Parry: inimigo erra dentro de 2 espaços; conferir 5 Focus, Reação, Sangrando no Fantástico, rejeição fora de alcance.
- Brace for Impact (ambos): ataque físico acertou; antes de DANO, defensor escolhe card e gasta 5 ou mais Focus, Mestre confirma; dano final após RD e proteção menos Focus gasto (mínimo zero). Testar ataque Focus, cura, outro alvo, repetição e card já resolvido.
- Efeitos persistentes: conferência estática da infraestrutura existente, não reimplementados neste lote.

## Decisões e limitações
- Novas Reações exigem combate ativo, ataque de alvo único no turno atual e snapshot verificável. Contra-ataque fixa o alvo original, marca o token no Foundry e revalida o gatilho na confirmação de dano. Se a origem ou distância mudar, o Mestre precisa revisar. Cancelamento antes da cobrança não gasta Focus; invalidação depois da cobrança pode exigir restituição manual.
- Brace aplica a redução ao dano de Health efetivamente devido após RD/proteção (não ao dano bruto contra o escudo), limitado a zero. Ataque físico confirmado pelo Mestre. Não converte o dano em Focus, mas paga Focus pela Reação. O card original tem marcador vinculado ao resultado, bloqueando novas alterações de dados após autorização. Não foi criada uma rotina retroativa para danos já aplicados.
- A arma escolhida fornece o bônus de DM não cumulativo; efeitos especiais e propriedades específicas de arma (por exemplo Adamantium) ficam sob resolução do Mestre. Não há nova Ação Padrão.
- Telespot não foi alterado. Auditoria estática não representa aprovação funcional individual dos demais poderes.
- Testes automatizados Node com objetos simulados: `node --import ./tests/bootstrap-v234.mjs --test tests/*.test.mjs`, 1387 aprovados, 0 falhas, 7 novos. README, compêndios e catálogo do Charactermancer preservados. A URL de release segue o padrão da versão-base; não foi publicada no GitHub.
