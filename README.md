# Shifted

Webseite für **Shifted – Glutenfrei leben, aber wie?!**, das Magazin über Zöliakie und Glutenunverträglichkeit für junge Menschen.

- `site/` – Entwurf der Startseite: 3D-Weizenfeld im Abendlicht (three.js, `site/feld.js`), die Halme weichen dem Zeiger aus. Lokal ansehen: `cd site && python3 -m http.server`, dann http://localhost:8000 (direkt als Datei geöffnet lädt das Modul nicht).
- `tools/shifted_index.py` – Volltextsuche über das Quellmaterial in `~/shifted` (PDFs seitenweise, Adobe-XD-Texte, Dateiinventar).
  ```
  python3 tools/shifted_index.py build
  python3 tools/shifted_index.py search "toaster"
  ```
- `docs/materialanalyse.md` – Überblick über das Quellmaterial.

Das Quellmaterial selbst (ca. 25 GB) liegt nicht im Repo.
