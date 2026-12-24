#!/usr/bin/env python3
"""Read-only deterministic verifier for long-form technical & academic Markdown reports.

Uses only the Python standard library. Checks:
- Markdown table structural integrity (handles escaped pipes and inline code spans,
  supports GFM alignment rows, rejects duplicate separators and missing blank lines)
- Citation coverage in body text (`[1]..[N]`, catching uncited, out-of-range, and
  malformed ranges while ignoring fenced code, inline code, links, and inline math)
- Reference section entry parity (`[1] ...`, `- [1] ...`, `**[1]** ...`, or `1. ...`)
  stopping cleanly before subsequent peer/higher-level headings
- Required canonical strings (`--must-contain`) and forbidden phrases/regexes
- Strict JSON rules file validation (`--rules`)
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

CIT_BRACKET_RE = re.compile(r"\[(\d+(?:\s*[-–—,，]\s*\d+)*)\]")
SEP_CELL_RE = re.compile(r"^:?-{1,}:?$")
REF_ITEM_RE = re.compile(r"^\s*(?:[-*]\s*)?(?:\*{0,2}\[(\d+)\]\*{0,2}|(\d+)\.)\s+\S")
HEADING_RE = re.compile(r"^(#{1,6})\s+(.*)$")
ALLOWED_RULE_KEYS = {"expect_refs", "ref_heading", "must_contain", "forbid", "forbid_regex"}


def strip_fences_keep_lines(lines: list[str]) -> list[tuple[bool, str]]:
    """Return (in_code_block, line) for each line, supporting backtick and tilde fences."""
    tagged: list[tuple[bool, str]] = []
    fence_char = ""
    fence_len = 0
    for line in lines:
        stripped = line.lstrip()
        m = re.match(r"^(`{3,}|~{3,})", stripped)
        if m:
            tok = m.group(1)
            if not fence_char:
                fence_char, fence_len = tok[0], len(tok)
                tagged.append((True, line))
                continue
            if tok[0] == fence_char and len(tok) >= fence_len and not stripped[len(tok) :].strip():
                fence_char, fence_len = "", 0
                tagged.append((True, line))
                continue
        tagged.append((bool(fence_char), line))
    return tagged


def split_table_cells(row: str) -> list[str]:
    """Split a Markdown table row on unescaped `|` outside backtick inline-code spans."""
    s = row.strip()
    if s.startswith("|"):
        s = s[1:]
    if s.endswith("|") and not s.endswith("\\|"):
        s = s[:-1]

    cells: list[str] = []
    cur: list[str] = []
    i = 0
    n = len(s)
    in_code = 0
    while i < n:
        ch = s[i]
        if ch == "`":
            run = 1
            while i + run < n and s[i + run] == "`":
                run += 1
            if in_code == 0:
                in_code = run
            elif in_code == run:
                in_code = 0
            cur.append("`" * run)
            i += run
            continue
        if ch == "\\" and i + 1 < n and s[i + 1] == "|":
            cur.append("|")
            i += 2
            continue
        if ch == "|" and in_code == 0:
            cells.append("".join(cur).strip())
            cur = []
            i += 1
            continue
        cur.append(ch)
        i += 1
    cells.append("".join(cur).strip())
    return cells


def is_separator_row(line: str) -> bool:
    if "|" not in line:
        return False
    cells = split_table_cells(line)
    return len(cells) >= 2 and all(bool(c) and bool(SEP_CELL_RE.match(c)) for c in cells)


def check_tables(text: str) -> tuple[int, list[str]]:
    """Validate all pipe-delimited Markdown tables outside fenced code blocks."""
    errors: list[str] = []
    lines = text.splitlines()
    tagged = strip_fences_keep_lines(lines)
    table_count = 0
    i = 0
    n = len(lines)
    while i < n:
        in_code, line = tagged[i]
        if in_code or "|" not in line:
            i += 1
            continue

        # A table starts only when the next line is a valid separator row (avoids math like |x - y| <= 0.01).
        if i + 1 >= n or tagged[i + 1][0] or not is_separator_row(lines[i + 1]):
            i += 1
            continue

        start = i
        if start > 0 and lines[start - 1].strip():
            errors.append(f"Table at L{start + 1} is missing a blank line before it.")

        block: list[list[str]] = []
        while i < n and not tagged[i][0] and "|" in lines[i] and lines[i].strip():
            row_line = lines[i].strip()
            if not (row_line.startswith("|") and row_line.endswith("|") and not row_line.endswith("\\|")):
                errors.append(f"Table row L{i + 1} should start and end with `|`.")
            cells = split_table_cells(row_line)
            if len(cells) < 2:
                errors.append(f"Table row L{i + 1} has fewer than 2 columns.")
            if block and len(cells) != len(block[0]):
                errors.append(
                    f"Table row L{i + 1} column count mismatch (got {len(cells)}, expected {len(block[0])})."
                )
            block.append(cells)
            i += 1

        if i < n and lines[i].strip():
            errors.append(f"Table ending at L{i} is missing a blank line after it.")

        for offset, data_row in enumerate(block[2:], start=3):
            if all(bool(c) and bool(SEP_CELL_RE.match(c)) for c in data_row):
                errors.append(f"Duplicate separator row inside table at L{start + offset}.")
        table_count += 1

    return table_count, errors


def strip_inline_code(text: str) -> str:
    """Remove backtick inline-code spans in linear O(n) time without backtracking regexes."""
    out: list[str] = []
    i = 0
    n = len(text)
    while i < n:
        if text[i] != "`":
            out.append(text[i])
            i += 1
            continue
        run = 1
        while i + run < n and text[i + run] == "`":
            run += 1
        delim = "`" * run
        end = text.find(delim, i + run)
        if end == -1:
            out.append(delim)
            i += run
        else:
            i = end + run
    return "".join(out)


def strip_non_prose_for_citations(text: str) -> str:
    """Mask fenced code, inline code, reference link definitions, markdown links, and inline math."""
    tagged = strip_fences_keep_lines(text.splitlines())
    kept = [line for in_code, line in tagged if not in_code]
    cleaned = "\n".join(kept)
    # Remove reference-style link definitions: `[1]: https://...`
    cleaned = re.sub(r"^\s*\[\d+\]:\s+\S+.*$", "", cleaned, flags=re.MULTILINE)
    # Remove inline code spans in linear time
    cleaned = strip_inline_code(cleaned)
    # Remove display math `$$...$$` and inline math `$...$`
    cleaned = re.sub(r"\$\$[\s\S]*?\$\$", "", cleaned)
    cleaned = re.sub(r"(?<!\\)\$[^$\n]+?(?<!\\)\$", "", cleaned)
    # Remove markdown links `[text](url)` and reference-style links `[text][1]`
    cleaned = re.sub(r"\[[^\]]*\]\([^)]*\)", "", cleaned)
    cleaned = re.sub(r"\[[^\]]+\]\[\d+\]", "", cleaned)
    return cleaned


def expand_citations(text: str) -> tuple[list[int], list[str]]:
    """Extract citation numbers and report malformed citation ranges."""
    nums: list[int] = []
    errors: list[str] = []
    cleaned = strip_non_prose_for_citations(text)
    for match in CIT_BRACKET_RE.finditer(cleaned):
        spec = match.group(1)
        for token in re.split(r"[,，]", spec):
            token = token.strip()
            if not token:
                continue
            rng = re.split(r"[-–—]", token)
            if len(rng) == 1:
                if token.isdigit():
                    nums.append(int(token))
            elif len(rng) == 2 and rng[0].strip().isdigit() and rng[1].strip().isdigit():
                lo, hi = int(rng[0].strip()), int(rng[1].strip())
                if lo <= 0 or hi <= 0 or lo > hi:
                    errors.append(f"Malformed inverted or zero citation range: [{token}]")
                elif hi - lo > 200:
                    errors.append(f"Suspiciously wide citation range (>200): [{token}]")
                else:
                    nums.extend(range(lo, hi + 1))
            else:
                errors.append(f"Malformed multi-dash citation token: [{token}]")
    return nums, errors


def split_body_and_refs(text: str, ref_heading: str | None) -> tuple[str, str, bool]:
    """Split report into (body_without_refs, refs_section, found).

    Matches heading outside fenced code blocks and stops refs_section at the next
    heading of the same or higher level (preserving any trailing appendix in body).
    """
    if not ref_heading:
        return text, "", False

    lines = text.splitlines(keepends=True)
    tagged = strip_fences_keep_lines([l.rstrip("\r\n") for l in lines])
    prefix = ref_heading.strip()
    start_idx: int | None = None
    ref_level = 2

    for idx, (in_code, raw_line) in enumerate(tagged):
        if in_code:
            continue
        stripped = raw_line.strip()
        if not stripped.startswith(prefix):
            continue
        rest = stripped[len(prefix) :]
        # Allow end-of-line, whitespace, punctuation, or non-digit CJK text (reject `## 60` for `## 6`)
        if rest == "" or not rest[0].isdigit():
            m = HEADING_RE.match(stripped)
            ref_level = len(m.group(1)) if m else prefix.count("#") or 2
            start_idx = idx
            break

    if start_idx is None:
        return text, "", False

    end_idx = len(lines)
    for idx in range(start_idx + 1, len(lines)):
        in_code, raw_line = tagged[idx]
        if in_code:
            continue
        m = HEADING_RE.match(raw_line.strip())
        if m and len(m.group(1)) <= ref_level:
            end_idx = idx
            break

    body = "".join(lines[:start_idx]) + "".join(lines[end_idx:])
    refs = "".join(lines[start_idx:end_idx])
    return body, refs, True


def load_rules(rules_path: Path) -> tuple[dict[str, Any], list[str]]:
    errors: list[str] = []
    try:
        raw = rules_path.read_text(encoding="utf-8")
        obj = json.loads(raw)
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        return {}, [f"Unable to load rules file `{rules_path}`: {exc}"]

    if not isinstance(obj, dict):
        return {}, ["Rules file root must be a JSON object."]

    unknown = sorted(set(obj.keys()) - ALLOWED_RULE_KEYS)
    if unknown:
        errors.append(f"Rules file contains unsupported keys: {', '.join(unknown)}")

    if "expect_refs" in obj and obj["expect_refs"] is not None:
        if not isinstance(obj["expect_refs"], int) or isinstance(obj["expect_refs"], bool) or obj["expect_refs"] < 1:
            errors.append("Rules `expect_refs` must be a positive integer.")

    if "ref_heading" in obj and obj["ref_heading"] is not None:
        if not isinstance(obj["ref_heading"], str) or not obj["ref_heading"].strip():
            errors.append("Rules `ref_heading` must be a non-empty string.")

    for list_key in ("must_contain", "forbid", "forbid_regex"):
        if list_key in obj and obj[list_key] is not None:
            val = obj[list_key]
            if not isinstance(val, list) or not all(isinstance(x, str) for x in val):
                errors.append(f"Rules `{list_key}` must be a JSON list of strings.")

    return obj, errors


def verify_report(
    report_path: Path,
    expect_refs: int | None = None,
    ref_heading: str | None = None,
    must_contain: list[str] | None = None,
    forbid: list[str] | None = None,
    forbid_regex: list[str] | None = None,
) -> dict[str, Any]:
    errors: list[str] = []
    warnings: list[str] = []

    if not report_path.is_file():
        return {"file": str(report_path), "ok": False, "errors": ["Report file not found."], "warnings": []}

    try:
        text = report_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        return {"file": str(report_path), "ok": False, "errors": [f"Unable to read report as UTF-8: {exc}"], "warnings": []}

    table_count, table_errors = check_tables(text)
    errors.extend(table_errors)

    body, refs_section, refs_found = split_body_and_refs(text, ref_heading)
    if ref_heading and not refs_found:
        errors.append(f"Reference section heading not found: {ref_heading!r}")

    cited_list, cite_errors = expand_citations(body)
    errors.extend(cite_errors)
    cited_set = set(cited_list)

    ref_ids: list[int] = []
    if refs_section:
        tagged_refs = strip_fences_keep_lines(refs_section.splitlines())
        for in_code, line in tagged_refs:
            if in_code:
                continue
            m = REF_ITEM_RE.match(line)
            if m:
                ref_ids.append(int(m.group(1) or m.group(2)))
        if not ref_ids:
            errors.append(f"Reference section {ref_heading!r} matched, but 0 numbered reference entries were parsed.")

    effective_total = expect_refs if expect_refs is not None else (max(ref_ids) if ref_ids else None)

    uncited: list[int] = []
    invalid_cited: list[int] = []
    if effective_total is not None and effective_total > 0:
        expected_set = set(range(1, effective_total + 1))
        uncited = sorted(expected_set - cited_set)
        invalid_cited = sorted(c for c in cited_set if c < 1 or c > effective_total)
        if uncited:
            errors.append(f"Uncited references in body ({len(uncited)}): {uncited[:20]}")
        if invalid_cited:
            errors.append(f"Out-of-range citations in body: {invalid_cited[:20]}")
        if refs_section and ref_ids:
            if len(ref_ids) != len(set(ref_ids)):
                errors.append("Duplicate numbering found in reference section.")
            missing_entries = sorted(expected_set - set(ref_ids))
            extra_entries = sorted(set(ref_ids) - expected_set)
            if missing_entries:
                errors.append(f"Missing reference list entries ({len(missing_entries)}): {missing_entries[:20]}")
            if extra_entries:
                errors.append(f"Unexpected reference list entries: {extra_entries[:20]}")

    for phrase in must_contain or []:
        if phrase not in text:
            errors.append(f"Missing required canonical string: {phrase!r}")

    for phrase in forbid or []:
        if phrase in text:
            errors.append(f"Forbidden regression phrase present: {phrase!r}")

    for pattern_str in forbid_regex or []:
        try:
            rx = re.compile(pattern_str, re.MULTILINE)
        except re.error as exc:
            errors.append(f"Invalid --forbid-regex pattern {pattern_str!r}: {exc}")
            continue
        matches = list(rx.finditer(text))
        if matches:
            errors.append(f"Forbidden pattern {pattern_str!r} matched {len(matches)} time(s).")

    return {
        "file": str(report_path),
        "ok": not errors,
        "tables": table_count,
        "uniqueCitationsInBody": len(cited_set),
        "referenceEntries": len(ref_ids),
        "uncitedCount": len(uncited),
        "invalidCitationCount": len(invalid_cited),
        "errors": errors,
        "warnings": warnings,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify Markdown technical/academic reports.")
    parser.add_argument("report", help="Path to the Markdown report file.")
    parser.add_argument("--rules", help="Optional JSON rules file.")
    parser.add_argument("--expect-refs", type=int, default=None, help="Expected total reference count 1..N.")
    parser.add_argument("--ref-heading", default=None, help="Heading prefix starting the reference list (e.g. '## 6').")
    parser.add_argument("--must-contain", action="append", default=[], help="Canonical string that must appear.")
    parser.add_argument("--forbid", action="append", default=[], help="Forbidden regression phrase.")
    parser.add_argument("--forbid-regex", action="append", default=[], help="Forbidden multiline regex pattern.")
    parser.add_argument("--format", choices=("text", "json"), default="text", help="Output format.")
    args = parser.parse_args(argv)

    rules: dict[str, Any] = {}
    rule_errors: list[str] = []
    if args.rules:
        rules, rule_errors = load_rules(Path(args.rules).resolve())

    if rule_errors:
        result = {"file": str(Path(args.report).resolve()), "ok": False, "tables": 0, "uniqueCitationsInBody": 0, "referenceEntries": 0, "uncitedCount": 0, "invalidCitationCount": 0, "errors": rule_errors, "warnings": []}
    else:
        expect_refs = args.expect_refs if args.expect_refs is not None else rules.get("expect_refs")
        ref_heading = args.ref_heading if args.ref_heading is not None else rules.get("ref_heading")
        must_contain = list(rules.get("must_contain") or []) + list(args.must_contain)
        forbid = list(rules.get("forbid") or []) + list(args.forbid)
        forbid_regex = list(rules.get("forbid_regex") or []) + list(args.forbid_regex)
        result = verify_report(
            Path(args.report).resolve(),
            expect_refs=expect_refs,
            ref_heading=ref_heading,
            must_contain=must_contain,
            forbid=forbid,
            forbid_regex=forbid_regex,
        )

    if args.format == "json":
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        status = "PASS" if result["ok"] else "FAIL"
        print(
            f"[{status}] {result['file']} | tables={result['tables']} "
            f"body_cites={result['uniqueCitationsInBody']} ref_entries={result['referenceEntries']}"
        )
        for err in result["errors"]:
            print(f"  ERROR: {err}")
        for warn in result["warnings"]:
            print(f"  WARN:  {warn}")

    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
