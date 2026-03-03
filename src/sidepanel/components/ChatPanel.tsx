import React, { useRef, useEffect, useState } from 'react';
import type { PipelineStep } from '../App';
import { FileText, BarChart, Link, Mail, Check, X, Circle, Loader2, User, Bot } from 'lucide-react';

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
    { icon: <FileText size={16} />, label: 'Summarize page', text: 'Summarize this page' },
    { icon: <BarChart size={16} />, label: 'Extract data', text: 'Extract all data' },
    { icon: <Link size={16} />, label: 'Find links', text: 'Find all links' },
    { icon: <Mail size={16} />, label: 'Find emails', text: 'Find emails' },
];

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
            textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px';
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

    function handleQuickAction(text: string) {
        onSendMessage(text);
    }

    function renderPipeline() {
        if (pipelineSteps.length === 0) return null;

        return (
            <div className="pplx-pipeline-container">
                <div className="pplx-pipeline-line"></div>
                {pipelineSteps.map((ps, i) => {
                    const isRunning = ps.status === 'start';
                    const isError = ps.status === 'error';
                    return (
                        <div key={`${ps.step}_${i}`} className="pplx-step-wrapper">
                            <div className="pplx-step-icon-box" style={{ color: isRunning ? 'var(--accent)' : isError ? 'var(--error)' : 'var(--text-secondary)' }}>
                                <div className="pplx-step-icon-bg"></div>
                                {isRunning ? (
                                    <Loader2 size={14} className="tree-icon" />
                                ) : isError ? (
                                    <X size={14} />
                                ) : (
                                    <Check size={14} />
                                )}
                            </div>
                            <div className="pplx-step-text">
                                {ps.step} {ps.detail && <span style={{ opacity: 0.6 }}>- {ps.detail}</span>}
                            </div>
                        </div>
                    );
                })}
                {isProcessing && (
                    <div className="pplx-step-wrapper">
                        <div className="pplx-step-icon-box" style={{ color: 'var(--accent)' }}>
                            <div className="pplx-step-icon-bg"></div>
                            <Loader2 size={14} className="tree-icon" />
                        </div>
                        <div className="pplx-step-text">Running automation...</div>
                    </div>
                )}
            </div>
        );
    }

    function renderToolCalls(toolCalls: ChatMessage['toolCalls']) {
        if (!toolCalls || toolCalls.length === 0) return null;
        return (
            <div className="tool-calls">
                {toolCalls.map((tc, i) => {
                    const label = tc.name.replace('dom_', '').replace('_', ' ');
                    return (
                        <div key={i} className={`tool-chip ${tc.status === 'running' ? 'running' : ''}`}>
                            {tc.status === 'running' && <span className="tool-dot" />}
                            <span>{label}</span>
                        </div>
                    );
                })}
            </div>
        );
    }

    const isInitialEmpty = messages.length === 0;

    return (
        <div className={`chat-layout ${!isInitialEmpty ? 'has-messages' : ''}`}>

            {/* If messages exist, render chat history above the input */}
            {!isInitialEmpty && (
                <div className="chat-messages-scroll">
                    <div className="chat-messages-container">
                        {activeSkillLabel && (
                            <div className="active-skill-label">
                                Skill active: {activeSkillLabel}
                            </div>
                        )}

                        {messages.map(msg => (
                            <div key={msg.id} className={`message ${msg.role}`}>
                                <div className="message-avatar">
                                    {msg.role === 'user' ? <User size={20} /> : <Bot size={20} />}
                                </div>
                                <div className="message-content">
                                    <div className={`message-bubble ${msg.status === 'error' ? 'error' : ''}`}>
                                        {msg.status === 'streaming' && !msg.content && (
                                            <span style={{ opacity: 0.5 }}>Thinking...</span>
                                        )}
                                        {msg.content && (
                                            <div dangerouslySetInnerHTML={{ __html: formatMarkdown(msg.content) }} />
                                        )}
                                        {msg.status === 'error' && (
                                            <button className="retry-btn" onClick={onRetry} disabled={isProcessing}>
                                                Retry
                                            </button>
                                        )}
                                    </div>
                                    {renderToolCalls(msg.toolCalls)}
                                </div>
                            </div>
                        ))}

                        {isProcessing && renderPipeline()}
                        <div ref={messagesEndRef} />
                    </div>
                </div>
            )}

            {/* Input Container (Centered initially, stuck to bottom when chat is active) */}
            <div className="chat-center-container">
                {isInitialEmpty && (
                    <div className="logo-big">
                        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="logo-icon-big">
                            <circle cx="12" cy="12" r="10"></circle>
                            <circle cx="12" cy="12" r="4"></circle>
                            <line x1="21.17" y1="8" x2="12" y2="8"></line>
                            <line x1="3.95" y1="6.06" x2="8.54" y2="14"></line>
                            <line x1="10.88" y1="21.94" x2="15.46" y2="14"></line>
                        </svg>
                        <h1 className="logo-text-big">Do Nothing</h1>
                    </div>
                )}

                <div className="search-box-wrapper">
                    <form onSubmit={handleSubmit}>
                        <textarea
                            ref={textareaRef}
                            className="search-input"
                            value={input}
                            onChange={e => setInput(e.target.value)}
                            onKeyDown={handleKeyDown}
                            placeholder={hasApiKey ? "Ask me anything..." : "Set an API key in Settings..."}
                            disabled={!hasApiKey}
                            rows={1}
                        />
                        <div className="search-actions">
                            <div className="search-left-actions">
                                <button type="button" className="search-action-btn">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                                    Focus
                                </button>
                                <button type="button" className="search-action-btn">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>
                                    Attach
                                </button>
                            </div>

                            {isProcessing ? (
                                <button type="button" className="send-action-btn cancel-action-btn" onClick={onCancel}>
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect></svg>
                                </button>
                            ) : (
                                <button type="submit" className="send-action-btn" disabled={!input.trim() || !hasApiKey}>
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                                </button>
                            )}
                        </div>
                    </form>
                </div>

                {isInitialEmpty && hasApiKey && (
                    <div className="quick-proposals">
                        {QUICK_ACTIONS.map((action, i) => (
                            <button key={i} className="proposal-btn" onClick={() => handleQuickAction(action.text)}>
                                <span>{action.icon}</span>
                                <span>{action.label}</span>
                            </button>
                        ))}
                    </div>
                )}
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
