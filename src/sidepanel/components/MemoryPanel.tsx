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
        <div className="memory-panel">
            {/* Stats */}
            {stats && (
                <div className="memory-section">
                    <div className="memory-section-header">
                        <span className="memory-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><BarChart size={18} /> Memory Stats</span>
                    </div>
                    <div className="memory-stats">
                        <div className="memory-stat">
                            <span className="memory-stat-label">Facts Stored</span>
                            <span className="memory-stat-value">
                                {longTerm ? longTerm.split('\n').filter(l => l.trim().startsWith('-')).length : 0}
                            </span>
                        </div>
                        <div className="memory-stat">
                            <span className="memory-stat-label">History Entries</span>
                            <span className="memory-stat-value">{stats.historyEntries}</span>
                        </div>
                        <div className="memory-stat">
                            <span className="memory-stat-label">Memory Size</span>
                            <span className="memory-stat-value">
                                {stats.longTermLength > 1024
                                    ? `${(stats.longTermLength / 1024).toFixed(1)}KB`
                                    : `${stats.longTermLength}B`}
                            </span>
                        </div>
                    </div>
                </div>
            )}

            {/* Long-term Memory */}
            <div className="memory-section">
                <div className="memory-section-header">
                    <span className="memory-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Brain size={18} /> Long-term Memory</span>
                    <div style={{ display: 'flex', gap: '6px' }}>
                        {isEditing ? (
                            <>
                                <button className="btn btn-primary btn-sm" onClick={handleSave}>Save</button>
                                <button className="btn btn-sm" onClick={() => setIsEditing(false)}>Cancel</button>
                            </>
                        ) : (
                            <>
                                <button className="btn btn-sm" onClick={startEditing}>Edit</button>
                                <button className="btn btn-danger btn-sm" onClick={handleClear}>Clear</button>
                            </>
                        )}
                    </div>
                </div>
                {isEditing ? (
                    <textarea
                        className="memory-textarea"
                        value={editContent}
                        onChange={e => setEditContent(e.target.value)}
                        placeholder="Add facts about yourself, preferences, or context..."
                    />
                ) : (
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                        {longTerm ? (
                            <pre style={{
                                fontFamily: "'SF Mono', 'Fira Code', monospace",
                                whiteSpace: 'pre-wrap',
                                background: 'var(--bg-primary)',
                                padding: '10px',
                                borderRadius: 'var(--radius-sm)',
                                border: '1px solid var(--border)',
                                margin: 0,
                            }}>
                                {longTerm}
                            </pre>
                        ) : (
                            <div className="empty-state">
                                <span className="empty-state-icon"><FileText size={32} /></span>
                                <span className="empty-state-text">
                                    No memories yet. I'll learn about you as we chat,
                                    or you can add facts manually.
                                </span>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* History */}
            <div className="memory-section">
                <div className="memory-section-header">
                    <span className="memory-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><History size={18} /> Conversation History</span>
                </div>
                {history.length > 0 && (
                    <input
                        type="text"
                        className="settings-input"
                        placeholder="Search history..."
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        style={{ marginBottom: '10px' }}
                    />
                )}
                <div className="history-list">
                    {filteredHistory.length > 0 ? (
                        filteredHistory.reverse().map((entry, i) => (
                            <div key={i} className="history-item">
                                <div className="history-item-date">
                                    {new Date(entry.timestamp).toLocaleDateString()} · {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </div>
                                <div className="history-item-text">{entry.summary}</div>
                            </div>
                        ))
                    ) : (
                        <div className="empty-state">
                            <span className="empty-state-icon"><Clock size={32} /></span>
                            <span className="empty-state-text">
                                {searchQuery ? 'No matching history' : 'No history yet. Conversation summaries will appear here.'}
                            </span>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
