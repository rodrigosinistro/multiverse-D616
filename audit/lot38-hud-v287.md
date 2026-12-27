# v0.2.287 — Lote 38: integração com menu nativo e ficha

Base: v0.2.286 (Rodrigo verificou os valores na ficha de Zima e solicitou
a seleção dos três modos pelo menu nativo e melhor alinhamento).
Nenhuma alteração na concessão dos poderes ou em seus multiplicadores.

## Integração
- Registra `glide` (Planar), `swingline` (Balanço) e `levitation`
  (Levitação) na API pública `CONFIG.Token.movement.actions`, no hook
  init. Os nomes são os mesmos que o tracker e a medição D616 já aceitam.
- `canSelect` consulta o Actor efetivo do TokenDocument/PrototypeToken:
  somente modo ativo com velocidade positiva e disponível no controle
  de movimento. Nenhum token, Actor, flag ou efeito é gravado por essa
  consulta. Registro idempotente, preserva descritores que já existirem.
- Os três modos são medidos, respeitam paredes de movimento, não são
  teleporte e usam a dificuldade de terreno do voo nativo quando
  disponível. Selecionar não executa um poder; a Ação Padrão de
  Levitation continua no fluxo anterior.
- GUI nativa mantém sua própria seleção e permissões. O HUD clássico/
  persistente e a prévia de deslocamento reaproveitam o modo selecionado
  e a velocidade de combate do motor existente. Mudar a seleção não
  zera o movimento consumido nem altera a reserva temporária de Teleport.
- Se um modo deixar de estar disponível enquanto selecionado, mantém
  a seleção (nenhuma gravação automática), fica sem orçamento deste
  modo e pode ser trocado por outro disponível.
- Ficha de personagem padrão e compatibilidade: bloco Speed com grade
  de duas colunas, valores alinhados à direita, rótulos à esquerda e
  espaço acima da lista reservado ao painel Initiative. O conteúdo
  permanece na mesma ficha e usa valor de combate/noncombat original.
  O bloco Speed pode ficar ligeiramente mais alto; sem mudança nas
  demais fichas, valores ou regras.

## API pública consultada
- https://foundryvtt.com/api/v14/interfaces/foundry.types.TokenMovementActionConfigDescriptor.html
- https://foundryvtt.com/api/v14/variables/CONFIG.Token.html
- https://foundryvtt.com/api/functions/hookEvents.init.html

## Validação
`node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs`

Testes simulados em `tests/native-movement-actions-v287.test.mjs`:
registro, preservação de modos, disponibilidade, seleção com valores
de Zima (12/18/6), HUD, medição e saldo de deslocamento, Mists of
Munnopor, remoção da capacidade e estrutura da ficha.
O ambiente não disponibiliza uma instância Foundry real nem navegador
local renderizável; alinhamento e menu requerem validação no cliente.

### Roteiro no Foundry v14
1. Reiniciar o mundo/atualizar a página com v0.2.287, para registrar os
   tipos antes de carregar documentos de token.
2. Clicar no menu nativo de movimento de Zima. Selecionar Planar,
   Balanço e Levitação, verificar ícones e limites 12/18/6 (em combate).
3. Gastar 2 espaços, trocar modo, conferir saldo (10/16/4) sem renovar
   a Ação de Movimento. Conferir retorno ao Voo e Caminhada.
4. Selecionar um personagem sem esses poderes; os três modos não devem
   ser selecionáveis. Testar também Mists of Munnopor.
5. Conferir números da ficha em coluna à direita, sem sobreposição com
   Initiative. Testar com e sem combate e a ficha de compatibilidade.

Próximo lote (39 — ilusões) somente após aprovação desta correção.
