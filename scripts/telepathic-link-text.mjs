/** Official Telepathic Link duration errata, Core Rulebook p.125 (2024-12-20).
 * Recognize only the known legacy catalogue text. Preserve all custom text. */
export const TELEPATHIC_LINK_TEXT=Object.freeze({
  "old": "O personagem pode se comunicar telepaticamente com uma pessoa por vez, e deve já ter encontrado ou visto essa pessoa antes. A comunicação pode ser verbal, visual ou até mais complexa, como transmitir informações de localização. Não há limite de distância para a comunicação, desde que o personagem e o alvo estejam na mesma dimensão. Se a outra pessoa não quiser falar com o personagem, pode automaticamente bloqueá-lo. Para forçar o vínculo telepático, o personagem pode fazer um teste de Logic contra a defesa de Vigilance do alvo. Em caso de falha, o personagem não pode tentar se comunicar com o alvo dessa forma pelo resto do dia. Em caso de sucesso, pode se comunicar com o alvo por um turno. Em um sucesso Fantástico, o alvo não pode bloquear o personagem pelo resto do dia.",
  "current": "O personagem pode se comunicar telepaticamente com uma pessoa por vez, e deve já ter encontrado ou visto essa pessoa antes. A comunicação pode ser verbal, visual ou até mais complexa, como transmitir informações de localização. Não há limite de distância para a comunicação, desde que o personagem e o alvo estejam na mesma dimensão. Se a outra pessoa não quiser falar com o personagem, pode automaticamente bloqueá-lo. Para forçar o vínculo telepático, o personagem pode fazer um teste de Logic contra a defesa de Vigilance do alvo. Em caso de falha, o personagem não pode tentar se comunicar com o alvo dessa forma pelo resto do dia. Em caso de sucesso, o vínculo telepático permanece ativo enquanto o personagem mantiver a concentração. Em um sucesso Fantástico, o alvo não pode bloquear o personagem pelo resto do dia."
});
export const isTelepathicLink=item=>item?.type==='power'&&item.name==='Telepathic Link'&&item.system?.powerSet==='Telepathy';
export function correctedTelepathicLinkEffect(effect){
  return typeof effect==='string'&&effect.trim()===TELEPATHIC_LINK_TEXT.old?TELEPATHIC_LINK_TEXT.current:effect;
}
export function prepareTelepathicLinkText(item){
  if(!isTelepathicLink(item))return;
  const effect=correctedTelepathicLinkEffect(item.system.effect);
  if(effect!==item.system.effect)item.system.effect=effect;
}
