#!/usr/bin/env node
/**
 * Antigravity PreToolUse hook for run_command.
 * Blocks destructive force-pushes to main/master and asks for confirmation
 * before bypassing tests or git hooks.
 */
import fs from 'node:fs';

function readStdin() {
  try {
    const raw = fs.readFileSync(0, 'utf8').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function evaluateCommand(cmd) {
  if (!cmd || typeof cmd !== 'string') return { decision: 'allow' };

  // Hard deny: force push directly to main or master (excluding --force-with-lease)
  const isGitPush = /\bgit\s+push\b/i.test(cmd);
  const hasRawForce = /(?:^|\s)(?:-f|--force)(?:\s|$)/.test(cmd) && !/--force-with-lease\b/.test(cmd);
  const targetsProtectedBranch = /\b(?:main|master)\b/.test(cmd);
  if (isGitPush && hasRawForce && targetsProtectedBranch) {
    return {
      decision: 'deny',
      reason: 'Blocked by swe-assist safety guard: force-pushing directly to main/master is disallowed. Use a feature branch or --force-with-lease on a non-protected branch.',
    };
  }

  // Ask confirmation: skipping tests or git hooks
  const bypassPatterns = [
    { re: /-DskipTests\b/, label: '-DskipTests' },
    { re: /-Dmaven\.test\.skip=true\b/, label: '-Dmaven.test.skip=true' },
    { re: /\s-x\s+test\b/, label: '-x test' },
    { re: /\bgit\s+commit\b.*--no-verify\b/, label: 'git commit --no-verify' },
    { re: /\bgit\s+push\b.*--no-verify\b/, label: 'git push --no-verify' },
  ];
  for (const { re, label } of bypassPatterns) {
    if (re.test(cmd)) {
      return {
        decision: 'ask',
        reason: `swe-assist safety guard: command uses '${label}', which bypasses Software Factory verification. Confirm you want to proceed.`,
      };
    }
  }

  return { decision: 'allow' };
}

function main() {
  const input = readStdin();
  const cmd = input?.toolCall?.args?.CommandLine || input?.toolCall?.args?.commandLine || '';
  const result = evaluateCommand(cmd);
  process.stdout.write(JSON.stringify(result) + '\n');
}

main();
