# Lote 39 — correções solicitadas após validação da v0.2.289

Base exata: v0.2.289. Nenhuma revisão de outros poderes.

## Cloak

- Mesmo status especial INVISIBLE do Foundry usado por Group Invisibility.
- Estado próprio por fonte + concentração + alvo; não usa toggle global que pudesse apagar outra invisibilidade.
- Só Cloak e Cloak Group; Fool e demais poderes mentais mantêm comportamento anterior.
- Ao mover um aliado para fora do alcance, o marcador é removido; ao retornar, é restaurado enquanto a concentração viver. Encerramento/supressão limpa marcadores próprios.
- Limitação de apresentação: o estado nativo é global ao Actor (inclusive tokens vinculados a ele), não por observador. Detecção individual continua como adjudicação narrativa, sem revelar automaticamente o token para todos. Câmeras não são afetadas na regra de mesa; Foundry não simula percepção de câmera separada.

## Lembretes do Mestre

- No início do turno, card privado ao Mestre ativo se nenhum usuário não-Mestre proprietário do combatente está conectado.
- Poderes do lote 39 relevantes: fonte, sujeito protegido, observador de Cloak/Fool ainda elegível, integrante da rede/miragem. Um card por concentração por turno, deduplicado por combate/rodada/turno/combatente. Não executa Item.roll, não cria concentração nem gasta recursos. Referência ao efeito exato, independente de conservar o card original.
- O Mestre pode consultar participantes, detectar e encerrar. Para a rede, no turno de um membro forçado, pode iniciar a resistência. O atalho M independente continua disponível ao proprietário conforme o turno e ação disponíveis.

## Telepathic Network

- Extensão de regra de mesa solicitada: contatos que aceitam voluntariamente não precisam de teste, como Link voluntário. Para os demais o Mestre seleciona os contatos a forçar dentre os membros.
- Um teste de Logic por contato, TN defesa Vigilance + 1 (empate favorece defesa). Registra o total final. Falha impede novo contato forçado naquele dia; Fantástico impede resistência naquele dia (usa o mesmo relógio da macro Novo Dia/Link). Histórico da rede separado do histórico de Telepathic Link.
- A rede inteira custa uma Ação Padrão e 5 Focus, mesmo com múltiplos contatos. Se nenhum contato for estabelecido, não ocupa Concentração. O Mestre confirma conhecimento prévio e dimensão.
- No atalho M, teste de Logic contra o total registrado do contato, Ação Padrão, 0 Focus, aprovação do Mestre. Sucesso retira apenas o integrante e a cobertura correspondente de Grand Mirage; encerra rede se último integrante. Falha mantém vínculo, ação é gasta como Link. Cancelamento estorna a ação no mesmo turno.
- Marcador de resistência independente da carta original, acessível ao dono mesmo com o telepata privado. Nenhuma resistência retroativa para redes voluntárias antigas (sem TN).

## Roteiro de testes reais

1. Ative Cloak em Zima: verifique token invisível no padrão nativo e nenhuma mudança na imagem. Encerre concentração e confira retorno. Teste com Invisibility independente — terminar Cloak não deve remover a outra condição.
2. Cloak Group em Zima e aliado; mova aliado além dos 10 espaços e volte; confira o efeito individual. Teste detectar com um observador; a informação narrativa é individual, a invisibilidade visual permanece enquanto a concentração existir.
3. Inicie combate com observador NPC, personagem de jogador desconectado e personagem de jogador conectado. Nos dois primeiros turnos elegíveis confira carta nova ao Mestre, sem gasto nem reativação. Repita rodada, conclua concentração, confira ausência de novo lembrete depois. Teste os botões de lembrete.
4. Use Telepathic Network com dois participantes, force apenas um. Confira teste Logic vs Vigilance, Focus −5 e Ação Padrão da fonte. No turno do forçado, atalho M no HUD persistente e clássico. Use resistência; teste normal, falha, Fantástico original, Novo Dia e cancelamento.
5. Use Grand Mirage com integrantes da rede. Rompa vínculo de um integrante via M; apenas ele deixa de participar. Se o último sair, rede e miragens dependentes terminam. Confirme que outras concentrações e Telepathic Link continuam ativos.
6. Reexecute Telepathic Link, menu de deslocamentos e ficha compacta anteriormente aprovados.

