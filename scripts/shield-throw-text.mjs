/** Align known legacy pack text at preparation time; leave custom user text intact.
 * The catalogue already contains the approved next-turn return rule. */
export const SHIELD_THROW_TEXT=Object.freeze({
  "Hurled Shield Block": {
    "old": "O aliado recebe Redução de Dano de Health igual ao poder de Shield do personagem contra esse ataque. O escudo então ricocheteia de volta para o personagem.",
    "current": "O aliado recebe Redução de Dano de Health igual ao poder de Shield do personagem contra esse ataque. O escudo retorna ao personagem no início do próximo turno dele. Até esse momento, o personagem não pode usar outros poderes de Shield Bearer nem recebe os benefícios do escudo."
  },
  "Hurled Shield Bash": {
    "old": "O personagem faz um ataque à distância contra um inimigo. Se o ataque for bem-sucedido, o inimigo sofre dano normal. Em um Sucesso Fantástico, o inimigo sofre o dobro de dano e é derrubado no chão. O escudo então retorna ao personagem.",
    "current": "O personagem faz um ataque à distância contra um inimigo. Se o ataque for bem-sucedido, o inimigo sofre dano normal. Em um Sucesso Fantástico, o inimigo sofre o dobro de dano e é derrubado no chão. O escudo retorna ao personagem no início do próximo turno dele. Até esse momento, o personagem não pode usar outros poderes de Shield Bearer nem recebe os benefícios do escudo."
  },
  "Hurled Shield Deflection": {
    "old": "O inimigo tem desvantagem no ataque. Em seguida, o escudo volta para o personagem.",
    "current": "O inimigo tem desvantagem no ataque. Em seguida, O escudo retorna ao personagem no início do próximo turno dele. Até esse momento, o personagem não pode usar outros poderes de Shield Bearer nem recebe os benefícios do escudo."
  },
  "Rico-Shield": {
    "old": "O personagem realiza um ataque à distância contra um alvo. Se o ataque for bem-sucedido, o alvo sofre dano normal. Em um Sucesso Fantástico, o alvo também é derrubado no chão (prone), e o personagem pode realizar um ataque extra contra outro alvo, adicionando a distância extra entre os dois alvos na nova rolagem de ataque. Isso pode ser repetido até que um ataque não seja um Sucesso Fantástico. Quando os ataques terminam, o escudo retorna ao personagem.",
    "current": "O personagem realiza um ataque à distância contra um alvo. Se o ataque for bem-sucedido, o alvo sofre dano normal. Em um Sucesso Fantástico, o alvo também é derrubado no chão (prone), e o personagem pode realizar um ataque extra contra outro alvo, adicionando a distância extra entre os dois alvos na nova rolagem de ataque. Isso pode ser repetido até que um ataque não seja um Sucesso Fantástico. Quando os ataques terminam, O escudo retorna ao personagem no início do próximo turno dele. Até esse momento, o personagem não pode usar outros poderes de Shield Bearer nem recebe os benefícios do escudo."
  }
});
export function prepareShieldThrowText(item){
  if(item?.type!=='power'||item.system?.powerSet!=='Shield Bearer')return;
  const rule=SHIELD_THROW_TEXT[item.name];
  if(rule&&String(item.system.effect??'').trim()===rule.old)item.system.effect=rule.current;
}
