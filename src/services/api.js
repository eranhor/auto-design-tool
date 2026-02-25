/**
 * ApiService for retrieving property data in NSW.
 */

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const NSW_CADASTRE_URL = '/nsw-spatial/server/rest/services/NSW_Land_Parcel_Property_Theme/MapServer/identify';
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

/**
 * Helper to check if a feature (Point or start of way) is inside a polygon.
 */
function isFeatureInLot(feature, polygonCoords) {
  try {
    if (!polygonCoords || !Array.isArray(polygonCoords) || polygonCoords.length < 3) return false;

    let point = null;
    const geom = feature?.geometry;
    if (!geom || !geom.coordinates) return false;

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
    let inside = false;

    for (let i = 0, j = polygonCoords.length - 1; i < polygonCoords.length; j = i++) {
      const p1 = polygonCoords[i];
      const p2 = polygonCoords[j];

      if (!p1 || !p2 || !Array.isArray(p1) || !Array.isArray(p2)) continue;

      const xi = p1[0], yi = p1[1];
      const xj = p2[0], yj = p2[1];

      const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }

    return inside;
  } catch (e) {
    return false;
  }
}

const memCache = new Map();

async function withCache(key, fetcher) {
  if (memCache.has(key)) return memCache.get(key);

  try {
    const cached = sessionStorage.getItem('irri_' + key);
    if (cached) {
      const data = JSON.parse(cached);
      memCache.set(key, data);
      return data;
    }
  } catch (e) { }

  const data = await fetcher();
  memCache.set(key, data);

  try {
    sessionStorage.setItem('irri_' + key, JSON.stringify(data));
  } catch (e) { }

  return data;
}

export const ApiService = {
  async geocodeAddress(address) {
    // 1. Try NSW Geocoded Addressing for exact rooftop coordinates (far more accurate than Nominatim)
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
        const response = await fetch(url);
        return await response.json();
      });

      if (gData && gData.features && gData.features.length > 0) {
        // Return first highly confident match
        const geom = gData.features[0].geometry;
        return { lat: geom.y, lon: geom.x, address: gData.features[0].attributes.address };
      }
    } catch (e) {
      console.warn("NSW Geocoder failed, falling back to Nominatim", e);
    }

    // 2. Fallback to Nominatim
    const params = new URLSearchParams({
      'q': `${address}, NSW, Australia`,
      'format': 'json',
      'limit': '1'
    });
    const url = `${NOMINATIM_URL}?${params}`;

    const data = await withCache(`geo_${address}`, async () => {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'IrriPlanAuto/1.0'
        }
      });
      return await response.json();
    });

    if (data && data.length > 0) {
      const result = data[0];
      return {
        lat: parseFloat(result.lat),
        lon: parseFloat(result.lon),
        address: result.display_name
      };
    }

    throw new Error('Address not found');
  },

  async fetchLotBoundary(lat, lon, address = '') {
    const params = new URLSearchParams({
      'f': 'json',
      'geometryType': 'esriGeometryPoint',
      'geometry': JSON.stringify({ x: lon, y: lat, spatialReference: { wkid: 4326 } }),
      'sr': '4326',
      'layers': 'visible:3,8,9,10,12', // WaterFeature, Lot, Easement, PropertyFragment, Property
      'tolerance': '15',
      'mapExtent': `${lon - 0.01},${lat - 0.01},${lon + 0.01},${lat + 0.01}`,
      'imageDisplay': '1000,1000,96',
      'returnGeometry': 'true',
      'outSR': '4326'
    });
    const url = `${NSW_CADASTRE_URL}?${params}`;

    try {
      const data = await withCache(`lot_${lat}_${lon}`, async () => {
        const response = await fetch(url);
        return await response.json();
      });

      if (data.results && data.results.length > 0) {
        const houseNumMatch = (address || '').match(/\b\d+\b/);
        const houseNum = houseNumMatch ? houseNumMatch[0] : null;

        let bestMatch = null;

        if (houseNum) {
          const addressWords = (address || '').toUpperCase().split(/[\s,]+/);
          // Prioritize Property (12) so we can verify the address string
          const sortedResults = [...data.results].sort((a, b) => b.layerId - a.layerId);

          bestMatch = sortedResults.find(r => {
            const isHouseMatch = (r.attributes.housenumber == houseNum) ||
              (r.attributes.housenumberfirst == houseNum) ||
              (r.attributes.lotnumber == houseNum);

            if (!isHouseMatch) return false;

            // If this layer has an address string, ensure it matches at least the primary street name
            if (r.attributes.address) {
              const apiAddr = r.attributes.address.toUpperCase();
              const primaryStreetWord = addressWords.find(w =>
                w.length > 2 &&
                w !== 'STREET' && w !== 'ROAD' && w !== 'AVENUE' && w !== 'ST' && w !== 'RD' && w !== 'AVE' &&
                w !== 'NSW' && w !== 'AUSTRALIA'
              );
              if (primaryStreetWord && !apiAddr.includes(primaryStreetWord)) {
                return false; // reject if it's "7 SMITH ST" but we searched "7 ARTHUR ST"
              }
            }

            return true;
          });
        }

        // Fallback
        if (!bestMatch) {
          const priority = [12, 10, 8];
          for (const id of priority) {
            bestMatch = data.results.find(r => r.layerId === id);
            if (bestMatch) break;
          }
        }

        const lot = bestMatch || data.results[0];
        const targetGeom = lot.geometry?.rings;
        if (!targetGeom) return null;

        // Ensure lot is the first element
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
      }
    } catch (error) {
      console.error('Error fetching lot boundary:', error);
    }
    return null;
  },

  async fetchBuildings(lat, lon, lotBoundary = null, radius = 250) {
    const query = `
      [out:json][timeout:25];
      (
        way(around:${radius},${lat},${lon});
        relation(around:${radius},${lat},${lon});
        node["natural"="tree"](around:${radius},${lat},${lon});
      );
      out geom;
    `;
    const url = `${OVERPASS_URL}?data=${encodeURIComponent(query)}`;

    try {
      const data = await withCache(`osm_${lat}_${lon}_${radius}`, async () => {
        const resp = await fetch(url);
        return await resp.json();
      });

      const features = [];
      if (data && data.elements && Array.isArray(data.elements)) {
        let polygonCoords = null;
        if (lotBoundary) {
          if (lotBoundary.type === 'Feature' && lotBoundary.geometry && lotBoundary.geometry.coordinates) {
            polygonCoords = lotBoundary.geometry.coordinates[0];
          } else if (lotBoundary.type === 'FeatureCollection' && Array.isArray(lotBoundary.features) && lotBoundary.features[0]) {
            polygonCoords = lotBoundary.features[0].geometry?.coordinates?.[0];
          }
        }

        for (const el of data.elements) {
          try {
            if (!el || !el.tags) continue;
            if (el.tags.highway || el.tags.power === 'minor_line') continue;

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
                if (!isFeatureInLot(feature, polygonCoords)) continue;
              }
              features.push(feature);
            }
          } catch (innerErr) {
            // Silently skip malformed OSM elements
          }
        }
      }
      return { type: 'FeatureCollection', features };
    } catch (error) {
      console.error('fetchBuildings error:', error);
      return { type: 'FeatureCollection', features: [] };
    }
  }
};
