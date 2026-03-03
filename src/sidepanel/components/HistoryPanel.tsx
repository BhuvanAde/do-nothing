import React, { useEffect, useState } from 'react';
import { History, MessageSquare, Trash2, CalendarDays } from 'lucide-react';
import { Session } from '../App';

interface HistoryPanelProps {
    onLoadSession: (sessionId: string) => void;
}

export function HistoryPanel({ onLoadSession }: HistoryPanelProps) {
    const [sessions, setSessions] = useState<Session[]>([]);

    useEffect(() => {
        loadSessions();
    }, []);

    async function loadSessions() {
        try {
            const response = await chrome.runtime.sendMessage({ type: 'GET_SESSIONS' });
            if (response?.sessions) {
                setSessions(response.sessions);
            }
        } catch (err) {
            console.error('Failed to load history:', err);
        }
    }

    async function handleDelete(id: string, e: React.MouseEvent) {
        e.stopPropagation(); // prevent clicking the card body
        try {
            await chrome.runtime.sendMessage({ type: 'DELETE_SESSION', sessionId: id });
            await loadSessions();
        } catch (err) {
            console.error('Failed to delete session:', err);
        }
    }

    const formatDate = (dateString: string) => {
        const d = new Date(dateString);
        return d.toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit'
        });
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', width: '100%', maxWidth: '768px', margin: '0 auto', padding: '24px 0', paddingBottom: '96px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '0 8px' }}>
                <h1 style={{ fontSize: '24px', fontWeight: 400, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <History size={24} style={{ color: 'var(--text-secondary)' }} /> Chat History
                </h1>
                <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: 0 }}>Review and resume your past interactions with the automated assistant.</p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {sessions.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '48px 0', color: 'var(--text-muted)' }}>
                        <MessageSquare size={32} style={{ margin: '0 auto 16px', opacity: 0.5 }} />
                        <p>No chat history found.</p>
                    </div>
                ) : (
                    sessions.map(session => (
                        <div
                            key={session.id}
                            className="card"
                            style={{
                                cursor: 'pointer',
                                border: '1px solid rgba(255, 255, 255, 0.05)',
                                display: 'flex',
                                justifyContent: 'space-between'
                            }}
                            onClick={() => onLoadSession(session.id)}
                        >
                            <div className="card-content" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px', flex: 1, paddingBottom: '20px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <MessageSquare size={16} className="text-[var(--text-primary)]" />
                                            <span style={{ fontSize: '16px', fontWeight: 500, color: 'var(--text-primary)' }}>
                                                {session.pageTitle || 'General Chat'}
                                            </span>
                                        </div>
                                        <span style={{ fontSize: '13px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <CalendarDays size={14} /> {formatDate(session.updatedAt)}
                                        </span>
                                    </div>
                                    <button
                                        className="btn btn-ghost"
                                        style={{ padding: '8px', height: 'auto', color: 'var(--text-muted)' }}
                                        onClick={(e) => handleDelete(session.id, e)}
                                        title="Delete chat"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                                <div style={{ fontSize: '14px', color: 'var(--text-secondary)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                    {session.messages[session.messages.length - 1]?.content || 'Empty Session'}
                                </div>
                                <div style={{ display: 'flex', marginTop: '4px' }}>
                                    <span className="badge badge-secondary" style={{ fontSize: '11px' }}>
                                        {session.messages.length} messages
                                    </span>
                                </div>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
