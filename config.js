// Site settings. Edit these before you deploy.
window.AT_CONFIG = {
  // Name shown in the header and browser tab
  siteName: "Accessible Tracks NZ",

  // The track list, built every week by .github/workflows/refresh-data.yml
  dataUrl: "data/tracks.json",

  // DOC's track records, read live each visit to catch new closures.
  closuresUrl: "https://services1.arcgis.com/3JjYDyG3oajxU6HO/ArcGIS/rest/services/DOC_Tracks_Open_Data/FeatureServer/0/query",

  // Where "Report a problem" and "Feedback" go.
  // Option A (recommended): a form endpoint that accepts JSON POSTs, e.g. Formspree
  //   ("https://formspree.io/f/xxxxxxx"). This is the same form the Mobility Parking app
  //   uses; reports from this site have "[Tracks]" at the start of the subject.
  reportFormUrl: "https://formspree.io/f/mnpvzrkk",
  reportFormExtra: { app: "Accessible Tracks NZ" },
  // Option B: an email address. Used when reportFormUrl is empty.
  reportEmail: "",

  // "Go to a region" list
  regions: [
    ["Northland", -35.6, 174.0, 8], ["Auckland", -36.85, 174.76, 9], ["Waikato", -37.8, 175.4, 8], ["Bay of Plenty", -38.1, 176.6, 8],
    ["Gisborne", -38.5, 177.9, 8], ["Hawke's Bay", -39.5, 176.7, 8], ["Taranaki", -39.3, 174.2, 9], ["Manawatū-Whanganui", -39.8, 175.6, 8],
    ["Wellington", -41.1, 175.2, 9], ["Tasman and Nelson", -41.3, 172.8, 8], ["Marlborough", -41.6, 173.7, 8], ["West Coast", -42.5, 171.4, 7.5],
    ["Canterbury", -43.5, 171.9, 7.5], ["Otago", -45.2, 169.8, 7.5], ["Southland and Fiordland", -45.6, 167.9, 7.5], ["Stewart Island / Rakiura", -46.95, 168.0, 10]
  ],

  // Map tiles. OpenStreetMap's own tiles are fine for light use; switch to a
  // provider with a key (MapTiler, Stadia, Thunderforest) if traffic grows.
  tiles: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19
  }
};
