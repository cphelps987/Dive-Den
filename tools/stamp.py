"""Run before publishing: python3 tools/stamp.py
Adds a short code to each script and style address in index.html. The code changes when the file
changes, so visitors' browsers never mix a new page with an old saved script."""
import hashlib, pathlib, re

root = pathlib.Path(__file__).resolve().parent.parent
page = root / 'index.html'

def stamp(m):
    return f'{m[1]}{m[2]}?v={hashlib.sha256((root / m[2]).read_bytes()).hexdigest()[:8]}"'

page.write_text(re.sub(r'((?:src|href)=")((?:assets|vendor)/[^"?]+\.(?:js|css))(?:\?v=\w+)?"', stamp, page.read_text()))
