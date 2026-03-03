import React, { useRef, useEffect, useState } from 'react';
import type { PipelineStep } from '../App';

interface ChatMessage {
    id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp: string;
    status?: 'pending' | 'streaming' | 'complete' | 'error';
    toolCalls?: Array<{ name: string; args: Record<string, unknown>; status: string; result?: string }>;
}

interface ChatPanelProps {
    messages: ChatMessage[];
    onSendMessage: (content: string, skillId?: string) => void;
    isProcessing: boolean;
    onCancel: () => void;
    hasApiKey: boolean;
    onRetry: () => void;
    pipelineSteps: PipelineStep[];
    activeSkillLabel?: string;
}

const QUICK_ACTIONS = [
    '📄 Summarize this page',
    '📊 Extract all data',
    '🔗 Find all links',
    '✉️ Find emails',
];

const STEP_LABELS: Record<string, { icon: string; label: string }> = {
    page: { icon: '🌐', label: 'Page Context' },
    context: { icon: '🧠', label: 'Building Context' },
    init: { icon: '🔌', label: 'API Connection' },
    llm: { icon: '🤖', label: 'Gemini AI' },
    action: { icon: '⚡', label: 'DOM Action' },
    complete: { icon: '✅', label: 'Complete' },
    error: { icon: '❌', label: 'Error' },
};

export function ChatPanel({ messages, onSendMessage, isProcessing, onCancel, hasApiKey, pipelineSteps, onRetry, activeSkillLabel }: ChatPanelProps) {
    const [input, setInput] = useState('');
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, pipelineSteps]);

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
        const text = action.replace(/^[^\s]+\s/, '');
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
                        <div key={i} className={`tool-chip ${tc.status === 'running' ? 'running' : ''}`}>
                            <span className="tool-dot" />
                            <span>{label}</span>
                            {tc.result && <span className="tool-result"> — {tc.result.slice(0, 50)}</span>}
                        </div>
                    );
                })}
            </div>
        );
    }

    function renderPipeline() {
        if (pipelineSteps.length === 0) return null;

        return (
            <div className="pipeline-tracker">
                <div className="pipeline-header">
                    <span className="pipeline-title">⚙️ Pipeline</span>
                    <span className="pipeline-spinner" />
                </div>
                <div className="pipeline-steps">
                    {pipelineSteps.map((ps, i) => {
                        const meta = STEP_LABELS[ps.step] || { icon: '🔄', label: ps.step };
                        return (
                            <div key={`${ps.step}_${i}`} className={`pipeline-step pipeline-step-${ps.status}`}>
                                <span className="pipeline-step-icon">
                                    {ps.status === 'start' ? '⏳' : ps.status === 'done' ? '✅' : '❌'}
                                </span>
                                <span className="pipeline-step-label">{meta.label}</span>
                                {ps.detail && <span className="pipeline-step-detail">{ps.detail}</span>}
                            </div>
                        );
                    })}
                </div>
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
                                <button key={i} className="quick-action" onClick={() => handleQuickAction(action)}>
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
                        <button type="submit" className="send-btn" disabled={!input.trim() || isProcessing || !hasApiKey}>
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
                {activeSkillLabel && (
                    <div className="active-skill-chip">
                        Skill: {activeSkillLabel}
                    </div>
                )}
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
                                {msg.status === 'error' && (
                                    <button className="retry-btn" onClick={onRetry} disabled={isProcessing}>
                                        🔄 Retry
                                    </button>
                                )}
                            </div>
                            {renderToolCalls(msg.toolCalls)}
                            <span className="message-meta">
                                {formatTime(msg.timestamp)}
                                {msg.status === 'streaming' && msg.content && ' · Streaming...'}
                            </span>
                        </div>
                    </div>
                ))}

                {/* Real-time pipeline tracker */}
                {isProcessing && renderPipeline()}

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
                        <button type="button" className="send-btn cancel-btn" onClick={onCancel} title="Cancel">
                            ■
                        </button>
                    ) : (
                        <button type="submit" className="send-btn" disabled={!input.trim() || !hasApiKey}>
                            ➤
                        </button>
                    )}
                </form>
            </div>
        </div>
    );
}

function formatMarkdown(text: string): string {
    return text
        .replace(/```(\w+)?\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>')
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        .replace(/^- (.+)$/gm, '<li>$1</li>')
        .replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>')
        .replace(/^\d+\. (.+)$/gm, '<li>$1</li>')
        .replace(/^### (.+)$/gm, '<strong style="font-size:14px">$1</strong><br/>')
        .replace(/^## (.+)$/gm, '<strong style="font-size:15px">$1</strong><br/>')
        .replace(/^# (.+)$/gm, '<strong style="font-size:16px">$1</strong><br/>')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" style="color:var(--accent)">$1</a>')
        .replace(/\n\n/g, '</p><p>')
        .replace(/\n/g, '<br/>')
        .replace(/^(.*)$/, '<p>$1</p>');
}
