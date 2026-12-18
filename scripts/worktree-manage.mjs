#!/usr/bin/env node
/**
 * Deterministic Git Worktree manager for parallel Backend (Spring) and Frontend (React/Next.js)
 * factory execution tracks.
 *
 * Usage:
 *   node scripts/worktree-manage.mjs create  --repo <dir> --change <id> [--tracks be,fe] [--base <branch>]
 *   node scripts/worktree-manage.mjs merge   --repo <dir> --change <id> [--tracks be,fe]
 *   node scripts/worktree-manage.mjs cleanup --repo <dir> --change <id> [--tracks be,fe]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function git(repoDir, args, opts = {}) {
  return execFileSync('git', args, {
    cwd: repoDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  }).trim();
}

function branchExists(repoDir, branch) {
  try {
    git(repoDir, ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`]);
    return true;
  } catch {
    return false;
  }
}

function currentBranch(repoDir) {
  return git(repoDir, ['rev-parse', '--abbrev-ref', 'HEAD']);
}

function featureBranchName(changeId) {
  return `feat/${changeId}`;
}

function trackBranchName(changeId, track) {
  return `factory/${changeId}/${track}`;
}

function worktreePath(repoDir, changeId, track) {
  return path.join(repoDir, '.factory', '.worktrees', `${changeId}-${track}`);
}

export function createWorktrees(repoDir, changeId, tracks = ['be', 'fe'], baseBranch = null) {
  const absRepo = path.resolve(repoDir);
  const featBranch = featureBranchName(changeId);
  const startBranch = baseBranch || currentBranch(absRepo);

  if (currentBranch(absRepo) !== featBranch) {
    if (branchExists(absRepo, featBranch)) {
      git(absRepo, ['checkout', featBranch]);
    } else {
      git(absRepo, ['checkout', '-b', featBranch, startBranch]);
    }
  }

  fs.mkdirSync(path.join(absRepo, '.factory', '.worktrees'), { recursive: true });
  const created = {};

  for (const track of tracks) {
    const wtPath = worktreePath(absRepo, changeId, track);
    const tBranch = trackBranchName(changeId, track);
    if (fs.existsSync(wtPath)) {
      created[track] = { branch: tBranch, path: wtPath, reused: true };
      continue;
    }
    if (branchExists(absRepo, tBranch)) {
      git(absRepo, ['worktree', 'add', wtPath, tBranch]);
    } else {
      git(absRepo, ['worktree', 'add', '-b', tBranch, wtPath, featBranch]);
    }
    created[track] = { branch: tBranch, path: wtPath, reused: false };
  }

  return { featureBranch: featBranch, worktrees: created };
}

export function mergeWorktrees(repoDir, changeId, tracks = ['be', 'fe']) {
  const absRepo = path.resolve(repoDir);
  const featBranch = featureBranchName(changeId);

  // Verify each track worktree has no uncommitted changes
  for (const track of tracks) {
    const wtPath = worktreePath(absRepo, changeId, track);
    if (fs.existsSync(wtPath)) {
      const status = git(wtPath, ['status', '--porcelain']);
      if (status) {
        throw new Error(`Worktree for track '${track}' has uncommitted changes:\n${status}`);
      }
    }
  }

  git(absRepo, ['checkout', featBranch]);
  const merged = [];
  for (const track of tracks) {
    const tBranch = trackBranchName(changeId, track);
    if (!branchExists(absRepo, tBranch)) continue;
    const ahead = git(absRepo, ['rev-list', '--count', `${featBranch}..${tBranch}`]);
    if (Number(ahead) > 0) {
      git(absRepo, ['merge', '--no-ff', '-m', `chore(factory): merge ${track} track for ${changeId}`, tBranch]);
      merged.push({ track, branch: tBranch, commits: Number(ahead) });
    } else {
      merged.push({ track, branch: tBranch, commits: 0 });
    }
  }

  cleanupWorktrees(absRepo, changeId, tracks);
  return { featureBranch: featBranch, merged, head: git(absRepo, ['rev-parse', '--short', 'HEAD']) };
}

export function cleanupWorktrees(repoDir, changeId, tracks = ['be', 'fe']) {
  const absRepo = path.resolve(repoDir);
  const removed = [];
  for (const track of tracks) {
    const wtPath = worktreePath(absRepo, changeId, track);
    const tBranch = trackBranchName(changeId, track);
    if (fs.existsSync(wtPath)) {
      git(absRepo, ['worktree', 'remove', '--force', wtPath]);
      removed.push(wtPath);
    }
    if (branchExists(absRepo, tBranch)) {
      try {
        git(absRepo, ['branch', '-D', tBranch]);
      } catch {
        // Ignore if branch is checked out elsewhere
      }
    }
  }
  try {
    git(absRepo, ['worktree', 'prune']);
  } catch {
    // ignore
  }
  return { removed };
}

function parseArgs(argv) {
  const action = argv[0];
  const opts = { repo: process.cwd(), change: null, tracks: ['be', 'fe'], base: null };
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--repo') opts.repo = argv[++i];
    else if (argv[i] === '--change') opts.change = argv[++i];
    else if (argv[i] === '--tracks') opts.tracks = argv[++i].split(',').filter(Boolean);
    else if (argv[i] === '--base') opts.base = argv[++i];
  }
  return { action, opts };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { action, opts } = parseArgs(process.argv.slice(2));
  if (!action || !opts.change) {
    process.stderr.write('Usage: worktree-manage.mjs <create|merge|cleanup> --change <id> [--repo <dir>] [--tracks be,fe]\n');
    process.exit(2);
  }
  let res;
  if (action === 'create') res = createWorktrees(opts.repo, opts.change, opts.tracks, opts.base);
  else if (action === 'merge') res = mergeWorktrees(opts.repo, opts.change, opts.tracks);
  else if (action === 'cleanup') res = cleanupWorktrees(opts.repo, opts.change, opts.tracks);
  else {
    process.stderr.write(`Unknown action: ${action}\n`);
    process.exit(2);
  }
  process.stdout.write(JSON.stringify(res, null, 2) + '\n');
}
