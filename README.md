# Shifted

Webseite für **Shifted – Glutenfrei leben, aber wie?!**, das Magazin über Zöliakie und Glutenunverträglichkeit für junge Menschen.

- `site/` – Entwurf der Startseite: Weizenfeld im Abendlicht in 3D. `halm-geo.js` baut einen Halm nach echter Anatomie (Studie: `halm.html`), `feld.js` setzt daraus das Feld zusammen: echte Halme vorn, daraus gerenderte Halmbüschel als Bildkarten dahinter, Himmel mit Wolken und Hügeln. Ältere Entwürfe: `v1.html` (gezeichnet), `v2.html` (3D Abendlicht), `v3.html` (3D Mittag). Lokal ansehen: `cd site && python3 -m http.server`, dann http://localhost:8000.
- `tools/shifted_index.py` – Volltextsuche über das Quellmaterial in `~/shifted` (PDFs seitenweise, Adobe-XD-Texte, Dateiinventar).
  ```
  python3 tools/shifted_index.py build
  python3 tools/shifted_index.py search "toaster"
  ```
- `docs/materialanalyse.md` – Überblick über das Quellmaterial.

Das Quellmaterial selbst (ca. 25 GB) liegt nicht im Repo.
