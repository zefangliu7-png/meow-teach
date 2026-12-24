#!/usr/bin/env python3
"""Read-only quality verifier for both HTML slide decks and PPTX presentations.

Uses only the Python 3 standard library. Checks:
- HTML decks: slide count (stack-safe across HTML5 optional-close tags), charset
  and title metadata, 16:9 viewport scaling and keyboard navigation hooks, CSS
  print media queries, local asset link integrity (including CSS url() and
  percent-encoded paths), active URI security, speaker notes presence, and
  concise slide headline discipline.
- PPTX archives: ZIP bomb and path-traversal guards, OOXML XML well-formedness,
  16:9 widescreen aspect ratio, slide count and sldIdLst wiring, image/external
  relationship safety, shape/group/connector bounds (2 mm tolerance), real body
  speaker notes coverage (ignoring slide-number placeholders), animation
  inventory, and native-text density / headline conciseness.
"""

from __future__ import annotations

import argparse
import json
import posixpath
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

sys.dont_write_bytecode = True

NS = {
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "rel": "http://schemas.openxmlformats.org/package/2006/relationships",
}
SCHEME_RE = re.compile(r"^([A-Za-z][A-Za-z0-9+.-]*):")
CJK_RE = re.compile(r"[\u4e00-\u9fff]")
CSS_URL_RE = re.compile(r"url\(\s*['\"]?([^)'\"\s]+)['\"]?\s*\)", re.IGNORECASE)
VOID_HTML_TAGS = {
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
}
# ZIP resource limits to prevent decompression bombs on untrusted .pptx files
MAX_ZIP_ENTRIES = 10000
MAX_ZIP_TOTAL_BYTES = 256 * 1024 * 1024
MAX_XML_PART_BYTES = 16 * 1024 * 1024
BOUND_TOL_EMU = 72000  # ~2.0 mm tolerance


def decode_percent_path(value: str) -> str:
    """Decode percent-encoded path segments without importing networking modules."""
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


def normalize_uri(value: str) -> str:
    return "".join(ch for ch in value if not ch.isspace() and ch.isprintable()).lower()


def is_dangerous_active_uri(tag: str, attr: str, value: str) -> bool:
    norm = normalize_uri(value)
    if norm.startswith(("javascript:", "vbscript:", "data:text/html", "data:application/xhtml+xml")):
        return True
    if tag in {"a", "iframe", "object", "embed", "form"} and norm.startswith("data:image/svg+xml"):
        return True
    return False


def title_exceeds_budget(title: str, max_cjk: int, max_words: int) -> tuple[bool, str]:
    clean = re.sub(r"\s+", " ", title).strip()
    if not clean:
        return False, ""
    cjk_count = len(CJK_RE.findall(clean))
    if cjk_count >= 4:
        visible = len(re.sub(r"\s+", "", clean))
        if visible > max_cjk:
            return True, f"{visible} chars > {max_cjk}"
        return False, ""
    words = [w for w in clean.split(" ") if w]
    if len(words) > max_words:
        return True, f"{len(words)} words > {max_words}"
    return False, ""


class _HtmlDeckInspector(HTMLParser):
    """Stack-safe HTML5 deck parser resilient to optional closing tags (li, p, td, tr)."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.slides = 0
        self.slide_stack: list[tuple[str, int]] = []  # (tag_name, stack_index)
        self.open_tags: list[str] = []
        self.title_tag: str | None = None
        self.title_depth = 0
        self.title_buf: list[str] = []
        self.slide_titles: list[tuple[int, str]] = []
        self.seen_slide_title = False
        self.local_assets: list[str] = []
        self.bad_uris: list[str] = []
        self.has_svg = False
        self.has_charset = False
        self.has_doc_title = False
        self.has_notes_attr = False
        self.style_chunks: list[str] = []
        self.script_chunks: list[str] = []
        self._in_style = False
        self._in_script = False

    def _in_slide(self) -> bool:
        return bool(self.slide_stack)

    def _inspect_attrs(self, tag: str, attr_map: dict[str, str]) -> None:
        if tag == "meta" and ("charset" in attr_map or "charset=" in attr_map.get("content", "").lower()):
            self.has_charset = True
        if "data-notes" in attr_map or "notes-drawer" in attr_map.get("class", "").split():
            self.has_notes_attr = True
        if tag == "iframe" and "srcdoc" in attr_map:
            self.bad_uris.append("<iframe srcdoc=...>")

        for key in ("src", "href", "xlink:href", "data", "action", "formaction"):
            val = attr_map.get(key, "").strip()
            if not val or val.startswith("#") or val.startswith("//"):
                continue
            if is_dangerous_active_uri(tag, key, val):
                self.bad_uris.append(f"<{tag} {key}={val!r}>")
                continue
            if SCHEME_RE.match(val):
                continue
            if tag in {"img", "script", "link", "video", "audio", "source", "object", "embed"} and key in {"src", "href", "data"}:
                self.local_assets.append(val)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        classes = set(attr_map.get("class", "").split())

        if t == "style":
            self._in_style = True
        elif t == "script":
            self._in_script = True
        elif t == "svg":
            self.has_svg = True
        elif t == "title":
            self.has_doc_title = True

        self._inspect_attrs(t, attr_map)

        # HTML5 optional-close recovery: a new sibling slide closes any unclosed prior slide
        is_slide_node = "slide" in classes or "data-slide" in attr_map
        if is_slide_node and self._in_slide():
            prev_tag, prev_idx = self.slide_stack[-1]
            if prev_tag == t:
                self.open_tags = self.open_tags[:prev_idx]
                self.slide_stack.pop()

        if is_slide_node and not self._in_slide():
            self.slides += 1
            self.seen_slide_title = False
            self.title_tag = None
            self.title_depth = 0
            self.title_buf = []
            if t not in VOID_HTML_TAGS:
                self.slide_stack.append((t, len(self.open_tags)))

        if t not in VOID_HTML_TAGS:
            self.open_tags.append(t)

        if self._in_slide() and not self.seen_slide_title:
            if self.title_tag is None and (t == "h1" or "s-title" in classes or "cover-h1" in classes):
                self.title_tag = t
                self.title_depth = 1
                self.title_buf = []
            elif self.title_tag == t and t not in VOID_HTML_TAGS:
                self.title_depth += 1

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if t == "svg":
            self.has_svg = True
        self._inspect_attrs(t, attr_map)

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in VOID_HTML_TAGS:
            return
        if t == "style":
            self._in_style = False
        elif t == "script":
            self._in_script = False

        if self.title_tag == t and self.title_depth > 0:
            self.title_depth -= 1
            if self.title_depth == 0:
                txt = re.sub(r"\s+", " ", "".join(self.title_buf)).strip()
                if txt:
                    self.slide_titles.append((self.slides, txt))
                    self.seen_slide_title = True
                self.title_tag = None
                self.title_buf = []

        # Pop back to the nearest matching open tag (handles unclosed <li>/<p>/<td> cleanly)
        for idx in range(len(self.open_tags) - 1, -1, -1):
            if self.open_tags[idx] == t:
                self.open_tags = self.open_tags[:idx]
                while self.slide_stack and self.slide_stack[-1][1] >= len(self.open_tags):
                    self.slide_stack.pop()
                break

    def handle_data(self, data: str) -> None:
        if self._in_style:
            self.style_chunks.append(data)
        elif self._in_script:
            self.script_chunks.append(data)
        if self.title_tag is not None:
            self.title_buf.append(data)


def verify_html_deck(path: Path, max_cjk: int, max_words: int) -> dict[str, Any]:
    errors: list[str] = []
    warnings: list[str] = []

    try:
        raw = path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        return {"file": str(path), "kind": "html", "ok": False, "errors": [f"Unable to read UTF-8 HTML: {exc}"], "warnings": []}

    inspector = _HtmlDeckInspector()
    inspector.feed(raw)

    if inspector.slides == 0:
        errors.append("No slide containers (class='slide' or data-slide) found.")
    if not inspector.has_charset:
        warnings.append("Missing <meta charset='UTF-8'> declaration.")
    if not inspector.has_doc_title:
        warnings.append("Missing <title> element.")

    for uri in inspector.bad_uris:
        errors.append(f"Disallowed active URI or srcdoc in HTML: {uri}")

    css_text = "\n".join(inspector.style_chunks)
    js_text = "\n".join(inspector.script_chunks)

    # Also collect local relative assets referenced via CSS url(...)
    all_assets = list(inspector.local_assets)
    for m in CSS_URL_RE.finditer(css_text):
        u = m.group(1).strip()
        if not u or u.startswith(("#", "//")) or SCHEME_RE.match(u):
            continue
        all_assets.append(u)

    base_dir = path.parent.resolve()
    for rel_asset in sorted(set(all_assets)):
        clean = decode_percent_path(rel_asset.split("#", 1)[0].split("?", 1)[0]).strip()
        if not clean:
            continue
        if Path(clean).is_absolute():
            errors.append(f"Disallowed host-absolute asset path in HTML: {rel_asset}")
            continue
        target = (base_dir / clean).resolve()
        try:
            target.relative_to(base_dir)
        except ValueError:
            errors.append(f"Local asset path escapes deck directory: {rel_asset}")
            continue
        if not target.exists():
            errors.append(f"Missing local asset referenced by HTML: {rel_asset}")

    if "@media print" not in css_text and "@page" not in css_text:
        warnings.append("Missing @media print / @page rules for clean 16:9 PDF backup.")
    if "scale(" not in css_text and "scale(" not in js_text:
        warnings.append("No fixed-canvas viewport scale() logic detected; verify display across resolutions.")
    if "keydown" not in js_text:
        warnings.append("No keyboard navigation listener (keydown) detected.")
    if not inspector.has_notes_attr and "META" not in js_text and "speaker" not in js_text.lower():
        warnings.append("No speaker notes drawer or META script metadata detected.")

    for slide_num, title in inspector.slide_titles:
        too_long, detail = title_exceeds_budget(title, max_cjk, max_words)
        if too_long:
            warnings.append(f"Slide {slide_num} headline exceeds budget ({detail}): {title[:60]!r}")

    return {
        "file": str(path),
        "kind": "html",
        "ok": not errors,
        "slides": inspector.slides,
        "titlesChecked": len(inspector.slide_titles),
        "hasInlineSvg": inspector.has_svg,
        "errors": errors,
        "warnings": warnings,
    }


def slide_sort_key(member_name: str) -> int:
    m = re.search(r"slide(\d+)\.xml$", member_name)
    return int(m.group(1)) if m else 0


def safe_int(val: str | None, default: int = 0) -> tuple[int, bool]:
    if val is None:
        return default, True
    try:
        return int(val), True
    except ValueError:
        return default, False


def extract_notes_body_text(nroot: ET.Element) -> str:
    """Extract only real speaker-notes body placeholder text (ignoring sldNum/hdr/ftr/dt)."""
    chunks: list[str] = []
    for sp in nroot.findall(".//p:cSld/p:spTree/p:sp", NS):
        ph = sp.find("p:nvSpPr/p:nvPr/p:ph", NS)
        if ph is None:
            continue
        ptype = ph.attrib.get("type", "")
        if ptype == "body":
            txt = "".join(t.text or "" for t in sp.findall(".//a:t", NS)).strip()
            if txt:
                chunks.append(txt)
    return "\n".join(chunks).strip()


def extract_pptx_slide_headline(sroot: ET.Element) -> tuple[str, list[str]]:
    """Prefer title/ctrTitle placeholder for headline check; fall back to first non-empty paragraph."""
    title_text = ""
    for sp in sroot.findall(".//p:cSld/p:spTree/p:sp", NS):
        ph = sp.find("p:nvSpPr/p:nvPr/p:ph", NS)
        if ph is not None and ph.attrib.get("type", "") in {"title", "ctrTitle"}:
            cand = " ".join("".join(p.itertext()).strip() for p in sp.findall(".//a:p", NS)).strip()
            if cand:
                title_text = cand
                break
    paras = ["".join(p.itertext()).strip() for p in sroot.findall(".//a:p", NS)]
    paras = [p for p in paras if p]
    if not title_text and paras:
        title_text = paras[0]
    return title_text, paras


def verify_pptx_deck(path: Path, max_cjk: int, max_words: int) -> dict[str, Any]:
    errors: list[str] = []
    warnings: list[str] = []

    try:
        zf = zipfile.ZipFile(path)
    except (OSError, zipfile.BadZipFile) as exc:
        return {"file": str(path), "kind": "pptx", "ok": False, "errors": [f"Invalid PPTX ZIP archive: {exc}"], "warnings": []}

    with zf:
        infos = zf.infolist()
        if len(infos) > MAX_ZIP_ENTRIES:
            return {"file": str(path), "kind": "pptx", "ok": False, "errors": [f"ZIP entry count {len(infos)} exceeds safety cap ({MAX_ZIP_ENTRIES})."], "warnings": []}

        total_uncompressed = 0
        for info in infos:
            total_uncompressed += info.file_size
            parts = info.filename.replace("\\", "/").split("/")
            if info.filename.startswith(("/", "\\")) or ".." in parts:
                errors.append(f"Unsafe ZIP member path: {info.filename!r}")
            if info.filename.endswith((".xml", ".rels")) and info.file_size > MAX_XML_PART_BYTES:
                errors.append(f"XML part exceeds {MAX_XML_PART_BYTES} bytes cap: {info.filename}")
        if total_uncompressed > MAX_ZIP_TOTAL_BYTES:
            errors.append(f"Total uncompressed ZIP size ({total_uncompressed} bytes) exceeds safety cap ({MAX_ZIP_TOTAL_BYTES}).")
        if errors:
            return {"file": str(path), "kind": "pptx", "ok": False, "errors": errors, "warnings": warnings}

        bad_entry = zf.testzip()
        if bad_entry is not None:
            errors.append(f"Corrupt ZIP member: {bad_entry}")

        names = set(zf.namelist())
        for req in ("[Content_Types].xml", "ppt/presentation.xml"):
            if req not in names:
                errors.append(f"Missing required OOXML part: {req}")
        if errors:
            return {"file": str(path), "kind": "pptx", "ok": False, "errors": errors, "warnings": warnings}

        # Parse and cache every XML / rels part cleanly
        parsed_xml: dict[str, ET.Element] = {}
        for part in sorted(names):
            if part.endswith((".xml", ".rels")):
                try:
                    parsed_xml[part] = ET.fromstring(zf.read(part))
                except ET.ParseError as exc:
                    errors.append(f"Malformed XML in {part}: {exc}")

        pres_root = parsed_xml.get("ppt/presentation.xml")
        if pres_root is None:
            return {"file": str(path), "kind": "pptx", "ok": False, "errors": errors, "warnings": warnings}

        sld_sz = pres_root.find("p:sldSz", NS)
        cx, cx_ok = safe_int(sld_sz.attrib.get("cx") if sld_sz is not None else None)
        cy, cy_ok = safe_int(sld_sz.attrib.get("cy") if sld_sz is not None else None)
        if not cx_ok or not cy_ok or cx <= 0 or cy <= 0:
            errors.append("Invalid or missing slide dimensions (p:sldSz).")
        else:
            ratio = cx / cy
            if abs(ratio - (16.0 / 9.0)) > 0.03:
                warnings.append(f"Non-16:9 slide aspect ratio: {cx/914400:.3f}x{cy/914400:.3f} in (ratio={ratio:.3f}).")

        # Validate presentation.xml sldIdLst against presentation.xml.rels
        pres_rels = parsed_xml.get("ppt/_rels/presentation.xml.rels")
        sld_ids = pres_root.findall("p:sldIdLst/p:sldId", NS)
        if pres_rels is not None and sld_ids:
            pres_rel_map = {
                rel.attrib.get("Id", ""): rel.attrib.get("Target", "")
                for rel in pres_rels.findall("rel:Relationship", NS)
            }
            for sld_id in sld_ids:
                rid = sld_id.attrib.get(f"{{{NS['r']}}}id", "")
                if rid not in pres_rel_map:
                    errors.append(f"presentation.xml sldId references missing rId '{rid}'.")

        slide_parts = sorted(
            [n for n in names if re.fullmatch(r"ppt/slides/slide\d+\.xml", n)],
            key=slide_sort_key,
        )
        if not slide_parts:
            errors.append("PPTX contains zero slides.")

        notes_with_text = 0
        animated_slides = 0
        transition_slides = 0
        media_refs_checked = 0

        for s_idx, spart in enumerate(slide_parts, start=1):
            sroot = parsed_xml.get(spart)
            if sroot is None:
                continue
            if sroot.find(".//p:timing", NS) is not None:
                animated_slides += 1
            if sroot.find(".//p:transition", NS) is not None:
                transition_slides += 1

            rels_part = f"ppt/slides/_rels/{Path(spart).name}.rels"
            rel_targets: dict[str, str] = {}
            if rels_part not in names:
                warnings.append(f"Slide {s_idx} missing relationship file {rels_part}.")
            elif rels_part in parsed_xml:
                rroot = parsed_xml[rels_part]
                for rel in rroot.findall("rel:Relationship", NS):
                    rid = rel.attrib.get("Id", "")
                    target = rel.attrib.get("Target", "")
                    tmode = rel.attrib.get("TargetMode", "")
                    if tmode.lower() == "external":
                        norm_ext = normalize_uri(target)
                        if norm_ext.startswith(("javascript:", "vbscript:", "file:", "\\\\")):
                            errors.append(f"Slide {s_idx} disallowed external target in {rid}: {target!r}")
                        continue
                    decoded = decode_percent_path(target)
                    if decoded.startswith("/"):
                        resolved = posixpath.normpath(decoded.lstrip("/"))
                    else:
                        resolved = posixpath.normpath(posixpath.join("ppt/slides", decoded))
                    if resolved.startswith("..") or resolved not in names:
                        errors.append(f"Slide {s_idx} broken relationship {rid} -> {target} ({resolved})")
                    else:
                        rel_targets[rid] = resolved

                    if rel.attrib.get("Type", "").endswith("/notesSlide") and resolved in parsed_xml:
                        if extract_notes_body_text(parsed_xml[resolved]):
                            notes_with_text += 1

            for blip in sroot.findall(".//a:blip", NS):
                embed_id = blip.attrib.get(f"{{{NS['r']}}}embed")
                if embed_id:
                    media_refs_checked += 1
                    if embed_id not in rel_targets:
                        errors.append(f"Slide {s_idx} image blip references missing rId '{embed_id}'.")

            if cx > 0 and cy > 0:
                sp_tree = sroot.find("p:cSld/p:spTree", NS)
                if sp_tree is not None:
                    for child in list(sp_tree):
                        tag = child.tag.rsplit("}", 1)[-1]
                        if tag not in {"sp", "pic", "graphicFrame", "grpSp", "cxnSp"}:
                            continue
                        xfrm = child.find("p:spPr/a:xfrm", NS)
                        if xfrm is None:
                            xfrm = child.find("p:grpSpPr/a:xfrm", NS)
                        if xfrm is None:
                            xfrm = child.find("p:xfrm", NS)
                        if xfrm is None:
                            continue
                        off = xfrm.find("a:off", NS)
                        ext = xfrm.find("a:ext", NS)
                        if off is None or ext is None:
                            continue
                        ox, ok1 = safe_int(off.attrib.get("x"))
                        oy, ok2 = safe_int(off.attrib.get("y"))
                        ex, ok3 = safe_int(ext.attrib.get("cx"))
                        ey, ok4 = safe_int(ext.attrib.get("cy"))
                        if not (ok1 and ok2 and ok3 and ok4):
                            errors.append(f"Slide {s_idx} non-integer shape coordinates in <{tag}>.")
                            continue
                        if ex <= 0 or ey <= 0:
                            continue
                        if ox < -BOUND_TOL_EMU or oy < -BOUND_TOL_EMU or (ox + ex) > (cx + BOUND_TOL_EMU) or (oy + ey) > (cy + BOUND_TOL_EMU):
                            warnings.append(
                                f"Slide {s_idx} <{tag}> extends beyond canvas bounds: "
                                f"x={ox/914400:.2f}..{(ox+ex)/914400:.2f}in, y={oy/914400:.2f}..{(oy+ey)/914400:.2f}in"
                            )

            headline, paras = extract_pptx_slide_headline(sroot)
            if headline:
                too_long, detail = title_exceeds_budget(headline, max_cjk, max_words)
                if too_long:
                    warnings.append(f"Slide {s_idx} headline exceeds budget ({detail}): {headline[:60]!r}")
            if paras:
                joined = " ".join(paras)
                cjk_total = len(CJK_RE.findall(joined))
                word_total = len(joined.split())
                if cjk_total > 220 or (cjk_total < 20 and word_total > 160):
                    warnings.append(f"Slide {s_idx} high text density (cjk={cjk_total}, words={word_total}); consider splitting or visual simplification.")

        if slide_parts and notes_with_text == 0:
            warnings.append("PPTX has 0 slides with speaker notes body text.")

        return {
            "file": str(path),
            "kind": "pptx",
            "ok": not errors,
            "slides": len(slide_parts),
            "sizeInches": [round(cx / 914400, 3), round(cy / 914400, 3)] if cx > 0 and cy > 0 else [0, 0],
            "mediaRefsChecked": media_refs_checked,
            "notesSlidesWithText": notes_with_text,
            "animatedSlides": animated_slides,
            "transitionSlides": transition_slides,
            "errors": errors,
            "warnings": warnings,
        }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate HTML slide decks and PPTX presentations.")
    parser.add_argument("files", nargs="+", help="One or more .html or .pptx deck files.")
    parser.add_argument("--max-cjk-title", type=int, default=18, help="Warn if a Chinese slide title exceeds this character count (default 18).")
    parser.add_argument("--max-en-words", type=int, default=10, help="Warn if an English slide title exceeds this word count (default 10).")
    parser.add_argument("--strict", action="store_true", help="Fail (exit 1) if any warnings are present.")
    parser.add_argument("--format", choices=("text", "json"), default="text", help="Output format.")
    args = parser.parse_args(argv)

    reports: list[dict[str, Any]] = []
    for raw_path in args.files:
        p = Path(raw_path).resolve()
        if not p.is_file():
            reports.append({"file": str(p), "kind": "unknown", "ok": False, "errors": ["File does not exist."], "warnings": []})
            continue
        ext = p.suffix.lower()
        if ext in {".html", ".htm"}:
            rep = verify_html_deck(p, args.max_cjk_title, args.max_en_words)
        elif ext == ".pptx":
            rep = verify_pptx_deck(p, args.max_cjk_title, args.max_en_words)
        else:
            rep = {"file": str(p), "kind": ext, "ok": False, "errors": [f"Unsupported deck extension: {ext}"], "warnings": []}
        if args.strict and rep["warnings"]:
            rep["ok"] = False
        reports.append(rep)

    all_ok = all(r["ok"] for r in reports)
    if args.format == "json":
        print(json.dumps({"ok": all_ok, "reports": reports}, ensure_ascii=False, indent=2))
    else:
        for rep in reports:
            status = "PASS" if rep["ok"] else "FAIL"
            extra = f"slides={rep.get('slides', 0)}"
            if rep.get("kind") == "pptx":
                extra += f" notes={rep.get('notesSlidesWithText', 0)} anim={rep.get('animatedSlides', 0)} media={rep.get('mediaRefsChecked', 0)}"
            print(f"[{status}] {rep['file']} ({rep['kind']} | {extra})")
            for err in rep["errors"]:
                print(f"  ERROR: {err}")
            for warn in rep["warnings"]:
                print(f"  WARN:  {warn}")

    return 0 if all_ok else 1


if __name__ == "__main__":
    sys.exit(main())
