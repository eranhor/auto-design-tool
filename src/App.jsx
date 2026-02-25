import React, { useState } from 'react';
import { Search } from './components/Search';
import { Map } from './components/Map';
import { ApiService } from './services/api';
import { Droplets, Download, Map as MapIcon, History, Image as ImageIcon, Focus } from 'lucide-react';

function App() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [center, setCenter] = useState(null);
  const [lotData, setLotData] = useState(null);
  const [buildingsData, setBuildingsData] = useState(null);
  const [mapMode, setMapMode] = useState('focused'); // 'focused', 'map', 'satellite'
  const [history, setHistory] = useState(() => {
    const saved = localStorage.getItem('searchHistory');
    return saved ? JSON.parse(saved) : [];
  });

  const handleSearch = async (address) => {
    setLoading(true);
    setError(null);
    try {
      const location = await ApiService.geocodeAddress(address);
      setCenter(location);

      // Save to history
      const newHistory = [address, ...history.filter(h => h !== address)].slice(0, 5);
      setHistory(newHistory);
      localStorage.setItem('searchHistory', JSON.stringify(newHistory));

      const lotCollection = await ApiService.fetchLotBoundary(location.lat, location.lon, address);
      setLotData(lotCollection);

      const mainLot = lotCollection?.features?.[0] || null;
      const buildings = await ApiService.fetchBuildings(location.lat, location.lon, mainLot);
      setBuildingsData(buildings);
    } catch (err) {
      setError(err.message);
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const downloadBaseLayer = () => {
    const data = {
      type: 'FeatureCollection',
      features: [
        ...(lotData ? lotData.features : []),
        ...(buildingsData ? buildingsData.features : [])
      ]
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'irrigation_base_layer.geojson';
    a.click();
  };

  return (
    <div className="app-container">
      <header className="glass-header">
        <div className="logo">
          <Droplets className="logo-icon" size={32} />
          <h1>IrriPlan <span>Auto</span></h1>
        </div>
        <Search onSearch={handleSearch} loading={loading} history={history} />
        <div className="actions" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <div style={{ display: 'flex', backgroundColor: 'rgba(255,255,255,0.5)', borderRadius: '8px', padding: '4px', gap: '4px' }}>
            <button
              onClick={() => setMapMode('focused')}
              className={`glass-btn ${mapMode === 'focused' ? 'active' : ''}`}
              title="Exclusive Lot Focus"
              style={{ padding: '6px 12px', fontSize: '0.85rem' }}
            >
              <Focus size={16} />
              <span>Focus</span>
            </button>
            <button
              onClick={() => setMapMode('map')}
              className={`glass-btn ${mapMode === 'map' ? 'active' : ''}`}
              title="Street Map View"
              style={{ padding: '6px 12px', fontSize: '0.85rem' }}
            >
              <MapIcon size={16} />
              <span>Map</span>
            </button>
            <button
              onClick={() => setMapMode('satellite')}
              className={`glass-btn ${mapMode === 'satellite' ? 'active' : ''}`}
              title="Satellite Imagery"
              style={{ padding: '6px 12px', fontSize: '0.85rem' }}
            >
              <ImageIcon size={16} />
              <span>Satellite</span>
            </button>
          </div>
          {lotData && (
            <button onClick={downloadBaseLayer} className="download-btn glass-btn">
              <Download size={20} />
              <span>Export GeoJSON</span>
            </button>
          )}
        </div>
      </header>

      <main>
        {error && <div className="error-toast">{error}</div>}
        <Map center={center} lotData={lotData} buildingsData={buildingsData} mapMode={mapMode} />
      </main>

      <footer className="glass-footer">
        <p>© 2026 IrriPlan Engine • Data from NSW Spatial Services & OSM</p>
      </footer>
    </div>
  );
}

export default App;
