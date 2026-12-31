# Multiverse-D616 v0.3.3 — Auditoria: seleção de alvos e alcance
Data: 27/12/2026. Base: ZIP v0.3.2 aprovado pelo mantenedor.

## Escopo e critérios

24 registros do compêndio (22 nomes distintos; dois pares de variantes). A identidade é nome + conjunto de poder, sem depender do ID de um item copiado para a ficha. 15 registros têm quantidade definida; 9 não têm teto numérico indicado. As regras abaixo incluem correções e controles previamente implementados, não 24 falhas novas.

| Poder | Conjunto | Quantidade | Alcance / regra |
|---|---|---|---|
| Spider-Strike | Spider-Powers | 1–2 | Reach |
| Fast Strikes | Martial Arts | 1–2 | Reach |
| Fast Attacks | Melee Weapons | 1–2 | Reach; bônus: 1 alvo |
| Furious Attacks | Melee Weapons | 1–2 | Reach |
| Weapons Blazing | Ranged Weapons | 1–2 | Sem alcance fixo presumido; bônus: 1 alvo |
| Flying Double Kick | Martial Arts | 2 | Reach |
| Snap Shooting | Ranged Weapons | 1–2 | Sem alcance fixo presumido |
| Chain Strikes | Martial Arts | 1 | Reach; bônus: 1 alvo |
| Banging Heads | Martial Arts | 2 | Reach; acerto nos dois obrigatório |
| Banging Heads | Super-Strength | 2 | Reach; acerto nos dois obrigatório |
| Slow-Motion Shoot-Dodge | Ranged Weapons | 1–2 | Sem alcance fixo presumido; bônus: 1 alvo |
| Double Tap | Ranged Weapons | 1 | 2 espaços |
| Telekinetic Attack | Telekinesis | 1 | 5 × Rank |
| Penance Stare | Magic | 1 | 3 × Rank |
| Hellfire Chains | Magic | Seleção manual | 10 × Rank; visão |
| Flare | Illusion | Seleção manual | Raio 5 |
| Flare | Magic | Seleção manual | Raio 5 |
| Venom Burst | Spider-Powers | Seleção manual | Raio 5 |
| Thunder | Weather Control | Seleção manual | Raio 10; todos os personagens |
| Supernova | Elemental Control | Seleção manual | Raio 10 |
| Dance of Death | Ranged Weapons | Seleção manual | Raio 5; visão |
| Orchestra of Overkill | Ranged Weapons | Seleção manual | Raio 10; visão |
| Ground-Shaking Stomp | Super-Strength | Seleção manual | Reach + Rank |
| Sniping | Ranged Weapons | 1 | Mínimo de 20 espaços; controle |

Referência: descrições dos próprios documentos Powers do ZIP aprovado e evidências da auditoria v0.3.1. Não houve consulta a novas erratas externas. Quantidades válidas são verificadas independentemente de Combate Inteligente; no mapa, o Mestre continua selecionando alvos de área, podendo incluir aliados quando a regra do poder exige todos os personagens. A lógica não determina automaticamente quem é inimigo. Não se atribui um raio em torno do atacante a Elemental Barrage (cujo centro pode ser remoto). Snap Shooting, Weapons Blazing, Slow-Motion Shoot-Dodge e outros ataques de distância ambígua não recebem limite numérico inventado. Alcance explícito positivo e formato textual reconhecido do item prevalecem; Varies do Telekinetic Attack recebe o fallback canônico.

## Implementação

- Registro central de quantidade, validade da seleção e alcance conhecido, sem alterar documentos dos compêndios.
- Validação antes do gasto de Focus/Ação/Concentração, depois de trocar alvos e ao sair de prompt de Focus. A seleção validada é registrada no chat e não é substituída por seleção posterior; os modificadores de combate usam os alvos congelados. Validações de dano/condições usam seleção original integral, permitindo receber apenas o subconjunto de acertos. Preservada a regra de dano indivisível de Banging Heads.
- Avisos concretos quando Combate Inteligente está ativo: selecionar novamente, cancelar ou autorizar pelo Mestre. Solicitação do jogador continua privada, com rechecagem de quantidade e posição. Dampen/Boost e Control Weather conservam sua integração já existente. Reach considera a ocupação dos tokens e a distância dos poderes revisados inclui elevação quando disponível. Não se afirma visibilidade em 3D quando o motor não consegue resolver. Outros poderes continuam com o comportamento anterior.
- Configuração mundial Cancelar Combate Inteligente preservada (padrão marcado, verificações gerais desativadas). Para testar avisos, desmarque-a. Não há migração, recriação de poderes, mudanças de interface permanente ou alteração de regras de movimento.

## Validação automatizada

38 casos novos, incluindo 24 ensaios com documentos reais, limites e fronteiras, quantidade independente do setting, bônus, troca de alvos, solicitação de Mestre/jogador, seleção/posição alterada, elevação, grade, modificadores, clima, guarda de dano antes da aplicação, e regressão Spider-Strike (dois M válidos, terceiro não permitido). Outros testes históricos de integração foram ajustados para reconhecer o novo ponto de captura dos alvos, preservando suas verificações funcionais. A execução da suíte completa registra 2.088 testes aprovados, zero falhas e zero ignorados. Testes executados com fixtures e funções do runtime, não em uma instância real de Foundry.

## Roteiro no Foundry VTT v14

1. Instale o ZIP sobre uma cópia de teste da v0.3.2; reinicie/recarregue Mestre e jogador. Preserve backup do mundo. Abra um combate com personagens e NPCs em posições conhecidas. Habilite Combate Inteligente (desmarque Cancelar Combate Inteligente).
2. Spider-Strike: marque zero, um, dois e três alvos. Zero/três devem impedir rolagem ou gastos. Um/dois devem funcionar; em Fantástico e dano confirmado, confirme M (Melee TN 20) em cada vítima, fuga independente e não recriação após escapar.
3. Flying Double Kick e ambas as variantes Banging Heads: tente um, dois e três alvos. Somente dois permitem atacar. Em Banging Heads, force erro contra um deles: não deve aplicar dano a nenhum. Em um ataque fora de alcance, use Trocar alvos e tente confirmar número inválido.
4. Double Tap com alvo a 2/3 espaços, Telekinetic Attack Rank 3 a 15/16, Penance Stare Rank 3 a 9/10, Flare nas duas versões a 5/6, Supernova a 10/11 e Stomp Rank 3 Reach 1 a 4/5. Alvos no limite não geram aviso de alcance; além dele, sim. Teste também parede de visão nos poderes que a exigem.
5. Como jogador, solicite autorização do Mestre, recuse uma vez e autorize outra; confira o alerta privado do Mestre. Mova um alvo enquanto aguarda decisão e verifique cancelamento sem consumo. Refaça seleção logo antes da escolha de Focus; confirme que o card preserva a seleção autorizada, não o terceiro alvo marcado posteriormente.
6. Desative Combate Inteligente: confirme que quantidade continua obrigatória, mas avisos gerais não são impostos. Verifique Dampen/Boost e Control Weather conforme o comportamento anterior. Teste ataques múltiplos com bônus Fantástico, apenas um alvo na nova rolagem de bônus.
7. Confira console do cliente e do Mestre, depois o comportamento de HUD, chat, dano/condição e contadores. Registre qualquer erro novo com versão, ação, poder e log.

A próxima etapa permanece o movimento posterior a poderes (Spider-Strike, Spider-Dodge e demais casos da auditoria), com foco em crédito de movimento, deslocamento autorizado e gasto normal. Automatização completa dos alvos de área, centro remoto, concentração e demais questões narrativas não é parte desta versão.

Distribuição: ZIP integral, manifesto para publicação manual v0.3.3. README, 7 compêndios/775 registros, ícones, CSS e templates preservados byte a byte; sem alteração automática no repositório GitHub.
