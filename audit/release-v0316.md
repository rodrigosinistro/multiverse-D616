# v0.3.16 — Lote 06: integridade dos compêndios e do Charactermancer

Base exclusiva: ZIP v0.3.15, SHA-256
`b02dc2611cf64fd8802347e691114d09d899b86ffc6fd5ffdc1d66296b45f8f0`.
Sem publicação, commit ou release automático no GitHub.

## Matriz das 22 ocorrências autorizadas

| ID | Gravidade | Correção / evidência controlada |
|---|---|---|
| C01 | Alta | 54 snapshots de poderes por Origem corrigidos; cada grant encontra um único poder por nome e Power Set. Mighty 1 não pode ser adquirido duas vezes; escolha já concedida após mudar de Origem é sinalizada. |
| C02 | Média | Webcasting de Symbiote: Venom referencia Spider-Powers e não Macrodimensional Travel. |
| C03 | Média | Villainous em Alien: Brood e Assassin; sem duplicação da grafia antiga. |
| C04 | Média | multiple restaurado nas cinco concessões: Famous (Tycoon/Entertainer), Mentor e Obligation (Student), Authority (Law Enforcer). |
| C05 | Baixa | Mighty 1 em seis Origens, Rank 2 como no catálogo principal. |
| C06 | Baixa | Elemental Protection 2 em Spirit of Vengeance e Symbiote, pré-requisitos atuais do catálogo. |
| C07 | Média | isElemental true nas duas versões concedidas de Elemental Protection 2. |
| C08 | Alta | Origem de Rank 5 não é importada num personagem reduzido a Rank 3. |
| C09 | Alta | Energy Absorption validado após alteração de Rank. |
| C10 | Alta | Grow 2 exige Grow 1 na seleção; colapso de níveis no resultado preservado. |
| C11 | Alta | Bolts of Balthakk revalidado após remoção de Sorcerous. |
| C12 | Alta | Limite da seleção considera prospectivamente novo Power Set; verificação final impede rascunho acima do limite. |
| C13 | Alta | Rank 1: Basic + um Power Set, inclusive após downgrade. |
| C14 | Média | Limite de Traits bônus verificado após mudança de Rank; repetições permitidas contam individualmente. |
| C15 | Média | MINIATURE e normalização de MINATURE em rascunho; valor de tamanho reconhecido. |
| C16 | Média | Prototype Token inicializado em X/Y/Z de acordo com a tabela de tamanho já existente. |
| C17 | Alta | Itens preparados antes da criação; falha/resultado incompleto de escrita compensa somente o novo Actor; bloqueio e aviso se exclusão for negada. |
| C18 | Média | Exclusão mútua de criação, botões desabilitados, nenhuma segunda criação por clique concorrente. |
| C19 | Média | Catálogo visível é revalidado antes da preparação e imediatamente antes da escrita; item removido ou modificado precisa ser selecionado de novo. |
| C20 | Média | Flare de Magic e Illusion podem coexistir na ficha; duplicação dentro do mesmo Power Set impedida. |
| C21 | Média | Drop direto de Traits/Tags respeita multiple e editabilidade. |
| C22 | Média | 19 efeitos concedidos de poderes atualizados com os efeitos v14 do catálogo, mais um efeito de Situational Awareness em Military com a mesma causa. |

## Decisões de implementação e limites

- Foram modificados somente os WALs dos compêndios distribuídos de Origins e
  Occupations. IDs de documentos principais, listas de concessões e textos
  de descrição/efeito preservados. Os 54 IDs históricos divergentes dos
  snapshots de poderes passaram a apontar para os respectivos registros
  principais. Os IDs locais dos Active Effects foram preservados. Uso do
  efeito canônico conserva a semântica atual de não acumulação e os campos
  modernos de alcance/movimento. Um efeito análogo adicional foi identificado
  na Trait Situational Awareness e atualizado no mesmo tratamento.
- 207 IDs históricos não eram 207 erros; os demais snapshots não foram
  substituídos indiscriminadamente. Variantes especializadas de Zombie,
  homônimos de Power Sets e todos os registros principais foram preservados.
- Validação final centralizada no Charactermancer usa a matriz de limites e
  o parser de pré-requisitos existentes, antes da redução de níveis de poder.
  Não exige pré-requisitos dos poderes concedidos gratuitamente. Rascunhos
  inválidos são bloqueados com mensagens, não corrigidos silenciosamente.
  Nenhuma nova regra opcional de mesa foi implementada; personagens existentes,
  incluindo exceções autorizadas pelo Mestre, não são revalidados nem modificados.
  A edição manual autorizada pela ficha continua disponível para essas exceções.
- Para preservar os hooks preCreateItem (inclusive Lightning Actions) a criação
  continua em duas etapas após preparação completa. A exclusão compensatória
  remove exclusivamente o Actor criado por aquela operação, caso falhe a
  inclusão dos itens. Não é uma transação atômica do banco de dados. Se o
  Foundry/módulo impedir exclusão, o Mestre recebe aviso e o assistente bloqueia
  repetir a criação. A ficha só abre após criação bem-sucedida; falha na abertura
  não remove personagem válido.
- A ficha compara duplicatas de powers por nome e Power Set, sem permitir
  duplicar um power idêntico do mesmo set. Traits/Tags repetíveis são permitidos
  tanto no drop direto quanto em concessões; demais duplicatas são avaliadas
  por tipo e nome. Não há alteração em CSS/templates, nem nas permissões.
- Não há migração automática dos mundos ou dos itens personalizados copiados
  antes desta versão. Esses itens podem conservar os dados legados e devem
  ser revisados pontualmente pelo Mestre, sem sobrescrever personalizações.
- Regras de combate, automações nativas, Central, HUD, Lightning Actions,
  barreiras, README e manuais permanecem inalterados.
- Os testes executam o código real com fixtures de Foundry e DOM controlados.
  Não substituem o aceite em um mundo Foundry real.

## Validação automatizada

```sh
node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs
```

2.342 testes aprovados (2.314 anteriores + 28 novas regressões: 9 catálogo,
15 Charactermancer, 4 ficha). Zero falhas, cancelados, ignorados ou TODO. O helper de leitura independente confirma CRC e vínculos dos
efeitos nos WALs e a contagem de 775 registros principais.

## Roteiro de aceite real no Foundry VTT v14

1. Abrir Charactermancer como Mestre e jogador autorizado. Criar Alien: Brood,
   confirmar Mighty 1 único e Villainous; verificar Webcasting de Venom.
2. Selecionar Energy Absorption em Rank 4 e reduzir a 3; voltar e corrigir.
   Fazer o mesmo com Origem Rank 5 e com remoção de Grow 1 ou Sorcerous.
3. Atingir limite de Power Sets, poderes e Traits; confirmar avisos e impedir
   criação inválida. Completar criação válida conservando as escolhas.
4. Criar Miniature e Huge, arrastar Prototype Token ao mapa e conferir tamanho.
5. Clicar rapidamente duas vezes em Aplicar, confirmar apenas um personagem.
   Em mundo de teste exclusivo, simular erro na escrita de itens e verificar
   exclusão compensatória ou aviso explícito ao Mestre.
6. Arrastar Flare de Magic e Illusion, Famous e Mentor repetíveis; verificar
   importação de Origem/Ocupação e ausência de efeitos duplicados.
7. Verificar no console a aplicação dos efeitos concedidos (Mighty, Sturdy,
   Flight, Extended Reach, Situational Awareness) usando Foundry v14 real.
8. Smoke test breve: personagem existente, início de combate, rodada e
   Lightning Actions. Não repetir a auditoria inteira dos lotes anteriores.
