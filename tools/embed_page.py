"""Embeds apps-script/page.html into apps-script/Code.gs (between the PAGE markers).

Run after editing page.html:  python3 tools/embed_page.py
Code.gs stays a single file that parents paste into the Apps Script editor.
"""
import pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent.parent
page = (root / "apps-script/page.html").read_text(encoding="utf-8")
if "`" in page or "${" in page:
    sys.exit("page.html must not contain backticks or ${ (it is embedded in a JS template string)")
code_path = root / "apps-script/Code.gs"
code = code_path.read_text(encoding="utf-8")
block = "// PAGE-START (generated from page.html by tools/embed_page.py)\nconst PAGE_HTML = String.raw`" + page + "`;\n// PAGE-END"
if "// PAGE-START" in code:
    code = re.sub(r"// PAGE-START.*?// PAGE-END", lambda m: block, code, flags=re.S)
else:
    code = code.rstrip() + "\n\n" + block + "\n"
code_path.write_text(code, encoding="utf-8")
print("embedded", len(page), "chars")
