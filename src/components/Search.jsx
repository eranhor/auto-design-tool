import React, { useState } from 'react';
import { Search as SearchIcon, Loader2 } from 'lucide-react';

export function Search({ onSearch, loading }) {
    const [address, setAddress] = useState('');

    const handleSubmit = (e) => {
        e.preventDefault();
        if (address.trim()) {
            onSearch(address);
        }
    };

    return (
        <div className="search-container">
            <form onSubmit={handleSubmit} className="search-form">
                <div className="input-wrapper">
                    <SearchIcon className="search-icon" size={20} />
                    <input
                        type="text"
                        placeholder="Enter NSW Address (e.g., 47 Sorlie Road, Frenchs Forest)"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        disabled={loading}
                    />
                </div>
                <button type="submit" disabled={loading || !address.trim()}>
                    {loading ? <Loader2 className="animate-spin" size={20} /> : 'Search'}
                </button>
            </form>
        </div>
    );
}
