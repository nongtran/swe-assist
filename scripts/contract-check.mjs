#!/usr/bin/env node
/**
 * Zero-token OpenAPI 3.x validator and Spring Boot <-> OpenAPI <-> React/Next.js drift checker.
 *
 * Usage:
 *   node scripts/contract-check.mjs [repo-path] [--spec <relative-or-abs-path>] [--json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectStack } from './detect-stack.mjs';

const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

function normalizePath(rawPath) {
  if (!rawPath) return '/';
  let p = rawPath.split('?')[0].trim();
  if (!p.startsWith('/')) p = '/' + p;
  p = p.replace(/\/+/g, '/');
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  // Normalize path params: {id}, :id, ${id} -> {*}
  return p.replace(/\{[^}]+\}/g, '{*}').replace(/\$\{[^}]+\}/g, '{*}').replace(/:[a-zA-Z0-9_]+/g, '{*}');
}

function parseOpenApi(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const errors = [];
  const warnings = [];
  const operations = [];
  const operationIds = new Map();
  let version = null;
  let hasProblemDetail = /ProblemDetail/.test(raw);

  if (filePath.endsWith('.json')) {
    try {
      const doc = JSON.parse(raw);
      version = doc.openapi || null;
      if (!version || !String(version).startsWith('3.')) {
        errors.push(`Invalid or missing OpenAPI 3.x version: ${version}`);
      }
      for (const [p, methodsObj] of Object.entries(doc.paths || {})) {
        if (!methodsObj || typeof methodsObj !== 'object') continue;
        for (const [m, op] of Object.entries(methodsObj)) {
          const method = m.toUpperCase();
          if (!HTTP_METHODS.has(method)) continue;
          const opId = op?.operationId || null;
          if (!opId) warnings.push(`Missing operationId for ${method} ${p}`);
          else if (operationIds.has(opId)) errors.push(`Duplicate operationId '${opId}'`);
          else operationIds.set(opId, `${method} ${p}`);
          operations.push({ method, path: p, normalized: normalizePath(p), operationId: opId });
        }
      }
    } catch (e) {
      errors.push(`Invalid JSON in OpenAPI file: ${e.message}`);
    }
    return { version, operations, hasProblemDetail, errors, warnings };
  }

  // Lightweight YAML structural parser for OpenAPI 3.x paths & operationIds
  const lines = raw.split(/\r?\n/);
  let section = null;
  let currentPath = null;
  let currentMethod = null;
  let pathIndent = -1;
  let methodIndent = -1;

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const indent = line.search(/\S/);
    const trimmed = line.trim();

    if (indent === 0) {
      const verMatch = trimmed.match(/^openapi:\s*['"]?([^'"#\s]+)['"]?/);
      if (verMatch) version = verMatch[1];
      if (trimmed.startsWith('paths:')) {
        section = 'paths';
        currentPath = null;
        currentMethod = null;
        pathIndent = -1;
        methodIndent = -1;
      } else {
        section = trimmed.split(':')[0];
      }
      continue;
    }

    if (section === 'paths') {
      const pathMatch = trimmed.match(/^['"]?(\/[^'":\s]*)['"]?\s*:/);
      if (pathMatch && (pathIndent === -1 || indent === pathIndent)) {
        pathIndent = indent;
        currentPath = pathMatch[1];
        currentMethod = null;
        methodIndent = -1;
        continue;
      }
      if (currentPath && indent > pathIndent) {
        const methodMatch = trimmed.match(/^(get|post|put|patch|delete)\s*:/i);
        if (methodMatch && (methodIndent === -1 || indent === methodIndent)) {
          methodIndent = indent;
          currentMethod = methodMatch[1].toUpperCase();
          operations.push({
            method: currentMethod,
            path: currentPath,
            normalized: normalizePath(currentPath),
            operationId: null,
          });
          continue;
        }
        if (currentMethod && indent > methodIndent) {
          const opIdMatch = trimmed.match(/^operationId:\s*['"]?([^'"#\s]+)['"]?/);
          if (opIdMatch) {
            const opId = opIdMatch[1];
            const last = operations[operations.length - 1];
            last.operationId = opId;
            if (operationIds.has(opId)) errors.push(`Duplicate operationId '${opId}'`);
            else operationIds.set(opId, `${currentMethod} ${currentPath}`);
          }
        }
      }
    }
  }

  if (!version || !String(version).startsWith('3.')) {
    errors.push(`Invalid or missing OpenAPI 3.x version header in ${path.basename(filePath)}`);
  }
  for (const op of operations) {
    if (!op.operationId) warnings.push(`Missing operationId for ${op.method} ${op.path}`);
  }
  if (!hasProblemDetail && operations.length > 0) {
    warnings.push('No ProblemDetail (RFC 9457) schema detected in OpenAPI spec');
  }

  return { version, operations, hasProblemDetail, errors, warnings };
}

function walkFiles(dir, predicate, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'target' || entry.name === 'build' || entry.name === '.next' || entry.name === '.factory') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, predicate, out);
    else if (predicate(full)) out.push(full);
  }
  return out;
}

function extractAnnotationPath(attrText) {
  if (!attrText) return '';
  const named = attrText.match(/(?:value|path)\s*=\s*"([^"]*)"/);
  if (named) return named[1];
  const bare = attrText.match(/^\s*"([^"]*)"/);
  return bare ? bare[1] : '';
}

function scanSpringControllers(backendDir) {
  const javaDir = path.join(backendDir, 'src', 'main', 'java');
  const files = walkFiles(fs.existsSync(javaDir) ? javaDir : backendDir, (f) => f.endsWith('.java'));
  const endpoints = [];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    if (!/@RestController\b|@Controller\b/.test(content)) continue;

    // Class-level @RequestMapping
    const classHeader = content.split(/\bclass\s+\w+/)[0] || '';
    const classMapMatch = classHeader.match(/@RequestMapping\s*\(([^)]*)\)/);
    const prefix = classMapMatch ? extractAnnotationPath(classMapMatch[1]) : '';

    const methodRe = /@(Get|Post|Put|Patch|Delete)Mapping(?:\s*\(([^)]*)\))?/g;
    let m;
    while ((m = methodRe.exec(content)) !== null) {
      const httpMethod = m[1].toUpperCase();
      const subPath = extractAnnotationPath(m[2] || '');
      const fullPath = `${prefix}/${subPath}`.replace(/\/+/g, '/');
      const cleaned = fullPath.length > 1 && fullPath.endsWith('/') ? fullPath.slice(0, -1) : fullPath || '/';
      endpoints.push({
        method: httpMethod,
        path: cleaned,
        normalized: normalizePath(cleaned),
        file,
      });
    }
  }
  return endpoints;
}

function scanFrontendCalls(frontendDir) {
  const files = walkFiles(frontendDir, (f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.d.ts'));
  const calls = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    // openapi-fetch style: client.GET('/api/orders/{id}', ...)
    const clientRe = /\.(GET|POST|PUT|PATCH|DELETE)\s*\(\s*['"`](\/[^'"`]+)['"`]/g;
    let m;
    while ((m = clientRe.exec(content)) !== null) {
      calls.push({ method: m[1], path: m[2], normalized: normalizePath(m[2]), file });
    }
    // direct fetch('/api/...') style
    const fetchRe = /\bfetch\s*\(\s*['"`](\/api\/[^'"`]+)['"`](?:\s*,\s*\{[^}]*method\s*:\s*['"`](GET|POST|PUT|PATCH|DELETE)['"`])?/gi;
    while ((m = fetchRe.exec(content)) !== null) {
      const method = (m[2] || 'GET').toUpperCase();
      calls.push({ method, path: m[1], normalized: normalizePath(m[1]), file });
    }
  }
  return calls;
}

export function checkContracts(repoRoot = process.cwd(), options = {}) {
  const absRoot = path.resolve(repoRoot);
  const profile = detectStack(absRoot);
  const specRel = options.spec || profile.contract.specPath;
  const specAbs = path.isAbsolute(specRel) ? specRel : path.join(absRoot, specRel);

  if (!fs.existsSync(specAbs)) {
    return {
      ok: false,
      specPath: specRel,
      errors: [`OpenAPI spec file not found: ${specRel}`],
      warnings: [],
      drift: { missingInOpenApiFromSpring: [], missingInSpringFromOpenApi: [], missingInOpenApiFromFrontend: [] },
    };
  }

  const spec = parseOpenApi(specAbs);
  const specKeys = new Set(spec.operations.map((o) => `${o.method} ${o.normalized}`));

  const springEndpoints = profile.backend
    ? scanSpringControllers(path.join(absRoot, profile.backend.root))
    : [];
  const springKeys = new Set(springEndpoints.map((e) => `${e.method} ${e.normalized}`));

  const frontendCalls = profile.frontend
    ? scanFrontendCalls(path.join(absRoot, profile.frontend.root))
    : [];

  const missingInOpenApiFromSpring = [];
  for (const ep of springEndpoints) {
    if (!specKeys.has(`${ep.method} ${ep.normalized}`)) {
      missingInOpenApiFromSpring.push({
        method: ep.method,
        path: ep.path,
        file: path.relative(absRoot, ep.file),
      });
    }
  }

  const missingInSpringFromOpenApi = [];
  if (profile.backend) {
    for (const op of spec.operations) {
      if (!springKeys.has(`${op.method} ${op.normalized}`)) {
        missingInSpringFromOpenApi.push({ method: op.method, path: op.path });
      }
    }
  }

  const missingInOpenApiFromFrontend = [];
  const seenFe = new Set();
  for (const call of frontendCalls) {
    const key = `${call.method} ${call.normalized}`;
    if (!specKeys.has(key) && !seenFe.has(key)) {
      seenFe.add(key);
      missingInOpenApiFromFrontend.push({
        method: call.method,
        path: call.path,
        file: path.relative(absRoot, call.file),
      });
    }
  }

  const hasDrift =
    missingInOpenApiFromSpring.length > 0 ||
    missingInSpringFromOpenApi.length > 0 ||
    missingInOpenApiFromFrontend.length > 0;

  return {
    ok: spec.errors.length === 0 && !hasDrift,
    specPath: path.relative(absRoot, specAbs) || specRel,
    openapiVersion: spec.version,
    counts: {
      openapiOperations: spec.operations.length,
      springEndpoints: springEndpoints.length,
      frontendApiCalls: frontendCalls.length,
    },
    errors: spec.errors,
    warnings: spec.warnings,
    drift: {
      missingInOpenApiFromSpring,
      missingInSpringFromOpenApi,
      missingInOpenApiFromFrontend,
    },
  };
}

function formatMarkdown(report) {
  const lines = [
    `# Contract Check: ${report.ok ? 'PASS' : 'DRIFT / ERROR'}`,
    `- **Spec**: \`${report.specPath}\` (OpenAPI ${report.openapiVersion || 'unknown'})`,
  ];
  if (report.counts) {
    lines.push(
      `- **Counts**: ${report.counts.openapiOperations} OpenAPI ops | ${report.counts.springEndpoints} Spring endpoints | ${report.counts.frontendApiCalls} Frontend API calls`
    );
  }
  if (report.errors.length) {
    lines.push('\n## Errors');
    for (const e of report.errors) lines.push(`- ${e}`);
  }
  if (report.drift.missingInOpenApiFromSpring.length) {
    lines.push('\n## Spring Endpoints Missing From OpenAPI');
    for (const d of report.drift.missingInOpenApiFromSpring) {
      lines.push(`- \`${d.method} ${d.path}\` (${d.file})`);
    }
  }
  if (report.drift.missingInSpringFromOpenApi.length) {
    lines.push('\n## OpenAPI Operations Missing From Spring');
    for (const d of report.drift.missingInSpringFromOpenApi) {
      lines.push(`- \`${d.method} ${d.path}\``);
    }
  }
  if (report.drift.missingInOpenApiFromFrontend.length) {
    lines.push('\n## Frontend API Calls Missing From OpenAPI');
    for (const d of report.drift.missingInOpenApiFromFrontend) {
      lines.push(`- \`${d.method} ${d.path}\` (${d.file})`);
    }
  }
  if (report.warnings.length) {
    lines.push('\n## Warnings');
    for (const w of report.warnings) lines.push(`- ${w}`);
  }
  return lines.join('\n') + '\n';
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  let repo = process.cwd();
  let spec = null;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--spec') spec = argv[++i];
    else if (argv[i] === '--json') json = true;
    else if (!argv[i].startsWith('--')) repo = argv[i];
  }
  const report = checkContracts(repo, { spec });
  process.stdout.write(json ? JSON.stringify(report, null, 2) + '\n' : formatMarkdown(report));
  process.exit(report.ok ? 0 : 1);
}
