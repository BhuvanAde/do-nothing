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
        <div className="memory-layout max-w-3xl mx-auto py-6">

            {/* Stats Grid */}
            {stats && (
                <div className="memory-section">
                    <div className="memory-section-top">
                        <h2 className="memory-section-title"><BarChart size={18} /> Storage Metrics</h2>
                    </div>
                    <div className="memory-stats-grid">
                        <div className="memory-stat-card">
                            <div className="memory-stat-label">Facts Learned</div>
                            <div className="memory-stat-value">
                                {longTerm ? longTerm.split('\n').filter(l => l.trim().startsWith('-')).length : 0}
                            </div>
                        </div>
                        <div className="memory-stat-card">
                            <div className="memory-stat-label">History Entries</div>
                            <div className="memory-stat-value">{stats.historyEntries}</div>
                        </div>
                        <div className="memory-stat-card">
                            <div className="memory-stat-label">Storage Output</div>
                            <div className="memory-stat-value">
                                {stats.longTermLength > 1024
                                    ? `${(stats.longTermLength / 1024).toFixed(1)} KB`
                                    : `${stats.longTermLength} B`}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Long-term Memory block */}
            <div className="memory-section">
                <div className="memory-section-top">
                    <h2 className="memory-section-title"><Brain size={18} /> Long-Term Knowledge</h2>
                    <div className="flex items-center gap-2">
                        {isEditing ? (
                            <>
                                <button className="btn btn-ghost btn-sm" onClick={() => setIsEditing(false)}>Cancel</button>
                                <button className="btn btn-primary btn-sm" onClick={handleSave}>Save Changes</button>
                            </>
                        ) : (
                            <>
                                <button className="btn btn-secondary btn-sm" onClick={startEditing}>Edit</button>
                                <button className="btn btn-destructive btn-sm" onClick={handleClear}>Clear All</button>
                            </>
                        )}
                    </div>
                </div>
                <div className="memory-box">
                    {isEditing ? (
                        <textarea
                            className="memory-textarea"
                            value={editContent}
                            onChange={e => setEditContent(e.target.value)}
                            placeholder="Add user facts mapped as bullet points..."
                            spellCheck={false}
                        />
                    ) : (
                        longTerm ? (
                            <pre className="memory-textarea" style={{ margin: 0 }}>
                                {longTerm}
                            </pre>
                        ) : (
                            <div className="memory-empty">
                                <Brain size={32} />
                                <div>No personal knowledge retained yet.<br />I'll summarize traits securely over time.</div>
                            </div>
                        )
                    )}
                </div>
            </div>

            {/* History Timeline */}
            <div className="memory-section">
                <div className="memory-section-top">
                    <h2 className="memory-section-title"><History size={18} /> Conversation History</h2>
                    {history.length > 0 && (
                        <div className="memory-history-toolbar">
                            <input
                                type="text"
                                className="memory-history-input"
                                placeholder="Search past summaries..."
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                            />
                        </div>
                    )}
                </div>
                {filteredHistory.length > 0 ? (
                    <div className="memory-timeline">
                        {filteredHistory.reverse().map((entry, i) => (
                            <div key={i} className="memory-timeline-item">
                                <div className="memory-timeline-dot" />
                                <div className="memory-timeline-content">
                                    <div className="memory-timeline-header">
                                        <Clock size={14} />
                                        <span>
                                            {new Date(entry.timestamp).toLocaleDateString()} at {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                        </span>
                                    </div>
                                    <div className="memory-timeline-body">
                                        {entry.summary}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="memory-empty">
                        <History size={32} />
                        <div>{searchQuery ? 'No summaries matched your search.' : 'No conversational history captured yet.'}</div>
                    </div>
                )}
            </div>
        </div>
    );
}
