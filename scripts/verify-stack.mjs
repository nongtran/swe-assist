#!/usr/bin/env node
/**
 * Fresh verification gate runner for Java Spring Boot + React/Next.js/TypeScript repos.
 * Executes contract checks, backend tests, frontend typecheck/lint/test/build,
 * and optional tiered Playwright E2E checks, then writes a verification receipt
 * into .factory/changes/<change-id>/worklog.md.
 *
 * Usage:
 *   node scripts/verify-stack.mjs [repo-path] [--scope all|contract|backend|frontend]
 *                                 [--change <id>] [--e2e] [--dry-run] [--json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { detectStack } from './detect-stack.mjs';
import { checkContracts } from './contract-check.mjs';

function runShellStep(name, command, cwd, dryRun = false) {
  const started = Date.now();
  if (dryRun) {
    return { name, command, cwd, status: 'DRY_RUN', exitCode: 0, durationMs: 0, tail: '' };
  }
  const res = spawnSync(command, {
    cwd,
    shell: true,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  const combined = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
  const tailLines = combined.split(/\r?\n/).slice(-25).join('\n');
  const exitCode = typeof res.status === 'number' ? res.status : 1;
  return {
    name,
    command,
    cwd,
    status: exitCode === 0 ? 'PASS' : 'FAIL',
    exitCode,
    durationMs: Date.now() - started,
    tail: tailLines,
  };
}

function appendWorklogReceipt(repoRoot, changeId, summary) {
  const worklogPath = path.join(repoRoot, '.factory', 'changes', changeId, 'worklog.md');
  if (!fs.existsSync(worklogPath)) return false;
  const ts = new Date().toISOString();
  const lines = [
    `\n### Verification Receipt (${ts}) — ${summary.ok ? 'PASS' : 'FAIL'}`,
    `- **Scope**: \`${summary.scope}\``,
    '| Gate | Status | Exit | Duration | Command |',
    '| :--- | :--- | ---: | ---: | :--- |',
  ];
  for (const s of summary.steps) {
    lines.push(`| ${s.name} | ${s.status} | ${s.exitCode} | ${s.durationMs}ms | \`${s.command}\` |`);
  }
  fs.appendFileSync(worklogPath, lines.join('\n') + '\n', 'utf8');
  return true;
}

export function verifyStack(repoRoot = process.cwd(), options = {}) {
  const absRoot = path.resolve(repoRoot);
  const scope = options.scope || 'all';
  const dryRun = Boolean(options.dryRun);
  const includeE2e = Boolean(options.e2e);
  const profile = detectStack(absRoot);
  const steps = [];

  if (scope === 'all' || scope === 'contract') {
    const started = Date.now();
    const specExists = fs.existsSync(path.join(absRoot, profile.contract.specPath));
    if (specExists) {
      const report = dryRun ? { ok: true, errors: [], drift: {} } : checkContracts(absRoot);
      steps.push({
        name: 'OpenAPI Contract Check',
        command: `contract-check.mjs ${profile.contract.specPath}`,
        cwd: absRoot,
        status: dryRun ? 'DRY_RUN' : report.ok ? 'PASS' : 'FAIL',
        exitCode: dryRun || report.ok ? 0 : 1,
        durationMs: Date.now() - started,
        tail: report.ok ? 'Contract aligned' : JSON.stringify({ errors: report.errors, drift: report.drift }),
      });
    }
  }

  if ((scope === 'all' || scope === 'backend') && profile.backend) {
    const beCwd = path.join(absRoot, profile.backend.root);
    steps.push(runShellStep('Spring Boot Test', profile.backend.commands.test, beCwd, dryRun));
  }

  if ((scope === 'all' || scope === 'frontend') && profile.frontend) {
    const feCwd = path.join(absRoot, profile.frontend.root);
    const cmds = profile.frontend.commands;
    if (cmds.typecheck) steps.push(runShellStep('Frontend Typecheck', cmds.typecheck, feCwd, dryRun));
    if (cmds.lint) steps.push(runShellStep('Frontend Lint', cmds.lint, feCwd, dryRun));
    if (cmds.test) steps.push(runShellStep('Frontend Unit Tests', cmds.test, feCwd, dryRun));
    if (cmds.build) steps.push(runShellStep('Frontend Build', cmds.build, feCwd, dryRun));
    if (includeE2e && cmds.e2e) {
      steps.push(runShellStep('Frontend E2E (Playwright)', cmds.e2e, feCwd, dryRun));
    }
  }

  const ok = steps.every((s) => s.exitCode === 0);
  const summary = {
    ok,
    topology: profile.topology,
    scope,
    steps,
    worklogUpdated: false,
  };

  if (options.change && !dryRun) {
    summary.worklogUpdated = appendWorklogReceipt(absRoot, options.change, summary);
  }
  return summary;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  let repo = process.cwd();
  const opts = { scope: 'all', change: null, e2e: false, dryRun: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--scope') opts.scope = argv[++i];
    else if (argv[i] === '--change') opts.change = argv[++i];
    else if (argv[i] === '--e2e') opts.e2e = true;
    else if (argv[i] === '--dry-run') opts.dryRun = true;
    else if (argv[i] === '--json') opts.json = true;
    else if (!argv[i].startsWith('--')) repo = argv[i];
  }
  const summary = verifyStack(repo, opts);
  if (opts.json) {
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
  } else {
    process.stdout.write(`Verification ${summary.ok ? 'PASS' : 'FAIL'} (${summary.topology}, scope=${summary.scope})\n`);
    for (const s of summary.steps) {
      process.stdout.write(`- [${s.status}] ${s.name} (${s.durationMs}ms): ${s.command}\n`);
      if (s.exitCode !== 0 && s.tail) {
        process.stdout.write(`  Tail:\n${s.tail.split('\n').map((l) => '    ' + l).join('\n')}\n`);
      }
    }
  }
  process.exit(summary.ok ? 0 : 1);
}
