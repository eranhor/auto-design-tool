import React, { useState } from 'react';
import { Search as SearchIcon, Loader2, History } from 'lucide-react';

export function Search({ onSearch, loading, history = [] }) {
    const [address, setAddress] = useState('');
    const [showHistory, setShowHistory] = useState(false);

    const handleSubmit = (e) => {
        e.preventDefault();
        if (address.trim()) {
            onSearch(address);
            setShowHistory(false);
        }
    };

    const handleHistoryClick = (h) => {
        setAddress(h);
        onSearch(h);
        setShowHistory(false);
    };

    return (
        <div className="search-container" style={{ position: 'relative' }}>
            <form onSubmit={handleSubmit} className="search-form">
                <div className="input-wrapper">
                    <SearchIcon className="search-icon" size={20} />
                    <input
                        type="text"
                        placeholder="Enter NSW Address (e.g., 47 Sorlie Road, Frenchs Forest)"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        onFocus={() => setShowHistory(true)}
                        onBlur={() => setTimeout(() => setShowHistory(false), 200)}
                        disabled={loading}
                    />
                </div>
                <button type="submit" disabled={loading || !address.trim()}>
                    {loading ? <Loader2 className="animate-spin" size={20} /> : 'Search'}
                </button>
            </form>

            {showHistory && history.length > 0 && (
                <div className="history-dropdown">
                    {history.map((h, i) => (
                        <div
                            key={i}
                            className="history-item"
                            onClick={() => handleHistoryClick(h)}
                        >
                            <History size={14} className="history-icon" />
                            <span className="history-text">{h}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
