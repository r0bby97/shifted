# Shifted

Webseite für **Shifted – Glutenfrei leben, aber wie?!**, das Magazin über Zöliakie und Glutenunverträglichkeit für junge Menschen.

- `site/` – erster Entwurf der Startseite (statisches HTML, interaktiver Weizenfeld-Hero). Öffnen: `site/index.html` im Browser.
- `tools/shifted_index.py` – Volltextsuche über das Quellmaterial in `~/shifted` (PDFs seitenweise, Adobe-XD-Texte, Dateiinventar).
  ```
  python3 tools/shifted_index.py build
  python3 tools/shifted_index.py search "toaster"
  ```
- `docs/materialanalyse.md` – Überblick über das Quellmaterial.

Das Quellmaterial selbst (ca. 25 GB) liegt nicht im Repo.
