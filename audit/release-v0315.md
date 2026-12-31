# v0.3.15 — Lote 05: compatibilidade e qualidade de código

Base exclusiva: ZIP v0.3.14 aprovado, SHA-256
`22224bb9435d14277fc88f0df5352bd900deac75217f6540d9dbdcdde3db23d9`.
Sem publicação, commit ou release automático no GitHub.

## Matriz das 22 ocorrências aprovadas

| ID | Correção | Evidência controlada |
|---|---|---|
| Q01 | Arraste do HUD trata cancelamento e finalização | Limpeza dos três listeners; uma nova operação é possível |
| Q02 | Gestos concorrentes impedidos | Segundo ponteiro não instala listeners nem encerra o primeiro |
| Q03 | Remoção do HUD limpa estado e listeners | Arraste e ambos os modos de resize; callback antigo não salva o novo HUD |
| Q04 | Ficha V2 chama helper existente de arraste de atributos | Payload original, OWNER/editabilidade e uma única ligação por elemento |
| Q05 | Limpeza de metadados da Hotbar | Substituição e remoção do atalho limpam custo/gatilho/título no slot e no ícone |
| Q06 | Geração e identidade do slot conferidas após await | Busca antiga resolvida por último não sobrescreve nova macro nem slot vazio |
| Q07 | Await e tratamento de criação/atribuição de macro | Rejeições de cada operação tratadas; notificação e log |
| Q08 | Estado do tooltip consultado no hover; instalação idempotente | Habilitar/desabilitar em runtime, inclusive partida desabilitada |
| Q09 | Exemplo JSON combinado estruturalmente | Array, wrapper, id duplicado, JSON inválido e ação de limpar |
| Q10 | Um único disparo de recarga pelo hook de configuração | Um salvamento gera uma consulta; inválido/não autorizado não grava |
| Q11 | Pesquisa do picker ligada ao evento de render do DialogV2 | Render atrasado e repetido; filtro funciona sem duplicar listener |
| Q12 | Power Control: cancelamento na seleção de alvo | Botão Cancelar e fechamento retornam null sem segundo diálogo |
| Q13 | Power Control: cancelamento na seleção de poder | Não avança; seleção válida original retorna alvo e poder corretos |
| Q14 | Control Fog: cancelamento do modo | Não abre seleção de dispersão |
| Q15 | Control Fog: cancelamento da região | Retorna null; dispersão válida continua passando pela validação |
| Q16 | Silence Area: cancelamento do tipo de área | Cancelar/fechar não ativa desenho |
| Q17 | Edição de poder de equipamento: cancelamento | Zero atualizações; dados e limpeza do listener preservados |
| Q18 | Tooltip usa Actor do token ao enriquecer o chat | NPC desvinculado apresenta 15 Focus próprio em vez de 5 Focus do Actor original |
| Q19 | Card de descrição resolve Actor do token | Metadados corretos, não duplica card e mantém Actor de mundo quando aplicável |
| Q20 | Gerenciador de Condições ApplicationV2 | Registro restrito, template e formulário único; ações nativas e salvamento |
| Q21 | Picker de Occupation DialogV2 | Múltipla seleção, duplicidade, permissões, cancelamento preservados |
| Q22 | Visualização de Occupation DialogV2 | Título e descrição preservados, inclusive leitura sem edição |

A matriz usa os números da auditoria aprovada. Há 23 testes novos (um para cada
ocorrência e um para o normalizador de retorno DialogV2: false, zero, null,
undefined e valores positivos). Os cenários são testes automatizados com módulos
do sistema e fixtures controladas de Foundry; não são testes com a aplicação
Foundry em execução. Os métodos de Occupation são executados isoladamente a
partir do código da ficha, sem simular a inicialização completa do sistema.

## Decisões de implementação

- Reutilizado o marcador de cancelamento de `dialog-v14.mjs` por um adaptador
  que conserva a configuração da janela, ações, callbacks e opções existentes.
  O helper de escolhas já existente também passa pelo mesmo adaptador. A decisão
  abrange apenas as janelas deste lote; outros diálogos não foram reconstruídos.
- Um gesto interrompido por pointercancel finaliza a geometria atual, como os
  redimensionamentos anteriores; a remoção do HUD, ao contrário, descarta o
  gesto sem persistir posição/dimensão de uma raiz substituída.
- Os dados MMHT são removidos dos atalhos anteriormente decorados antes de uma
  nova passagem; o retorno assíncrono só se aplica à macro/slot atuais.
- Condições: o botão de exemplo mantém itens existentes e não insere novamente
  o mesmo id. JSON inválido fica intacto para correção. O hook updateSetting
  continua sendo a autoridade para invalidar a geração do catálogo em cada
  cliente; o gerenciador não faz um segundo reload local.
- Templates e textos preservados, exceto o contêiner do formulário do
  Gerenciador de Condições, adaptado à propriedade tag:form da API V2.
  Aparência e responsividade das janelas nativas precisam de aceite visual.
- Não alterados: regras, poderes/compêndios, personagens, dados de mundo,
  README, manuais, permissões de ação, Central de Automações, iniciativa,
  Lightning Actions, barreiras, dano, condições automáticas e concentração.
- Testes históricos foram ajustados somente nos literais de versão do release
  e em duas asserções de estrutura de código que mudaram legitimamente (import
  do adaptador DialogV2 e guarda do editor de poderes de equipamento).
- Permanecem pendentes os riscos não comprovados da auditoria, incluindo
  chamadas legadas fora do fluxo principal e módulos externos.

Referências da API Foundry v14 consultadas:
- https://foundryvtt.com/api/v14/modules/foundry.applications.html
- https://foundryvtt.com/api/classes/foundry.helpers.ClientSettings.html
- https://foundryvtt.com/api/types/foundry.DialogV2RenderCallback.html
- https://foundryvtt.com/api/v14/types/foundry.DialogV2ButtonCallback.html

## Validação automatizada

```sh
node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs
```

2.314 testes aprovados (2.291 anteriores + 23 novas regressões).
Zero falhas, cancelados, ignorados ou TODO.

## Roteiro de aceite no Foundry VTT v14 (pendente)

1. HUD clássico: arrastar e redimensionar, cancelar gesto, alternar rapidamente
   entre HUD clássico e persistente ou trocar de cena durante um gesto.
2. Hotbar: arrastar Melee/Agility e demais atributos de ficha de personagem e
   criatura proprietária, tentar com observador, substituir/remover atalhos e
   verificar tooltip. Executar as macros em combate e fora dele.
3. Tooltips: alterar configuração durante sessão; verificar NPCs com tokens
   vinculados/desvinculados, custos próprios e card de descrição no chat.
4. Gerenciador de Condições: abrir como Mestre/Assistente autorizado, verificar
   restrição a jogadores, inserir exemplo duas vezes, editar/invalidar JSON,
   salvar e verificar a paleta dos clientes.
5. Occupations: pesquisa, seleção múltipla, duplicidade/multiple, cancelar,
   abrir descrição em ficha editável e não editável.
6. Power Control, Control Fog, Silence Area e powers em equipamentos: cancelar
   por botão/X em cada etapa; confirmar caminhos normais, gasto de recursos
   e autorização do Mestre inalterados.
7. Teste multiplayer de sessão real para observar ausência de novas
   advertências no console das interfaces alteradas. Não repetir toda a
   auditoria dos lotes anteriores; executar o smoke test geral.
