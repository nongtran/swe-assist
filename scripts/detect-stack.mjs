#!/usr/bin/env node
/**
 * Zero-token stack, topology, and OpenAPI contract detector for Java Spring Boot
 * + React / Next.js / TypeScript repositories.
 *
 * Usage:
 *   node scripts/detect-stack.mjs [repo-path] [--json|--yaml]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function safeRead(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

function detectSpringBackend(dir, repoRoot) {
  const pomPath = path.join(dir, 'pom.xml');
  const gradlePath = path.join(dir, 'build.gradle');
  const gradleKtsPath = path.join(dir, 'build.gradle.kts');

  let buildFile = '';
  let buildType = null;
  if (fs.existsSync(pomPath)) {
    buildFile = safeRead(pomPath);
    if (/spring-boot/i.test(buildFile)) buildType = 'maven';
  }
  if (!buildType && fs.existsSync(gradleKtsPath)) {
    buildFile = safeRead(gradleKtsPath);
    if (/spring-boot|org\.springframework\.boot/i.test(buildFile)) buildType = 'gradle';
  }
  if (!buildType && fs.existsSync(gradlePath)) {
    buildFile = safeRead(gradlePath);
    if (/spring-boot|org\.springframework\.boot/i.test(buildFile)) buildType = 'gradle';
  }
  if (!buildType) return null;

  const relRoot = path.relative(repoRoot, dir) || '.';
  const hasWrapper =
    buildType === 'maven'
      ? fs.existsSync(path.join(dir, 'mvnw'))
      : fs.existsSync(path.join(dir, 'gradlew'));
  const buildTool =
    buildType === 'maven'
      ? hasWrapper ? './mvnw' : 'mvn'
      : hasWrapper ? './gradlew' : 'gradle';

  const javaMatch =
    buildFile.match(/<java\.version>\s*([^<\s]+)\s*<\/java\.version>/) ||
    buildFile.match(/sourceCompatibility\s*=\s*['"]?(\d+)['"]?/) ||
    buildFile.match(/JavaLanguageVersion\.of\((\d+)\)/);
  const bootMatch =
    buildFile.match(/spring-boot-starter-parent[\s\S]{0,200}?<version>\s*([^<\s]+)\s*<\/version>/) ||
    buildFile.match(/org\.springframework\.boot['"]\s+version\s+['"]([^'"]+)['"]/);

  const modules = [];
  if (/spring-boot-starter-data-jpa/i.test(buildFile)) modules.push('jpa');
  if (/flyway/i.test(buildFile)) modules.push('flyway');
  if (/liquibase/i.test(buildFile)) modules.push('liquibase');
  if (/spring-boot-starter-security|oauth2-resource-server/i.test(buildFile)) modules.push('security');
  if (/springdoc-openapi/i.test(buildFile)) modules.push('springdoc');
  if (/openapi-generator/i.test(buildFile)) modules.push('openapi-generator');
  if (/archunit/i.test(buildFile)) modules.push('archunit');
  if (/testcontainers/i.test(buildFile)) modules.push('testcontainers');
  if (/spring-boot-starter-webflux/i.test(buildFile)) modules.push('webflux');

  const commands =
    buildType === 'maven'
      ? {
          compile: `${buildTool} test-compile`,
          test: `${buildTool} test`,
          verify: `${buildTool} verify`,
        }
      : {
          compile: `${buildTool} compileJava compileTestJava`,
          test: `${buildTool} test`,
          verify: `${buildTool} check`,
        };

  return {
    root: relRoot,
    buildType,
    buildTool,
    javaVersion: javaMatch ? javaMatch[1] : '21',
    springBootVersion: bootMatch ? bootMatch[1] : '3.x',
    modules,
    commands,
  };
}

function detectFrontend(dir, repoRoot) {
  const pkgPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgPath)) return null;
  let pkg;
  try {
    pkg = JSON.parse(safeRead(pkgPath));
  } catch {
    return null;
  }
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  const scripts = pkg.scripts || {};
  if (!deps.next && !deps.react) return null;

  const relRoot = path.relative(repoRoot, dir) || '.';
  let framework = 'react';
  if (deps.next) {
    const hasApp =
      fs.existsSync(path.join(dir, 'app')) || fs.existsSync(path.join(dir, 'src', 'app'));
    framework = hasApp ? 'next-app-router' : 'next-pages-router';
  } else if (deps.vite) {
    framework = 'vite-react';
  }

  let packageManager = 'npm';
  if (fs.existsSync(path.join(dir, 'pnpm-lock.yaml')) || fs.existsSync(path.join(repoRoot, 'pnpm-lock.yaml'))) {
    packageManager = 'pnpm';
  } else if (fs.existsSync(path.join(dir, 'yarn.lock')) || fs.existsSync(path.join(repoRoot, 'yarn.lock'))) {
    packageManager = 'yarn';
  } else if (
    fs.existsSync(path.join(dir, 'bun.lockb')) ||
    fs.existsSync(path.join(dir, 'bun.lock')) ||
    fs.existsSync(path.join(repoRoot, 'bun.lock'))
  ) {
    packageManager = 'bun';
  }

  const runCmd = (scriptName) => {
    if (!scripts[scriptName]) return null;
    if (packageManager === 'pnpm') return `pnpm ${scriptName}`;
    if (packageManager === 'yarn') return `yarn ${scriptName}`;
    if (packageManager === 'bun') return `bun run ${scriptName}`;
    return `npm run ${scriptName}`;
  };

  let openapiClient = 'manual';
  if (deps['openapi-typescript'] || deps['openapi-fetch']) openapiClient = 'openapi-typescript';
  else if (deps.orval) openapiClient = 'orval';
  else if (deps['@hey-api/openapi-ts']) openapiClient = 'hey-api';

  const hasApiRoutes =
    fs.existsSync(path.join(dir, 'app', 'api')) ||
    fs.existsSync(path.join(dir, 'src', 'app', 'api')) ||
    fs.existsSync(path.join(dir, 'pages', 'api')) ||
    fs.existsSync(path.join(dir, 'src', 'pages', 'api'));
  const integrationStyle =
    framework === 'next-app-router'
      ? hasApiRoutes ? 'bff' : 'hybrid'
      : 'direct';

  const testRunner = deps.vitest ? 'vitest' : deps.jest ? 'jest' : 'none';
  const e2eRunner = deps['@playwright/test'] || deps.playwright ? 'playwright' : 'none';
  const typescript = Boolean(deps.typescript || fs.existsSync(path.join(dir, 'tsconfig.json')));

  const commands = {
    typecheck: runCmd('typecheck') || (typescript ? 'npx tsc --noEmit' : null),
    lint: runCmd('lint'),
    test: runCmd('test') || (testRunner === 'vitest' ? 'npx vitest run' : null),
    build: runCmd('build'),
    e2e: runCmd('test:e2e') || runCmd('e2e') || (e2eRunner === 'playwright' ? 'npx playwright test' : null),
    codegen:
      runCmd('generate:api') ||
      runCmd('api:generate') ||
      runCmd('openapi:generate') ||
      null,
  };

  return {
    root: relRoot,
    framework,
    packageManager,
    typescript,
    openapiClient,
    integrationStyle,
    testRunner,
    e2eRunner,
    hasZod: Boolean(deps.zod),
    hasTanStackQuery: Boolean(deps['@tanstack/react-query']),
    commands,
  };
}

function findOpenApiSpec(repoRoot) {
  const candidates = [
    '.factory/contracts/openapi.yaml',
    '.factory/contracts/openapi.yml',
    '.factory/contracts/openapi.json',
    'openapi.yaml',
    'openapi.yml',
    'openapi.json',
    'contracts/openapi.yaml',
    'api/openapi.yaml',
    'docs/openapi.yaml',
    'backend/src/main/resources/openapi.yaml',
    'src/main/resources/openapi.yaml',
  ];
  for (const rel of candidates) {
    if (fs.existsSync(path.join(repoRoot, rel))) return rel;
  }
  return '.factory/contracts/openapi.yaml';
}

export function detectStack(repoRoot = process.cwd()) {
  const absRoot = path.resolve(repoRoot);
  const candidates = [absRoot];
  for (const name of ['backend', 'server', 'api', 'frontend', 'web', 'client']) {
    const p = path.join(absRoot, name);
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) candidates.push(p);
  }
  for (const container of ['apps', 'services', 'packages']) {
    const cp = path.join(absRoot, container);
    if (fs.existsSync(cp) && fs.statSync(cp).isDirectory()) {
      for (const entry of fs.readdirSync(cp, { withFileTypes: true }).slice(0, 20)) {
        if (entry.isDirectory()) candidates.push(path.join(cp, entry.name));
      }
    }
  }

  let backend = null;
  let frontend = null;
  for (const dir of candidates) {
    if (!backend) backend = detectSpringBackend(dir, absRoot);
    if (!frontend) frontend = detectFrontend(dir, absRoot);
    if (backend && frontend) break;
  }

  const topology =
    backend && frontend
      ? 'monorepo'
      : backend
      ? 'spring-only'
      : frontend
      ? 'frontend-only'
      : 'unknown';

  const specPath = findOpenApiSpec(absRoot);
  const contractMode =
    backend && backend.modules.includes('springdoc') && !backend.modules.includes('openapi-generator')
      ? 'springdoc-code-first'
      : 'spec-first';
  const tsOutputPath = frontend
    ? path.posix.join(frontend.root === '.' ? '' : frontend.root, 'src/lib/api/schema.d.ts')
    : 'src/lib/api/schema.d.ts';

  return {
    schemaVersion: 1,
    topology,
    contract: {
      mode: contractMode,
      specPath,
      tsOutputPath,
    },
    backend,
    frontend,
  };
}

function yamlScalar(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  const s = String(v);
  if (/^[a-zA-Z0-9._/-]+$/.test(s) && s !== 'true' && s !== 'false' && s !== 'null') return s;
  return JSON.stringify(s);
}

export function toYaml(obj, indent = 0) {
  const pad = ' '.repeat(indent);
  const lines = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined) {
      lines.push(`${pad}${k}: null`);
    } else if (Array.isArray(v)) {
      if (v.length === 0) {
        lines.push(`${pad}${k}: []`);
      } else {
        lines.push(`${pad}${k}:`);
        for (const item of v) {
          lines.push(`${pad}  - ${yamlScalar(item)}`);
        }
      }
    } else if (typeof v === 'object') {
      lines.push(`${pad}${k}:`);
      lines.push(toYaml(v, indent + 2));
    } else {
      lines.push(`${pad}${k}: ${yamlScalar(v)}`);
    }
  }
  return lines.join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const formatJson = args.includes('--json');
  const positional = args.filter((a) => !a.startsWith('--'));
  const target = positional[0] || process.cwd();
  const profile = detectStack(target);
  if (formatJson) {
    process.stdout.write(JSON.stringify(profile, null, 2) + '\n');
  } else {
    process.stdout.write(toYaml(profile) + '\n');
  }
}
