import React, { useRef, useEffect, useState } from 'react';

interface ChatMessage {
    id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp: string;
    status?: 'pending' | 'streaming' | 'complete' | 'error';
    toolCalls?: Array<{ name: string; args: Record<string, unknown>; status: string }>;
}

interface ChatPanelProps {
    messages: ChatMessage[];
    onSendMessage: (content: string, skillId?: string) => void;
    isProcessing: boolean;
    onCancel: () => void;
    hasApiKey: boolean;
}

const QUICK_ACTIONS = [
    '📄 Summarize this page',
    '📊 Extract all data',
    '🔗 Find all links',
    '✉️ Find emails',
];

export function ChatPanel({ messages, onSendMessage, isProcessing, onCancel, hasApiKey }: ChatPanelProps) {
    const [input, setInput] = useState('');
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // Auto-scroll to bottom
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    // Auto-resize textarea
    useEffect(() => {
        if (textareaRef.current) {
            textareaRef.current.style.height = 'auto';
            textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 120) + 'px';
        }
    }, [input]);

    function handleSubmit(e?: React.FormEvent) {
        e?.preventDefault();
        if (!input.trim() || isProcessing || !hasApiKey) return;
        onSendMessage(input.trim());
        setInput('');
    }

    function handleKeyDown(e: React.KeyboardEvent) {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSubmit();
        }
    }

    function handleQuickAction(action: string) {
        const text = action.replace(/^[^\s]+\s/, ''); // Remove emoji prefix
        onSendMessage(text);
    }

    function formatTime(timestamp: string) {
        try {
            return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        } catch {
            return '';
        }
    }

    function renderToolCalls(toolCalls: ChatMessage['toolCalls']) {
        if (!toolCalls || toolCalls.length === 0) return null;
        return (
            <div className="tool-calls">
                {toolCalls.map((tc, i) => {
                    const label = tc.name.replace('dom_', '').replace('_', ' ');
                    return (
                        <span key={i} className={`tool-chip ${tc.status === 'running' ? 'running' : ''}`}>
                            <span className="tool-dot" />
                            {label}
                        </span>
                    );
                })}
            </div>
        );
    }

    // Welcome screen when no messages
    if (messages.length === 0) {
        return (
            <div className="chat-panel">
                <div className="welcome">
                    <span className="welcome-icon">🚀</span>
                    <h2>Do Nothing. Do Everything.</h2>
                    <p>
                        Tell me what you want to do on this page. I can click, type, scroll, extract data,
                        and automate any task across the web.
                    </p>
                    {hasApiKey ? (
                        <div className="quick-actions">
                            {QUICK_ACTIONS.map((action, i) => (
                                <button
                                    key={i}
                                    className="quick-action"
                                    onClick={() => handleQuickAction(action)}
                                >
                                    {action}
                                </button>
                            ))}
                        </div>
                    ) : (
                        <p style={{ color: 'var(--warning)', fontSize: '12px' }}>
                            ⚠️ Set your Gemini API key in Settings to get started
                        </p>
                    )}
                </div>

                <div className="chat-input-area">
                    <form onSubmit={handleSubmit} className="chat-input-wrapper">
                        <textarea
                            ref={textareaRef}
                            className="chat-input"
                            value={input}
                            onChange={e => setInput(e.target.value)}
                            onKeyDown={handleKeyDown}
                            placeholder={hasApiKey ? "What do you want to do on this page?" : "Set API key in Settings first..."}
                            disabled={!hasApiKey}
                            rows={1}
                        />
                        <button
                            type="submit"
                            className="send-btn"
                            disabled={!input.trim() || isProcessing || !hasApiKey}
                        >
                            ➤
                        </button>
                    </form>
                </div>
            </div>
        );
    }

    return (
        <div className="chat-panel">
            <div className="messages-area">
                {messages.map(msg => (
                    <div key={msg.id} className={`message ${msg.role}`}>
                        <div className="message-avatar">
                            {msg.role === 'user' ? '👤' : '🚀'}
                        </div>
                        <div className="message-content">
                            <div className={`message-bubble ${msg.status === 'error' ? 'error' : ''}`}>
                                {msg.status === 'streaming' && !msg.content && (
                                    <div className="streaming-indicator">
                                        <span className="streaming-dot" />
                                        <span className="streaming-dot" />
                                        <span className="streaming-dot" />
                                    </div>
                                )}
                                {msg.content && (
                                    <div dangerouslySetInnerHTML={{ __html: formatMarkdown(msg.content) }} />
                                )}
                            </div>
                            {renderToolCalls(msg.toolCalls)}
                            <span className="message-meta">
                                {formatTime(msg.timestamp)}
                                {msg.status === 'streaming' && ' · Thinking...'}
                            </span>
                        </div>
                    </div>
                ))}
                <div ref={messagesEndRef} />
            </div>

            <div className="chat-input-area">
                <form onSubmit={handleSubmit} className="chat-input-wrapper">
                    <textarea
                        ref={textareaRef}
                        className="chat-input"
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder={isProcessing ? "Working on it..." : "What do you want to do?"}
                        disabled={isProcessing}
                        rows={1}
                    />
                    {isProcessing ? (
                        <button
                            type="button"
                            className="send-btn cancel-btn"
                            onClick={onCancel}
                            title="Cancel"
                        >
                            ■
                        </button>
                    ) : (
                        <button
                            type="submit"
                            className="send-btn"
                            disabled={!input.trim() || !hasApiKey}
                        >
                            ➤
                        </button>
                    )}
                </form>
            </div>
        </div>
    );
}

// Simple markdown-to-HTML formatter
function formatMarkdown(text: string): string {
    return text
        // Code blocks
        .replace(/```(\w+)?\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>')
        // Inline code
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        // Bold
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        // Italic
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        // Bullets
        .replace(/^- (.+)$/gm, '<li>$1</li>')
        .replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>')
        // Numbered lists
        .replace(/^\d+\. (.+)$/gm, '<li>$1</li>')
        // Headers
        .replace(/^### (.+)$/gm, '<strong style="font-size:14px">$1</strong><br/>')
        .replace(/^## (.+)$/gm, '<strong style="font-size:15px">$1</strong><br/>')
        .replace(/^# (.+)$/gm, '<strong style="font-size:16px">$1</strong><br/>')
        // Links
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" style="color:var(--accent)">$1</a>')
        // Paragraphs
        .replace(/\n\n/g, '</p><p>')
        .replace(/\n/g, '<br/>')
        .replace(/^(.*)$/, '<p>$1</p>');
}
