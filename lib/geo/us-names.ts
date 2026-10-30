// Nomes dos estados americanos pela sigla ISO 3166-2 usada no banco ("US-TX").
export const US_STATE_NAMES: Record<string, string> = {
  "US-AL": "Alabama", "US-AK": "Alaska", "US-AZ": "Arizona", "US-AR": "Arkansas", "US-CA": "California", "US-CO": "Colorado", "US-CT": "Connecticut",
  "US-DE": "Delaware", "US-DC": "District of Columbia", "US-FL": "Florida", "US-GA": "Georgia", "US-HI": "Hawaii", "US-ID": "Idaho", "US-IL": "Illinois",
  "US-IN": "Indiana", "US-IA": "Iowa", "US-KS": "Kansas", "US-KY": "Kentucky", "US-LA": "Louisiana", "US-ME": "Maine", "US-MD": "Maryland",
  "US-MA": "Massachusetts", "US-MI": "Michigan", "US-MN": "Minnesota", "US-MS": "Mississippi", "US-MO": "Missouri", "US-MT": "Montana", "US-NE": "Nebraska",
  "US-NV": "Nevada", "US-NH": "New Hampshire", "US-NJ": "New Jersey", "US-NM": "New Mexico", "US-NY": "New York", "US-NC": "North Carolina",
  "US-ND": "North Dakota", "US-OH": "Ohio", "US-OK": "Oklahoma", "US-OR": "Oregon", "US-PA": "Pennsylvania", "US-RI": "Rhode Island",
  "US-SC": "South Carolina", "US-SD": "South Dakota", "US-TN": "Tennessee", "US-TX": "Texas", "US-UT": "Utah", "US-VT": "Vermont", "US-VA": "Virginia",
  "US-WA": "Washington", "US-WV": "West Virginia", "US-WI": "Wisconsin", "US-WY": "Wyoming",
};

export const US_UFS = Object.keys(US_STATE_NAMES);

export const US_CAM = { lat: 39.5, lng: -98.35, zoom: 4.1 };

/** Centro geográfico aproximado de cada estado americano, para a câmera ao vivo. */
export const US_STATE_CAM: Record<string, { lat: number; lng: number; zoom: number }> = {
  "US-AL": { lat: 32.81, lng: -86.79, zoom: 6.6 }, "US-AK": { lat: 64.20, lng: -153.37, zoom: 4.4 }, "US-AZ": { lat: 34.27, lng: -111.66, zoom: 6.3 },
  "US-AR": { lat: 34.97, lng: -92.37, zoom: 6.8 }, "US-CA": { lat: 37.17, lng: -119.75, zoom: 5.6 }, "US-CO": { lat: 39.00, lng: -105.54, zoom: 6.4 },
  "US-CT": { lat: 41.62, lng: -72.73, zoom: 8.0 }, "US-DE": { lat: 38.99, lng: -75.51, zoom: 8.2 }, "US-DC": { lat: 38.91, lng: -77.04, zoom: 10.4 },
  "US-FL": { lat: 27.66, lng: -81.52, zoom: 6.4 }, "US-GA": { lat: 32.64, lng: -83.44, zoom: 6.5 }, "US-HI": { lat: 20.80, lng: -156.5, zoom: 6.5 },
  "US-ID": { lat: 44.39, lng: -114.66, zoom: 6.0 }, "US-IL": { lat: 40.12, lng: -89.15, zoom: 6.4 }, "US-IN": { lat: 39.85, lng: -86.26, zoom: 6.8 },
  "US-IA": { lat: 42.07, lng: -93.50, zoom: 6.6 }, "US-KS": { lat: 38.50, lng: -98.32, zoom: 6.5 }, "US-KY": { lat: 37.53, lng: -85.30, zoom: 6.6 },
  "US-LA": { lat: 31.08, lng: -92.00, zoom: 6.6 }, "US-ME": { lat: 45.25, lng: -69.23, zoom: 6.6 }, "US-MD": { lat: 39.06, lng: -76.80, zoom: 7.6 },
  "US-MA": { lat: 42.26, lng: -71.81, zoom: 7.6 }, "US-MI": { lat: 44.31, lng: -85.60, zoom: 6.2 }, "US-MN": { lat: 46.28, lng: -94.31, zoom: 6.0 },
  "US-MS": { lat: 32.74, lng: -89.68, zoom: 6.7 }, "US-MO": { lat: 38.36, lng: -92.46, zoom: 6.5 }, "US-MT": { lat: 47.05, lng: -109.63, zoom: 5.8 },
  "US-NE": { lat: 41.50, lng: -99.68, zoom: 6.3 }, "US-NV": { lat: 39.33, lng: -116.63, zoom: 6.0 }, "US-NH": { lat: 43.68, lng: -71.58, zoom: 7.4 },
  "US-NJ": { lat: 40.19, lng: -74.67, zoom: 7.6 }, "US-NM": { lat: 34.42, lng: -106.11, zoom: 6.3 }, "US-NY": { lat: 42.95, lng: -75.53, zoom: 6.4 },
  "US-NC": { lat: 35.56, lng: -79.39, zoom: 6.6 }, "US-ND": { lat: 47.45, lng: -100.47, zoom: 6.4 }, "US-OH": { lat: 40.29, lng: -82.79, zoom: 6.7 },
  "US-OK": { lat: 35.57, lng: -97.51, zoom: 6.5 }, "US-OR": { lat: 43.93, lng: -120.55, zoom: 6.2 }, "US-PA": { lat: 40.88, lng: -77.80, zoom: 6.6 },
  "US-RI": { lat: 41.67, lng: -71.58, zoom: 9.0 }, "US-SC": { lat: 33.92, lng: -80.90, zoom: 7.0 }, "US-SD": { lat: 44.44, lng: -100.23, zoom: 6.4 },
  "US-TN": { lat: 35.86, lng: -86.35, zoom: 6.6 }, "US-TX": { lat: 31.48, lng: -99.33, zoom: 5.6 }, "US-UT": { lat: 39.31, lng: -111.67, zoom: 6.3 },
  "US-VT": { lat: 44.07, lng: -72.66, zoom: 7.6 }, "US-VA": { lat: 37.52, lng: -78.85, zoom: 6.6 }, "US-WA": { lat: 47.38, lng: -120.45, zoom: 6.4 },
  "US-WV": { lat: 38.64, lng: -80.62, zoom: 7.0 }, "US-WI": { lat: 44.62, lng: -89.99, zoom: 6.4 }, "US-WY": { lat: 43.00, lng: -107.55, zoom: 6.2 },
};
