import React, { useEffect, useState } from 'react';
import { MessageSquare, Trash2, Clock, ExternalLink } from 'lucide-react';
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
        e.stopPropagation();
        try {
            await chrome.runtime.sendMessage({ type: 'DELETE_SESSION', sessionId: id });
            await loadSessions();
        } catch (err) {
            console.error('Failed to delete session:', err);
        }
    }

    const formatDate = (dateString: string) => {
        const d = new Date(dateString);
        const now = new Date();
        const diffMs = now.getTime() - d.getTime();
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        const diffDays = Math.floor(diffMs / 86400000);

        if (diffMins < 1) return 'Just now';
        if (diffMins < 60) return `${diffMins}m ago`;
        if (diffHours < 24) return `${diffHours}h ago`;
        if (diffDays < 7) return `${diffDays}d ago`;
        return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    };

    const getPreview = (session: Session) => {
        // Get the first user message as the preview
        const userMsg = session.messages.find(m => m.role === 'user');
        return userMsg?.content || 'Empty session';
    };

    if (sessions.length === 0) {
        return (
            <div className="history-empty">
                <MessageSquare size={28} />
                <span>No conversations yet</span>
                <span className="history-empty-hint">Start chatting to see your history here</span>
            </div>
        );
    }

    return (
        <div className="history-container">
            {sessions.map(session => (
                <div
                    key={session.id}
                    className="history-card"
                    onClick={() => onLoadSession(session.id)}
                >
                    <div className="history-card-top">
                        <div className="history-card-title">
                            {session.pageTitle || 'General Chat'}
                        </div>
                        <button
                            className="history-card-delete"
                            onClick={(e) => handleDelete(session.id, e)}
                            title="Delete"
                        >
                            <Trash2 size={14} />
                        </button>
                    </div>
                    <div className="history-card-preview">
                        {getPreview(session)}
                    </div>
                    <div className="history-card-meta">
                        <span className="history-card-time">
                            <Clock size={12} />
                            {formatDate(session.updatedAt)}
                        </span>
                        <span className="history-card-count">
                            {session.messages.length} msg{session.messages.length !== 1 ? 's' : ''}
                        </span>
                    </div>
                </div>
            ))}
        </div>
    );
}
