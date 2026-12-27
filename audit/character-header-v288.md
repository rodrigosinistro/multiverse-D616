# v0.2.288 — Ficha de personagem, ajuste visual

Base v0.2.287 aprovada pelo usuário no teste real de movimentação.
Retirados da ficha de personagem (template compartilhado V2/compatibilidade)
os selects Team Maneuver e o botão Preparar manobra. Nenhum campo do
Actor é removido ou migrado. O assistente, as automações, as preferências
armazenadas e seu atalho Equipe nos HUDs clássico/persistente permanecem.

Codename ocupa as duas colunas imediatamente acima de Health e Focus;
Speed/Initiative ocupa a terceira coluna, abrangendo ambas as linhas.
A grade é aplicada somente ao cabeçalho da ficha de personagem; as
caixas e valores Speed/Initiative aprovados na v287 permanecem.

Testes: `tests/actor-character-header-v288.test.mjs`, atualização da
asserção de presença do botão no teste histórico v154 e suite completa:
`node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs`.

Validação visual pendente no Foundry: nome da Zima acima de Health/Focus,
Speed alinhado à direita, inclusive os oito modos; tela de personagem
sem Team Maneuver; Equipe no HUD ainda abre assistente durante combate.
NPCs, veículos, README, catálogo, compêndios e motores preservados.
