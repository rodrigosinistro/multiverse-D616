/** Resolve the actual speaking token before the world Actor (unlinked NPCs).
 * Read-only presentation helper; never changes document ownership. */
export function chatSpeakerActor(message) {
  const speaker = message?.speaker;
  if (!speaker) return null;
  const current = globalThis.game;
  const token = speaker.scene && speaker.token
    ? current?.scenes?.get?.(speaker.scene)?.tokens?.get?.(speaker.token) : null;
  return token?.actor ?? (speaker.actor ? current?.actors?.get?.(speaker.actor) : null) ?? null;
}
