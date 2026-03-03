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
        <div className="flex-col gap-6 w-full max-w-4xl mx-auto" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            {/* Stats */}
            {stats && (
                <div className="card">
                    <div className="card-header pb-4">
                        <h3 className="card-title"><BarChart size={18} /> Memory Stats</h3>
                        <p className="card-description">Overview of your synced long-term storage.</p>
                    </div>
                    <div className="card-content">
                        <div className="memory-stats">
                            <div className="card" style={{ padding: '16px', borderRadius: 'var(--radius-md)' }}>
                                <label className="label" style={{ color: 'var(--text-muted)', marginBottom: '4px' }}>Facts Stored</label>
                                <span style={{ fontSize: '24px', fontWeight: '600' }}>
                                    {longTerm ? longTerm.split('\n').filter(l => l.trim().startsWith('-')).length : 0}
                                </span>
                            </div>
                            <div className="card" style={{ padding: '16px', borderRadius: 'var(--radius-md)' }}>
                                <label className="label" style={{ color: 'var(--text-muted)', marginBottom: '4px' }}>History Entries</label>
                                <span style={{ fontSize: '24px', fontWeight: '600' }}>{stats.historyEntries}</span>
                            </div>
                            <div className="card" style={{ padding: '16px', borderRadius: 'var(--radius-md)' }}>
                                <label className="label" style={{ color: 'var(--text-muted)', marginBottom: '4px' }}>Storage Size</label>
                                <span style={{ fontSize: '24px', fontWeight: '600' }}>
                                    {stats.longTermLength > 1024
                                        ? `${(stats.longTermLength / 1024).toFixed(1)}KB`
                                        : `${stats.longTermLength}B`}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Long-term Memory */}
            <div className="card">
                <div className="card-header pb-4" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <h3 className="card-title"><Brain size={18} /> Long-term Memory</h3>
                        <p className="card-description">Facts learned about you across sessions.</p>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                        {isEditing ? (
                            <>
                                <button className="btn btn-secondary btn-sm" onClick={() => setIsEditing(false)}>Cancel</button>
                                <button className="btn btn-primary btn-sm" onClick={handleSave}>Save</button>
                            </>
                        ) : (
                            <>
                                <button className="btn btn-secondary btn-sm" onClick={startEditing}>Edit</button>
                                <button className="btn btn-destructive btn-sm" onClick={handleClear}>Clear</button>
                            </>
                        )}
                    </div>
                </div>
                <div className="card-content">
                    {isEditing ? (
                        <textarea
                            className="input"
                            value={editContent}
                            onChange={e => setEditContent(e.target.value)}
                            placeholder="Add facts about yourself, preferences, or context..."
                            style={{ height: '300px', resize: 'vertical' }}
                        />
                    ) : (
                        <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                            {longTerm ? (
                                <pre style={{
                                    fontFamily: "'SF Mono', 'Fira Code', monospace",
                                    whiteSpace: 'pre-wrap',
                                    background: 'var(--bg-primary)',
                                    padding: '16px',
                                    borderRadius: 'var(--radius-md)',
                                    border: '1px solid var(--border)',
                                    margin: 0,
                                }}>
                                    {longTerm}
                                </pre>
                            ) : (
                                <div className="empty-state" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '48px 0', border: '1px dashed var(--border)', borderRadius: 'var(--radius-md)' }}>
                                    <span style={{ color: 'var(--text-muted)', marginBottom: '16px' }}><FileText size={32} /></span>
                                    <span style={{ color: 'var(--text-muted)' }}>
                                        No memories yet. I'll learn about you as we chat.
                                    </span>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* History */}
            <div className="card">
                <div className="card-header pb-4">
                    <h3 className="card-title"><History size={18} /> Conversation History</h3>
                    <p className="card-description">Past events summarized into memory.</p>
                </div>
                <div className="card-content">
                    {history.length > 0 && (
                        <input
                            type="text"
                            className="input"
                            placeholder="Search history..."
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            style={{ marginBottom: '20px' }}
                        />
                    )}
                    <div className="history-list">
                        {filteredHistory.length > 0 ? (
                            filteredHistory.reverse().map((entry, i) => (
                                <div key={i} style={{ padding: '16px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--bg-primary)' }}>
                                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        <Clock size={12} />
                                        {new Date(entry.timestamp).toLocaleDateString()} · {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    </div>
                                    <div style={{ fontSize: '14px', color: 'var(--text-primary)', lineHeight: '1.5' }}>{entry.summary}</div>
                                </div>
                            ))
                        ) : (
                            <div className="empty-state" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '48px 0', border: '1px dashed var(--border)', borderRadius: 'var(--radius-md)' }}>
                                <span style={{ color: 'var(--text-muted)', marginBottom: '16px' }}><Clock size={32} /></span>
                                <span style={{ color: 'var(--text-muted)' }}>
                                    {searchQuery ? 'No matching history' : 'No history yet.'}
                                </span>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
