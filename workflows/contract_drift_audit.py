"""
SWE Assist Software Factory — Semantic OpenAPI Contract Drift Audit (run_workflow).

Uses tiered model routing:
  - Phase 1 (Flash fan-out): Fast parallel extraction of Spring REST/DTO signatures
    and React/Next.js API client usages.
  - Phase 2 (Pro synthesis): Deep semantic cross-check against canonical OpenAPI 3.1
    catching nullable mismatches, enum drift, BigDecimal/date formatting, and ProblemDetail gaps.

Args:
  repo_root (str, optional): Target repository root (defaults to WORKSPACES[0])
  spec_path (str, optional): Override OpenAPI spec path
"""
import json
import os
import subprocess

repo_root = args.get("repo_root") or (WORKSPACES[0] if WORKSPACES else os.getcwd())
plugin_root = (
    os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    if "__file__" in globals()
    else os.path.expanduser("~/.gemini/config/plugins/swe-assist")
)
scripts_dir = os.path.join(plugin_root, "scripts")

phase("Phase 0: Zero-Token Static Contract Check")
check_args = [repo_root, "--json"]
if args.get("spec_path"):
    check_args.extend(["--spec", args["spec_path"]])
proc = subprocess.run(
    ["node", os.path.join(scripts_dir, "contract-check.mjs"), *check_args],
    cwd=repo_root,
    capture_output=True,
    text=True,
)
static_report = json.loads(proc.stdout) if proc.stdout.strip() else {"ok": False, "error": proc.stderr}
log(f"Static check ok={static_report.get('ok')} | counts={static_report.get('counts')}")

SCAN_SCHEMA = {
    "type": "object",
    "properties": {
        "side": {"type": "string"},
        "endpoints": {"type": "array", "items": {"type": "string"}},
        "notes": {"type": "string"},
    },
    "required": ["side", "endpoints", "notes"],
}

phase("Phase 1: Parallel Stack Surface Scan (Flash)")
scan_targets = [
    {
        "side": "spring-backend",
        "role": "Scan Spring Controllers & DTOs",
        "prompt": f"Scan Java Spring @RestController classes and request/response record DTOs in '{repo_root}'. List each endpoint (METHOD path), request/response DTO fields, nullability/validation annotations, and error status codes concisely.",
    },
    {
        "side": "frontend-ts",
        "role": "Scan React/Next.js API Callers & Types",
        "prompt": f"Scan React/Next.js TypeScript API client calls, generated OpenAPI schemas, and Zod form validators in '{repo_root}'. List each called endpoint (METHOD path), expected fields/types, and any hand-copied DTO interfaces.",
    },
]

scans = await parallel(
    scan_targets,
    lambda s: agent(
        s["prompt"],
        schema=SCAN_SCHEMA,
        type_name="research",
        role=s["role"],
        workspace="inherit",
        model="flash",
    ),
)

AUDIT_SCHEMA = {
    "type": "object",
    "properties": {
        "status": {"type": "string", "enum": ["ALIGNED", "DRIFT_DETECTED"]},
        "mismatches": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "severity": {"type": "string", "enum": ["BREAKING", "WARNING"]},
                    "endpoint": {"type": "string"},
                    "detail": {"type": "string"},
                    "recommended_fix": {"type": "string"},
                },
                "required": ["severity", "endpoint", "detail", "recommended_fix"],
            },
        },
        "summary": {"type": "string"},
    },
    "required": ["status", "mismatches", "summary"],
}

phase("Phase 2: Deep Semantic Contract Synthesis (Pro)")
audit = await agent(
    f"""Compare the canonical OpenAPI spec in '{repo_root}' against both stack scans and the static contract-check output.

Static check:
{json.dumps(static_report, indent=2)}

Stack scans:
{json.dumps(scans, indent=2)}

Identify all semantic mismatches: missing/extra fields, nullable vs required mismatches, enum drift, BigDecimal vs JS number issues, ISO date/timezone mismatches, raw Spring PageImpl serialization, missing ProblemDetail error responses, or hand-copied TypeScript DTOs.""",
    schema=AUDIT_SCHEMA,
    type_name="contract-steward",
    role="Contract Steward (Semantic Synthesis)",
    workspace="inherit",
    model="pro",
)

log(f"Audit status={audit['status']} | mismatches={len(audit['mismatches'])}")
print(json.dumps({"static": static_report, "semantic": audit}, indent=2))
