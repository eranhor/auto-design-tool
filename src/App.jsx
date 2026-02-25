import React, { useState, useCallback, useRef } from 'react';
import { Search } from './components/Search';
const Map = React.lazy(() => import('./components/Map').then(m => ({ default: m.Map })));
import { ApiService } from './services/api';
import { Droplets, Download, Map as MapIcon, Image as ImageIcon, Focus, Loader2, RefreshCw, Terminal, X } from 'lucide-react';

function App() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [center, setCenter] = useState(null);
  const [lotData, setLotData] = useState(null);
  const [buildingsData, setBuildingsData] = useState(null);
  const [mapMode, setMapMode] = useState('focused');
  const [activityLog, setActivityLog] = useState([]);
  const [showLog, setShowLog] = useState(false);
  const [lastSearchAddress, setLastSearchAddress] = useState(null);
  const lastLocation = useRef(null);
  const [history, setHistory] = useState(() => {
    const saved = localStorage.getItem('searchHistory');
    return saved ? JSON.parse(saved) : [];
  });

  const addLog = useCallback((msg) => {
    const timestamp = new Date().toLocaleTimeString('en-AU', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setActivityLog(prev => [...prev, `[${timestamp}] ${msg}`]);
  }, []);

  const runSearch = useCallback(async (address, { bypassCache = false } = {}) => {
    setLoading(true);
    setError(null);
    setActivityLog([]);
    setShowLog(true);

    const logOpts = { log: addLog, bypassCache };

    try {
      addLog(`🚀 Starting search for "${address}"${bypassCache ? ' (cache bypassed)' : ''}`);
      const t0 = performance.now();

      // Step 1: Geocode
      const location = await ApiService.geocodeAddress(address, logOpts);
      setCenter(location);
      lastLocation.current = location;
      setLastSearchAddress(address);

      // Save to history
      const newHistory = [address, ...history.filter(h => h !== address)].slice(0, 5);
      setHistory(newHistory);
      localStorage.setItem('searchHistory', JSON.stringify(newHistory));

      // Step 2: Parallel fetch lot & buildings
      addLog('⏳ Fetching lot boundary and buildings in parallel...');
      const [lotCollection, allBuildings] = await Promise.all([
        ApiService.fetchLotBoundary(location.lat, location.lon, address, logOpts),
        ApiService.fetchBuildings(location.lat, location.lon, null, logOpts)
      ]);

      setLotData(lotCollection);
      setBuildingsData(allBuildings);

      const totalElapsed = ((performance.now() - t0) / 1000).toFixed(1);
      const lotCount = lotCollection?.features?.length || 0;
      const buildingCount = allBuildings?.features?.length || 0;
      addLog(`🏁 Complete in ${totalElapsed}s — ${lotCount} lot features, ${buildingCount} building features`);

    } catch (err) {
      setError(err.message);
      addLog(`❌ Search failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [addLog, history]);

  const handleSearch = useCallback((address) => {
    runSearch(address);
  }, [runSearch]);

  const handleRefresh = useCallback(() => {
    if (!lastSearchAddress || !lastLocation.current) return;
    addLog('🔄 Clearing cached data...');
    ApiService.bustCache(lastLocation.current.lat, lastLocation.current.lon);
    runSearch(lastSearchAddress, { bypassCache: true });
  }, [lastSearchAddress, addLog, runSearch]);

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
          {lastSearchAddress && (
            <button
              onClick={handleRefresh}
              className="glass-btn"
              title="Re-fetch data (bypass cache)"
              disabled={loading}
              style={{ padding: '6px 12px', fontSize: '0.85rem' }}
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          )}
          <button
            onClick={() => setShowLog(prev => !prev)}
            className={`glass-btn ${showLog ? 'active' : ''}`}
            title="Toggle Activity Log"
            style={{ padding: '6px 12px', fontSize: '0.85rem' }}
          >
            <Terminal size={16} />
            <span>Log</span>
          </button>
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
        <React.Suspense fallback={
          <div className="map-loading-placeholder">
            <Loader2 className="animate-spin" size={48} />
            <p>Initializing Map Engine...</p>
          </div>
        }>
          <Map center={center} lotData={lotData} buildingsData={buildingsData} mapMode={mapMode} />
        </React.Suspense>

        {showLog && (
          <div className="activity-log-panel">
            <div className="activity-log-header">
              <span><Terminal size={14} /> Activity Log</span>
              <button onClick={() => setShowLog(false)} className="log-close-btn"><X size={14} /></button>
            </div>
            <div className="activity-log-body">
              {activityLog.length === 0 ? (
                <div className="log-empty">Search for an address to see activity</div>
              ) : (
                activityLog.map((line, i) => (
                  <div key={i} className={`log-line ${line.includes('❌') ? 'log-error' : line.includes('⚠️') ? 'log-warn' : line.includes('✅') || line.includes('🏁') ? 'log-success' : ''}`}>
                    {line}
                  </div>
                ))
              )}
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
