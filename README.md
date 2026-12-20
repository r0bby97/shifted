# Shifted

Webseite für **Shifted – Glutenfrei leben, aber wie?!**, das Magazin über Zöliakie und Glutenunverträglichkeit für junge Menschen.

- `site/` – Entwurf der Startseite: echtes Weizenfeld-Video (Pexels, „A Golden Wheat Field under a Clear Blue Sky“ von Kmeel.com, Pexels-Lizenz) als WebGL-Textur in `site/feld.js`; wo der Zeiger durchfährt, werden die Halme zur Seite gedrückt. Ältere Entwürfe: `v1.html` (gezeichnet), `v2.html` (3D Abendlicht), `v3.html` (3D Mittag). Lokal ansehen: `cd site && python3 -m http.server`, dann http://localhost:8000.
- `tools/shifted_index.py` – Volltextsuche über das Quellmaterial in `~/shifted` (PDFs seitenweise, Adobe-XD-Texte, Dateiinventar).
  ```
  python3 tools/shifted_index.py build
  python3 tools/shifted_index.py search "toaster"
  ```
- `docs/materialanalyse.md` – Überblick über das Quellmaterial.

Das Quellmaterial selbst (ca. 25 GB) liegt nicht im Repo.
