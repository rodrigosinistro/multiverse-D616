# v0.2.276 — Swap Status: duração nativa v14

## Relato e causa identificada

Na v0.2.275, o motivo de exclusão passou de “Vínculo especial de automação” para “Duração nativa não transferível”. A seleção de Darkstep → Thermal Prime continuava vazia nos dois momentos demonstrados (turno do atacante e turno do usuário).

A documentação oficial da API v14, interface EffectDurationData, estabelece que o valor de duração armazenado como null é preparado como Infinity. Uma duração realmente indefinida não possui valor finito nem evento de expiração:
https://foundryvtt.com/api/v14/interfaces/foundry.documents.types.EffectDurationData.html

O teste antigo simulava o status com duration inexistente ou nulo, sem reproduzir sua forma preparada. O filtro Number(fx.duration?.value)>0 classificava Infinity como duração nativa positiva.

## Mudança

A mesma função classifica a duração para a seleção (jogador e Mestre), planejamento, revalidação e mensagem de exclusão: nulo/ausente/Infinity positivo sem evento de expiração representam duração indefinida. Duração real ou evento nativo de expiração continuam excluídos, pois o mecanismo de empréstimo não deve descartar esses relógios. Metadados de duração D616 geridos por iniciativa mantêm os tratamentos da v275. Nenhuma mudança na execução de Swap Items, na concentração, dano elemental ou em outros poderes.

## Testes

- Reexecutada a regressão de escolha de Fire com o código original da v275 e a simulação v14: o checkbox de envio não aparece, reproduzindo a falha.
- Após a alteração: mesmo teste passa; seleciona por jogador e Mestre, aprova, transfere a condição, retira do emissor e devolve na finalização.
- Teste inclui reação no turno do atacante e cura da condição transferida.
- As 19 condições simples da lista, criadas sem prazo, são elegíveis. Verifica ausência de dados de origem, proteção para relógios finitos ou eventos de expiração e condições vinculadas, suprimidas ou expiradas.
- Simulação atualizada também representa Infinity no status temporário concedido durante a troca e nos efeitos elementais geridos por iniciativa.
- Suíte completa: 1678 testes aprovados, 0 falhas (1672 preexistentes e 6 novos).

## Teste na mesa

1. Instalar v0.2.276 e reiniciar/recarregar os clientes.
2. Repetir o ataque fantástico Fire. Usar Swap Status de Darkstep direcionado a Thermal Prime, como reação ao ataque ou ação no próprio turno.
3. Verificar que “Enviar” mostra o checkbox Em Chamas (Ablaze), com duração até remoção pela regra.
4. Marcar a condição, solicitar e aprovar. Verificar a presença da condição no destinatário e sua ausência no emissor. Ao encerrar concentração, verificar devolução caso não tenha sido extinta.
5. Se a seleção ainda ficar vazia, inspecionar os dados preparados e de origem do ActiveEffect no cliente real.

Os testes são de Node com documentos e diálogos simulados, não um servidor Foundry instalado. Validação ao vivo permanece pendente.
