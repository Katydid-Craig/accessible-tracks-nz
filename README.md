# Accessible Tracks NZ

A fast, phone-friendly map of wheelchair-accessible and easy walking tracks in New Zealand. For each track it shows the DOC grade, length, time, open or closed, and, where OpenStreetMap has them, the surface, any steps, and accessible toilets and mobility parking nearby.

It's a static site, built the same way as Mobility Parking NZ: plain HTML, CSS and JavaScript, with no server or database.

## What's in the folder

| File | What it does |
|---|---|
| `index.html` | The page |
| `app.js` | The map, list, filters, Near me, track details and reporting |
| `style.css` | The look, for phone and desktop, in light and dark mode |
| `config.js` | **The settings you edit**: where reports go, map tiles, regions |
| `data/tracks.json` | The track list. Rebuilt every week by GitHub (see below). Don't edit it by hand |
| `scripts/build-data.mjs` | Builds `data/tracks.json` from DOC and OpenStreetMap |
| `.github/workflows/refresh-data.yml` | Runs the build every Monday morning and saves the result |
| `manifest.webmanifest`, `icons/` | Let people install it to their phone home screen |
| `sw.js` | Keeps the app and the last track list working with a weak signal or none |
| `privacy.html` | The privacy statement |
| `vendor/` | Leaflet 1.9.4 and its marker clustering add-on 1.5.3 |
| `netlify.toml` | Hosting settings and security headers. If you add an outside service, add it to the Content-Security-Policy line |

## Where the data comes from

| What | Source | Licence |
|---|---|---|
| Walks, descriptions, photos, grades, links | DOC, `DOC_Walking_Experiences` layer (the walks on doc.govt.nz) | CC BY 4.0 |
| Wheelchair category, open or closed | DOC, `DOC_Tracks_Open_Data` layer (DOC's track records, refreshed weekly) | CC BY 4.0 |
| Surface, steps, slope, width, toilets, mobility parking | OpenStreetMap, via the Overpass API | ODbL |

- **Wheelchair accessible** = DOC grades the walk *Easiest* (easy access), or its track records class it as *Easy access (wheelchair)*.
- **Easy walk** = DOC grades it *Easy*. Well formed, but may have steps.
- DOC moved to new track grades on 2 December 2026. Its open data still uses the old names, so the app does too. The definitions of the easiest grade didn't change.
- DOC marks the walks layer as deprecated (last updated December 2025). It still works, and the track records layer is current. When DOC publishes a replacement, point `WEB` in `scripts/build-data.mjs` at it.
- Closures are also checked live from DOC's track records each time someone opens the site.
- Each DOC track record is matched to the website walk it is part of by location. Track records that match no walk are listed on their own, with their DOC names tidied up.
- The track list doesn't include council tracks yet.

## Updating

This repository is linked to Netlify: every change pushed to `main` goes live within about a minute.

- **Track data:** nothing to do. GitHub rebuilds it every Monday morning. To rebuild now, go to **Actions → Refresh track data → Run workflow**.
- **App changes:** commit to `main`, and change `V` at the top of `sw.js` (for example to `at-v2`) so that phones pick up the new version promptly.

## Reports and feedback

Set `reportFormUrl` in `config.js`. It currently uses the same Formspree form as Mobility Parking NZ, and reports from this site start their subject with `[Tracks]`. To keep them separate, create a second form in Formspree and paste its URL in.
