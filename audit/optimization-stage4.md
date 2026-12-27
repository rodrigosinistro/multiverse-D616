# Otimização pré-v0.3.0 — Etapa 4: operações de turno, efeitos, chat e socket

Base: v0.2.303 aprovada pelo usuário, com as melhorias da Etapa 3 preservadas. Cópia independente de desenvolvimento; nenhum ZIP ou release novo nesta etapa.

## Mudanças deliberadamente restritas

- **Fichas:** o refresh já coalescido não redesenha fichas por uma atualização composta exclusivamente pela flag de contadores `flags.multiverse-d616.turnTracker` (aninhada ou achatada). Mudanças mistas, desconhecidas, de iniciativa, de visibilidade, de associação ator/token e de outras flags permanecem elegíveis. Não altera a exibição dos recursos no HUD/Controle de Turno.
- **Controle de Turno detalhado:** não enumera o encontro para atualizar uma janela fechada, oculta ou minimizada; ao abrir/restaurar, consulta dados atuais. Cada render calcula o estado dos recursos uma única vez por combatente e reutiliza o resultado na assinatura e no HTML. Nenhum documento ou estado de recursos fica em cache entre renders. Um repaint agendado não reabre a janela depois de ocultada.
- **VFX de condições:** apenas o Mestre autorizado, com Sequencer disponível, percorre a cena. Uma rajada de hooks para o mesmo token é agrupada; alterações durante um play/end assíncrono pedem uma nova conciliação após sua conclusão, sem chamadas simultâneas concorrentes para o mesmo token. Delete/teardown cancelam trabalho pendente e evitam preencher o cache local a partir de uma cena já encerrada. A definição de condição, as regras, a escala e o arquivo configurado permanecem os mesmos.
- **Chat:** rejeição antecipada de mensagens que não podem receber os metadados legados de poder, sem acesso desnecessário ao texto renderizado. O tooltip consulta o Actor do autor uma vez por card e mantém os metadados de cada item. Conteúdo, botões, dano e resumos mantidos.
- **Socket:** o Controle de Turno rejeita tipos de pacotes destinados a outras funcionalidades antes de consultar o usuário. Todos os sete tipos tratados por ele continuam passando pela autenticação de remetente, checagem de usuário, autorização e fluxo de ACK existentes. Nenhuma mudança no protocolo, nas escritas serializadas, nas regras de recursos ou na ordem de inicialização.

A ordem de inicialização e a execução das automações mecânicas (turnos, recuperação, concentração, reações etc.) foram preservadas: não foi identificado ganho seguro que justificasse rearranjar essas operações nesta etapa.

## Benchmark de operações

`node tests/benchmark-stage4.mjs /caminho/para/multiverse-d616`, uma vez na Etapa 3 e uma vez na Etapa 4, com mocks Node de Foundry, DOM, socket e Sequencer. Eventos de folha/turno separados onde indicado, sem atribuir à etapa ganhos da coalescência anterior.

| Operação / cenário | Etapa 3 | Etapa 4 |
|---|---:|---:|
| Redesenhos agendados de fichas — 40 updates isolados de contadores | 40 | 0 |
| Leituras de coleção de combatentes — 120 eventos de atores/itens/efeitos/tokens com janela detalhada oculta | 120 | 0 |
| Leitura do estado dos recursos — janela aberta com 12 combatentes | 24 | 12 |
| Consultas de usuário pelo Controle de Turno — 100 pacotes de outro recurso | 100 | 0 |
| Consultas ao Sequencer — rajada de 30 updates de um token, sem VFX configurado | 30 | 1 |
| Percursos da cena para VFX — 30 updates no jogador | 30 | 0 |
| Leituras de innerText — 20 mensagens sem ator | 80 | 0 |
| Lookups de ator para tooltip — card com 12 elementos de item | 12 | 1 |

São contagens de operações em cenários controlados, não medição de FPS, latência, volume de dados em rede ou desempenho real do Foundry. A sincronização autorizada não foi reduzida; filtros só eliminam leituras e redesenhos que não são necessários.

## Validação

- 15 testes novos: classificação de mudanças puras/mistas; evento real de popup; estado de reação alterado por traço; visibilidade e permissões GM/jogador; fechamento durante repaint; filtragem de socket com autenticação; rajada e serialização do VFX, ausência de Sequencer, alteração de configuração, remoção de token e transição de cena; metadados de chat e tooltip.
- Suíte completa: `node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs` — **2.010 testes aprovados, zero falhas**.
- Sintaxe verificada para os seis arquivos de runtime tocados. Nenhum teste antigo alterado.
- ZIP v0.2.303 aprovado: SHA-256 `178183c0f6ba8c12f2b3dec0c9a76e2815826ca16133806843e2691e065e3883`, intacto. Manifesto, catálogo, packs, ícones, templates, CSS, Charactermancer, regras e automações de poder inalterados.
- A validação real dentro de Foundry VTT v14 com Mestre/Assistente/jogador, especialmente Sequencer e sincronização, continua pendente para a Etapa 5.

## Próxima etapa

Etapa 5: compatibilidade v14 e teste de integração real; checklist para Mestre/Assistente/jogador e auditoria final das mudanças das quatro etapas. Não reabrir poderes já aprovados, exceto diante de regressão comprovada. Só após validação e aprovação preparar a versão v0.3.0, changelog e ZIP completo.
