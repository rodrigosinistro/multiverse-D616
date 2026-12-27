# v0.2.297 — Animações de resultados Fantásticos

Base: ZIP aprovado v0.2.296. Mudança exclusivamente de apresentação.
- Novo módulo `scripts/fantastic-animations.mjs` registrado no manifesto, estilo `styles/fantastic-animations.css`, explosão SVG local `ui/fantastic-burst.svg`.
- Usa a resolução pública existente dos ataques, verifica assinatura da rolagem, não lê defesas de alvos. Testes de poder com TN explícito usam getMarvelOutcome; 6-M-6 natural inequívoco sem TN também é reconhecido. Não adivinha resultados quando o Mestre ainda precisa adjudicar. Não anuncia iniciativa ou cura.
- O mesmo evento de documento chega aos clientes, sem novo socket nem mensagem; somente quem pode ver o conteúdo recebe o efeito. Retrato da ficha do autor da rolagem, resolvendo preferencialmente o token de origem. Retrato genérico quando indisponível ou não autorizado. Sem repetir por re-renderização ou vários alvos com o mesmo resultado. Se uma resolução de múltiplos alvos contiver rótulos distintos, sequência Sucesso, Acerto e Falha. Fila limitada a seis resultados pendentes; em rolagens muito rápidas, os mais antigos podem ser descartados para evitar atraso excessivo.
- 2,5 segundos por efeito, itens distintos: texto branco/contorno vermelho de 1 px para acerto e sucesso; laranja/contorno vermelho para falha; explosão e retrato exclusivamente no sucesso. Elemento de apresentação não recebe cliques, sem foco ou fundo que esconda a mesa. Respeita preferência por movimento reduzido.
- Não altera documentos, flags, recursos, regras, poderes, compêndios, Charactermancer ou atalhos de mestre. O README permanece idêntico. CHANGELOG e manifesto atualizados; assertions de versão dos testes atualizadas.

## Verificação automatizada

`node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs`: 1933 testes, 1933 aprovados, 0 falhas (1924 já existentes + 9 novos).
Cenários: rótulos de resolução, múltiplos alvos, recebimento de resultado, assinatura obsoleta, cura, TN, 6-M-6, Boost/Dampen, iniciativa, visibilidade, retrato, HUD sem bloqueio, fila, deduplicação, manifesto e CSS.

## Roteiro de validação real no Foundry VTT v14

1. Iniciar uma sessão de Mestre e uma de jogador. Fazer um ataque com M, acertar o alvo e confirmar dano: **ACERTO FANTÁSTICO** branco/contorno vermelho fino em ambas as telas.
2. Fazer 6-M-6 e confirmar o ataque: **SUCESSO FANTÁSTICO**, retrato de quem rolou e explosão atrás do texto, com fade após 2,5 s. Testar também um teste de poder com TN e resultado Fantástico.
3. Fazer ataque com M que falha, confirmar o resultado: **FALHA FANTÁSTICA** laranja/contorno vermelho fino. Testar o botão de confirmação sem acerto. Resultado normal e iniciativa não devem animar.
4. Repetir com diferentes alvos, mudar resultado por Edge/Trouble antes da confirmação, abrir/recarregar chat: somente novo resultado válido deve animar, sem repetir o mesmo rótulo por alvo.
5. Testar rolagem secreta, cega e pública de Mestre e jogador: somente usuários autorizados veem o efeito. Um NPC oculto não deve ter seu retrato revelado.
6. Durante a animação, mover o mapa, selecionar token e usar chat/HUD. Testar avatar não disponível e preferência do navegador por movimento reduzido.
7. Confirmar recuperação de jogadores, novo dia, HUD, resistência e compêndios previamente validados da v0.2.296.
Validação real no Foundry ainda pendente. O navegador headless local não está instalado de forma funcional, portanto a verificação visual desta implementação foi feita por inspeção do CSS/SVG e testes de DOM simulado, e não por captura renderizada.
