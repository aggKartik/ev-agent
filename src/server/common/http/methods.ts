import { type INestApplication, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, ModulesContainer } from '@nestjs/core';
import type { Express, RequestHandler } from 'express';
import { ApiError } from '../errors/problem';

const mergePatch = 'application/merge-patch+json';

// Use the same controller metadata as Nest so Allow follows route changes.
// Controllers use one path per handler and include their own /api prefix.
function collectMethods(app: INestApplication) {
  const paths = new Map<string, Set<string>>();
  const scanner = new MetadataScanner();
  for (const module of app.get(ModulesContainer).values()) {
    for (const { metatype } of module.controllers.values()) {
      if (!metatype) continue;
      addController(paths, scanner, metatype);
    }
  }
  return paths;
}

function addController(
  paths: Map<string, Set<string>>,
  scanner: MetadataScanner,
  metatype: { prototype: object },
) {
  const prefix = Reflect.getMetadata(PATH_METADATA, metatype);
  for (const name of scanner.getAllMethodNames(metatype.prototype)) {
    const handler = Reflect.get(metatype.prototype, name);
    const path = Reflect.getMetadata(PATH_METADATA, handler);
    if (path === undefined) continue;
    const url = `/${[prefix, path].join('/').split('/').filter(Boolean).join('/')}`;
    const methods = paths.get(url) ?? new Set<string>(['OPTIONS']);
    const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler)];
    methods.add(method);
    if (method === 'GET') methods.add('HEAD');
    paths.set(url, methods);
  }
}

function enforce(methods: Set<string>): RequestHandler {
  return (req, res, next) => {
    if (methods.has('PATCH')) res.set('Accept-Patch', mergePatch);
    if (req.method === 'OPTIONS' || !methods.has(req.method)) {
      res.set('Allow', [...methods].join(', '));
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next(
        new ApiError(405, 'METHOD_NOT_ALLOWED', 'Unsupported request method.'),
      );
      return;
    }
    const expected = req.method === 'PATCH' ? mergePatch : 'application/json';
    if (
      ['PUT', 'POST', 'PATCH'].includes(req.method) &&
      req.is(expected) === false
    ) {
      next(
        new ApiError(
          415,
          'UNSUPPORTED_MEDIA_TYPE',
          'Unsupported content type.',
        ),
      );
      return;
    }
    next();
  };
}

export function registerMethods(app: INestApplication) {
  const server: Express = app.getHttpAdapter().getInstance();
  for (const [path, methods] of collectMethods(app))
    server.all(path, enforce(methods));
}
