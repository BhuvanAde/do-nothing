import React from 'react';

export function OrbLoader() {
    return (
        <div className="orb-loader-container">
            <div className="loader-wrapper">
                <span className="loader-letter">D</span>
                <span className="loader-letter">o</span>
                <span className="loader-letter" style={{ width: '6px' }}> </span>
                <span className="loader-letter">N</span>
                <span className="loader-letter">o</span>
                <span className="loader-letter">t</span>
                <span className="loader-letter">h</span>
                <span className="loader-letter">i</span>
                <span className="loader-letter">n</span>
                <span className="loader-letter">g</span>
                <div className="loader" />
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', letterSpacing: '0.05em', textTransform: 'uppercase', marginTop: '16px' }}>Waiting for magic</p>
        </div>
    );
}
