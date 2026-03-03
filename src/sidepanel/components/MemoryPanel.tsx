import React, { useEffect, useState } from 'react';
import { BarChart, Brain, FileText, History, Clock } from 'lucide-react';

interface HistoryEntry {
    timestamp: string;
    summary: string;
}

interface MemoryStats {
    longTermLength: number;
    historyEntries: number;
    lastConsolidated: number;
}

export function MemoryPanel() {
    const [longTerm, setLongTerm] = useState('');
    const [history, setHistory] = useState<HistoryEntry[]>([]);
    const [stats, setStats] = useState<MemoryStats | null>(null);
    const [isEditing, setIsEditing] = useState(false);
    const [editContent, setEditContent] = useState('');
    const [searchQuery, setSearchQuery] = useState('');

    useEffect(() => {
        loadMemory();
    }, []);

    async function loadMemory() {
        try {
            const response = await chrome.runtime.sendMessage({ type: 'GET_MEMORY' });
            if (response) {
                setLongTerm(response.longTerm || '');
                setHistory(response.history || []);
                setStats(response.stats || null);
            }
        } catch (err) {
            console.error('Failed to load memory:', err);
        }
    }

    async function handleSave() {
        try {
            await chrome.runtime.sendMessage({
                type: 'UPDATE_MEMORY',
                longTerm: editContent,
            });
            setLongTerm(editContent);
            setIsEditing(false);
        } catch (err) {
            console.error('Failed to save memory:', err);
        }
    }

    async function handleClear() {
        if (!confirm('Clear all memory? This cannot be undone.')) return;
        try {
            await chrome.runtime.sendMessage({ type: 'CLEAR_MEMORY' });
            setLongTerm('');
            setHistory([]);
            setStats(null);
        } catch (err) {
            console.error('Failed to clear memory:', err);
        }
    }

    function startEditing() {
        setEditContent(longTerm);
        setIsEditing(true);
    }

    const filteredHistory = searchQuery
        ? history.filter(h =>
            h.summary.toLowerCase().includes(searchQuery.toLowerCase())
        )
        : history;

    return (
        <div className="dashboard-sections w-full max-w-3xl mx-auto">
            {/* Stats */}
            {stats && (
                <div className="dashboard-section">
                    <div className="dashboard-section-header" id="memory-stats">
                        <div className="dashboard-section-header-leading-items">
                            <div className="dashboard-section-header-label"><BarChart size={16} /> Memory Stats</div>
                            <div className="dashboard-section-header-description">Overview of your synced long-term storage.</div>
                        </div>
                    </div>
                    <div className="dashboard-section-list">
                        <div className="dashboard-subSection">
                            <div className="dashboard-subSection-list">
                                <div className="dashboard-cell align-top">
                                    <div className="dashboard-cell-divider"></div>
                                    <div className="dashboard-cell-leading-items">
                                        <div className="dashboard-cell-content">
                                            <div className="dashboard-cell-label">Facts Stored</div>
                                        </div>
                                    </div>
                                    <div className="dashboard-cell-trailing-items">
                                        <span style={{ fontSize: '16px', fontWeight: '500' }}>
                                            {longTerm ? longTerm.split('\n').filter(l => l.trim().startsWith('-')).length : 0}
                                        </span>
                                    </div>
                                </div>
                                <div className="dashboard-cell align-top">
                                    <div className="dashboard-cell-divider"></div>
                                    <div className="dashboard-cell-leading-items">
                                        <div className="dashboard-cell-content">
                                            <div className="dashboard-cell-label">History Entries</div>
                                        </div>
                                    </div>
                                    <div className="dashboard-cell-trailing-items">
                                        <span style={{ fontSize: '16px', fontWeight: '500' }}>{stats.historyEntries}</span>
                                    </div>
                                </div>
                                <div className="dashboard-cell align-top">
                                    <div className="dashboard-cell-divider"></div>
                                    <div className="dashboard-cell-leading-items">
                                        <div className="dashboard-cell-content">
                                            <div className="dashboard-cell-label">Storage Size</div>
                                        </div>
                                    </div>
                                    <div className="dashboard-cell-trailing-items">
                                        <span style={{ fontSize: '16px', fontWeight: '500' }}>
                                            {stats.longTermLength > 1024
                                                ? `${(stats.longTermLength / 1024).toFixed(1)}KB`
                                                : `${stats.longTermLength}B`}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Long-term Memory */}
            <div className="dashboard-section">
                <div className="dashboard-section-header" id="long-term-memory">
                    <div className="dashboard-section-header-leading-items">
                        <div className="dashboard-section-header-label"><Brain size={16} /> Long-term Memory</div>
                        <div className="dashboard-section-header-description">Facts learned about you across sessions.</div>
                    </div>
                    <div className="dashboard-section-header-trailing-items">
                        {isEditing ? (
                            <>
                                <button className="dashboard-outline-button" onClick={() => setIsEditing(false)}>Cancel</button>
                                <button className="dashboard-outline-button" onClick={handleSave} style={{ color: 'var(--success)', borderColor: 'var(--success)' }}>Save</button>
                            </>
                        ) : (
                            <>
                                <button className="dashboard-outline-button" onClick={startEditing}>Edit</button>
                                <button className="dashboard-outline-button" onClick={handleClear} style={{ color: 'var(--destructive)', borderColor: 'var(--destructive)' }}>Clear</button>
                            </>
                        )}
                    </div>
                </div>
                <div className="dashboard-section-list">
                    <div className="dashboard-subSection">
                        <div className="dashboard-subSection-list">
                            <div className="dashboard-cell align-top" style={{ paddingRight: 0 }}>
                                <div className="dashboard-cell-divider"></div>
                                <div className="dashboard-cell-leading-items" style={{ paddingRight: 0, width: '100%' }}>
                                    <div className="dashboard-cell-content" style={{ width: '100%' }}>
                                        {isEditing ? (
                                            <textarea
                                                className="dashboard-cell-input"
                                                value={editContent}
                                                onChange={e => setEditContent(e.target.value)}
                                                placeholder="Add facts about yourself..."
                                                style={{ width: '100%', height: '300px', resize: 'vertical' }}
                                            />
                                        ) : (
                                            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '1.6', width: '100%' }}>
                                                {longTerm ? (
                                                    <pre style={{
                                                        fontFamily: "'SF Mono', 'Fira Code', monospace",
                                                        whiteSpace: 'pre-wrap',
                                                        margin: 0,
                                                    }}>
                                                        {longTerm}
                                                    </pre>
                                                ) : (
                                                    <div style={{ color: 'var(--text-muted)' }}>No memories yet. I'll learn about you as we chat.</div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* History */}
            <div className="dashboard-section">
                <div className="dashboard-section-header" id="conversation-history">
                    <div className="dashboard-section-header-leading-items">
                        <div className="dashboard-section-header-label"><History size={16} /> Conversation History</div>
                        <div className="dashboard-section-header-description">Past events summarized into memory.</div>
                    </div>
                    {history.length > 0 && (
                        <div className="dashboard-section-header-trailing-items">
                            <div style={{ position: 'relative' }}>
                                <input
                                    type="text"
                                    className="dashboard-cell-input"
                                    placeholder="Search history..."
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                />
                            </div>
                        </div>
                    )}
                </div>
                <div className="dashboard-section-list">
                    <div className="dashboard-subSection">
                        <div className="dashboard-subSection-list">
                            {filteredHistory.length > 0 ? (
                                filteredHistory.reverse().map((entry, i) => (
                                    <div key={i} className="dashboard-cell align-top">
                                        <div className="dashboard-cell-divider"></div>
                                        <div className="dashboard-cell-leading-items">
                                            <div className="dashboard-cell-content">
                                                <div className="dashboard-cell-description" style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                    <Clock size={12} />
                                                    {new Date(entry.timestamp).toLocaleDateString()} · {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                </div>
                                                <div style={{ fontSize: '13px', color: 'var(--text-primary)', lineHeight: '1.5', marginTop: '4px' }}>{entry.summary}</div>
                                            </div>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="dashboard-cell align-top">
                                    <div className="dashboard-cell-divider"></div>
                                    <div className="dashboard-cell-leading-items">
                                        <div className="dashboard-cell-content">
                                            <div className="dashboard-cell-description" style={{ minHeight: '60px', display: 'flex', alignItems: 'center' }}>
                                                {searchQuery ? 'No matching history' : 'No history yet.'}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
