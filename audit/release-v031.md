# Multiverse-D616 v0.3.1

Correção de 27/12/2026 sobre a v0.3.0 para Foundry VTT v14.

## Spider-Strike

O teste anterior cobria a aplicação de Paralisado após o dano. Faltava a entrada de Spider-Strike nas regras de fuga que alimentam o HUD. O número-alvo 20 vem do registro `awztSZyX0TbL3rZt` do compêndio de Powers. Os quatro poderes que mencionam explicitamente a fuga de teia têm cobertura de regressão contra o compêndio distribuído.

| Poder | Condições de origem aceitas | Teste de fuga |
| --- | --- | --- |
| Spider-Strike | Paralisado no Sucesso Fantástico confirmado | Melee TN 20 |
| Webcasting | Paralisado e Imobilizado | Melee TN 16 |
| Webgrabbing | Agarrado e Imobilizado | Melee TN 16 |
| Webtrapping | Paralisado | Melee TN 16 |

O botão M usa a identificação do ataque e do destinatário no efeito. Uma paralisia manual não gera atalho. Efeitos antigos com a identificação válida de Spider-Strike são reconhecidos ao recarregar o HUD. O Mestre ativo resolve o teste e registra a fuga por alvo na mensagem do ataque quando ela está disponível. Essa marca impede que a confirmação posterior de dano de outro alvo recrie a teia da mesma rolagem. Uma nova rolagem confirmada pode prender de novo.

## Conferência em mesa

1. Com as condições automáticas de Spider-Strike ativas na Central de Automações, selecione dois alvos em alcance corpo a corpo.
2. Em um acerto comum, confirme o dano. Confira que o sistema calcula metade do dano normal e não cria a teia.
3. Em um Sucesso Fantástico, confirme o dano integral. Confira Paralisado em cada alvo efetivamente atingido. Um alvo que não foi atingido permanece livre.
4. Com Reação disponível, escolha **Depois**. No HUD persistente, confira o M no início da grade. No HUD clássico, abra **POWERS**. Ao passar o mouse, confira **Escapar: Spider-Strike** e **Melee contra TN 20**.
5. Tente escapar pelo M. Uma falha mantém o efeito e permite outra tentativa quando houver recurso. Um total 20 basta para remover só a teia correspondente. Confira que o outro alvo permanece preso e que o gasto aparece no Controle de Turno.
6. Confira a opção de Ação Padrão no próprio turno. O deslocamento opcional do atacante após o golpe continua sob controle da mesa.

## Mensagens do console

| Ocorrências no registro analisado | Origem ou indicação | Ação sugerida |
| --- | --- | --- |
| 25 respostas HTTP 404 e 3 falhas de textura | Mesmo arquivo WebP do mundo, após importação de ficha | Restaurar o arquivo no caminho original, ou corrigir o retrato, a textura do protótipo e a dos tokens já colocados que apontem para o caminho antigo. Recarregar a página. |
| 12 erros ao impor configurações do núcleo | Force Client Settings | Desativar temporariamente esse módulo em um mundo de teste e comparar o console ao recarregar. |
| 2 avisos de compatibilidade | ContextMenuEntry usa os campos antigos name e callback | A pilha não identifica o responsável. Repetir a abertura e o clique do menu sem módulos em um mundo de teste e reativá-los em grupos para isolar a origem. |
| 5 registros Object no Handlebars | Foram encontrados três comandos de depuração de ficha | Os comandos foram removidos. Os objetos do registro não estavam expandidos, o que impede atribuir individualmente as cinco entradas. |

Os componentes de retrato do D616 usam uma imagem provisória quando o carregamento falha. Por dois minutos o cliente evita novas tentativas pelo mesmo caminho nessas interfaces. O Foundry ainda pode solicitar a textura original ao desenhar o token na cena. O sistema não altera o arquivo, a ficha, o protótipo ou as configurações de módulos para tratar a falha.

## Validação e instalação

- `node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs` aprovou 2.026 testes, sem falhas nem testes ignorados. Os testes usam documentos e elementos de interface simulados. A validação visual em uma instância real do Foundry v14 segue pendente.
- Foram verificados 198 arquivos de execução e ferramentas JS/MJS e os 775 registros principais dos sete compêndios. Os bancos e o README permanecem idênticos aos da v0.3.0.
- Para testar, preserve o backup do mundo e da versão anterior. Com o Foundry parado, instale a pasta do ZIP em `Data/systems/multiverse-d616/`, com o manifesto diretamente nessa pasta. Reinicie o Foundry, confirme a versão 0.3.1 e recarregue os clientes.
- Para distribuição manual, o manifesto aponta para a tag `v0.3.1` e o ativo `multiverse-d616-v0.3.1.zip`. O manifesto da branch main foi preservado. Não houve publicação automática.
