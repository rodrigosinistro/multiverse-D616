# Otimização pré-v0.3.0 — Etapa 5: compatibilidade e validação integrada

Base: v0.2.303 aprovada em uso real (etapas 1–2), incorporando as alterações offline das etapas 3–4. Cópia de desenvolvimento independente. A etapa 5 acrescenta somente testes e este relatório, sem alterar os arquivos de runtime, a versão, os compêndios ou o ZIP aprovado.

## Revisão de compatibilidade

Referência: Foundry VTT v14.371 (Stable 13), conforme documentação oficial consultada em 24/12/2026:
- [Release v14.371](https://foundryvtt.com/releases/14.371): verificar ambiente Node suportado para o servidor, criação de documentos com IDs existentes, escopo das configurações e permissões de macros.
- [API v14](https://foundryvtt.com/api/v14/): User.isGM (inclui GAMEMASTER e ASSISTANT), renderChatMessageHTML (HTMLElement), hooks de atualização de documentos (inclusive usuário de origem), getSceneControlButtons (registro de grupos/ferramentas), CompendiumCollection.getIndex/getDocuments e filtros por IDs.
- [Manifesto de sistema](https://foundryvtt.com/article/system-development/): entradas de módulos, CSS, idiomas e compêndios conferidas.

Foram revisados os pontos de API tocados pelas etapas de otimização, permissões e roteamento das operações de turno. Não foi encontrado uso de keepId:true no runtime nem reassociação de escopo de Setting que exija ajuste nesta fase. A criação e o uso de macros, particularmente ownership real sob a nova versão, continuam na lista de testes do cliente Foundry.

## Resultados reproduzíveis

- Suíte completa: `node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs` — **2.014 testes aprovados, 0 falhas, 0 ignorados** (quatro testes novos nesta etapa, incluindo uma integração com quatro workers isolados).
- Sintaxe: 196 arquivos .js/.mjs de runtime verificados individualmente por `node --check`, sem erros. Imports relativos literais, caminhos do manifesto e JSON de idiomas conferidos.
- Sete bancos LevelDB examinados com o leitor offline do projeto, incluindo CRC32C, fragmentos, WriteBatch, IDs únicos no compêndio, pastas, efeitos embutidos e referências aos ícones internos: 400 Powers, 79 Traits, 62 Tags, 41 Origins, 18 Occupations, 13 Items e 162 Macros (775 documentos principais). Efeitos e pastas não entram nessa contagem.
- Comparação SHA-256: os 21 arquivos de bancos de compêndios, 54 arquivos de ícones, 20 recursos UI, 31 templates, 20 arquivos de CSS e 31 módulos native-priority-lot são idênticos à base 0.2.303 e à 0.2.302. Todos os arquivos runtime da etapa 4 são idênticos nesta etapa 5. Nenhuma regra de poder reaberta.
- O ZIP v0.2.303 aprovado continua intacto; `unzip -tq` sem erro, SHA-256 `178183c0f6ba8c12f2b3dec0c9a76e2815826ca16133806843e2691e065e3883`.

### Integração de quatro clientes

Os quatro workers têm instâncias separadas do código real do Controle de Turno/HUD. O broker simula eventos de documentos e o transporte com identificação de remetente externa ao payload. Cenários verificados:

- Mestre e Assistente reconhecidos como isGM; jogador proprietário vê os próprios recursos, jogador não proprietário não; combatente oculto não aparece na lista dos jogadores.
- Duas solicitações simultâneas do proprietário para gastar a única reação: uma aceita, outra rejeitada; somente uma escrita; ACKs direcionados ao solicitante.
- Tentativas de gasto por não proprietário e falsificação de remetente não escrevem estado.
- Assistente autorizado a devolver reação; depois que o Mestre é marcado como desconectado, Assistente passa a decidir as operações, sem duplicação.
- Gasto de reação e movimento propagado para todos os clientes; nova rodada produz uma única escrita de reset, com os recursos novamente disponíveis no HUD proprietário.

É uma simulação multiprocesso Node, não teste em rede real ou prova de segurança do transporte do Foundry. Não mede latência de socket nem desempenho gráfico.

### Recapitulação de medições controladas

| Cenário | Antes | Depois |
|---|---:|---:|
| Chamadas lógicas iniciais do catálogo | 20 | 6 |
| Chamadas no percurso mínimo das seis telas | 38 | 6 |
| Construções de índice de pré-requisitos | 314 | 1 |
| Enumerações da coleção de itens no render do HUD | 6 | 1 |
| Escritas na grade do HUD em 20 atualizações estáveis | 1.040 | 0 |
| Frames agendados por 140 eventos irrelevantes do Mestre | 140 | 0 |
| Redesenhos agendados de ficha em 40 updates puros de turno | 40 | 0 |
| Leituras de combatentes em 120 eventos com Controle de Turno oculto | 120 | 0 |
| Leituras de estado em um render aberto com 12 combatentes | 24 | 12 |
| Consultas a Sequencer em 30 updates de um token | 30 | 1 |
| Lookups de autor de card com 12 itens | 12 | 1 |

Benchmarks das etapas 3–4 reexecutados na etapa 5 com os mesmos resultados. Etapas 1–2: medições originais registradas nos relatórios respectivos e versão 0.2.303 validada pelo usuário. São contagens de operações em cenários sintéticos independentes, não ganhos percentuais globais, FPS ou tempos medidos num servidor Foundry.

## Validação real pendente (pré-release)

Não há instalação executável do Foundry neste ambiente; o launcher Chromium não dispõe de binário. A auditoria de APIs, mocks e testes automatizados não substitui esta rodada de testes. Testar em cópia do mundo, com backup de sistema e dados:

1. Iniciar v14.371; verificar console do navegador e log do servidor durante inicialização, antes e depois de sair/entrar no mundo.
2. Abrir Charactermancer como jogador, pesquisar poderes, traços, tags, origens e ocupações, montar/salvar personagem; conferir conteúdo personalizado acessível, packs privados não expostos, Rank/pré-requisitos e poderes concedidos.
3. Mestre, Assistente e jogador: abrir/fechar/minimizar Controle de Turno; confirmar botões Recuperação dos Jogadores/Novo Dia só para Mestre/Assistente; criar macro permitida na hotbar e executar, verificar propriedade/visibilidade.
4. Combate: rodada bônus e transição para rodada 1; gastar/devolver ação, reação e movimento; mover tokens e usar voo/teleporte; abrir fichas e HUDs; atualizar Health/Focus, condições e concentração. Confirmar sincronização quando Mestre sai/retorna, Assistente conectado e dois jogadores.
5. Conferir HUD normal e de veículos, alternar token, mudar tamanho de janela, atalhos M de resistência (Telepathic Link/Network), lembrete de resistência para tokens sem jogador ativo, recuperação Healing/Restoring Factor e Energy Absorption. Testar token oculto/Cloak e barra de iniciativa com visão distinta por cliente.
6. Chat: dano, meio dano, cura e passar turno sem aplicação; animações de acerto/sucesso/falha fantástica; tooltips e cartões do Mestre; verificar que nenhuma ação se duplica e que os conteúdos continuam iguais.
7. Sequencer: com e sem módulo; mudança de condição/configuração, remover condição/token, troca de cena durante animação. Sem efeito preso, duplicado ou perdido.
8. Sem módulos e depois com os módulos habituais da mesa. Registrar qualquer warning/erro novo e passos de reprodução; corrigir somente regressões comprovadas.

Após a validação real, consolidar v0.3.0: confirmar estrutura de distribuição completa, manter o catálogo oficial como fonte única e fixtures históricas apenas como material de testes (sem carregamento pelo cliente), atualizar CHANGELOG/manifesto/referências de versão e gerar o ZIP integral. README permanente preservado. Não publicar automaticamente no GitHub. Se desejado, antes da consolidação preparar ZIP intermediário exclusivo para testes das etapas 3–5.
