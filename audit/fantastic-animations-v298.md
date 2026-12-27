# v0.2.298 — Ajustes solicitados após validação da v0.2.297

## Alterações pontuais

1. Sucesso Fantástico: removidos exclusivamente o DOM e CSS do retrato; a figura SVG da explosão, texto, contorno, duração, animação e demais resultados foram preservados.
2. Falha Fantástica ao avançar a vez sem confirmar DANO, 1/2 DANO ou CURA. A rolagem D616 registra apenas uma posição de combate para a notificação; o Mestre principal indexa os ataques dessa posição e, ao avançar, consulta o motor de avaliação já existente por uma opção de prévia somente leitura. Se todos os alvos falharam e ao menos um tem a classificação FALHA FANTÁSTICA, publica um recibo exclusivamente visual, vinculado à assinatura do dado. Não publica a resolução de dano, não bloqueia os botões do cartão, não cria outro cartão nem aplica efeitos. Confirmações manuais e operações em andamento têm prioridade. O recibo respeita a visibilidade do chat e a deduplicação existente.
3. Sem inferência de falha a partir de M sozinho, ataques sem alvo registrado, ataques que acertaram algum alvo, checks com TN, iniciativa, alvos indisponíveis, reações já canceladas ou Edge/Trouble pendente. Ações que avançam a rodada e encerramento de rodada bônus são reconhecidos; navegação regressiva e transições internas de Time-Out/bolha não são consideradas término de turno regular. Na reconexão, indexação somente de ataques da posição atual que foram registrados pelo novo sistema, não de chat histórico. Sem reprocessar toda a história do chat a cada turno.

## Validação automatizada

Base: ZIP v0.2.297 validado pelo usuário. `node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs`: 1942 testes, 1942 aprovados, zero falhas. Atualizado teste de apresentação para não incluir retrato; removido teste obsoleto de resolução de avatar. Dez novos testes de integração e comportamento, inclusive execução em fixture do trecho real do motor de prévia de dano (falha, acerto, alvo removido, avaliação pendente, sem efeitos colaterais).
Preservação: catálogos, compêndios, README, HUD, automações e regras preexistentes mantidos. Alterações do motor central limitadas a registrar posição da notificação e oferecer consulta exclusivamente visual; caminho original de cálculo/aplicação de dano inalterado. Sem publicação no GitHub.

## Roteiro de teste em Foundry VTT v14

- Com Mestre e jogador conectados, marcar um alvo, produzir ataque com M inferior à defesa. Antes de avançar, não deve animar. Avançar a vez sem usar DANO, 1/2 DANO ou CURA: texto laranja FALHA FANTÁSTICA por 2,5 s para os usuários autorizados. Nenhum dano ou estado deve ser aplicado; o cartão não é finalizado pelo efeito.
- Fazer ataque com M que acerta e avançar sem dano: não mostrar falsa falha. Fazer acerto normal, falha normal, ataque em vários alvos ou check de iniciativa; manter o resultado nativo.
- Confirmar DANO/1/2 DANO/CURA normalmente e avançar: preservar feedback original e não reproduzir falha duplicada. Confirmar um cartão de falha após o aviso: não duplicar a animação.
- Testar virada de rodada, último turno de rodada bônus, rolagens privadas/cegas, retro Edge/Trouble, Mestre Assistente e reconexão no turno corrente.
- Sucesso Fantástico: texto branco com contorno vermelho fino, explosão atrás, sem retrato nem espaço reservado ao retrato. Acerto Fantástico e Falha Fantástica preservam aparência aprovada.

A validação em mesa no Foundry ainda é necessária.
