import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, normalize, resolve, sep } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { contentSecurityPolicy } from '../browserSecurity';

const CLIENT_DIR = 'dist-client';
const RESERVED_PREFIXES = ['/api', '/health', '/.well-known'];
const FILE_EXTENSION = /\.[a-z0-9]+$/i;

function isReservedPath(pathname: string) {
  return RESERVED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function clientRoot(root = resolve(process.cwd(), CLIENT_DIR)) {
  return root;
}

function clientIndexPath(root: string) {
  const index = join(root, 'index.html');
  if (existsSync(index)) return index;
  const clientHtml = join(root, 'client.html');
  if (existsSync(clientHtml)) return clientHtml;
  return null;
}

function injectNonce(html: string, nonce: string) {
  return html.replaceAll('<script', `<script nonce="${nonce}"`);
}

function sendSpaDocument(res: Response, html: string) {
  const nonce = randomBytes(18).toString('base64');
  res
    .status(200)
    .set('Cache-Control', 'private, no-store')
    .set('Content-Security-Policy', contentSecurityPolicy(nonce))
    .type('html')
    .send(injectNonce(html, nonce));
}

function safeClientFile(root: string, pathname: string) {
  const relative = normalize(pathname).replace(/^[/\\]+/, '');
  const file = resolve(root, relative);
  if (file !== root && !file.startsWith(`${root}${sep}`)) return null;
  return file;
}

export function serveClientApp(app: INestApplication, root = clientRoot()) {
  const indexPath = clientIndexPath(root);
  if (!indexPath) return;

  const server: Express = app.getHttpAdapter().getInstance();
  const indexHtml = readFileSync(indexPath, 'utf8');

  server.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/client.html') {
      res.redirect(302, '/');
      return;
    }
    // Direct /index.html must use the SPA document path so CSP and nonce apply.
    if (
      req.path === '/index.html' &&
      (req.method === 'GET' || req.method === 'HEAD')
    ) {
      sendSpaDocument(res, indexHtml);
      return;
    }
    next();
  });

  server.use(
    express.static(root, {
      index: false,
      fallthrough: true,
      redirect: false,
    }),
  );

  server.use((req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next();
      return;
    }
    if (isReservedPath(req.path)) {
      next();
      return;
    }
    if (FILE_EXTENSION.test(req.path)) {
      const file = safeClientFile(root, req.path);
      if (!file || !existsSync(file)) {
        res.status(404).end();
        return;
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    sendSpaDocument(res, indexHtml);
  });
}
