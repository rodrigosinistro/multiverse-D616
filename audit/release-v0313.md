# v0.3.13 — Lote 03: integridade multiplayer

Base exclusiva: ZIP v0.3.12 aprovado, SHA-256
`525b2150d9c3b043ee9801aa7ad9ac125f09c661bfefd01e46673c3d68dde8a2`.
Não publicar, criar releases nem realizar commits no GitHub.

## Matriz de correções e regressões

| Ocorrência | Correção | Teste |
|---|---|---|
| MP01 | Reserva persistente do card original no ataque e fila de confirmação | MP01 |
| MP02 | Autoridade única para Mestre e Assistente; confirmação delegada com ACK autenticado | MP02 |
| MP03 | Fila compartilhada de dano direto/recorrente; leitura do recurso no momento do débito e integração da fila de Focus | MP03 |
| MP04 | Recibo por alvo; retomada sem repetir os anteriores; recurso e recibo direto na mesma atualização de Actor | MP04, MP04 extra |
| MP05 | Dano e efeitos executados pelo Mestre principal, inclusive quando solicitados pelo Assistente | MP05 |
| MP06 | Dano confirmado independente de publicação no card de origem; reparo da publicação sem nova aplicação | MP06 |
| MP07 | Mutação por documento autenticado, com usuário ativo e autorização no Actor | MP07 |
| MP08 | Identidade e escolha válida, única resposta por prompt | MP08 |
| MP09 | Item pertencente ao Actor ou poder de equipamento utilizável, duração de Concentração | MP09 |
| MP10 | Substituição apenas de uma Concentração ativa e contada, revalidada dentro da fila | MP10 |
| MP11 | Reserva sob fila por Actor, sem aguardar decisão humana dentro da fila | MP11, MP11 extra |
| MP12 | Resposta vinculada à origem; cancelamento de prompts órfãos/expirados | MP12 |
| MP13 | Solicitante de Resize Other autenticado pelo hook de criação de documento | MP13 |
| MP14 | Token pertence ao Actor de origem, inclusive identidade sintética; contato preservado | MP14 |
| MP15 | ACK correlacionado e recebido exclusivamente da autoridade selecionada | MP15 |
| MP16 | Validação de combate, etapa, resolução pendente e rolagem nativa; valor derivado da rolagem | MP16 |
| MP17 | Card exato, combatente, autoria e contexto vinculados | MP17 |
| MP18 | Reserva de rolagem por combatente/etapa; fallback da mesma reserva, não nova rolagem | MP18 |
| MP19 | Fila única de alterações da tripulação, incluindo embarque simultâneo | MP19 |
| MP20 | Desembarque/alterações serializados e lista revalidada | MP20 |

## Decisões técnicas

- A documentação oficial do Foundry VTT v14 define o identificador do usuário
  iniciador nos hooks createDocument/updateDocument, usados pelos canais
  autenticados de ChatMessage. Referências:
  https://foundryvtt.com/api/v14/functions/hookEvents.createDocument.html
  https://foundryvtt.com/api/v14/functions/hookEvents.updateDocument.html
  Solicitante e resposta são vinculados ao evento do documento, não a uma
  identidade declarada em um pacote genérico. Os documentos são privados,
  invisíveis no chat normal, descartados após ACK e não são reexecutados
  automaticamente após recarga.
- A confirmação de dano continua exclusiva de Mestre/Assistente. Um ataque
  corresponde à sua preparação de dano original, com todas as entradas
  multialvo/Health/Focus preservadas do card. Se houve aplicação parcial,
  retome o MESMO card com a mesma operação e escolhas de proteção. Um card
  substituto não reaplica efeitos nem recursos.
- Operações complexas (barreiras, absorção, efeitos em múltiplos documentos)
  não são transações atômicas do servidor. Se interrompidas antes do recibo,
  a confirmação fica bloqueada para conferência manual do Mestre, em vez de
  repetir cegamente. Operações diretas utilizam recibo atômico no Actor e
  conseguem retomar após rejeição comprovada ou registro de alvo perdido.
  Recibos temporários do Actor são removidos após a confirmação final.
- A janela de Concentração expira depois de três minutos; recarregar o
  iniciador cancela o prompt antigo sem executar um poder cujo fluxo foi
  perdido. Sem Mestre conectado, permanece a execução local autorizada
  nos fluxos que já a permitiam.
- Iniciativa: o cliente que recebe a reserva rola e mantém a autoria quando
  as permissões nativas permitem; o fallback é do Mestre escolhido. Não
  aceite edição de um card de outro autor por jogadores. Uma reserva de
  iniciativa tem janela de dois minutos; só se recupera se ainda não houver
  iniciativa/card reconhecido. Edição manual do Mestre pelos controles
  nativos do Foundry continua possível. Em combate ativo, não são aceitas
  novas resoluções de iniciativa pelo protocolo da janela.
- Sem alterações de regras, migrações destrutivas, estilos, templates,
  compêndios, README ou manuais. Novas flags são opcionais e namespaced.

## Validação automatizada

`node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs`

2.276 testes aprovados; zero falhas, zero cancelados e zero ignorados.
22 novas regressões, incluindo 20 reproduções invertidas e 2 cenários
adicionais. Testes de versões/integrações anteriores foram adequados à
versão e ao novo transporte, mantendo as verificações de permissão,
alcance, consentimento, integridade e compatibilidade.

## Aceite no Foundry VTT v14 real (pendente)

1. Abrir mundo de teste copiado da v0.3.12 com Mestre, Assistente e dois
   jogadores. Verificar que solicitações internas não aparecem no chat,
   que não há console warnings de compatibilidade, e que os cards legítimos
   continuam privados/visíveis aos mesmos destinatários.
2. Mestre e Assistente confirmam simultaneamente um mesmo ataque e depois
   dois ataques diferentes contra o mesmo alvo. Verificar dano exato,
   cura, 1/2 dano, Health/Focus, proteção antiga sem excedente por padrão,
   Edge/Trouble, Fantástico, Shield Bash e múltiplos alvos.
3. Interromper a confirmação depois do primeiro alvo numa cópia de teste.
   Retomar o mesmo card e verificar recibos. Se uma proteção/absorção já foi
   alterada e o estado estiver indeterminado, revisar manualmente.
4. Dois usuários proprietários do mesmo Actor tentam ativar Concentração ao
   mesmo tempo; verificar limite, troca, cancelamento, desconexão e
   encerramento de condições. Testar poderes próprios e anexos a itens.
5. Resize Other: jogador, Mestre e Assistente, voluntário e involuntário,
   alvo controlado por outro jogador, equipamento/Actor sintético e
   solicitações/retornos atrasados.
6. Iniciativa: proprietário conectado/desconectado, NPC, segundo Mestre,
   Lightning Actions, EDGE/TROUBLE, Manter iniciativa, 6M6 e Rodada Bônus.
   Conferir se o diálogo aparece e o card é criado pelo autor esperado.
7. Embarcar simultaneamente dois personagens; desembarcar ambos, testar
   propriedade persistente, visibilidade, controle do veículo e iniciativa.
8. Simular perda de conexão ou troca do Mestre principal enquanto uma
   atualização ou confirmação está em trânsito. Conferir documentos reais
   antes de repetir um pedido cujo resultado não foi recebido.

Limitações: os testes são simulações de funções/hook/documentos reais do
sistema, não testes executados no servidor Foundry. O efeito de perda de
ACK depois de gravação e a troca de autoridade durante uma transação não
podem ser garantidos como uma única transação entre vários documentos do
Foundry. Nesses casos não há replay automático; o Mestre verifica o estado.
Os riscos de outros protocolos nativos, já separados na auditoria, não
foram convertidos em correções neste lote, e as limitações prévias da fila
de Focus/Controle de Turno permanecem conforme os lotes anteriores.
