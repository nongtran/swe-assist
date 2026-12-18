#!/usr/bin/env node
/**
 * Antigravity SessionStart hook for swe-assist Software Factory.
 * Fast (<50ms), zero-dependency detector that injects detected Spring Boot /
 * React / Next.js topology and active .factory/ changes as a systemMessage.
 * Emits {} silently for unrelated workspaces.
 */
import fs from 'node:fs';
import path from 'node:path';

function readStdin() {
  try {
    const raw = fs.readFileSync(0, 'utf8').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function safeReadText(filePath, maxBytes = 65536) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(maxBytes);
    const bytesRead = fs.readSync(fd, buf, 0, maxBytes, 0);
    fs.closeSync(fd);
    return buf.subarray(0, bytesRead).toString('utf8');
  } catch {
    return '';
  }
}

function detectSpringDir(dir) {
  const pom = path.join(dir, 'pom.xml');
  if (fs.existsSync(pom)) {
    const text = safeReadText(pom);
    if (/spring-boot/i.test(text)) {
      return { root: dir, buildTool: fs.existsSync(path.join(dir, 'mvnw')) ? './mvnw' : 'mvn' };
    }
  }
  for (const gf of ['build.gradle', 'build.gradle.kts']) {
    const gp = path.join(dir, gf);
    if (fs.existsSync(gp)) {
      const text = safeReadText(gp);
      if (/spring-boot|org\.springframework\.boot/i.test(text)) {
        return { root: dir, buildTool: fs.existsSync(path.join(dir, 'gradlew')) ? './gradlew' : 'gradle' };
      }
    }
  }
  return null;
}

function detectFrontendDir(dir) {
  const pkgPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgPath)) return null;
  try {
    const pkg = JSON.parse(safeReadText(pkgPath));
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    const isNext = Boolean(deps.next);
    const isReact = Boolean(deps.react);
    if (!isNext && !isReact) return null;
    let framework = isNext ? 'Next.js' : 'React';
    if (isNext) {
      const hasApp = fs.existsSync(path.join(dir, 'app')) || fs.existsSync(path.join(dir, 'src', 'app'));
      framework = hasApp ? 'Next.js App Router' : 'Next.js Pages Router';
    } else if (deps.vite) {
      framework = 'React (Vite)';
    }
    let pm = 'npm';
    if (fs.existsSync(path.join(dir, 'pnpm-lock.yaml'))) pm = 'pnpm';
    else if (fs.existsSync(path.join(dir, 'yarn.lock'))) pm = 'yarn';
    else if (fs.existsSync(path.join(dir, 'bun.lockb')) || fs.existsSync(path.join(dir, 'bun.lock'))) pm = 'bun';
    return { root: dir, framework, pm };
  } catch {
    return null;
  }
}

function scanWorkspace(rootDir) {
  if (!rootDir || !fs.existsSync(rootDir)) return null;
  const candidates = [rootDir];
  for (const name of ['backend', 'server', 'api', 'frontend', 'web', 'client']) {
    const p = path.join(rootDir, name);
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) candidates.push(p);
  }
  for (const container of ['apps', 'services', 'packages']) {
    const cp = path.join(rootDir, container);
    if (fs.existsSync(cp) && fs.statSync(cp).isDirectory()) {
      for (const entry of fs.readdirSync(cp, { withFileTypes: true }).slice(0, 12)) {
        if (entry.isDirectory()) candidates.push(path.join(cp, entry.name));
      }
    }
  }

  let backend = null;
  let frontend = null;
  for (const dir of candidates) {
    if (!backend) backend = detectSpringDir(dir);
    if (!frontend) frontend = detectFrontendDir(dir);
    if (backend && frontend) break;
  }

  const factoryDir = path.join(rootDir, '.factory');
  const hasFactory = fs.existsSync(factoryDir);
  if (!backend && !frontend && !hasFactory) return null;

  let activeChanges = [];
  const changesDir = path.join(factoryDir, 'changes');
  if (fs.existsSync(changesDir)) {
    activeChanges = fs
      .readdirSync(changesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name !== 'archive' && !d.name.startsWith('.'))
      .map((d) => d.name);
  }

  const rel = (p) => {
    const r = path.relative(rootDir, p);
    return r ? `./${r}` : '.';
  };

  const parts = [];
  const topology = backend && frontend ? 'monorepo' : backend ? 'spring-only' : frontend ? 'frontend-only' : 'factory-configured';
  parts.push(`Topology: ${topology}`);
  if (backend) parts.push(`Backend: Spring Boot (${backend.buildTool} at ${rel(backend.root)})`);
  if (frontend) parts.push(`Frontend: ${frontend.framework} (${frontend.pm} at ${rel(frontend.root)})`);
  if (hasFactory) {
    const lessons = fs.existsSync(path.join(factoryDir, 'lessons.md')) ? 'lessons.md present' : '';
    parts.push(`Factory: initialized${lessons ? ` (${lessons})` : ''}`);
  } else {
    parts.push('Factory: not initialized (run factory-init.mjs or factory-router to start)');
  }
  if (activeChanges.length > 0) {
    parts.push(`Active changes: ${activeChanges.join(', ')}`);
  }

  return `[swe-assist factory] ${parts.join(' | ')}`;
}

function main() {
  const input = readStdin();
  const rootDir = input.cwd || (Array.isArray(input.workspacePaths) ? input.workspacePaths[0] : '');
  const summary = scanWorkspace(rootDir);
  if (!summary) {
    process.stdout.write('{}\n');
    return;
  }
  const output = {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: summary,
        },
      },
    ],
  };
  process.stdout.write(JSON.stringify(output) + '\n');
}

main();
