// Pin the local API to the Vite proxy target without POSIX env assignment,
// which npm's default Windows shell rejects. Production `npm start` still
// honors the host PORT.
process.env.PORT = '3001';

export {};

await import('../../src/server/main.ts');
