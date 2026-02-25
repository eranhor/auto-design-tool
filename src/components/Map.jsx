import React, { useEffect, useRef, useCallback } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

export function Map({ lotData, buildingsData, center, mapMode }) {
    const mapContainer = useRef(null);
    const map = useRef(null);
    const layersReady = useRef(false);

    // 1. Initialize the map once
    useEffect(() => {
        if (map.current) return;
        map.current = new maplibregl.Map({
            container: mapContainer.current,
            style: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
            center: [151.2093, -33.8688], // Default to Sydney
            zoom: 12
        });
        map.current.addControl(new maplibregl.NavigationControl());

        // Set up all layers once when the map style loads
        map.current.on('load', () => {
            const m = map.current;
            window.mapDebug = m;

            // --- Lot source & layers ---
            m.addSource('lot', {
                type: 'geojson',
                data: { type: 'FeatureCollection', features: [] }
            });
            m.addLayer({
                id: 'lot-fill', type: 'fill', source: 'lot',
                filter: ['any', ['==', 'layerId', 8], ['==', 'layerId', 10], ['==', 'layerId', 12]],
                paint: { 'fill-color': '#10b981', 'fill-opacity': 0.05 }
            });
            m.addLayer({
                id: 'lot-outline', type: 'line', source: 'lot',
                filter: ['any', ['==', 'layerId', 8], ['==', 'layerId', 10], ['==', 'layerId', 12]],
                paint: { 'line-color': '#059669', 'line-width': 3 }
            });

            // Satellite raster under lot-fill
            m.addSource('satellite', {
                type: 'raster',
                tiles: ['https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Imagery/MapServer/tile/{z}/{y}/{x}'],
                tileSize: 256, maxzoom: 21
            });
            m.addLayer({ id: 'satellite-layer', type: 'raster', source: 'satellite', paint: {} }, 'lot-fill');

            // Easements & water
            m.addLayer({
                id: 'easement-outline', type: 'line', source: 'lot',
                filter: ['==', 'layerId', 9],
                paint: { 'line-color': '#f97316', 'line-width': 2, 'line-dasharray': [2, 2] }
            });
            m.addLayer({
                id: 'water-feature-fill', type: 'fill', source: 'lot',
                filter: ['==', 'layerId', 3],
                paint: { 'fill-color': '#60a5fa', 'fill-opacity': 0.6 }
            });

            // --- Buildings source & layers ---
            m.addSource('buildings', {
                type: 'geojson',
                data: { type: 'FeatureCollection', features: [] }
            });
            m.addLayer({
                id: 'grass-fill', type: 'fill', source: 'buildings',
                filter: ['any', ['==', 'landuse', 'grass'], ['==', 'leisure', 'park'], ['==', 'landuse', 'meadow']],
                paint: { 'fill-color': '#bef264', 'fill-opacity': 0.4 }
            });
            m.addLayer({
                id: 'garden-fill', type: 'fill', source: 'buildings',
                filter: ['any', ['==', 'leisure', 'garden'], ['==', 'landuse', 'forest'], ['==', 'natural', 'scrub']],
                paint: { 'fill-color': '#86efac', 'fill-opacity': 0.5 }
            });
            m.addLayer({
                id: 'pools-fill', type: 'fill', source: 'buildings',
                filter: ['any', ['==', 'leisure', 'swimming_pool'], ['==', 'natural', 'water'], ['==', 'waterway', 'dock']],
                paint: { 'fill-color': '#7dd3fc', 'fill-opacity': 0.7 }
            });
            m.addLayer({
                id: 'buildings-fill', type: 'fill', source: 'buildings',
                filter: ['any', ['has', 'building'], ['==', 'type', 'house']],
                paint: { 'fill-color': '#94a3b8', 'fill-opacity': 0.8 }
            });
            m.addLayer({
                id: 'buildings-outline', type: 'line', source: 'buildings',
                filter: ['any', ['has', 'building'], ['==', 'type', 'house']],
                paint: { 'line-color': '#475569', 'line-width': 1.5 }
            });
            m.addLayer({
                id: 'barriers-line', type: 'line', source: 'buildings',
                filter: ['any', ['has', 'barrier'], ['==', 'highway', 'fence']],
                paint: { 'line-color': '#334155', 'line-width': 1.5, 'line-dasharray': [1, 1] }
            });
            m.addLayer({
                id: 'paths-line', type: 'line', source: 'buildings',
                filter: ['any', ['has', 'highway'], ['==', 'service', 'driveway']],
                paint: { 'line-color': '#cbd5e1', 'line-width': 2 }
            });
            m.addLayer({
                id: 'trees-point', type: 'circle', source: 'buildings',
                filter: ['==', 'natural', 'tree'],
                paint: { 'circle-radius': 6, 'circle-color': '#166534', 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' }
            });

            layersReady.current = true;
        });
    }, []);

    // 2. Fly to center when it changes
    useEffect(() => {
        if (!map.current || !center) return;
        map.current.flyTo({ center: [center.lon, center.lat], zoom: 19 });
    }, [center]);

    // 3. Push lot data to MapLibre whenever it changes
    useEffect(() => {
        if (!map.current) return;
        const m = map.current;
        const applyLotData = () => {
            const src = m.getSource('lot');
            if (!src) return;
            src.setData(lotData || { type: 'FeatureCollection', features: [] });

            // Fit bounds to first feature with debounced-like check
            if (lotData?.features?.length > 0) {
                const coords = lotData.features[0].geometry.coordinates[0];
                if (coords?.length > 0) {
                    const bounds = coords.reduce(
                        (acc, c) => acc.extend(c),
                        new maplibregl.LngLatBounds(coords[0], coords[0])
                    );
                    // Use a slightly larger padding for better visual comfort
                    m.fitBounds(bounds, { padding: 60, duration: 800, maxZoom: 20 });
                }
            }
        };

        if (layersReady.current) {
            applyLotData();
        } else {
            m.once('load', applyLotData);
        }
    }, [lotData]);

    // 4. Push buildings data whenever it changes
    useEffect(() => {
        if (!map.current) return;
        const m = map.current;
        const applyBuildingsData = () => {
            const src = m.getSource('buildings');
            if (!src) return;
            src.setData(buildingsData || { type: 'FeatureCollection', features: [] });
        };

        if (layersReady.current) {
            applyBuildingsData();
        } else {
            m.once('load', applyBuildingsData);
        }
    }, [buildingsData]);

    // 5. Update layer visibility when mapMode changes
    useEffect(() => {
        if (!map.current) return;
        const m = map.current;

        const applyVisibility = () => {
            const customLayerIds = new Set([
                'lot-fill', 'lot-outline', 'easement-outline', 'water-feature-fill',
                'grass-fill', 'garden-fill', 'pools-fill', 'buildings-fill',
                'buildings-outline', 'barriers-line', 'paths-line', 'trees-point',
                'satellite-layer'
            ]);

            const isBaseVisible = mapMode === 'map' || mapMode === 'satellite';
            const layers = m.getStyle().layers;

            // Batch style updates by using setLayoutProperty
            layers.forEach(layer => {
                if (!customLayerIds.has(layer.id) && layer.type !== 'background') {
                    const currentVis = m.getLayoutProperty(layer.id, 'visibility');
                    const targetVis = isBaseVisible ? 'visible' : 'none';
                    if (currentVis !== targetVis) {
                        m.setLayoutProperty(layer.id, 'visibility', targetVis);
                    }
                }
            });

            if (m.getLayer('satellite-layer')) {
                const satVis = mapMode === 'satellite' ? 'visible' : 'none';
                if (m.getLayoutProperty('satellite-layer', 'visibility') !== satVis) {
                    m.setLayoutProperty('satellite-layer', 'visibility', satVis);
                }
            }

            const bgColor = mapMode === 'focused' ? '#f8fafc' : '#e5e7eb';
            if (m.getPaintProperty('background', 'background-color') !== bgColor) {
                m.setPaintProperty('background', 'background-color', bgColor);
            }
        };

        if (layersReady.current) {
            applyVisibility();
        } else {
            m.once('load', applyVisibility);
        }
    }, [mapMode]);

    return <div ref={mapContainer} className="map-wrapper" />;
}
