# Otimização pré-v0.3.0 — Etapa 3: HUD e interface de combate

Base: v0.2.303, aprovada em teste real pelo usuário. Cópia de desenvolvimento independente; versão e ZIP aprovado permanecem intactos.

## Escopo

- HUD nativo: mudanças estritamente numéricas de Health/Focus usam atualização incremental. Qualquer mudança desconhecida, mista, de itens, condições, atributos ou permissões continua usando atualização completa.
- A assinatura dos atalhos inclui recuperação de condições, Healing Factor, Restoring Factor, chamas de Faltine, Energy Absorption e a informação exibida de escape. Continua incluindo os atalhos de resistência telepática/emocional, memória, veículos, armas e poderes associados.
- A lista filtrada de itens e os resultados das consultas de atalhos são calculados uma vez por render e reutilizados na assinatura e no desenho. Não há cache persistente de documentos ou permissões.
- HUD persistente: textos, imagens e permissões só recebem novas escritas quando mudam. Tamanho e grade não são recalculados em atualizações sem mudanças relevantes. Largura efetiva, ajustes salvos, número de atalhos, redimensionamento e mudanças de estado continuam tratados.
- Barra de iniciativa: elimina hooks de hover/pan (não dependem da câmera) e evita renderização por movimentação, atualizações de recursos e documentos irrelevantes no Mestre. Preserva a política conservadora de atualização de tokens para jogadores, de forma a manter visibilidade e ocultação corretas.
- Nenhuma modificação no rastreador de turno, nas automações de poderes, nas condições em si, nos compêndios, no Charactermancer, no CSS ou nos recursos gráficos.

## Comparação reproduzível

Executar `node tests/benchmark-hud-stage3.mjs /caminho/para/multiverse-d616` contra a versão aprovada e a cópia de desenvolvimento. Mock Node de documentos/DOM e hooks. Cada evento simulado da barra de iniciativa é separado por um frame, sem benefício da coalescência já existente.

| Operação | v0.2.303 | Etapa 3 |
|---|---:|---:|
| Enumerações da coleção de itens HUD (assinatura + desenho) | 6 | 1 |
| Escritas no layout da grade (25 atalhos, 20 atualizações estáveis) | 1.040 | 0 |
| Leituras de retângulo do HUD/perfil nas mesmas atualizações | 40 | 0 |
| Escritas no tamanho do HUD nas mesmas atualizações | 40 | 0 |
| Frames agendados pela barra de iniciativa em 140 eventos irrelevantes (Mestre) | 140 | 0 |

Os números representam operações isoladas, não FPS, tempo real de renderização ou tráfego do Foundry. A atualização leve ainda lê a largura efetiva e as configurações, para não perder mudanças reais de layout. A barra do jogador mantém os eventos necessários para recalcular visibilidade.

## Validação

- Testes de classificação de payloads Foundry (achatados/aninhados, desconhecidos/mistos), eventos de atores/itens/efeitos e grade adaptável.
- Testes de Healing Factor/Restoring Factor ao chegar ao máximo, condições, Energy Absorption (bloqueio/crédito) e início de combate.
- Testes de barra de iniciativa: mudanças reais de nome/retrato, derrotado, visibilidade dos jogadores, remoção do combate; verificação da ausência de render em eventos irrelevantes.
- Quatro verificações estáticas de versões antigas foram ajustadas somente por causa da chamada de método com snapshot e eliminação intencional de hook; as demais assertions e regras foram preservadas.
- Suíte completa: `node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs` — 1.995 testes aprovados, zero falhas.
- A validação real Foundry v14, Mestre e jogador, continua pendente para a Etapa 5 (ou ZIP intermediário solicitado pelo usuário).

## Próxima etapa

Etapa 4: diagnóstico das operações de turno, efeitos, mensagens, comunicação entre clientes e inicialização. Priorizar trabalho redundante comprovado (não refazer automações aprovadas). Não alterar regras e testar sincronização e permissões. Depois, compatibilidade e consolidação v0.3.0 conforme aprovação.
