# Roteiro de validação — Multiverse-D616 v0.2.304

Pacote intermediário, não a versão estável v0.3.0. O catálogo e o Charactermancer das etapas 1–2 foram aprovados na 0.2.303; esta versão acrescenta as etapas 3–5. A suíte offline e simulações não substituem o teste no Foundry.

## Instalação
- [ ] Fazer backup dos dados/mundo e da pasta do sistema anterior.
- [ ] Com o Foundry fechado, instalar o ZIP completo como nas versões anteriores, substituindo a pasta multiverse-d616 do sistema (não mesclar arquivos antigos).
- [ ] Abrir uma cópia de teste do mundo e confirmar 0.2.304; verificar console e logs.

## Testes prioritários
1. [ ] HUD: selecionar personagens, mudar Health/Focus, adicionar/remover condições, alternar entre tokens e veículos; verificar atalhos M, layout, favoritos e permissões. Redimensionar e reabrir HUD.
2. [ ] Combat: iniciar rodada bônus, passar para rodada 1, gastar ação/reação/movimento, alternar movimento e avançar turno/rodada. Abrir, fechar e reabrir Controle de Turno; conferir recursos sempre atualizados. Ficha aberta durante consumo de recursos.
3. [ ] Multiplayer: Mestre, Assistente e jogadores conectados. Conferir visibilidade de tokens ocultos/Cloak, recursos próprios no HUD, botões exclusivos do Mestre/Assistente (Recuperação e Novo Dia); testar saída/retorno do Mestre com Assistente ativo, sem gastos ou resets duplicados.
4. [ ] Condições e VFX: aplicar/remover condição, alternar cena, remover token; verificar que efeitos não ficam presos nem duplicados. Repetir sem Sequencer e com o módulo habitual.
5. [ ] Chat/ataques: confirmar dano, metade do dano, cura, passar turno sem aplicação; conferir animações fantásticas, cartões do Mestre e tooltips. Testar resistência Telepathic Link/Network, incluindo atalho M e lembrete para personagem sem jogador ativo.
6. [ ] Charactermancer: pesquisa, seleção, requisitos, Rank, poderes concedidos, itens de mundo acessíveis; criação/salvamento de personagem; conferir Gravity, Plasma, Burrow, Restoring Factor e Animal Control (tigre).
7. [ ] Testar com macros usuais e módulos da mesa. Registrar qualquer erro novo do console, screenshot, ação realizada e usuário/turno envolvidos.

As validações técnicas e o resumo das otimizações estão em optimization-stage1.md a optimization-stage5.md. Nenhum banco ou mecanismo de poder foi revisado ou reescrito nesta entrega. A v0.3.0 será preparada somente depois da aprovação do teste real. O README está preservado e não houve publicação no GitHub.
