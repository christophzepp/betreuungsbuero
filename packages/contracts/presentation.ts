// Presentation rollback never changes the native/API write protocol.
export type Presentation = { mode: 'standard' | 'basic'; legacyEditor: boolean };
export type Shell = Presentation & { release: string; script: string; writeContract: 1; nonce: string };
