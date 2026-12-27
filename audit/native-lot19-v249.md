# Lote 19 — v0.2.249 (experimental)

Base v0.2.248. O pedido prioritário é retirar a dependência de Tile para Telekinetic Manipulation. A ativação cria solicitação com alvo nulo; o hook de criação do chat abre o diálogo no Mestre ativo. Confirmação de alcance, linha de visão e oposição é obrigatória no diálogo; opcionalmente o Mestre associa um Tile existente em alcance. Sem Tile, a Concentração tem alvo narrativo e não mostra botão de mover objeto. A oposição, os recursos e a limpeza seguem o Lote 18. Cards antigos com Tile mantêm compatibilidade.

O Lote 19 usa automação assistida e não altera controle de Actors, iniciativa ou permissões. Regras consultadas no catálogo interno `apps/charactermancer/data/powers.json`. Astral Form nas duas famílias, Possession, Telepathic Possession e Time-Out integrados ao fluxo de uso. Possess Vehicle fica no fluxo anterior. As decisões de implementação e limitações estão no CHANGELOG; nenhum desses poderes deve ser anunciado como automação integral.

## Validação prática necessária

- Dois clientes: Jogador usa TK em cena sem Tiles, Mestre recebe diálogo imediatamente. Testar sem oposição, com oposição, cancelamento e encerramento de Concentração. Testar Tile opcional com card de movimento.
- Astral Form: confirmar custo, Concentração e término; Mestre representa separadamente avatar e corpo.
- Possessão: alvo sem Focus, Trouble, falha/sucesso e TN; conferir que não altera propriedade. Mestre confirma elo e transferência permanente quando aplicável. Encerrar Concentração.
- Time-Out: conferir custo total, escolha de reação e contador; Mestre resolve rodada exclusiva, recursos e pausa dos demais. Não há congelamento automático. Encerrar cedo ou terminar combate.
- Simulação via Power Cosmic/Powerful Hex: conferir uso das cópias e limpeza por Concentração.

Regressão: `node --import ./tests/bootstrap-v234.mjs --test tests/*.test.mjs` — 1.440 aprovados, 0 falhas, sete novos cenários (dois TK, cinco Lote 19); expectativas de versão atualizadas.
