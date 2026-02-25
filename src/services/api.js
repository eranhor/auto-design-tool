/**
 * ApiService for retrieving property data in NSW.
 * Provides logging callbacks so the UI can show activity in real-time.
 */

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const NSW_CADASTRE_URL = '/nsw-spatial/server/rest/services/NSW_Land_Parcel_Property_Theme/MapServer/identify';

// Multiple Overpass mirrors for failover when the primary is overloaded
const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
];

/** Fetch with AbortController timeout */
async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...options, signal: controller.signal });
    return resp;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Helper to check if a feature (Point or start of way) is inside a polygon.
 */
function isFeatureInLot(feature, polygonCoords, bbox) {
  try {
    if (!polygonCoords || !Array.isArray(polygonCoords) || polygonCoords.length < 3) return false;

    const geom = feature?.geometry;
    if (!geom || !geom.coordinates) return false;

    let point = null;
    if (geom.type === 'Point') {
      point = geom.coordinates;
    } else if (geom.type === 'Polygon') {
      const ring = geom.coordinates[0];
      point = (ring && ring.length > 0) ? ring[0] : null;
    } else if (geom.type === 'LineString') {
      point = geom.coordinates[0];
    }

    if (!point || !Array.isArray(point) || point.length < 2) return false;

    const x = point[0];
    const y = point[1];

    // Rapid bounding box exit
    if (bbox) {
      const [bx1, by1, bx2, by2] = bbox;
      if (x < bx1 || x > bx2 || y < by1 || y > by2) return false;
    }

    // Ray casting
    let inside = false;
    for (let i = 0, j = polygonCoords.length - 1; i < polygonCoords.length; j = i++) {
      const xi = polygonCoords[i][0], yi = polygonCoords[i][1];
      const xj = polygonCoords[j][0], yj = polygonCoords[j][1];
      const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  } catch (e) {
    return false;
  }
}

function computeBBox(coords) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of coords) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  return [minX, minY, maxX, maxY];
}

// ---- Cache ----
const memCache = new Map();

async function withCache(key, fetcher, bypassCache = false) {
  if (!bypassCache && memCache.has(key)) return memCache.get(key);

  if (!bypassCache) {
    try {
      const cached = sessionStorage.getItem('irri_' + key);
      if (cached) {
        const data = JSON.parse(cached);
        memCache.set(key, data);
        return data;
      }
    } catch (e) { }
  }

  const data = await fetcher();
  memCache.set(key, data);

  try {
    sessionStorage.setItem('irri_' + key, JSON.stringify(data));
  } catch (e) { }

  return data;
}

/** Clear all cached data for a given lat/lon coordinate */
function bustCache(lat, lon) {
  const prefixes = [`lot_${lat}_${lon}`, `osm_${lat}_${lon}`];
  for (const key of [...memCache.keys()]) {
    if (prefixes.some(p => key.startsWith(p))) {
      memCache.delete(key);
      try { sessionStorage.removeItem('irri_' + key); } catch (e) { }
    }
  }
}

// Default no-op logger
const noop = () => { };

export const ApiService = {
  async geocodeAddress(address, { log = noop, bypassCache = false } = {}) {
    // 1. Try NSW Geocoded Addressing (rooftop accuracy)
    log('🔍 Geocoding via NSW Spatial Services...');
    const t0 = performance.now();
    try {
      const gData = await withCache(`nsw_geo_${address}`, async () => {
        const houseNumMatch = address.match(/\b\d+\b/);
        const houseNum = houseNumMatch ? houseNumMatch[0] : null;
        const words = address.toUpperCase().split(/[\s,]+/).filter(w =>
          w.length > 2 && !['NSW', 'AUSTRALIA', 'ST', 'STREET', 'RD', 'ROAD', 'AVE', 'AVENUE', 'DR', 'DRIVE', 'PL', 'PLACE', 'CT', 'COURT'].includes(w)
        );

        let whereClause = "1=1";
        if (houseNum) {
          whereClause += ` AND housenumber='${houseNum}'`;
        }
        words.forEach(w => {
          whereClause += ` AND address LIKE '%${w}%'`;
        });

        const params = new URLSearchParams({
          'f': 'json',
          'where': whereClause,
          'outFields': 'address',
          'returnGeometry': 'true',
          'outSR': '4326'
        });
        const url = `/nsw-spatial/server/rest/services/NSW_Geocoded_Addressing_Theme/MapServer/1/query?${params}`;
        const response = await fetchWithTimeout(url, {}, 15000);
        return await response.json();
      }, bypassCache);

      if (gData && gData.features && gData.features.length > 0) {
        const geom = gData.features[0].geometry;
        const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
        log(`✅ NSW geocode found (${elapsed}s) → ${gData.features[0].attributes.address}`);
        return { lat: geom.y, lon: geom.x, address: gData.features[0].attributes.address };
      }
      log(`⚠️ NSW geocode returned 0 results, falling back to Nominatim...`);
    } catch (e) {
      const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
      log(`⚠️ NSW geocoder failed after ${elapsed}s, trying Nominatim...`);
    }

    // 2. Fallback to Nominatim
    const t1 = performance.now();
    const params = new URLSearchParams({
      'q': `${address}, NSW, Australia`,
      'format': 'json',
      'limit': '1'
    });
    const url = `${NOMINATIM_URL}?${params}`;

    const data = await withCache(`geo_${address}`, async () => {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'IrriPlanAuto/1.0' }
      });
      return await response.json();
    }, bypassCache);

    if (data && data.length > 0) {
      const result = data[0];
      const elapsed = ((performance.now() - t1) / 1000).toFixed(1);
      log(`✅ Nominatim geocode OK (${elapsed}s)`);
      return {
        lat: parseFloat(result.lat),
        lon: parseFloat(result.lon),
        address: result.display_name
      };
    }

    throw new Error('Address not found');
  },

  async fetchLotBoundary(lat, lon, address = '', { log = noop, bypassCache = false } = {}) {
    log('📐 Fetching lot boundary from NSW Cadastre...');
    const t0 = performance.now();

    const params = new URLSearchParams({
      'f': 'json',
      'geometryType': 'esriGeometryPoint',
      'geometry': JSON.stringify({ x: lon, y: lat, spatialReference: { wkid: 4326 } }),
      'sr': '4326',
      'layers': 'visible:3,8,9,10,12',
      'tolerance': '15',
      'mapExtent': `${lon - 0.01},${lat - 0.01},${lon + 0.01},${lat + 0.01}`,
      'imageDisplay': '1000,1000,96',
      'returnGeometry': 'true',
      'outSR': '4326'
    });
    const url = `${NSW_CADASTRE_URL}?${params}`;

    try {
      const data = await withCache(`lot_${lat}_${lon}`, async () => {
        const response = await fetchWithTimeout(url, {}, 15000);
        return await response.json();
      }, bypassCache);

      const elapsed = ((performance.now() - t0) / 1000).toFixed(1);

      if (data.results && data.results.length > 0) {
        log(`✅ Cadastre returned ${data.results.length} features (${elapsed}s)`);

        const houseNumMatch = (address || '').match(/\b\d+\b/);
        const houseNum = houseNumMatch ? houseNumMatch[0] : null;
        let bestMatch = null;

        if (houseNum) {
          const addressWords = (address || '').toUpperCase().split(/[\s,]+/);
          const sortedResults = [...data.results].sort((a, b) => b.layerId - a.layerId);

          bestMatch = sortedResults.find(r => {
            const isHouseMatch = (r.attributes.housenumber == houseNum) ||
              (r.attributes.housenumberfirst == houseNum) ||
              (r.attributes.lotnumber == houseNum);
            if (!isHouseMatch) return false;

            if (r.attributes.address) {
              const apiAddr = r.attributes.address.toUpperCase();
              const primaryStreetWord = addressWords.find(w =>
                w.length > 2 &&
                w !== 'STREET' && w !== 'ROAD' && w !== 'AVENUE' && w !== 'ST' && w !== 'RD' && w !== 'AVE' &&
                w !== 'NSW' && w !== 'AUSTRALIA'
              );
              if (primaryStreetWord && !apiAddr.includes(primaryStreetWord)) return false;
            }
            return true;
          });
        }

        if (!bestMatch) {
          const priority = [12, 10, 8];
          for (const id of priority) {
            bestMatch = data.results.find(r => r.layerId === id);
            if (bestMatch) break;
          }
        }

        const lot = bestMatch || data.results[0];
        const targetGeom = lot.geometry?.rings;
        if (!targetGeom) {
          log(`❌ Matched lot has no geometry rings`);
          return null;
        }

        const relevantFeatures = [lot, ...data.results.filter(r => {
          if (r === lot) return false;
          return [3, 9, 10].includes(r.layerId);
        })];

        return {
          type: 'FeatureCollection',
          features: relevantFeatures.map(f => ({
            type: 'Feature',
            geometry: { type: 'Polygon', coordinates: f.geometry.rings || [] },
            properties: { ...f.attributes, layerId: f.layerId, layerName: f.layerName }
          }))
        };
      } else {
        log(`⚠️ No lot features found at this location (${elapsed}s)`);
      }
    } catch (error) {
      const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
      log(`❌ Cadastre fetch failed after ${elapsed}s: ${error.message}`);
    }
    return null;
  },

  async fetchBuildings(lat, lon, lotBoundary = null, { log = noop, bypassCache = false, radius = 150 } = {}) {
    log(`🏗️ Fetching structures from OpenStreetMap (${radius}m radius)...`);
    const t0 = performance.now();

    // Targeted query: only relevant feature types
    const query = `
      [out:json][timeout:25];
      (
        way["building"](around:${radius},${lat},${lon});
        way["leisure"](around:${radius},${lat},${lon});
        way["landuse"~"grass|meadow|forest"](around:${radius},${lat},${lon});
        way["natural"~"water|scrub"](around:${radius},${lat},${lon});
        way["barrier"](around:${radius},${lat},${lon});
        way["man_made"](around:${radius},${lat},${lon});
        way["waterway"](around:${radius},${lat},${lon});
        way["amenity"~"swimming_pool|parking"](around:${radius},${lat},${lon});
        relation["building"](around:${radius},${lat},${lon});
        node["natural"="tree"](around:${radius},${lat},${lon});
      );
      out geom;
    `;
    const encodedQuery = encodeURIComponent(query);

    // Try each mirror in order until one succeeds
    async function fetchFromMirrors() {
      for (let i = 0; i < OVERPASS_MIRRORS.length; i++) {
        const mirror = OVERPASS_MIRRORS[i];
        const mirrorName = new URL(mirror).hostname;
        try {
          if (i > 0) log(`🔄 Retrying with mirror: ${mirrorName}...`);
          const resp = await fetchWithTimeout(`${mirror}?data=${encodedQuery}`, {}, 20000);
          if (resp.ok) {
            return await resp.json();
          }
          log(`⚠️ ${mirrorName} returned ${resp.status}, trying next...`);
        } catch (err) {
          const reason = err.name === 'AbortError' ? 'timeout (20s)' : err.message;
          log(`⚠️ ${mirrorName} failed: ${reason}${i < OVERPASS_MIRRORS.length - 1 ? ', trying next...' : ''}`);
        }
      }
      throw new Error('All Overpass mirrors failed');
    }

    try {
      const data = await withCache(`osm_${lat}_${lon}_${radius}`, fetchFromMirrors, bypassCache);

      const fetchElapsed = ((performance.now() - t0) / 1000).toFixed(1);
      const totalElements = data?.elements?.length || 0;
      log(`📦 Overpass returned ${totalElements} elements (${fetchElapsed}s)`);

      const features = [];
      if (data && data.elements && Array.isArray(data.elements)) {
        let polygonCoords = null;
        let bbox = null;
        if (lotBoundary) {
          if (lotBoundary.type === 'Feature' && lotBoundary.geometry && lotBoundary.geometry.coordinates) {
            polygonCoords = lotBoundary.geometry.coordinates[0];
          } else if (lotBoundary.type === 'FeatureCollection' && Array.isArray(lotBoundary.features) && lotBoundary.features[0]) {
            polygonCoords = lotBoundary.features[0].geometry?.coordinates?.[0];
          }
          if (polygonCoords) bbox = computeBBox(polygonCoords);
        }

        let skippedNoTags = 0;
        let skippedOutsideLot = 0;

        for (const el of data.elements) {
          try {
            if (!el || !el.tags) { skippedNoTags++; continue; }

            let geometry = null;
            if (el.type === 'node') {
              geometry = { type: 'Point', coordinates: [el.lon, el.lat] };
            } else if (el.type === 'way' && Array.isArray(el.geometry)) {
              const nodes = el.nodes || [];
              const isArea = nodes.length > 2 && nodes[0] === nodes[nodes.length - 1];
              const coords = el.geometry.map(g => (g && typeof g.lon === 'number') ? [g.lon, g.lat] : null).filter(c => c !== null);

              if (coords.length > 0) {
                geometry = {
                  type: (el.tags.building || isArea) ? 'Polygon' : 'LineString',
                  coordinates: (el.tags.building || isArea) ? [coords] : coords
                };
              }
            }

            if (geometry) {
              const feature = { type: 'Feature', geometry, properties: { id: el.id, ...el.tags } };
              if (polygonCoords && Array.isArray(polygonCoords)) {
                if (!isFeatureInLot(feature, polygonCoords, bbox)) { skippedOutsideLot++; continue; }
              }
              features.push(feature);
            }
          } catch (innerErr) {
            // skip malformed
          }
        }

        const buildings = features.filter(f => f.properties.building);
        const trees = features.filter(f => f.properties.natural === 'tree');
        const other = features.length - buildings.length - trees.length;

        log(`✅ Processed: ${buildings.length} buildings, ${trees.length} trees, ${other} other features`);
        if (skippedNoTags > 0) log(`   ↳ ${skippedNoTags} elements had no tags (skipped)`);
        if (skippedOutsideLot > 0) log(`   ↳ ${skippedOutsideLot} elements outside lot boundary (filtered)`);
        if (buildings.length === 0) {
          log(`⚠️ No buildings found — OSM may lack coverage here. Try Satellite view to verify.`);
        }
      }
      return { type: 'FeatureCollection', features };
    } catch (error) {
      const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
      log(`❌ All Overpass attempts failed after ${elapsed}s: ${error.message}`);
      return { type: 'FeatureCollection', features: [] };
    }
  },

  bustCache
};
