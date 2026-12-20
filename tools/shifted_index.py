#!/usr/bin/env python3
"""Shifted-Materialindex: durchsuchbarer Volltextindex über den Shifted-Ordner.

  python3 shifted_index.py build  [--root ~/shifted] [--db shifted.db]
  python3 shifted_index.py search "toaster"          # Volltext (FTS5-Syntax: "a b", a OR b, präfix*)
  python3 shifted_index.py page   <datei> <seite>    # ganzen Text einer Seite ausgeben
  python3 shifted_index.py files  [muster]           # Dateiinventar (z. B. files .psd, files chamäleon)
  python3 shifted_index.py stats

Liest PDFs seitenweise (pdftotext, poppler) und Texte aus Adobe-XD-Dateien.
InDesign/PSD/Bilder kommen nur ins Dateiinventar (kein Text auslesbar).
"""
import argparse, hashlib, json, os, sqlite3, subprocess, sys, unicodedata, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
DEF_ROOT = os.path.expanduser("~/shifted")
DEF_DB = os.path.join(HERE, "shifted.db")  # in .gitignore


def nfc(s):  # Dateinamen liegen teils in NFD vor (ö = o + ¨)
    return unicodedata.normalize("NFC", s)


def pdf_pages(path):
    out = subprocess.run(["pdftotext", "-layout", path, "-"], capture_output=True, text=True, errors="replace")
    pages = out.stdout.split("\f")
    if pages and not pages[-1].strip():
        pages = pages[:-1]
    return [" ".join(p.split()) for p in pages]


def xd_texts(path):
    """Ein Eintrag je Artboard: Name + alle Textebenen."""
    res = []
    with zipfile.ZipFile(path) as z:
        names = {}
        try:
            for c in json.loads(z.read("manifest"))["children"]:
                if c.get("name") == "artwork":
                    names = {a["path"]: a.get("name", a["path"]) for a in c["children"]}
        except (KeyError, ValueError):
            pass
        for n in z.namelist():
            if not n.endswith("graphicContent.agc"):
                continue
            txt = []

            def walk(o):
                if isinstance(o, dict):
                    if o.get("type") == "text":
                        txt.append(o.get("text", {}).get("rawText", ""))
                    for v in o.values():
                        walk(v)
                elif isinstance(o, list):
                    for v in o:
                        walk(v)

            walk(json.loads(z.read(n)))
            if txt:
                res.append(names.get(n.split("/")[1], n) + ": " + " | ".join(" ".join(t.split()) for t in txt))
    return res


def md5(path):
    h = hashlib.md5()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def build(root, db):
    if os.path.exists(db):
        os.remove(db)
    con = sqlite3.connect(db)
    con.executescript("""
        CREATE TABLE files(path TEXT PRIMARY KEY, ext TEXT, size INTEGER, dup_of TEXT);
        CREATE VIRTUAL TABLE pages USING fts5(path UNINDEXED, page UNINDEXED, text, tokenize='unicode61 remove_diacritics 0');
    """)
    seen, n_pages = {}, 0
    for d, ds, fs in os.walk(root):
        ds[:] = [x for x in ds if not os.path.exists(os.path.join(d, x, ".git"))]  # eigenes Repo (z. B. ~/shifted/web) nicht mitindizieren
        for f in sorted(fs):
            p = os.path.join(d, f)
            rel = nfc(os.path.relpath(p, root))
            ext = os.path.splitext(f)[1].lower().lstrip(".")
            size = os.path.getsize(p)
            dup = None
            if ext in ("pdf", "xd"):
                h = md5(p)
                dup = seen.get(h)
                seen.setdefault(h, rel)
                if not dup:
                    try:
                        texts = pdf_pages(p) if ext == "pdf" else xd_texts(p)
                    except Exception as e:  # kaputte Datei: im Inventar lassen, weitermachen
                        print("  übersprungen:", rel, e, file=sys.stderr)
                        texts = []
                    for i, t in enumerate(texts, 1):
                        if t:
                            con.execute("INSERT INTO pages VALUES(?,?,?)", (rel, i, t))
                            n_pages += 1
            con.execute("INSERT INTO files VALUES(?,?,?,?)", (rel, ext, size, dup))
    con.commit()
    nf = con.execute("SELECT count(*) FROM files").fetchone()[0]
    print(f"Index gebaut: {nf} Dateien, {n_pages} Textseiten -> {db}")


def search(db, q, limit):
    con = sqlite3.connect(db)
    rows = con.execute(
        "SELECT path, page, snippet(pages, 2, '[', ']', ' … ', 16) FROM pages WHERE pages MATCH ? ORDER BY rank LIMIT ?",
        (q, limit)).fetchall()
    for path, page, snip in rows:
        print(f"{path}  S.{page}\n    {snip}")
    print(f"({len(rows)} Treffer)")


def page(db, path, n):
    con = sqlite3.connect(db)
    r = con.execute("SELECT text FROM pages WHERE path LIKE ? AND page=?", (f"%{nfc(path)}%", n)).fetchone()
    print(r[0] if r else "nicht gefunden")


def files(db, pat):
    con = sqlite3.connect(db)
    for path, ext, size, dup in con.execute(
            "SELECT * FROM files WHERE path LIKE ? ORDER BY path", (f"%{nfc(pat)}%",)):
        print(f"{size/1048576:8.1f} MB  {path}" + (f"   (= Duplikat von {dup})" if dup else ""))


def stats(db):
    con = sqlite3.connect(db)
    for ext, n, s in con.execute("SELECT ext, count(*), sum(size) FROM files GROUP BY ext ORDER BY 3 DESC"):
        print(f"{ext or '-':6} {n:5}  {s/1073741824:6.2f} GB")


def selftest():
    import tempfile
    with tempfile.TemporaryDirectory() as t:
        os.makedirs(os.path.join(t, "r", "x"))
        with zipfile.ZipFile(os.path.join(t, "r", "x", "a.xd"), "w") as z:
            z.writestr("manifest", json.dumps({"children": [{"name": "artwork", "children": [{"path": "artboard-1", "name": "start"}]}]}))
            z.writestr("artwork/artboard-1/graphics/graphicContent.agc",
                       json.dumps({"children": [{"type": "text", "text": {"rawText": "Glutenfreie Pommes"}}]}))
        with zipfile.ZipFile(os.path.join(t, "r", "x", "b.xd"), "w") as z:  # gleicher Inhalt -> Duplikat
            for n in ("manifest", "artwork/artboard-1/graphics/graphicContent.agc"):
                z.writestr(n, zipfile.ZipFile(os.path.join(t, "r", "x", "a.xd")).read(n))
        db = os.path.join(t, "t.db")
        build(os.path.join(t, "r"), db)
        con = sqlite3.connect(db)
        hits = con.execute("SELECT path, text FROM pages WHERE pages MATCH 'pommes'").fetchall()
        assert hits == [("x/a.xd", "start: Glutenfreie Pommes")], hits
        assert con.execute("SELECT dup_of FROM files WHERE path='x/b.xd'").fetchone()[0] == "x/a.xd"
    print("Selbsttest ok")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["build", "search", "page", "files", "stats", "selftest"])
    ap.add_argument("args", nargs="*")
    ap.add_argument("--root", default=DEF_ROOT)
    ap.add_argument("--db", default=DEF_DB)
    ap.add_argument("-n", type=int, default=20, help="max. Treffer")
    a = ap.parse_args()
    if a.cmd == "build":
        build(os.path.expanduser(a.root), a.db)
    elif a.cmd == "selftest":
        selftest()
    elif not os.path.exists(a.db):
        sys.exit("Kein Index – erst 'build' ausführen.")
    elif a.cmd == "search":
        search(a.db, " ".join(a.args), a.n)
    elif a.cmd == "page":
        page(a.db, a.args[0], int(a.args[1]))
    elif a.cmd == "files":
        files(a.db, a.args[0] if a.args else "")
    else:
        stats(a.db)
