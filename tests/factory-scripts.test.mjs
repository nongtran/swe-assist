import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { detectStack } from '../scripts/detect-stack.mjs';
import { initFactory } from '../scripts/factory-init.mjs';
import { checkContracts } from '../scripts/contract-check.mjs';
import { createWorktrees, mergeWorktrees } from '../scripts/worktree-manage.mjs';
import { verifyStack } from '../scripts/verify-stack.mjs';

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function runHook(scriptRelPath, stdinPayload) {
  const started = Date.now();
  const res = spawnSync(process.execPath, [path.join(PLUGIN_ROOT, scriptRelPath)], {
    input: JSON.stringify(stdinPayload),
    encoding: 'utf8',
    cwd: PLUGIN_ROOT,
  });
  return {
    status: res.status,
    durationMs: Date.now() - started,
    json: JSON.parse(res.stdout.trim()),
    stderr: res.stderr,
  };
}

function createMonorepoFixture(dir) {
  writeFile(
    path.join(dir, 'backend/pom.xml'),
    `<project>
      <parent><artifactId>spring-boot-starter-parent</artifactId><version>3.4.1</version></parent>
      <properties><java.version>21</java.version></properties>
      <dependencies>
        <dependency><artifactId>spring-boot-starter-web</artifactId></dependency>
        <dependency><artifactId>spring-boot-starter-data-jpa</artifactId></dependency>
        <dependency><artifactId>flyway-core</artifactId></dependency>
      </dependencies>
    </project>`
  );
  writeFile(path.join(dir, 'backend/mvnw'), '#!/bin/sh\necho ok\n');
  writeFile(
    path.join(dir, 'backend/src/main/java/com/example/OrderController.java'),
    `package com.example;
    @RestController
    @RequestMapping("/api/v1/orders")
    public class OrderController {
      @GetMapping("/{id}")
      public String getOrder() { return ""; }
      @PostMapping
      public String createOrder() { return ""; }
    }`
  );

  writeFile(
    path.join(dir, 'frontend/package.json'),
    JSON.stringify({
      name: 'web',
      dependencies: {
        next: '15.2.0',
        react: '19.0.0',
        zod: '3.24.0',
        'openapi-fetch': '0.13.0',
        '@tanstack/react-query': '5.60.0',
      },
      devDependencies: {
        typescript: '5.7.0',
        'openapi-typescript': '7.6.0',
        vitest: '3.0.0',
        '@playwright/test': '1.50.0',
      },
      scripts: {
        typecheck: 'echo typecheck-ok',
        lint: 'echo lint-ok',
        test: 'echo test-ok',
        build: 'echo build-ok',
        'test:e2e': 'echo e2e-ok',
      },
    })
  );
  writeFile(path.join(dir, 'frontend/pnpm-lock.yaml'), 'lockfileVersion: 9\n');
  writeFile(path.join(dir, 'frontend/src/app/page.tsx'), 'export default function Page() { return null; }\n');
  writeFile(
    path.join(dir, 'frontend/src/lib/orders.ts'),
    `export async function loadOrder(client: any, id: string) {
      return client.GET('/api/v1/orders/{id}', { params: { path: { id } } });
    }`
  );
}

test('detectStack detects Spring Maven + Next.js App Router monorepo', () => {
  const tmp = makeTempDir('swe-mono-');
  try {
    createMonorepoFixture(tmp);
    const profile = detectStack(tmp);
    assert.equal(profile.topology, 'monorepo');
    assert.equal(profile.backend.buildTool, './mvnw');
    assert.equal(profile.backend.javaVersion, '21');
    assert.equal(profile.backend.springBootVersion, '3.4.1');
    assert.ok(profile.backend.modules.includes('jpa'));
    assert.ok(profile.backend.modules.includes('flyway'));
    assert.equal(profile.frontend.framework, 'next-app-router');
    assert.equal(profile.frontend.packageManager, 'pnpm');
    assert.equal(profile.frontend.openapiClient, 'openapi-typescript');
    assert.equal(profile.frontend.e2eRunner, 'playwright');
    assert.equal(profile.contract.mode, 'spec-first');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('detectStack detects Springdoc Gradle-only and Vite React-only and unrelated repos', () => {
  const springDir = makeTempDir('swe-spring-');
  const reactDir = makeTempDir('swe-react-');
  const emptyDir = makeTempDir('swe-empty-');
  try {
    writeFile(
      path.join(springDir, 'build.gradle.kts'),
      `plugins { id("org.springframework.boot") version "3.3.5" }
       dependencies {
         implementation("org.springdoc:springdoc-openapi-starter-webmvc-ui:2.6.0")
         implementation("org.springframework.boot:spring-boot-starter-security")
       }`
    );
    const sp = detectStack(springDir);
    assert.equal(sp.topology, 'spring-only');
    assert.equal(sp.contract.mode, 'springdoc-code-first');
    assert.ok(sp.backend.modules.includes('security'));
    assert.ok(sp.backend.modules.includes('springdoc'));

    writeFile(
      path.join(reactDir, 'package.json'),
      JSON.stringify({ dependencies: { react: '19.0.0' }, devDependencies: { vite: '6.0.0', vitest: '3.0.0' } })
    );
    const rp = detectStack(reactDir);
    assert.equal(rp.topology, 'frontend-only');
    assert.equal(rp.frontend.framework, 'vite-react');

    const ep = detectStack(emptyDir);
    assert.equal(ep.topology, 'unknown');
  } finally {
    fs.rmSync(springDir, { recursive: true, force: true });
    fs.rmSync(reactDir, { recursive: true, force: true });
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});

test('initFactory scaffolds S and M changes idempotently and updates .gitignore', () => {
  const tmp = makeTempDir('swe-init-');
  try {
    createMonorepoFixture(tmp);
    const resS = initFactory(tmp, { change: 'tiny-fix', size: 'S' });
    assert.ok(fs.existsSync(path.join(tmp, '.factory/project.yaml')));
    assert.ok(fs.existsSync(path.join(tmp, '.factory/lessons.md')));
    assert.ok(fs.existsSync(path.join(tmp, '.factory/contracts/openapi.yaml')));
    assert.ok(fs.existsSync(path.join(tmp, '.factory/changes/tiny-fix/brief.md')));
    assert.ok(!fs.existsSync(path.join(tmp, '.factory/changes/tiny-fix/proposal.md')));
    assert.ok(fs.readFileSync(path.join(tmp, '.gitignore'), 'utf8').includes('.factory/.worktrees/'));
    assert.ok(resS.created.length > 0);

    const resM = initFactory(tmp, { change: 'order-flow', size: 'M' });
    assert.ok(fs.existsSync(path.join(tmp, '.factory/changes/order-flow/proposal.md')));
    assert.ok(fs.existsSync(path.join(tmp, '.factory/changes/order-flow/design.md')));
    assert.ok(fs.existsSync(path.join(tmp, '.factory/changes/order-flow/tasks.md')));
    assert.ok(fs.existsSync(path.join(tmp, '.factory/changes/order-flow/specs/core/delta.md')));
    assert.equal(resM.created.length, 0); // root files already existed -> idempotent
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('checkContracts passes when aligned and catches Spring/Frontend drift', () => {
  const tmp = makeTempDir('swe-contract-');
  try {
    createMonorepoFixture(tmp);
    initFactory(tmp);
    writeFile(
      path.join(tmp, '.factory/contracts/openapi.yaml'),
      `openapi: 3.1.0
info:
  title: Orders API
  version: 1.0.0
paths:
  /api/v1/orders:
    post:
      operationId: createOrder
  /api/v1/orders/{id}:
    get:
      operationId: getOrder
components:
  schemas:
    ProblemDetail:
      type: object
`
    );
    const aligned = checkContracts(tmp);
    assert.equal(aligned.ok, true);
    assert.equal(aligned.counts.openapiOperations, 2);
    assert.equal(aligned.counts.springEndpoints, 2);

    // Introduce frontend drift (unlisted endpoint)
    writeFile(
      path.join(tmp, 'frontend/src/lib/orders.ts'),
      `client.GET('/api/v1/orders/{id}'); client.DELETE('/api/v1/orders/{id}');`
    );
    const drifted = checkContracts(tmp);
    assert.equal(drifted.ok, false);
    assert.equal(drifted.drift.missingInOpenApiFromFrontend.length, 1);
    assert.equal(drifted.drift.missingInOpenApiFromFrontend[0].method, 'DELETE');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('worktree-manage creates parallel be/fe worktrees, merges cleanly, and prunes', () => {
  const tmp = makeTempDir('swe-wt-');
  try {
    const git = (...args) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8' }).trim();
    git('init', '-b', 'main');
    git('config', 'user.email', 'factory@test.local');
    git('config', 'user.name', 'Factory Test');
    writeFile(path.join(tmp, 'README.md'), 'init\n');
    writeFile(path.join(tmp, '.gitignore'), '.factory/.worktrees/\n');
    git('add', '.');
    git('commit', '-m', 'initial commit');

    const created = createWorktrees(tmp, 'order-1', ['be', 'fe'], 'main');
    assert.equal(created.featureBranch, 'feat/order-1');
    assert.ok(fs.existsSync(created.worktrees.be.path));
    assert.ok(fs.existsSync(created.worktrees.fe.path));

    // Commit disjoint changes in each worktree
    writeFile(path.join(created.worktrees.be.path, 'backend/Order.java'), 'class Order {}\n');
    execFileSync('git', ['add', '.'], { cwd: created.worktrees.be.path });
    execFileSync('git', ['commit', '-m', 'feat(be): add Order'], { cwd: created.worktrees.be.path });

    writeFile(path.join(created.worktrees.fe.path, 'frontend/Order.tsx'), 'export const Order = () => null;\n');
    execFileSync('git', ['add', '.'], { cwd: created.worktrees.fe.path });
    execFileSync('git', ['commit', '-m', 'feat(fe): add Order UI'], { cwd: created.worktrees.fe.path });

    const merged = mergeWorktrees(tmp, 'order-1', ['be', 'fe']);
    assert.equal(merged.featureBranch, 'feat/order-1');
    assert.ok(fs.existsSync(path.join(tmp, 'backend/Order.java')));
    assert.ok(fs.existsSync(path.join(tmp, 'frontend/Order.tsx')));
    assert.ok(!fs.existsSync(created.worktrees.be.path));
    assert.ok(!fs.existsSync(created.worktrees.fe.path));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('hooks obey camelCase protojson contract and latency targets', () => {
  const mono = makeTempDir('swe-hook-mono-');
  const empty = makeTempDir('swe-hook-empty-');
  try {
    createMonorepoFixture(mono);
    const rMono = runHook('hooks/session-detect.mjs', { cwd: mono });
    assert.equal(rMono.status, 0);
    assert.ok(rMono.durationMs < 2000, `Expected fast hook (<2s), took ${rMono.durationMs}ms`);
    assert.ok(Array.isArray(rMono.json.injectSteps));
    assert.match(rMono.json.injectSteps[0].systemMessage.systemMessage, /Topology: monorepo/);

    const rEmpty = runHook('hooks/session-detect.mjs', { cwd: empty });
    assert.equal(rEmpty.status, 0);
    assert.deepEqual(rEmpty.json, {});

    const rDeny = runHook('hooks/safety-guard.mjs', {
      toolCall: { name: 'run_command', args: { CommandLine: 'git push --force origin main' } },
    });
    assert.equal(rDeny.json.decision, 'deny');

    const rAskSkip = runHook('hooks/safety-guard.mjs', {
      toolCall: { name: 'run_command', args: { CommandLine: './mvnw package -DskipTests' } },
    });
    assert.equal(rAskSkip.json.decision, 'ask');

    const rAskNoVerify = runHook('hooks/safety-guard.mjs', {
      toolCall: { name: 'run_command', args: { CommandLine: 'git commit -m "wip" --no-verify' } },
    });
    assert.equal(rAskNoVerify.json.decision, 'ask');

    const rAllow = runHook('hooks/safety-guard.mjs', {
      toolCall: { name: 'run_command', args: { CommandLine: './mvnw test' } },
    });
    assert.equal(rAllow.json.decision, 'allow');

    const rAllowLease = runHook('hooks/safety-guard.mjs', {
      toolCall: { name: 'run_command', args: { CommandLine: 'git push --force-with-lease origin feat/test' } },
    });
    assert.equal(rAllowLease.json.decision, 'allow');
  } finally {
    fs.rmSync(mono, { recursive: true, force: true });
    fs.rmSync(empty, { recursive: true, force: true });
  }
});

test('verifyStack executes checks and appends verification receipt to worklog.md', () => {
  const tmp = makeTempDir('swe-verify-');
  try {
    createMonorepoFixture(tmp);
    // Remove pnpm-lock.yaml so fixture runs with npm (always available alongside node)
    fs.rmSync(path.join(tmp, 'frontend/pnpm-lock.yaml'), { force: true });
    initFactory(tmp, { change: 'demo-change', size: 'S' });
    // Frontend-only scope with echo scripts so it runs cleanly without Maven installed
    const res = verifyStack(tmp, { scope: 'frontend', change: 'demo-change', e2e: true });
    assert.equal(res.ok, true, JSON.stringify(res, null, 2));
    assert.equal(res.worklogUpdated, true);
    assert.ok(res.steps.some((s) => s.name === 'Frontend E2E (Playwright)'));
    const worklog = fs.readFileSync(path.join(tmp, '.factory/changes/demo-change/worklog.md'), 'utf8');
    assert.match(worklog, /Verification Receipt .* PASS/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
