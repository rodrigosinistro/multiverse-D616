# v0.3.20 — Correção de regressão no Movimento

**Base:** v0.3.19. **Data:** 02/01/2027.

## Diagnóstico
Os consoles do jogador e do Mestre exibem repetidamente "Movimento não autorizado. A posição não pôde ser restaurada com segurança; Mestre: confira o token." As capturas mostram o aviso inclusive quando o HUD apresenta movimento disponível, na transição da rodada bônus e na rodada regular. A autorização de ataque padrão aparece no chat e funciona de forma independente.

Na v0.3.19 o fluxo de débito comparava a chave do destino declarado pelo evento nativo com a posição corrente do Combatant.token antes da medição ser contabilizada. O retorno falso desse teste era tratado pelo rastreador como recusa, mesmo quando não havia decisão nem cartão. Os consoles fornecidos não incluem os valores dessas coordenadas, portanto não permitem reconstruir a geometria exata do movimento. O teste de regressão simula deliberadamente a divergência.

## Implementação
- A elegibilidade para o débito é validada pelo contexto autoritativo de combate, permissão e saldo, não pela identidade das coordenadas do trajeto.
- As coordenadas efetivamente registradas pelo documento são capturadas separadamente para identificar o deslocamento e permitir uma restauração segura.
- O resultado da decisão de autorização é sinalizado explicitamente após atualização do cartão. Somente uma recusa do Mestre, com contexto, documento e revisão de deslocamento inalterados, permite a restauração. Uma expiração ou falha de transporte não equivale a uma recusa.
- O evento de movimento e a medição alternativa por atualização de coordenadas usam a posição efetiva como chave de deduplicação; IDs nativos distinguem novas tentativas. Movimento administrativo/forçado continua excluído da cobrança.
- Sem mudanças em regras, velocidade, Focus, compêndios, fichas ou README.

## Validação manual no Foundry VTT 14
1. Com Mestre e jogador conectados, iniciar combate (incluindo rodada bônus se aplicável). Deslocar um token de jogador 1–2 espaços, dentro do saldo. O HUD deve debitar a distância sem cartão nem aviso de recusa. Repetir com token movido pelo Mestre.
2. Fazer movimentos parciais consecutivos. Verificar que cada trecho é contado uma vez e que a conversão de Ação em Movimento permanece intacta.
3. Esgotar a Ação e o Movimento. Tentar deslocar novamente. O cartão excepcional deve aparecer ao Mestre e ao solicitante. Recusar e verificar origem e saldo. Repetir o mesmo percurso, autorizar e verificar posição e débito.
4. Repetir a autorização de Ação Padrão e Reação pela ficha/HUD. Confirmar que os outros fluxos de v0.3.19 continuam funcionais.
5. Se outro deslocamento ocorrer durante a decisão, a recusa não deve sobrescrever a posição mais recente; conferir a situação manualmente.
6. Repetir na primeira rodada normal e verificar créditos gratuitos de movimento e movimentos forçados.

**Resultado:** 2.389 testes aprovados; zero falhas, ignorados ou cancelados (quatro novos testes, além da extensão do teste de movimento excepcional e da conversão de Ação).

Testes executados em Node com clientes simulados, não em uma sessão real do Foundry. Não houve instalação remota nem publicação no GitHub.
