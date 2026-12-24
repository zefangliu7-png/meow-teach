#!/usr/bin/env python3
"""Zero-dependency OOXML assembler for 4K layered animated 16:9 PPTX decks.

Uses only the Python 3 standard library (zipfile, xml.etree.ElementTree, json).
Reads a layers_manifest.json directory produced by headless 4K transparent-layer
capture and assembles a native PowerPoint/WPS/Keynote-compatible .pptx archive
with exact EMU placement, Apple-deceleration entrance animations, subtle slide
transitions, and synchronized speaker notes.

Manifest schema (layers_manifest.json):
[
  {
    "slide": 1,
    "title": "Concise slide headline",
    "notes": "Speaker notes and timing cues",
    "base": "s01_base.png",
    "layers": [
      {
        "id": "title",
        "file": "s01_title.png",
        "box": [192, 180, 2600, 420],
        "anim": {"group": "entry", "kind": "rise", "delay": 0, "dur": 420, "offset": 0.018}
      }
    ]
  }
]
"""

from __future__ import annotations

import argparse
import datetime
import json
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape

sys.dont_write_bytecode = True

SLIDE_CX = 12192000  # 13.333 in (16:9 widescreen)
SLIDE_CY = 6858000   # 7.500 in
NOTES_CX = 6858000
NOTES_CY = 9144000

NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main"
NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main"
NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
NS_REL = "http://schemas.openxmlformats.org/package/2006/relationships"
NS_CT = "http://schemas.openxmlformats.org/package/2006/content-types"

REL_OFFICE_DOC = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument"
REL_CORE = "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties"
REL_APP = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties"
REL_SLIDE_MASTER = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster"
REL_SLIDE_LAYOUT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout"
REL_NOTES_MASTER = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster"
REL_NOTES_SLIDE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide"
REL_SLIDE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide"
REL_THEME = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme"
REL_PRES_PROPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps"
REL_VIEW_PROPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps"
REL_TABLE_STYLES = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles"
REL_IMAGE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"

ALLOWED_MEDIA_TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
}
CLICK_GROUP_RE = re.compile(r"^click([1-9]\d*)$")


def clean_xml_text(value: str) -> str:
    """Strip XML 1.0 illegal control characters while keeping tabs and newlines."""
    return "".join(ch for ch in value if ch in ("\t", "\n", "\r") or ch.isprintable())


def xml_text(value: str) -> str:
    return escape(clean_xml_text(value))


def xml_attr(value: str) -> str:
    return escape(clean_xml_text(value), {'"': "&quot;", "'": "&apos;"})


def resolve_safe_asset(layers_root: Path, rel_path: str) -> tuple[Path, str]:
    """Resolve an image asset strictly inside layers_root and validate its extension."""
    if not isinstance(rel_path, str) or not rel_path.strip():
        raise ValueError("Manifest asset path must be a non-empty string.")
    p = Path(rel_path)
    if p.is_absolute():
        raise ValueError(f"Absolute asset path is disallowed in manifest: {rel_path!r}")
    resolved = (layers_root / p).resolve()
    try:
        resolved.relative_to(layers_root)
    except ValueError as exc:
        raise ValueError(f"Asset path escapes layers directory: {rel_path!r}") from exc
    if not resolved.is_file():
        raise FileNotFoundError(f"Manifest asset file not found: {rel_path!r}")
    ext = resolved.suffix.lower()
    if ext not in ALLOWED_MEDIA_TYPES:
        raise ValueError(f"Unsupported media extension '{ext}' for {rel_path!r}")
    return resolved, ext


def xml_rels(items: list[tuple[str, str, str]]) -> bytes:
    lines = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', f'<Relationships xmlns="{NS_REL}">']
    for rid, rtype, target in items:
        lines.append(f'  <Relationship Id="{xml_attr(rid)}" Type="{xml_attr(rtype)}" Target="{xml_attr(target)}"/>')
    lines.append("</Relationships>")
    return "\n".join(lines).encode("utf-8")


def build_content_types(num_slides: int, media_exts: set[str]) -> bytes:
    lines = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        f'<Types xmlns="{NS_CT}">',
        '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
        '  <Default Extension="xml" ContentType="application/xml"/>',
    ]
    for ext in sorted(media_exts):
        lines.append(f'  <Default Extension="{ext.lstrip(".")}" ContentType="{ALLOWED_MEDIA_TYPES[ext]}"/>')
    lines.extend([
        '  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>',
        '  <Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/>',
        '  <Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/>',
        '  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>',
        '  <Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/>',
        '  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>',
        '  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>',
        '  <Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>',
        '  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
        '  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>',
    ])
    for i in range(1, num_slides + 1):
        lines.append(f'  <Override PartName="/ppt/slides/slide{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>')
        lines.append(f'  <Override PartName="/ppt/notesSlides/notesSlide{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>')
    lines.append("</Types>")
    return "\n".join(lines).encode("utf-8")


def build_core_xml(deck_title: str, author: str) -> bytes:
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"'
        ' xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/"'
        ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n'
        f"  <dc:title>{xml_text(deck_title)}</dc:title>\n"
        f"  <dc:creator>{xml_text(author)}</dc:creator>\n"
        f'  <dcterms:created xsi:type="dcterms:W3CDTF">{now}</dcterms:created>\n'
        f'  <dcterms:modified xsi:type="dcterms:W3CDTF">{now}</dcterms:modified>\n'
        "</cp:coreProperties>"
    ).encode("utf-8")


def build_app_xml(titles: list[str]) -> bytes:
    n = len(titles)
    titles_xml = "\n".join(f"      <vt:lpstr>{xml_text(t)}</vt:lpstr>" for t in titles)
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"'
        ' xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">\n'
        "  <Application>Microsoft Office PowerPoint</Application>\n"
        "  <PresentationFormat>Widescreen</PresentationFormat>\n"
        f"  <Slides>{n}</Slides>\n"
        f"  <Notes>{n}</Notes>\n"
        "  <HeadingPairs>\n"
        '    <vt:vector size="2" baseType="variant">\n'
        "      <vt:variant><vt:lpstr>Slide Titles</vt:lpstr></vt:variant>\n"
        f"      <vt:variant><vt:i4>{n}</vt:i4></vt:variant>\n"
        "    </vt:vector>\n"
        "  </HeadingPairs>\n"
        "  <TitlesOfParts>\n"
        f'    <vt:vector size="{n}" baseType="lpstr">\n'
        f"{titles_xml}\n"
        "    </vt:vector>\n"
        "  </TitlesOfParts>\n"
        "</Properties>"
    ).encode("utf-8")


def build_presentation_xml(num_slides: int) -> bytes:
    sld_ids = "\n".join(f'    <p:sldId id="{255 + i}" r:id="rId{i + 1}"/>' for i in range(1, num_slides + 1))
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<p:presentation xmlns:a="{NS_A}" xmlns:r="{NS_R}" xmlns:p="{NS_P}" saveSubsetFonts="1">\n'
        '  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>\n'
        f'  <p:notesMasterIdLst><p:notesMasterId r:id="rId{num_slides + 2}"/></p:notesMasterIdLst>\n'
        f"  <p:sldIdLst>\n{sld_ids}\n  </p:sldIdLst>\n"
        f'  <p:sldSz cx="{SLIDE_CX}" cy="{SLIDE_CY}"/>\n'
        f'  <p:notesSz cx="{NOTES_CX}" cy="{NOTES_CY}"/>\n'
        '  <p:defaultTextStyle><a:defPPr><a:defRPr lang="zh-CN"/></a:defPPr></p:defaultTextStyle>\n'
        "</p:presentation>"
    ).encode("utf-8")


def build_theme_xml() -> bytes:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<a:theme xmlns:a="{NS_A}" name="Minimal Deck Theme">\n'
        "  <a:themeElements>\n"
        '    <a:clrScheme name="Minimal">\n'
        '      <a:dk1><a:srgbClr val="1D1D1F"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>\n'
        '      <a:dk2><a:srgbClr val="141517"/></a:dk2><a:lt2><a:srgbClr val="F5F5F7"/></a:lt2>\n'
        '      <a:accent1><a:srgbClr val="0071E3"/></a:accent1><a:accent2><a:srgbClr val="D9480F"/></a:accent2>\n'
        '      <a:accent3><a:srgbClr val="354A59"/></a:accent3><a:accent4><a:srgbClr val="9A4326"/></a:accent4>\n'
        '      <a:accent5><a:srgbClr val="64D2FF"/></a:accent5><a:accent6><a:srgbClr val="6E6E73"/></a:accent6>\n'
        '      <a:hlink><a:srgbClr val="0071E3"/></a:hlink><a:folHlink><a:srgbClr val="6E6E73"/></a:folHlink>\n'
        "    </a:clrScheme>\n"
        '    <a:fontScheme name="Minimal">\n'
        '      <a:majorFont><a:latin typeface="Helvetica Neue"/><a:ea typeface="PingFang SC"/><a:cs typeface=""/></a:majorFont>\n'
        '      <a:minorFont><a:latin typeface="Helvetica Neue"/><a:ea typeface="PingFang SC"/><a:cs typeface=""/></a:minorFont>\n'
        "    </a:fontScheme>\n"
        '    <a:fmtScheme name="Minimal">\n'
        '      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>\n'
        '      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>\n'
        "      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>\n"
        '      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>\n'
        "    </a:fmtScheme>\n"
        "  </a:themeElements>\n"
        "</a:theme>"
    ).encode("utf-8")


def build_slide_master_xml() -> bytes:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<p:sldMaster xmlns:a="{NS_A}" xmlns:r="{NS_R}" xmlns:p="{NS_P}">\n'
        "  <p:cSld><p:spTree>"
        '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
        '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
        "</p:spTree></p:cSld>\n"
        '  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>\n'
        '  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>\n'
        '  <p:txStyles>'
        '<p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="4400"/></a:lvl1pPr></p:titleStyle>'
        '<p:bodyStyle><a:lvl1pPr algn="l"><a:defRPr sz="2400"/></a:lvl1pPr></p:bodyStyle>'
        '<p:otherStyle><a:defPPr><a:defRPr lang="zh-CN"/></a:defPPr></p:otherStyle>'
        "</p:txStyles>\n"
        "</p:sldMaster>"
    ).encode("utf-8")


def build_slide_layout_xml() -> bytes:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<p:sldLayout xmlns:a="{NS_A}" xmlns:r="{NS_R}" xmlns:p="{NS_P}" type="blank" preserve="1">\n'
        '  <p:cSld name="Blank"><p:spTree>'
        '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
        '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
        "</p:spTree></p:cSld>\n"
        "  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>\n"
        "</p:sldLayout>"
    ).encode("utf-8")


def build_notes_master_xml() -> bytes:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<p:notesMaster xmlns:a="{NS_A}" xmlns:r="{NS_R}" xmlns:p="{NS_P}">\n'
        "  <p:cSld><p:spTree>"
        '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
        '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
        '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr>'
        '<p:spPr><a:xfrm><a:off x="381000" y="685800"/><a:ext cx="6096000" cy="3429000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:sp>'
        '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>'
        '<p:spPr><a:xfrm><a:off x="381000" y="4343400"/><a:ext cx="6096000" cy="4114800"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>'
        '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="zh-CN"/></a:p></p:txBody></p:sp>'
        "</p:spTree></p:cSld>\n"
        '  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>\n'
        '  <p:notesStyle><a:lvl1pPr marL="0" algn="l"><a:defRPr sz="1200"/></a:lvl1pPr></p:notesStyle>\n'
        "</p:notesMaster>"
    ).encode("utf-8")


def build_notes_slide_xml(note_text: str) -> bytes:
    paras = []
    for line in (note_text or "").split("\n"):
        if line.strip():
            paras.append(f'<a:p><a:r><a:rPr lang="zh-CN" sz="1200" dirty="0"/><a:t>{xml_text(line)}</a:t></a:r></a:p>')
        else:
            paras.append('<a:p><a:endParaRPr lang="zh-CN" sz="1200"/></a:p>')
    body = "\n".join(paras) if paras else '<a:p><a:endParaRPr lang="zh-CN" sz="1200"/></a:p>'
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<p:notes xmlns:a="{NS_A}" xmlns:r="{NS_R}" xmlns:p="{NS_P}">\n'
        "  <p:cSld><p:spTree>"
        '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
        '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
        '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>'
        '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/>'
        f"<p:txBody><a:bodyPr/><a:lstStyle/>{body}</p:txBody></p:sp>"
        "</p:spTree></p:cSld>\n"
        "  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>\n"
        "</p:notes>"
    ).encode("utf-8")


class TimingBuilder:
    """OOXML entrance animation builder with Apple-like deceleration (decel=85000)."""

    WIPE_MAP = {
        "wipe_right": ("8", "wipe(right)"),
        "wipe_left": ("2", "wipe(left)"),
        "wipe_up": ("4", "wipe(up)"),
        "wipe_down": ("1", "wipe(down)"),
    }

    def __init__(self) -> None:
        self.next_id = 3
        self.bld_spids: list[int] = []

    def alloc(self) -> int:
        val = self.next_id
        self.next_id += 1
        return val

    def _set_visible(self, spid: int) -> str:
        cid = self.alloc()
        return (
            f'<p:set><p:cBhvr><p:cTn id="{cid}" dur="1" fill="hold">'
            f'<p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>'
            f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl>'
            "<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst>"
            '</p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>'
        )

    def make_effect(self, spid: int, kind: str, node_type: str, delay: int, dur: int, offset: float = 0.018) -> str:
        if kind == "none":
            return ""
        if delay < 0 or dur <= 0:
            raise ValueError(f"Invalid animation timing (delay={delay}, dur={dur}); require delay >= 0 and dur > 0.")
        eid = self.alloc()
        self.bld_spids.append(spid)
        vis = self._set_visible(spid)
        if kind in self.WIPE_MAP:
            subtype, flt = self.WIPE_MAP[kind]
            fid = self.alloc()
            return (
                f'<p:par><p:cTn id="{eid}" presetID="22" presetClass="entr" presetSubtype="{subtype}" fill="hold" grpId="0" nodeType="{node_type}">'
                f'<p:stCondLst><p:cond delay="{delay}"/></p:stCondLst><p:childTnLst>{vis}'
                f'<p:animEffect transition="in" filter="{flt}"><p:cBhvr><p:cTn id="{fid}" dur="{dur}"/>'
                f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>'
                "</p:childTnLst></p:cTn></p:par>"
            )
        if kind in ("rise", "slide_right", "slide_left"):
            aid, fid = self.alloc(), self.alloc()
            if kind == "rise":
                subtype, attr, start_expr = "8", "ppt_y", f"#ppt_y+{offset:.3f}"
            elif kind == "slide_right":
                # Moves rightward from slightly left of final x into place
                subtype, attr, start_expr = "8", "ppt_x", f"#ppt_x-{offset:.3f}"
            else:
                # Moves leftward from slightly right of final x into place
                subtype, attr, start_expr = "2", "ppt_x", f"#ppt_x+{offset:.3f}"
            end_expr = f"#{attr}"
            fade_dur = max(180, int(dur * 0.68))
            return (
                f'<p:par><p:cTn id="{eid}" presetID="42" presetClass="entr" presetSubtype="{subtype}" fill="hold" grpId="0" nodeType="{node_type}">'
                f'<p:stCondLst><p:cond delay="{delay}"/></p:stCondLst><p:childTnLst>{vis}'
                f'<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base">'
                f'<p:cTn id="{aid}" dur="{dur}" decel="85000" fill="hold"/>'
                f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl>'
                f"<p:attrNameLst><p:attrName>{attr}</p:attrName></p:attrNameLst></p:cBhvr>"
                f'<p:tavLst><p:tav tm="0"><p:val><p:strVal val="{start_expr}"/></p:val></p:tav>'
                f'<p:tav tm="100000"><p:val><p:strVal val="{end_expr}"/></p:val></p:tav></p:tavLst></p:anim>'
                f'<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{fid}" dur="{fade_dur}"/>'
                f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>'
                "</p:childTnLst></p:cTn></p:par>"
            )
        if kind == "fade":
            fid = self.alloc()
            return (
                f'<p:par><p:cTn id="{eid}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold" grpId="0" nodeType="{node_type}">'
                f'<p:stCondLst><p:cond delay="{delay}"/></p:stCondLst><p:childTnLst>{vis}'
                f'<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{fid}" dur="{dur}"/>'
                f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>'
                "</p:childTnLst></p:cTn></p:par>"
            )
        raise ValueError(f"Unsupported animation kind: {kind!r}")

    def wrap_group(self, is_click: bool, effect_xmls: list[str]) -> str:
        effs = [e for e in effect_xmls if e]
        if not effs:
            return ""
        oid, mid = self.alloc(), self.alloc()
        outer_delay = "indefinite" if is_click else "0"
        inner = "\n".join(effs)
        return (
            f'<p:par><p:cTn id="{oid}" fill="hold"><p:stCondLst><p:cond delay="{outer_delay}"/></p:stCondLst>'
            f'<p:childTnLst><p:par><p:cTn id="{mid}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst>'
            f"<p:childTnLst>{inner}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>"
        )

    def finalize(self, group_xmls: list[str]) -> str:
        groups = [g for g in group_xmls if g]
        if not groups:
            return ""
        unique_blds = list(dict.fromkeys(self.bld_spids))
        blds = "".join(f'<p:bldP spid="{sp}" grpId="0"/>' for sp in unique_blds)
        return (
            '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">'
            '<p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq">'
            f"<p:childTnLst>{''.join(groups)}</p:childTnLst></p:cTn>"
            '<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>'
            '<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst>'
            f"</p:seq></p:childTnLst></p:cTn></p:par></p:tnLst><p:bldLst>{blds}</p:bldLst></p:timing>"
        )


def px_box_to_emu(box: Any, width_px: int, height_px: int) -> tuple[int, int, int, int]:
    if not isinstance(box, list) or len(box) != 4 or not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in box):
        raise ValueError(f"Layer box must be a 4-number list [x0, y0, x1, y1], got: {box!r}")
    x0, y0, x1, y1 = box
    if not (0 <= x0 < x1 <= width_px and 0 <= y0 < y1 <= height_px):
        raise ValueError(f"Layer box {box!r} out of canvas bounds ({width_px}x{height_px}) or inverted.")
    ex = round(x0 / width_px * SLIDE_CX)
    ey = round(y0 / height_px * SLIDE_CY)
    ecx = max(1, round((x1 - x0) / width_px * SLIDE_CX))
    ecy = max(1, round((y1 - y0) / height_px * SLIDE_CY))
    return ex, ey, ecx, ecy


def build_slide_xml(entry: dict[str, Any], s_num: int, width_px: int, height_px: int) -> bytes:
    title = str(entry.get("title") or f"Slide {s_num}")
    pics = [
        f'<p:pic><p:nvPicPr><p:cNvPr id="2" name="P{s_num:02d}_Base" descr="{xml_attr(title)}"/>'
        '<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>'
        '<p:blipFill><a:blip r:embed="rId3"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>'
        f'<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{SLIDE_CX}" cy="{SLIDE_CY}"/></a:xfrm>'
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>'
    ]

    entry_items: list[tuple[int, dict[str, Any]]] = []
    click_groups: dict[int, list[tuple[int, dict[str, Any]]]] = {}

    for idx, layer in enumerate(entry.get("layers", [])):
        spid = 3 + idx
        rid = f"rId{4 + idx}"
        ex, ey, ecx, ecy = px_box_to_emu(layer.get("box"), width_px, height_px)
        lid = str(layer.get("id", f"layer{idx + 1}"))
        pics.append(
            f'<p:pic><p:nvPicPr><p:cNvPr id="{spid}" name="P{s_num:02d}_{xml_attr(lid)}" descr="{xml_attr(title + " " + lid)}"/>'
            '<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>'
            f'<p:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>'
            f'<p:spPr><a:xfrm><a:off x="{ex}" y="{ey}"/><a:ext cx="{ecx}" cy="{ecy}"/></a:xfrm>'
            '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>'
        )
        anim = layer.get("anim") or {}
        kind = str(anim.get("kind", "none"))
        if kind == "none":
            continue
        gname = str(anim.get("group", "static"))
        if gname == "static":
            continue
        if gname == "entry":
            entry_items.append((spid, anim))
        else:
            cm = CLICK_GROUP_RE.match(gname)
            if not cm:
                raise ValueError(f"Unsupported animation group {gname!r}; expected 'static', 'entry', or 'click<N>'.")
            click_groups.setdefault(int(cm.group(1)), []).append((spid, anim))

    tb = TimingBuilder()
    group_xmls: list[str] = []

    ordered_groups: list[tuple[bool, list[tuple[int, dict[str, Any]]]]] = []
    if entry_items:
        ordered_groups.append((False, entry_items))
    for click_idx in sorted(click_groups):
        ordered_groups.append((True, click_groups[click_idx]))

    for is_click, raw_items in ordered_groups:
        items = sorted(raw_items, key=lambda item: int(item[1].get("delay", 0)))
        effs = [
            tb.make_effect(
                spid=spid,
                kind=str(anim.get("kind", "fade")),
                node_type="clickEffect" if (is_click and pos == 0) else "withEffect",
                delay=int(anim.get("delay", 0)),
                dur=int(anim.get("dur", 360)),
                offset=float(anim.get("offset", 0.018)),
            )
            for pos, (spid, anim) in enumerate(items)
        ]
        group_xmls.append(tb.wrap_group(is_click=is_click, effect_xmls=effs))

    trans_xml = '<p:transition spd="fast"><p:fade/></p:transition>' if s_num > 1 else ""
    timing_xml = tb.finalize(group_xmls)
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<p:sld xmlns:a="{NS_A}" xmlns:r="{NS_R}" xmlns:p="{NS_P}">'
        f'<p:cSld name="{xml_attr(title)}"><p:spTree>'
        '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
        '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
        f'{"".join(pics)}</p:spTree></p:cSld>'
        f"<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>{trans_xml}{timing_xml}</p:sld>"
    ).encode("utf-8")


def assemble_layered_pptx(
    layers_dir: Path,
    out_pptx: Path,
    deck_title: str = "Presentation Deck",
    author: str = "Author",
    width_px: int = 3840,
    height_px: int = 2160,
) -> Path:
    if width_px <= 0 or height_px <= 0:
        raise ValueError(f"Canvas dimensions must be positive integers, got {width_px}x{height_px}.")

    layers_root = layers_dir.resolve()
    manifest_path = layers_root / "layers_manifest.json"
    manifest: list[dict[str, Any]] = json.loads(manifest_path.read_text(encoding="utf-8"))
    if not isinstance(manifest, list) or not manifest:
        raise ValueError("layers_manifest.json must be a non-empty JSON list of slides.")

    # Pre-validate all assets and assign canonical deduplicated OPC media names.
    media_map: dict[Path, str] = {}
    media_exts: set[str] = set()
    resolved_slides: list[tuple[dict[str, Any], str, list[str]]] = []

    def register_asset(rel: str) -> str:
        resolved, ext = resolve_safe_asset(layers_root, rel)
        media_exts.add(ext)
        if resolved not in media_map:
            media_map[resolved] = f"media_{len(media_map) + 1:03d}{ext}"
        return media_map[resolved]

    for idx, entry in enumerate(manifest, start=1):
        if not isinstance(entry, dict):
            raise ValueError(f"Slide entry #{idx} must be a JSON object.")
        base_part = register_asset(str(entry.get("base", "")))
        layer_parts = [register_asset(str(lyr.get("file", ""))) for lyr in entry.get("layers", [])]
        resolved_slides.append((entry, base_part, layer_parts))

    n = len(manifest)
    titles = [str(item.get("title") or f"Slide {item.get('slide', idx)}") for idx, item in enumerate(manifest, start=1)]
    clean_out = out_pptx.with_name(unicodedata.normalize("NFC", out_pptx.name))
    clean_out.parent.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(clean_out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        z.writestr("[Content_Types].xml", build_content_types(n, media_exts))
        z.writestr("_rels/.rels", xml_rels([
            ("rId1", REL_OFFICE_DOC, "ppt/presentation.xml"),
            ("rId2", REL_CORE, "docProps/core.xml"),
            ("rId3", REL_APP, "docProps/app.xml"),
        ]))
        z.writestr("docProps/core.xml", build_core_xml(deck_title, author))
        z.writestr("docProps/app.xml", build_app_xml(titles))
        z.writestr("ppt/presentation.xml", build_presentation_xml(n))

        pres_rels = [("rId1", REL_SLIDE_MASTER, "slideMasters/slideMaster1.xml")]
        for i in range(1, n + 1):
            pres_rels.append((f"rId{i + 1}", REL_SLIDE, f"slides/slide{i}.xml"))
        pres_rels.extend([
            (f"rId{n + 2}", REL_NOTES_MASTER, "notesMasters/notesMaster1.xml"),
            (f"rId{n + 3}", REL_PRES_PROPS, "presProps.xml"),
            (f"rId{n + 4}", REL_VIEW_PROPS, "viewProps.xml"),
            (f"rId{n + 5}", REL_THEME, "theme/theme1.xml"),
            (f"rId{n + 6}", REL_TABLE_STYLES, "tableStyles.xml"),
        ])
        z.writestr("ppt/_rels/presentation.xml.rels", xml_rels(pres_rels))
        z.writestr("ppt/presProps.xml", f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentationPr xmlns:a="{NS_A}" xmlns:r="{NS_R}" xmlns:p="{NS_P}"/>'.encode("utf-8"))
        z.writestr("ppt/viewProps.xml", f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:viewPr xmlns:a="{NS_A}" xmlns:r="{NS_R}" xmlns:p="{NS_P}"/>'.encode("utf-8"))
        z.writestr("ppt/tableStyles.xml", f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:tblStyleLst xmlns:a="{NS_A}" def="{{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}}"/>'.encode("utf-8"))
        z.writestr("ppt/theme/theme1.xml", build_theme_xml())
        z.writestr("ppt/slideMasters/slideMaster1.xml", build_slide_master_xml())
        z.writestr("ppt/slideMasters/_rels/slideMaster1.xml.rels", xml_rels([
            ("rId1", REL_SLIDE_LAYOUT, "../slideLayouts/slideLayout1.xml"),
            ("rId2", REL_THEME, "../theme/theme1.xml"),
        ]))
        z.writestr("ppt/slideLayouts/slideLayout1.xml", build_slide_layout_xml())
        z.writestr("ppt/slideLayouts/_rels/slideLayout1.xml.rels", xml_rels([
            ("rId1", REL_SLIDE_MASTER, "../slideMasters/slideMaster1.xml"),
        ]))
        z.writestr("ppt/notesMasters/notesMaster1.xml", build_notes_master_xml())
        z.writestr("ppt/notesMasters/_rels/notesMaster1.xml.rels", xml_rels([
            ("rId1", REL_THEME, "../theme/theme1.xml"),
        ]))

        for src_path, canonical_name in media_map.items():
            z.writestr(f"ppt/media/{canonical_name}", src_path.read_bytes())

        for idx, (entry, base_part, layer_parts) in enumerate(resolved_slides, start=1):
            srels = [
                ("rId1", REL_SLIDE_LAYOUT, "../slideLayouts/slideLayout1.xml"),
                ("rId2", REL_NOTES_SLIDE, f"../notesSlides/notesSlide{idx}.xml"),
                ("rId3", REL_IMAGE, f"../media/{base_part}"),
            ]
            for l_idx, media_name in enumerate(layer_parts):
                srels.append((f"rId{4 + l_idx}", REL_IMAGE, f"../media/{media_name}"))

            z.writestr(f"ppt/slides/slide{idx}.xml", build_slide_xml(entry, idx, width_px, height_px))
            z.writestr(f"ppt/slides/_rels/slide{idx}.xml.rels", xml_rels(srels))
            z.writestr(f"ppt/notesSlides/notesSlide{idx}.xml", build_notes_slide_xml(str(entry.get("notes") or "")))
            z.writestr(f"ppt/notesSlides/_rels/notesSlide{idx}.xml.rels", xml_rels([
                ("rId1", REL_NOTES_MASTER, "../notesMasters/notesMaster1.xml"),
                ("rId2", REL_SLIDE, f"../slides/slide{idx}.xml"),
            ]))

    with zipfile.ZipFile(clean_out) as z:
        bad = z.testzip()
        if bad is not None:
            raise RuntimeError(f"Corrupt ZIP entry in generated PPTX: {bad}")
        for part in z.namelist():
            if part.endswith((".xml", ".rels")):
                ET.fromstring(z.read(part))
    return clean_out


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Assemble a 4K layered animated 16:9 PPTX from layers_manifest.json.")
    parser.add_argument("layers_dir", help="Directory containing layers_manifest.json and PNG layers.")
    parser.add_argument("output_pptx", help="Output .pptx file path.")
    parser.add_argument("--title", default="Presentation Deck", help="Document title metadata.")
    parser.add_argument("--author", default="Author", help="Document author metadata.")
    parser.add_argument("--width-px", type=int, default=3840, help="Captured canvas width in pixels.")
    parser.add_argument("--height-px", type=int, default=2160, help="Captured canvas height in pixels.")
    args = parser.parse_args(argv)

    out = assemble_layered_pptx(
        Path(args.layers_dir).resolve(),
        Path(args.output_pptx).resolve(),
        deck_title=args.title,
        author=args.author,
        width_px=args.width_px,
        height_px=args.height_px,
    )
    print(f"Built valid PPTX: {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
