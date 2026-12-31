# v0.3.14 — Lote 04: desempenho e ciclo de vida das interfaces

Base exclusiva: ZIP v0.3.13 aprovado, SHA-256
`f69598b67ff8ac63d49bbfe328976a87ef4ecfaeaa199ea630ded143052296f5`.
Nenhum commit, publicação ou release automático no GitHub.

## Matriz de correções e regressões

| Ocorrência | Correção | Evidência em regressão |
|---|---|---|
| PERF-01 | Escopo dos hooks de atualização do chat no HUD; ambos os índices de resistência observam os eventos, inclusive retirada de flags | 100 atualizações de conteúdo/ACK irrelevantes: 100 → 0 snapshots; alterações pertinentes e mistas continuam elegíveis |
| PERF-02 | Índice de IDs por alvo/efeito do Telepathic Network, com estado e permissão atuais | 1.200 mensagens, 3 vínculos e 10 snapshots: 36.000 → 1.200 leituras irrelevantes (1 carregamento inicial); criação, alteração, resolução, exclusão e permissões |
| PERF-03 | Índice dos cards relacionados à origem do ataque | 1.000 mensagens irrelevantes e 5 ataques: 10.000 → 1.000 consultas; 5 recibos preservados; confirmação durante a prévia bloqueia a animação |
| PERF-04 | Limpeza após ready e a cada minuto pelo GM primário, usando índice de documentos internos | Expirados/lates removidos; chat comum, pedidos recentes, clientes remotos sem confirmação e operações em execução protegidos; sem replay |
| PERF-05 | Reuso do classificador de atualização exclusivamente dos contadores privados; combate diferente ignorado | 60 eventos e 20 combatentes: 1.200 → 0 consultas a retratos; iniciativa e visibilidade continuam atualizadas |
| PERF-06 | Enumeração única dos combatentes na busca do token atribuído | 12 tokens, 60 combatentes: 720 → 60 elementos percorridos; seleção atual, fallback e OWNER preservados |
| PERF-07 | Carregamento único por geração do catálogo; resultados antigos descartados | 10 chamadas concorrentes: 10 → 1 fetch e parse; ready/canvas também compartilham; alterações de configuração com resultado antigo atrasado |
| PERF-08 | Publicação das referências somente quando o catálogo efetivamente carrega | 20 avaliações estáveis: 20 substituições observadas → 0; paleta exclusiva continua reassertada |
| PERF-09 | Interrupção antecipada de movimento do mouse quando o tooltip está oculto | 100 eventos isolados: 100 → 0 frames; posição visível preservada |
| PERF-10 | Identidade dos nós observados e desconexão quando substituídos | 2 observadores antigos desconectados; 2 novos conectados; sem duplicar observadores |

Os números são contagens de operações em cenários controlados com módulos reais
do sistema, não medições de FPS/CPU/latência nem garantia de ganho percentual no
Foundry. Os índices são locais à coleção de ChatMessage, carregados sob demanda,
sem escrita em Actor/Item e sem cache de permissões. A criação de resistência
mantém a verificação direta de pedidos pendentes como salvaguarda, não em cada
render. No caso da barra lateral, a reavaliação é feita ao renderizar Sidebar,
atualizar o painel, redimensionar ou mudar de cena. Referência oficial da API
Foundry v14: https://foundryvtt.com/api/v14/functions/hookEvents.renderApplicationV2.html
e https://foundryvtt.com/api/v14/classes/foundry.applications.sidebar.Sidebar.html.

## Critérios de manutenção

- As mensagens de autoridade são elegíveis à limpeza após 10 minutos além da
  expiração. O Mestre principal verifica a cada 60 segundos; não há varredura
  integral repetida do histórico. Só são consideradas solicitações v1 internas
  com conteúdo, autor e destinatários privados compatíveis com o protocolo.
  Uma solicitação remota sem resultado pode permanecer até o destinatário
  desconectar ou publicar resultado: a limpeza não presume que a operação
  parou apenas porque expirou. Não é recuperada nem reexecutada automaticamente.
- O filtro de atualização de chat conserva um caminho conservador para campos
  desconhecidos/mistos, incluindo mudanças de proveniência dos ataques.
- Não há mudança em regras de poderes, Lightning Actions, dano, barreiras,
  condição, iniciativa, Concentração, veículos, Team Maneuvers, interfaces ou
  compêndios. README e manuais intactos. Testes históricos tiveram apenas o
  número literal esperado da versão/CHANGELOG atualizado.

## Validação automatizada

```sh
node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs
```

2.291 testes aprovados (2.276 anteriores + 15 novas regressões), 0 falhas,
cancelamentos ou ignorados. Validar também o pacote extraído.

## Roteiro de aceite Foundry VTT v14 (pendente)

1. Abrir combate com vários jogadores; editar mensagens, aplicar EDGE/TROUBLE,
   dano e condições, verificar HUD, barra de iniciativa e contadores privados.
2. Telepathic Network: alvo proprietário, pedido pendente/recusado/resolvido,
   nova rodada, troca de turno, desconexão de Mestre. Confirmar que o atalho
   reflete o estado real e que pedidos não se duplicam.
3. Atacar múltiplos alvos; passar turno com Falha Fantástica, confirmar dano,
   meio dano e cura antes/durante a transição. Não duplicar animação ou dano.
4. Testar expiração e ACK tardio de solicitações privadas em mundo de teste;
   verificar limpeza após a margem e preservar mensagens normais. Simular
   troca de Mestre principal e destinatário desconectado.
5. Abrir ficha e HUD com/sem token controlado; testar múltiplas cópias
   vinculadas, criaturas de jogador, barra de iniciativa e recursos.
6. Alterar catálogo customizado, carregar cena, abrir HUD de token, mudar
   Health/Focus e confirmar condições de KO/Demoralized e paleta exclusiva.
7. Redimensionar/alternar barra lateral e trocar cenas; verificar posicionamento
   do painel de condições. Abrir/ocultar tooltip, mover mouse e conferir texto.
8. Logs do Mestre e de dois jogadores após combate prolongado; observar erros,
   sincronização, consumo real de memória e fluidez sem módulos e com os módulos
   usados na campanha.

Os riscos de troca de cena durante render pendente e comportamento específico
de módulos de terceiros continuam para validação real, não são falhas
confirmadas ou alterações de regra nesta versão.
