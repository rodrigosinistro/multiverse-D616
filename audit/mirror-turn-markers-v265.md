# v0.2.265 — Mirror Images / marcação de turno

Base: v0.2.264 aprovada. A réplica é exclusivamente local e usa a textura, posição relativa, transparência, escala e rotação do marcador de turno nativo. O conjunto nativo de tokens marcados é consultado, nunca alterado. Os links das duplicatas não exigem acesso à ficha do personagem. O ticker é instalado somente durante a presença de duplicatas na cena e removido no teardown. Se a cópia não puder ser desenhada, o marcador verdadeiro é temporariamente suprimido no mesmo cliente. Nenhum documento recebe atualização visual.

API de referência: https://foundryvtt.com/api/v14/classes/foundry.canvas.placeables.Token.html e https://foundryvtt.com/api/v14/classes/foundry.canvas.placeables.tokens.TokenTurnMarker.html.

Validação Node: `node --import ./tests/bootstrap-v234.mjs --test tests/*.test.mjs` — 1534 aprovados, 0 falhas (5 novos). A execução sem bootstrap não representa o ambiente Foundry e falha por ausência dos Hooks globais.

Validação visual pendente: com Mestre, dono e observador, iniciar Mirror Images; verificar o MARVEL em todas as imagens durante o turno verdadeiro; mover tokens, mudar turno, retornar ao turno, destruir uma imagem e depois todas; trocar/recarregar a cena; confirmar que combatentes não relacionados e suas marcações continuam normais. Verificar textura/animação com a configuração real de marcador da mesa, pois a réplica utiliza Sprite PIXI a partir da malha nativa e não foi renderizada em clientes Foundry reais.
