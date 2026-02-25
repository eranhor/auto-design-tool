import React, { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

export function Map({ lotData, buildingsData, center }) {
    const mapContainer = useRef(null);
    const map = useRef(null);

    useEffect(() => {
        if (map.current) return;
        map.current = new maplibregl.Map({
            container: mapContainer.current,
            style: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
            center: center || [151.2093, -33.8688], // Default to Sydney
            zoom: 12
        });

        map.current.addControl(new maplibregl.NavigationControl());
    }, []);

    useEffect(() => {
        if (!map.current || !center) return;
        map.current.flyTo({ center: [center.lon, center.lat], zoom: 19 });
    }, [center]);

    useEffect(() => {
        if (!map.current) return;

        const currentMap = map.current;

        const setupLayers = () => {
            // Lot Source & Layers
            if (!currentMap.getSource('lot')) {
                currentMap.addSource('lot', {
                    type: 'geojson',
                    data: lotData || { type: 'FeatureCollection', features: [] }
                });
                currentMap.addLayer({
                    id: 'lot-fill',
                    type: 'fill',
                    source: 'lot',
                    paint: {
                        'fill-color': '#10b981',
                        'fill-opacity': 0.1
                    }
                });
                currentMap.addLayer({
                    id: 'lot-outline',
                    type: 'line',
                    source: 'lot',
                    paint: {
                        'line-color': '#10b981',
                        'line-width': 2,
                        'line-dasharray': [2, 1]
                    }
                });
            }

            // Expanded Features Source & Layers
            if (!currentMap.getSource('buildings')) {
                currentMap.addSource('buildings', {
                    type: 'geojson',
                    data: buildingsData || { type: 'FeatureCollection', features: [] }
                });

                // 1. Grass/Lawns
                currentMap.addLayer({
                    id: 'grass-fill',
                    type: 'fill',
                    source: 'buildings',
                    filter: ['==', 'landuse', 'grass'],
                    paint: { 'fill-color': '#bef264', 'fill-opacity': 0.5 }
                });

                // 2. Gardens
                currentMap.addLayer({
                    id: 'garden-fill',
                    type: 'fill',
                    source: 'buildings',
                    filter: ['==', 'leisure', 'garden'],
                    paint: { 'fill-color': '#86efac', 'fill-opacity': 0.6 }
                });

                // 3. Swimming Pools
                currentMap.addLayer({
                    id: 'pools-fill',
                    type: 'fill',
                    source: 'buildings',
                    filter: ['==', 'leisure', 'swimming_pool'],
                    paint: { 'fill-color': '#7dd3fc', 'fill-opacity': 0.8 }
                });

                // 4. Buildings (Main Structures)
                currentMap.addLayer({
                    id: 'buildings-fill',
                    type: 'fill',
                    source: 'buildings',
                    filter: ['has', 'building'],
                    paint: {
                        'fill-color': '#94a3b8',
                        'fill-opacity': 0.7
                    }
                });
                currentMap.addLayer({
                    id: 'buildings-outline',
                    type: 'line',
                    source: 'buildings',
                    filter: ['has', 'building'],
                    paint: {
                        'line-color': '#475569',
                        'line-width': 1
                    }
                });

                // 5. Fences and Walls
                currentMap.addLayer({
                    id: 'barriers-line',
                    type: 'line',
                    source: 'buildings',
                    filter: ['any', ['has', 'barrier'], ['==', 'type', 'LineString']],
                    paint: {
                        'line-color': '#334155',
                        'line-width': 1.5,
                        'line-dasharray': [1, 1]
                    }
                });

                // 6. Trees
                currentMap.addLayer({
                    id: 'trees-point',
                    type: 'circle',
                    source: 'buildings',
                    filter: ['==', 'natural', 'tree'],
                    paint: {
                        'circle-radius': 5,
                        'circle-color': '#166534',
                        'circle-stroke-width': 1,
                        'circle-stroke-color': '#ffffff'
                    }
                });
            }
        };

        if (currentMap.loaded()) {
            setupLayers();
            currentMap.getSource('lot')?.setData(lotData || { type: 'FeatureCollection', features: [] });
            currentMap.getSource('buildings')?.setData(buildingsData || { type: 'FeatureCollection', features: [] });
        } else {
            currentMap.on('load', setupLayers);
        }

    }, [lotData, buildingsData]);

    return <div ref={mapContainer} className="map-wrapper" />;
}
