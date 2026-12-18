"""
SWE Assist Software Factory — Multi-Angle Parallel Review Panel (run_workflow).

Uses tiered model routing:
  - spec-contract   -> pro     (deep spec & OpenAPI contract compliance)
  - spring-backend  -> inherit (Java 21 / Spring Boot 3.x audit)
  - react-nextjs-ts -> inherit (React / Next.js / TypeScript audit)
  - unslop-tests    -> flash   (fast diff hygiene, lessons.md, & test quality scan)

Args:
  change_id (str, required): Active change directory name under .factory/changes/
  topology (str, optional): monorepo | spring-only | frontend-only (auto-detected if omitted)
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

proc = subprocess.run(
    ["node", os.path.join(scripts_dir, "detect-stack.mjs"), repo_root, "--json"],
    cwd=repo_root,
    capture_output=True,
    text=True,
)
profile = json.loads(proc.stdout) if proc.returncode == 0 and proc.stdout.strip() else {}
topology = args.get("topology") or profile.get("topology", "monorepo")

REVIEW_SCHEMA = {
    "type": "object",
    "properties": {
        "angle": {"type": "string"},
        "status": {"type": "string", "enum": ["PASS", "CHANGES_REQUESTED"]},
        "blockers": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "file": {"type": "string"},
                    "issue": {"type": "string"},
                    "fix": {"type": "string"},
                },
                "required": ["file", "issue", "fix"],
            },
        },
        "warnings": {"type": "array", "items": {"type": "string"}},
        "summary": {"type": "string"},
    },
    "required": ["angle", "status", "blockers", "warnings", "summary"],
}

angles = [
    {
        "angle": "spec-contract",
        "role": "Reviewer: Spec & OpenAPI Contract",
        "model": "pro",
        "focus": "Verify 1:1 compliance with .factory/changes/<id>/delta.md (or brief.md) and OpenAPI contract. Check Spring DTOs, status codes, ProblemDetail errors, and frontend generated TS types for any drift.",
    },
    {
        "angle": "unslop-tests",
        "role": "Reviewer: Unslop, Lessons & Tests",
        "model": "flash",
        "focus": "Audit git diff hygiene (no untouched-file churn, no dead code, no speculative abstractions, no redundant narration comments), check .factory/lessons.md compliance, and verify test assertions cover real behavior.",
    },
]

if topology in ("monorepo", "spring-only"):
    angles.append({
        "angle": "spring-backend",
        "role": "Reviewer: Java / Spring Boot",
        "model": "inherit",
        "focus": "Audit Java 21 / Spring Boot 3.x changes: constructor injection, Java record DTOs (no JPA entity leakage), jakarta.validation @Valid, RFC 9457 ProblemDetail, and optional JPA/Security/Flyway safety if present.",
    })

if topology in ("monorepo", "frontend-only"):
    angles.append({
        "angle": "react-nextjs-ts",
        "role": "Reviewer: React / Next.js / TypeScript",
        "model": "inherit",
        "focus": "Audit React / Next.js / TS changes: strict TS (zero any), OpenAPI generated types (no hand-copied DTOs), RSC vs 'use client' discipline, no fetch waterfalls, cache invalidation, Zod validation, and ProblemDetail UI error handling.",
    })

phase(f"Parallel Review Panel ({len(angles)} angles)")
reviews = await parallel(
    angles,
    lambda a: agent(
        f"""Perform a strictly read-only code review for change '{change_id}' in '{repo_root}'.
Angle: {a['angle']}
Focus: {a['focus']}
Inspect `git diff` against the base branch, `.factory/changes/{change_id}/`, and `.factory/lessons.md`.
Classify real contract/spec/security/correctness bugs as `blockers` (which sets status=CHANGES_REQUESTED); non-blocking suggestions go in `warnings`.""",
        schema=REVIEW_SCHEMA,
        type_name="factory-reviewer",
        role=a["role"],
        workspace="inherit",
        model=a["model"],
    ),
)

all_blockers = [b for r in reviews for b in r["blockers"]]
overall_status = "CHANGES_REQUESTED" if all_blockers else "PASS"

for r in reviews:
    log(f"[{r['status']}] {r['angle']}: {len(r['blockers'])} blocker(s), {len(r['warnings'])} warning(s)")

report = {
    "change_id": change_id,
    "topology": topology,
    "overall_status": overall_status,
    "blocker_count": len(all_blockers),
    "reviews": reviews,
}
print(json.dumps(report, indent=2))
