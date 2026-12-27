// Node tests load Foundry modules without a live game. Individual fixtures
// replace globalThis.Hooks when they need to assert actual hook behavior.
globalThis.Hooks ??= { once(){}, on(){} };
