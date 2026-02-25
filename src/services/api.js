/**
 * ApiService for retrieving property data in NSW.
 */

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const NSW_CADASTRE_URL = 'https://portal.spatial.nsw.gov.au/server/rest/services/NSW_Land_Parcel_Property_Theme/MapServer/identify';
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

export const ApiService = {
  /**
   * Geocodes an address string to coordinates using Nominatim.
   */
  async geocodeAddress(address) {
    const params = new URLSearchParams({
      'q': `${address}, NSW, Australia`,
      'format': 'json',
      'limit': '1'
    });

    const response = await fetch(`${NOMINATIM_URL}?${params}`, {
      headers: { 'User-Agent': 'IrriPlanAuto/1.0' }
    });
    const data = await response.json();
    console.log('Geocode result:', data);

    if (data && data.length > 0) {
      const result = data[0];
      const coords = {
        lat: parseFloat(result.lat),
        lon: parseFloat(result.lon),
        address: result.display_name
      };
      console.log('Using coords:', coords);
      return coords;
    }
    throw new Error('Address not found');
  },

  /**
   * Fetches the lot boundary for a given coordinate.
   */
  async fetchLotBoundary(lat, lon) {
    const params = new URLSearchParams({
      'f': 'json',
      'geometryType': 'esriGeometryPoint',
      'geometry': JSON.stringify({ x: lon, y: lat, spatialReference: { wkid: 4326 } }),
      'sr': '4326',
      'layers': 'visible:8,12',
      'tolerance': '15',
      'mapExtent': `${lon - 0.002},${lat - 0.002},${lon + 0.002},${lat + 0.002}`,
      'imageDisplay': '1000,1000,96',
      'returnGeometry': 'true'
    });

    try {
      const response = await fetch(`${NSW_CADASTRE_URL}?${params}`);
      const data = await response.json();

      if (data.results && data.results.length > 0) {
        const lot = data.results.find(r => r.layerId === 8) || data.results[0];

        if (lot.geometry && lot.geometry.rings) {
          return {
            type: 'Feature',
            geometry: {
              type: 'Polygon',
              coordinates: lot.geometry.rings
            },
            properties: lot.attributes
          };
        }
      }
    } catch (error) {
      console.error('Error fetching lot boundary:', error);
    }
    return null;
  },

  /**
   * Fetches detailed property features from Overpass API.
   */
  async fetchBuildings(lat, lon, radius = 200) {
    const query = `
      [out:json][timeout:25];
      (
        way["building"](around:${radius},${lat},${lon});
        relation["building"](around:${radius},${lat},${lon});
        way["leisure"="swimming_pool"](around:${radius},${lat},${lon});
        way["leisure"="garden"](around:${radius},${lat},${lon});
        way["landuse"="grass"](around:${radius},${lat},${lon});
        way["barrier"~"fence|wall|hedge"](around:${radius},${lat},${lon});
        node["natural"="tree"](around:${radius},${lat},${lon});
      );
      out geom;
    `;

    try {
      const response = await fetch(`${OVERPASS_URL}?data=${encodeURIComponent(query)}`);
      const data = await response.json();

      const features = [];
      if (data.elements) {
        for (const el of data.elements) {
          let geometry = null;
          if (el.type === 'node') {
            geometry = { type: 'Point', coordinates: [el.lon, el.lat] };
          } else if (el.type === 'way' && el.geometry) {
            const isArea = el.nodes && el.nodes[0] === el.nodes[el.nodes.length - 1];
            geometry = {
              type: isArea ? 'Polygon' : 'LineString',
              coordinates: isArea
                ? [el.geometry.map(g => [g.lon, g.lat])]
                : el.geometry.map(g => [g.lon, g.lat])
            };
          }

          if (geometry) {
            features.push({
              type: 'Feature',
              geometry,
              properties: { id: el.id, ...el.tags }
            });
          }
        }
      }
      return { type: 'FeatureCollection', features };
    } catch (error) {
      console.error('Error fetching property details:', error);
      return { type: 'FeatureCollection', features: [] };
    }
  }
};
