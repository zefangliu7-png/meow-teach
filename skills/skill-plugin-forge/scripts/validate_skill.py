#!/usr/bin/env python3
"""Read-only validator for Agent Skill and Plugin directories.

Uses only the Python standard library. Performs structural, progressive-disclosure,
relative-link, JSONC manifest, plugin-layout, and static hygiene checks without
executing target code or making network requests.
"""

from __future__ import annotations

import argparse
import ast
import json
import re
import sys
from pathlib import Path
from typing import Any

KEBAB_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
SCHEME_RE = re.compile(r"^([A-Za-z][A-Za-z0-9+.-]*):")
SAFE_EXTERNAL_SCHEMES = {"http", "https", "mailto", "customization"}
DANGEROUS_SCHEMES = {"javascript", "vbscript", "data", "file"}
ALLOWED_PLUGIN_FIELDS = {
    "name",
    "description",
    "logo",
    "suggestedPrompts",
    "displayName",
    "version",
    "author",
    "homepage",
    "repository",
    "disabled",
}
ALLOWED_LOGO_EXTS = {".png", ".svg", ".jpg", ".jpeg", ".webp"}
MAX_RECOMMENDED_LINES = 220
HARD_MAX_LINES = 420

ABS_USER_PATH_RE = re.compile(
    r"(?:/Users/[A-Za-z0-9._-]+/|/home/[A-Za-z0-9._-]+/|C:\\Users\\[A-Za-z0-9._-]+\\)"
)
BROAD_TRIGGER_RE = re.compile(
    r"(?:\b(?:use for (?:all|any) tasks?|always activate|for every prompt)\b"
    r"|所有任务都适用|任何任务都适用|总是激活)",
    re.IGNORECASE,
)
TEXT_SCAN_EXTS = {".md", ".py", ".json", ".jsonc", ".sh", ".zsh", ".js", ".mjs", ".ts", ".swift", ".yml", ".yaml", ".toml"}
STRAY_CACHE_NAMES = {"__pycache__", ".DS_Store"}
STRAY_CACHE_SUFFIXES = {".pyc", ".pyo"}


def read_utf8(path: Path) -> tuple[str | None, str | None]:
    try:
        return path.read_text(encoding="utf-8"), None
    except (OSError, UnicodeDecodeError) as exc:
        return None, f"{path.name}: unable to read UTF-8 file ({exc})"


def strip_inline_code(line: str) -> str:
    """Remove backtick inline-code spans in linear O(n) time without backtracking regexes."""
    out: list[str] = []
    i = 0
    n = len(line)
    while i < n:
        if line[i] != "`":
            out.append(line[i])
            i += 1
            continue
        run = 1
        while i + run < n and line[i + run] == "`":
            run += 1
        delim = "`" * run
        end = line.find(delim, i + run)
        if end == -1:
            out.append(delim)
            i += run
        else:
            i = end + run
    return "".join(out)


def strip_code_spans_and_fences(text: str) -> str:
    """Mask fenced code blocks (backticks or tildes) and inline code spans."""
    out_lines: list[str] = []
    fence_char = ""
    fence_len = 0
    for line in text.splitlines():
        stripped = line.lstrip()
        m = re.match(r"^(`{3,}|~{3,})", stripped)
        if m:
            tok = m.group(1)
            if not fence_char:
                fence_char, fence_len = tok[0], len(tok)
                out_lines.append("")
                continue
            if tok[0] == fence_char and len(tok) >= fence_len and not stripped[len(tok) :].strip():
                fence_char, fence_len = "", 0
                out_lines.append("")
                continue
        if fence_char:
            out_lines.append("")
        else:
            out_lines.append(strip_inline_code(line))
    return "\n".join(out_lines)


def extract_markdown_links(text: str) -> list[str]:
    """Extract link and image targets outside code blocks and inline code."""
    cleaned = strip_code_spans_and_fences(text)
    targets: list[str] = []
    i = 0
    n = len(cleaned)
    while i < n:
        if cleaned[i] == "[":
            close_bracket = cleaned.find("]", i + 1)
            if close_bracket != -1 and close_bracket + 1 < n and cleaned[close_bracket + 1] == "(":
                j = close_bracket + 2
                while j < n and cleaned[j].isspace():
                    j += 1
                if j < n and cleaned[j] == "<":
                    end_angle = cleaned.find(">", j + 1)
                    if end_angle != -1:
                        targets.append(cleaned[j + 1 : end_angle].strip())
                        close_paren = cleaned.find(")", end_angle + 1)
                        i = (close_paren + 1) if close_paren != -1 else end_angle + 1
                        continue
                depth = 1
                start = j
                in_quote = ""
                while j < n and depth > 0:
                    ch = cleaned[j]
                    if in_quote:
                        if ch == in_quote and cleaned[j - 1] != "\\":
                            in_quote = ""
                    else:
                        if ch in {'"', "'"}:
                            in_quote = ch
                        elif ch == "(":
                            depth += 1
                        elif ch == ")":
                            depth -= 1
                            if depth == 0:
                                break
                    j += 1
                if depth == 0:
                    raw = cleaned[start:j].strip()
                    # Strip optional link title after whitespace (quoted or parenthesized)
                    raw = re.split(r'\s+(?:["\']|\()', raw, maxsplit=1)[0].strip()
                    if raw:
                        targets.append(raw)
                    i = j + 1
                    continue
        i += 1
    return targets


def parse_frontmatter(text: str) -> tuple[dict[str, str], str, list[str]]:
    """Extract YAML frontmatter supporting folded/literal scalars and nested blocks."""
    errors: list[str] = []
    if text.startswith("\ufeff"):
        text = text[1:]
    if not text.startswith("---\n") and not text.startswith("---\r\n"):
        return {}, text, ["SKILL.md must begin with a YAML frontmatter block ('---')."]

    lines = text.splitlines()
    end_idx = None
    for idx in range(1, len(lines)):
        if lines[idx].strip() == "---":
            end_idx = idx
            break
    if end_idx is None:
        return {}, text, ["YAML frontmatter block is not closed with '---'."]

    fm_lines = lines[1:end_idx]
    body = "\n".join(lines[end_idx + 1 :])
    data: dict[str, str] = {}
    i = 0
    while i < len(fm_lines):
        raw = fm_lines[i]
        if not raw.strip() or raw.lstrip().startswith("#"):
            i += 1
            continue
        if raw.startswith((" ", "\t")):
            # Indented line belonging to a nested mapping/sequence already consumed or orphaned
            i += 1
            continue
        m = re.match(r"^([A-Za-z0-9_-]+)\s*:\s*(.*)$", raw)
        if not m:
            errors.append(f"Unrecognized frontmatter line {i + 2}: {raw!r}")
            i += 1
            continue
        key, val = m.group(1), m.group(2).strip()
        if re.fullmatch(r"[>|][+-]?\d*", val):
            block: list[str] = []
            i += 1
            while i < len(fm_lines):
                nxt = fm_lines[i]
                if nxt.startswith((" ", "\t")) or not nxt.strip():
                    block.append(nxt.strip())
                    i += 1
                else:
                    break
            sep = " " if val.startswith(">") else "\n"
            data[key] = sep.join(part for part in block if part).strip()
            continue
        if not val:
            # Nested mapping or sequence under top-level key
            nested: list[str] = []
            i += 1
            while i < len(fm_lines):
                nxt = fm_lines[i]
                if nxt.startswith((" ", "\t")) or not nxt.strip():
                    if nxt.strip():
                        nested.append(nxt.strip())
                    i += 1
                else:
                    break
            data[key] = "\n".join(nested)
            continue
        if len(val) >= 2 and val[0] in {'"', "'"} and val[-1] == val[0]:
            val = val[1:-1]
        else:
            # Strip unquoted trailing YAML comment preceded by whitespace
            val = re.sub(r"\s+#.*$", "", val).strip()
        data[key] = val
        i += 1
    return data, body, errors


def decode_percent_path(value: str) -> str:
    """Decode percent-encoded spaces and UTF-8 sequences in relative file paths."""
    if "%" not in value:
        return value
    raw = bytearray()
    i = 0
    n = len(value)
    while i < n:
        if value[i] == "%" and i + 2 < n:
            hex_part = value[i + 1 : i + 3]
            if all(c in "0123456789abcdefABCDEF" for c in hex_part):
                raw.append(int(hex_part, 16))
                i += 3
                continue
        raw.extend(value[i].encode("utf-8"))
        i += 1
    return raw.decode("utf-8", errors="replace")


def check_markdown_links(md_path: Path, root: Path) -> tuple[list[str], set[Path]]:
    errors: list[str] = []
    resolved_targets: set[Path] = set()
    text, read_err = read_utf8(md_path)
    if read_err or text is None:
        return [read_err or f"Unable to read {md_path.name}"], resolved_targets

    for raw_target in extract_markdown_links(text):
        scheme_match = SCHEME_RE.match(raw_target)
        if scheme_match:
            scheme = scheme_match.group(1).lower()
            if scheme in DANGEROUS_SCHEMES:
                errors.append(f"{md_path.name}: disallowed URI scheme '{scheme}:' in link: {raw_target}")
            elif scheme not in SAFE_EXTERNAL_SCHEMES:
                errors.append(f"{md_path.name}: unsupported URI scheme '{scheme}:' in link: {raw_target}")
            continue

        clean_target = decode_percent_path(raw_target.split("#", 1)[0].split("?", 1)[0]).strip()
        if not clean_target:
            continue
        resolved = (md_path.parent / clean_target).resolve()
        try:
            resolved.relative_to(root.resolve())
        except ValueError:
            errors.append(f"{md_path.name}: relative link escapes root: {raw_target}")
            continue
        if not resolved.exists():
            errors.append(f"{md_path.name}: broken relative link: {raw_target}")
        else:
            resolved_targets.add(resolved)
    return errors, resolved_targets


def strip_jsonc(raw: str) -> str:
    """Strip single-line and block comments plus trailing commas outside JSON strings."""
    # First pass: strip comments while preserving strings verbatim.
    out: list[str] = []
    i = 0
    in_str = False
    esc = False
    n = len(raw)
    while i < n:
        ch = raw[i]
        if in_str:
            out.append(ch)
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            i += 1
            continue
        if ch == '"':
            in_str = True
            out.append(ch)
            i += 1
        elif ch == "/" and i + 1 < n and raw[i + 1] == "/":
            i += 2
            while i < n and raw[i] != "\n":
                i += 1
        elif ch == "/" and i + 1 < n and raw[i + 1] == "*":
            i += 2
            closed = False
            while i + 1 < n:
                if raw[i] == "*" and raw[i + 1] == "/":
                    i += 2
                    closed = True
                    break
                i += 1
            if not closed:
                raise ValueError("Unterminated block comment in JSONC.")
        else:
            out.append(ch)
            i += 1

    # Second pass: drop trailing commas before '}' or ']' outside strings.
    cleaned = "".join(out)
    final: list[str] = []
    in_str = False
    esc = False
    m = len(cleaned)
    k = 0
    while k < m:
        ch = cleaned[k]
        if in_str:
            final.append(ch)
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            k += 1
            continue
        if ch == '"':
            in_str = True
            final.append(ch)
            k += 1
            continue
        if ch == ",":
            look = k + 1
            while look < m and cleaned[look].isspace():
                look += 1
            if look < m and cleaned[look] in {"}", "]"}:
                k += 1
                continue
        final.append(ch)
        k += 1
    return "".join(final)


def is_https_url(value: Any) -> bool:
    if not isinstance(value, str):
        return False
    s = value.strip()
    m = SCHEME_RE.match(s)
    return bool(m and m.group(1).lower() == "https" and s[6:8] == "//" and len(s) > 8)


def scan_common_hygiene(root: Path) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    for path in sorted(root.rglob("*")):
        rel = path.relative_to(root).as_posix()
        if path.name in STRAY_CACHE_NAMES or path.suffix in STRAY_CACHE_SUFFIXES:
            errors.append(f"Stray cache or OS artifact found: {rel}")
            continue
        if not path.is_file():
            continue
        if path.suffix.lower() in TEXT_SCAN_EXTS:
            text, err = read_utf8(path)
            if err:
                errors.append(f"{rel}: {err}")
                continue
            assert text is not None
            if ABS_USER_PATH_RE.search(text):
                errors.append(f"{rel}: contains hardcoded personal home directory path.")
            if path.suffix.lower() == ".py":
                try:
                    ast.parse(text, filename=str(path))
                except SyntaxError as exc:
                    errors.append(f"{rel}: Python syntax error: {exc}")
    return errors, warnings


def validate_plugin_dir(target: Path) -> dict[str, Any]:
    errors: list[str] = []
    warnings: list[str] = []
    plugin_json = target / "plugin.json"

    raw_text, read_err = read_utf8(plugin_json)
    if read_err or raw_text is None:
        return {"path": str(target), "name": target.name, "lines": 0, "ok": False, "errors": [read_err or "Cannot read plugin.json"], "warnings": []}

    lines_count = len(raw_text.splitlines())
    try:
        parsed = json.loads(strip_jsonc(raw_text))
    except Exception as exc:
        return {"path": str(target), "name": target.name, "lines": lines_count, "ok": False, "errors": [f"plugin.json parse error: {exc}"], "warnings": []}

    if not isinstance(parsed, dict):
        return {"path": str(target), "name": target.name, "lines": lines_count, "ok": False, "errors": ["plugin.json root must be a JSON object."], "warnings": []}

    unknown = sorted(set(parsed.keys()) - ALLOWED_PLUGIN_FIELDS)
    if unknown:
        errors.append(f"plugin.json contains unsupported top-level fields: {', '.join(unknown)}")

    name = parsed.get("name")
    if not isinstance(name, str) or not name.strip():
        errors.append("plugin.json missing required 'name'.")
        plugin_name = target.name
    elif not KEBAB_RE.match(name):
        errors.append(f"plugin.json 'name' must be lowercase kebab-case, got: {name!r}")
        plugin_name = name
    else:
        plugin_name = name

    desc = parsed.get("description")
    if not isinstance(desc, str) or not desc.strip():
        errors.append("plugin.json missing required 'description'.")

    if "displayName" in parsed and (not isinstance(parsed["displayName"], str) or not parsed["displayName"].strip()):
        errors.append("plugin.json 'displayName' must be a non-empty string.")
    if "version" in parsed and (not isinstance(parsed["version"], str) or not re.match(r"^\d+\.\d+\.\d+", parsed["version"])):
        errors.append("plugin.json 'version' must be a semantic version string (e.g. 1.0.0).")
    if "disabled" in parsed and not isinstance(parsed["disabled"], bool):
        errors.append("plugin.json 'disabled' must be a boolean.")
    if "homepage" in parsed and not is_https_url(parsed["homepage"]):
        errors.append("plugin.json 'homepage' must be an https URL.")

    if "author" in parsed:
        author = parsed["author"]
        if isinstance(author, str):
            if not author.strip():
                errors.append("plugin.json 'author' string cannot be empty.")
        elif isinstance(author, dict):
            if not isinstance(author.get("name"), str) or not author["name"].strip():
                errors.append("plugin.json 'author.name' must be a non-empty string.")
            if "url" in author and not is_https_url(author["url"]):
                errors.append("plugin.json 'author.url' must be an https URL.")
        else:
            errors.append("plugin.json 'author' must be a string or object.")

    if "repository" in parsed:
        repo = parsed["repository"]
        if isinstance(repo, str):
            if not is_https_url(repo):
                errors.append("plugin.json 'repository' string must be an https URL.")
        elif isinstance(repo, dict):
            if not is_https_url(repo.get("url")):
                errors.append("plugin.json 'repository.url' must be an https URL.")
        else:
            errors.append("plugin.json 'repository' must be an https URL or object.")

    logo = parsed.get("logo")
    if logo is not None:
        if not isinstance(logo, str) or SCHEME_RE.match(logo) or Path(logo).is_absolute() or ".." in Path(logo).parts:
            errors.append(f"plugin.json 'logo' must be a safe relative path, got: {logo!r}")
        elif Path(logo).suffix.lower() not in ALLOWED_LOGO_EXTS:
            errors.append(f"plugin.json 'logo' extension unsupported: {logo!r}")
        else:
            logo_path = (target / logo).resolve()
            try:
                logo_path.relative_to(target.resolve())
                if not logo_path.is_file():
                    errors.append(f"plugin.json 'logo' file not found: {logo!r}")
            except ValueError:
                errors.append(f"plugin.json 'logo' escapes plugin directory: {logo!r}")

    prompts = parsed.get("suggestedPrompts")
    if prompts is not None:
        if not isinstance(prompts, list) or not all(isinstance(p, str) for p in prompts):
            errors.append("plugin.json 'suggestedPrompts' must be a list of strings.")
        elif len(prompts) > 3:
            warnings.append(f"plugin.json 'suggestedPrompts' has {len(prompts)} items; only first 3 are shown.")

    # Native plugin layout invariants
    if (target / "hooks" / "hooks.json").is_file() and not (target / "hooks.json").is_file():
        errors.append("Misplaced 'hooks/hooks.json': native plugins must place 'hooks.json' directly at the plugin root.")
    if (target / "hooks.json").is_file():
        h_text, h_err = read_utf8(target / "hooks.json")
        if h_err or h_text is None:
            errors.append(h_err or "Cannot read hooks.json")
        else:
            try:
                json.loads(strip_jsonc(h_text))
            except Exception as exc:
                errors.append(f"hooks.json parse error: {exc}")

    if (target / "mcp_config.json").is_file():
        m_text, m_err = read_utf8(target / "mcp_config.json")
        if m_err or m_text is None:
            errors.append(m_err or "Cannot read mcp_config.json")
        else:
            try:
                mcp_obj = json.loads(strip_jsonc(m_text))
                servers = mcp_obj.get("mcpServers", {}) if isinstance(mcp_obj, dict) else {}
                if isinstance(servers, dict):
                    prefix = f"{plugin_name}-"
                    for srv_name in servers:
                        if isinstance(srv_name, str) and not srv_name.startswith(prefix):
                            warnings.append(f"mcp_config.json server '{srv_name}' should be prefixed with '{prefix}' to avoid global collisions.")
            except Exception as exc:
                errors.append(f"mcp_config.json parse error: {exc}")

    agents_rule = target / "rules" / "AGENTS.md"
    if agents_rule.is_file():
        r_text, _ = read_utf8(agents_rule)
        if r_text and (r_text.startswith("---\n") or r_text.startswith("---\r\n")):
            errors.append("rules/AGENTS.md inside a plugin should be plain Markdown without YAML frontmatter.")

    h_errs, h_warns = scan_common_hygiene(target)
    errors.extend(h_errs)
    warnings.extend(h_warns)

    for md_file in sorted(target.rglob("*.md")):
        # Nested skills are validated individually below against their own root.
        if (target / "skills").is_dir() and (target / "skills") in md_file.parents:
            continue
        link_errs, _ = check_markdown_links(md_file, target)
        errors.extend(link_errs)

    nested_skills = sorted((target / "skills").glob("*/SKILL.md")) if (target / "skills").is_dir() else []
    if (target / "SKILL.md").is_file():
        root_res = validate_skill_dir(target, ignore_plugin_manifest=True)
        errors.extend(root_res["errors"])
        warnings.extend(root_res["warnings"])
    elif not nested_skills:
        warnings.append("Plugin directory contains no skills/*/SKILL.md.")

    for nested in nested_skills:
        sub = validate_skill_dir(nested.parent, ignore_plugin_manifest=True)
        errors.extend(f"{nested.parent.name}: {e}" for e in sub["errors"])
        warnings.extend(f"{nested.parent.name}: {w}" for w in sub["warnings"])

    return {
        "path": str(target),
        "name": plugin_name,
        "lines": lines_count,
        "ok": not errors,
        "errors": errors,
        "warnings": warnings,
    }


def validate_skill_dir(target: Path, ignore_plugin_manifest: bool = False) -> dict[str, Any]:
    errors: list[str] = []
    warnings: list[str] = []

    if not target.is_dir():
        return {"path": str(target), "name": target.name, "lines": 0, "ok": False, "errors": ["Target is not a directory."], "warnings": []}

    if not ignore_plugin_manifest and (target / "plugin.json").is_file():
        return validate_plugin_dir(target)

    skill_md = target / "SKILL.md"
    if not skill_md.is_file():
        return {"path": str(target), "name": target.name, "lines": 0, "ok": False, "errors": ["Missing SKILL.md."], "warnings": []}

    raw, read_err = read_utf8(skill_md)
    if read_err or raw is None:
        return {"path": str(target), "name": target.name, "lines": 0, "ok": False, "errors": [read_err or "Unable to read SKILL.md"], "warnings": []}

    lines = raw.splitlines()
    fm, body, fm_errors = parse_frontmatter(raw)
    errors.extend(fm_errors)

    name = fm.get("name", "").strip()
    desc = fm.get("description", "").strip()

    if not name:
        errors.append("Frontmatter missing required 'name'.")
    elif not KEBAB_RE.match(name):
        errors.append(f"Frontmatter 'name' must be lowercase kebab-case: {name!r}")
    elif name != target.name:
        warnings.append(f"Frontmatter 'name' ({name!r}) differs from directory name ({target.name!r}).")

    if not desc:
        errors.append("Frontmatter missing required 'description'.")
    else:
        if len(desc) < 40:
            warnings.append(f"'description' is very short ({len(desc)} chars); include clear trigger conditions.")
        if BROAD_TRIGGER_RE.search(desc):
            errors.append("'description' contains overly broad trigger phrasing that may hijack unrelated prompts.")

    if len(lines) > HARD_MAX_LINES:
        errors.append(f"SKILL.md is {len(lines)} lines (> {HARD_MAX_LINES}); move details into references/.")
    elif len(lines) > MAX_RECOMMENDED_LINES:
        warnings.append(f"SKILL.md is {len(lines)} lines (> {MAX_RECOMMENDED_LINES}); consider trimming into references/.")

    if not body.strip():
        errors.append("SKILL.md body is empty.")

    linked_from_skill: set[Path] = set()
    for md_file in sorted(target.rglob("*.md")):
        link_errs, targets = check_markdown_links(md_file, target)
        errors.extend(link_errs)
        if md_file.resolve() == skill_md.resolve():
            linked_from_skill = targets

    refs_dir = target / "references"
    if refs_dir.is_dir():
        for ref_file in sorted(refs_dir.rglob("*")):
            if not ref_file.is_file() or ref_file.name.startswith("."):
                continue
            if ref_file.resolve() not in linked_from_skill:
                warnings.append(f"Reference file not linked from SKILL.md: {ref_file.relative_to(target).as_posix()}")

    h_errs, h_warns = scan_common_hygiene(target)
    errors.extend(h_errs)
    warnings.extend(h_warns)

    return {
        "path": str(target),
        "name": name or target.name,
        "lines": len(lines),
        "ok": not errors,
        "errors": errors,
        "warnings": warnings,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate Agent Skill or Plugin directories.")
    parser.add_argument("paths", nargs="+", help="One or more skill or plugin directories.")
    parser.add_argument("--format", choices=("text", "json"), default="text", help="Output format.")
    args = parser.parse_args(argv)

    results = [validate_skill_dir(Path(p).resolve()) for p in args.paths]
    all_ok = all(r["ok"] for r in results)

    if args.format == "json":
        print(json.dumps({"ok": all_ok, "results": results}, ensure_ascii=False, indent=2))
    else:
        for r in results:
            status = "PASS" if r["ok"] else "FAIL"
            print(f"[{status}] {r.get('name', r['path'])} ({r.get('lines', 0)} lines)")
            for err in r["errors"]:
                print(f"  ERROR: {err}")
            for warn in r["warnings"]:
                print(f"  WARN:  {warn}")

    return 0 if all_ok else 1


if __name__ == "__main__":
    sys.exit(main())
