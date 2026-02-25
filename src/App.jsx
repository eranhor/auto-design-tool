import React, { useState } from 'react';
import { Search } from './components/Search';
import { Map } from './components/Map';
import { ApiService } from './services/api';
import { Droplets, Download, Info } from 'lucide-react';

function App() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [center, setCenter] = useState(null);
  const [lotData, setLotData] = useState(null);
  const [buildingsData, setBuildingsData] = useState(null);

  const handleSearch = async (address) => {
    setLoading(true);
    setError(null);
    try {
      const location = await ApiService.geocodeAddress(address);
      setCenter(location);

      const lot = await ApiService.fetchLotBoundary(location.lat, location.lon);
      setLotData(lot ? { type: 'FeatureCollection', features: [lot] } : null);

      const buildings = await ApiService.fetchBuildings(location.lat, location.lon);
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
        <Search onSearch={handleSearch} loading={loading} />
        <div className="actions">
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
        <Map center={center} lotData={lotData} buildingsData={buildingsData} />

        {!lotData && !loading && (
          <div className="onboarding-overlay">
            <div className="glass-card">
              <Info size={48} className="info-icon" />
              <h2>Ready to Design?</h2>
              <p>Type an address above to retrieve property boundaries and structure layouts automatically.</p>
              <div className="example">Example: 47 Sorlie Road, Frenchs Forest</div>
            </div>
          </div>
        )}
      </main>

      <footer className="glass-footer">
        <p>© 2026 IrriPlan Engine • Data from NSW Spatial Services & OSM</p>
      </footer>
    </div>
  );
}

export default App;
