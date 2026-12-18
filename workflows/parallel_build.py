"""
SWE Assist Software Factory — Parallel Build Workflow (run_workflow).

Args:
  change_id (str, required): Active change directory name under .factory/changes/
  topology (str, optional): monorepo | spring-only | frontend-only (auto-detected if omitted)
  contract_mode (str, optional): spec-first | springdoc-code-first (auto-detected if omitted)
  base_branch (str, optional): Base git branch for creating feat/<change_id>
"""
import json
import os
import subprocess

repo_root = args.get("repo_root") or (WORKSPACES[0] if WORKSPACES else os.getcwd())
change_id = args["change_id"]

plugin_root = (
    os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    if "__file__" in globals()
    else os.path.expanduser("~/.gemini/config/plugins/swe-assist")
)
scripts_dir = os.path.join(plugin_root, "scripts")


def run_node(script_name, extra_args):
    cmd = ["node", os.path.join(scripts_dir, script_name), *extra_args]
    proc = subprocess.run(cmd, cwd=repo_root, capture_output=True, text=True)
    return proc.returncode, proc.stdout.strip(), proc.stderr.strip()


# Auto-detect topology & contract mode if not explicitly provided
code, out, err = run_node("detect-stack.mjs", [repo_root, "--json"])
profile = json.loads(out) if code == 0 and out else {}
topology = args.get("topology") or profile.get("topology", "monorepo")
contract_mode = args.get("contract_mode") or profile.get("contract", {}).get("mode", "spec-first")

log(f"Building change '{change_id}' | topology={topology} | contract_mode={contract_mode}")

CONTRACT_SCHEMA = {
    "type": "object",
    "properties": {
        "status": {"type": "string", "enum": ["OK", "BLOCKED"]},
        "files_changed": {"type": "array", "items": {"type": "string"}},
        "summary": {"type": "string"},
    },
    "required": ["status", "files_changed", "summary"],
}

TRACK_SCHEMA = {
    "type": "object",
    "properties": {
        "track": {"type": "string"},
        "status": {"type": "string", "enum": ["OK", "BLOCKED"]},
        "commit_sha": {"type": "string"},
        "files_changed": {"type": "array", "items": {"type": "string"}},
        "tests_run": {"type": "string"},
        "summary": {"type": "string"},
    },
    "required": ["track", "status", "files_changed", "tests_run", "summary"],
}

results = {"change_id": change_id, "topology": topology, "contract_mode": contract_mode, "tracks": []}

if topology == "monorepo" and contract_mode == "spec-first":
    phase("Wave 0: OpenAPI Contract Lock")
    contract_res = await agent(
        f"""Lock the OpenAPI 3.1 contract for change '{change_id}' in '{repo_root}'.
1. Read .factory/project.yaml, .factory/lessons.md, and .factory/changes/{change_id}/contract-delta.yaml.
2. Merge contract-delta.yaml into the canonical OpenAPI spec and regenerate frontend TypeScript types/client.
3. Commit the locked contract changes on feat/{change_id} (creating feat/{change_id} first if currently on main/master).
Return status, files_changed, and summary.""",
        schema=CONTRACT_SCHEMA,
        type_name="contract-steward",
        role="Contract Steward (Wave 0)",
        workspace="inherit",
        model="inherit",
    )
    log(f"Wave 0 complete: {contract_res['summary']}")
    results["contract"] = contract_res

    phase("Wave 1: Parallel Git Worktree Build (Spring + React/Next.js)")
    wt_args = ["create", "--repo", repo_root, "--change", change_id, "--tracks", "be,fe"]
    if args.get("base_branch"):
        wt_args.extend(["--base", args["base_branch"]])
    wt_code, wt_out, wt_err = run_node("worktree-manage.mjs", wt_args)
    if wt_code != 0:
        raise RuntimeError(f"worktree-manage.mjs create failed: {wt_err or wt_out}")
    wt_info = json.loads(wt_out)
    log(f"Created worktrees on base {wt_info['featureBranch']}: {list(wt_info['worktrees'].keys())}")

    track_specs = [
        {
            "track": "be",
            "type_name": "spring-engineer",
            "role": "Spring Boot Engineer (Worktree BE)",
            "wt_path": wt_info["worktrees"]["be"]["path"],
            "tag": "[BE-SPRING]",
        },
        {
            "track": "fe",
            "type_name": "frontend-engineer",
            "role": "React/Next.js Engineer (Worktree FE)",
            "wt_path": wt_info["worktrees"]["fe"]["path"],
            "tag": "[FE-NEXT]",
        },
    ]

    track_results = await parallel(
        track_specs,
        lambda t: agent(
            f"""Implement all {t['tag']} tasks for change '{change_id}'.
IMPORTANT WORKTREE ISOLATION:
- Perform ALL file reads, edits, tests, and git commits strictly inside: {t['wt_path']}
- Do NOT edit files in the parent checkout ({repo_root}).
- Follow .factory/lessons.md, .factory/changes/{change_id}/tasks.md (or brief.md), and the locked OpenAPI contract.
- Use Pragmatic Slice TDD, run your track's test suite to exit 0, and commit all changes to your worktree branch before calling finish.""",
            schema=TRACK_SCHEMA,
            type_name=t["type_name"],
            role=t["role"],
            workspace="inherit",
            model="inherit",
        ),
    )
    results["tracks"] = track_results
    for tr in track_results:
        log(f"Track {tr['track']} [{tr['status']}]: {tr['summary']}")

    phase("Wave 2: Merge Worktrees & Contract Verification")
    m_code, m_out, m_err = run_node("worktree-manage.mjs", ["merge", "--repo", repo_root, "--change", change_id, "--tracks", "be,fe"])
    if m_code != 0:
        raise RuntimeError(f"worktree-manage.mjs merge failed: {m_err or m_out}")
    results["merge"] = json.loads(m_out)
    log(f"Merged parallel tracks into {results['merge']['featureBranch']} @ {results['merge']['head']}")

elif topology == "monorepo" and contract_mode == "springdoc-code-first":
    phase("Wave 1A: Spring Boot Backend (Code-First)")
    be_res = await agent(
        f"Implement all [BE-SPRING] tasks for change '{change_id}' in '{repo_root}' matching contract-delta.yaml using Pragmatic Slice TDD. Run backend tests to exit 0.",
        schema=TRACK_SCHEMA,
        type_name="spring-engineer",
        role="Spring Boot Engineer (Code-First)",
        workspace="inherit",
        model="inherit",
    )
    results["tracks"].append(be_res)
    log(f"Backend complete: {be_res['summary']}")

    phase("Wave 1B: Export OpenAPI & Regenerate TypeScript Client")
    contract_res = await agent(
        f"Export Springdoc OpenAPI for change '{change_id}' in '{repo_root}', verify alignment with contract-delta.yaml, and regenerate frontend TypeScript types/client.",
        schema=CONTRACT_SCHEMA,
        type_name="contract-steward",
        role="Contract Steward (Springdoc Sync)",
        workspace="inherit",
        model="inherit",
    )
    results["contract"] = contract_res
    log(f"Contract synced: {contract_res['summary']}")

    phase("Wave 1C: React / Next.js Frontend")
    fe_res = await agent(
        f"Implement all [FE-NEXT] tasks for change '{change_id}' in '{repo_root}' consuming the regenerated OpenAPI TypeScript types. Run typecheck and tests to exit 0.",
        schema=TRACK_SCHEMA,
        type_name="frontend-engineer",
        role="React/Next.js Engineer",
        workspace="inherit",
        model="inherit",
    )
    results["tracks"].append(fe_res)
    log(f"Frontend complete: {fe_res['summary']}")

else:
    phase("Wave 0: Contract Alignment")
    contract_res = await agent(
        f"Sync OpenAPI contract for single-stack change '{change_id}' in '{repo_root}' per .factory/project.yaml.",
        schema=CONTRACT_SCHEMA,
        type_name="contract-steward",
        role="Contract Steward",
        workspace="inherit",
        model="inherit",
    )
    results["contract"] = contract_res

    phase("Wave 1: Single-Stack Implementation")
    is_be = topology == "spring-only"
    eng_res = await agent(
        f"Implement all {'[BE-SPRING]' if is_be else '[FE-NEXT]'} tasks for change '{change_id}' in '{repo_root}' using Pragmatic Slice TDD. Run tests to exit 0.",
        schema=TRACK_SCHEMA,
        type_name="spring-engineer" if is_be else "frontend-engineer",
        role="Spring Boot Engineer" if is_be else "React/Next.js Engineer",
        workspace="inherit",
        model="inherit",
    )
    results["tracks"].append(eng_res)

phase("Final Contract Check")
c_code, c_out, c_err = run_node("contract-check.mjs", [repo_root, "--json"])
results["contract_check"] = json.loads(c_out) if c_out else {"ok": c_code == 0, "error": c_err}
log(f"Contract check ok={results['contract_check'].get('ok')}")

print(json.dumps(results, indent=2))
