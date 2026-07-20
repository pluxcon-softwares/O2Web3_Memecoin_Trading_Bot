declare module 'bs58' { export function decode(str: string): Uint8Array; export function encode(buf: Uint8Array): string; }
