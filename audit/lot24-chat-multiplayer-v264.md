# v0.2.264 — Mirror Images multiplayer e descrição no chat

Base v0.2.263. Os logs do jogador mostram 18 rejeições de atualização de Token e 18 erros de promessa correspondentes, envolvendo três IDs. No log do Mestre não há rejeição equivalente. A flag mirrorMasked, não consumida por outras rotinas, era gravada pelo hook de refresh visual em todos os clientes. A gravação foi removida, sem alterar propriedade ou autorização de documentos.

Os cards de solicitação dos lotes 17, 18, 19, 21, 22, 23, 24 e 25 passam a capturar descrição e efeito do Item no momento da criação, manter os textos nas atualizações do conteúdo e oferecer fallback visual local. As mensagens preservam seus destinatários, inclusive a seleção privada de Mirror Images. Campos vazios não são preenchidos por inferência. Mensagens antigas sem snapshot dependem da disponibilidade do Item no cliente. Rolagens comuns mantêm seu fluxo anterior.

## Validação

Node: `node --import ./tests/bootstrap-v234.mjs --test tests/*.test.mjs` — 1529 aprovados, 0 falhas (8 novos testes). Mocks não substituem sessão Foundry.

Teste prático: Mestre ativa Mirror Images em Espectral enquanto outro jogador controla Zima; conferir os dois consoles durante criação, hover, mudança de turno, movimento e encerramento. Repetir como proprietário. Confirmar que marcadores continuam ocultos, nenhum OWNER é concedido e não aparecem SocketError de atualização Token. Ativar Mirror Images, Phase Other, Clone Powers e Copy Trait; conferir descrição e efeito nos cards da solicitação, aprovação e encerramento. Testar também recusa. A seleção privada não deve mudar de destinatários. Validar demais cards de solicitação e rolagens usuais.
