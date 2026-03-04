import React, { useState, useEffect, useCallback } from 'react';
import { ChatPanel } from './components/ChatPanel';
import { SkillsPanel } from './components/SkillsPanel';
import { MemoryPanel } from './components/MemoryPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { MessageSquare, Zap, Brain, Settings, History } from 'lucide-react';

type Tab = 'chat' | 'skills' | 'history' | 'memory' | 'settings';

interface ChatMessage {
    id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp: string;
    status?: 'pending' | 'streaming' | 'complete' | 'error';
    toolCalls?: Array<{ name: string; args: Record<string, unknown>; status: string; result?: string }>;
}

export interface Session {
    id: string;
    messages: ChatMessage[];
    createdAt: string;
    updatedAt: string;
    pageUrl?: string;
    pageTitle?: string;
}

export interface PipelineStep {
    id: string;
    step: string;
    status: 'start' | 'done' | 'error';
    detail?: string;
    timestamp: number;
}

// Tokens that represent raw pipeline action logs — not real LLM content
const ACTION_LOG_TOKENS = ['snapshot', 'extract', 'click', 'scroll', 'navigate', 'wait', 'type', 'fill', 'form', 'list', 'action'];

function isActionLogLine(line: string): boolean {
    const cleaned = line.replace(/\.+$/g, '').trim();
    const low = cleaned.toLowerCase();
    const words = low.split(/\s+/).filter(Boolean);
    if (words.length === 0) return true;
    if (words.length <= 5 && words.some(w => ACTION_LOG_TOKENS.includes(w))) return true;
    if (words.length === 1 && cleaned.length <= 20) return true;
    return false;
}

function stripActionLogLines(content: string): string {
    if (!content) return content;
    const lines = content.split('\n');
    const filtered = lines.filter(l => !isActionLogLine(l.trim()));
    return filtered.join('\n');
}

export function App() {
    const [activeTab, setActiveTab] = useState<Tab>('chat');
    const [session, setSession] = useState<Session | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);
    const [hasApiKey, setHasApiKey] = useState(false);
    const [currentUrl, setCurrentUrl] = useState('');
    const [pipelineSteps, setPipelineSteps] = useState<PipelineStep[]>([]);
    const [activeSkillLabel, setActiveSkillLabel] = useState('');

    useEffect(() => {
        loadSession();
        checkApiKey();
        getCurrentUrl();
    }, []);

    // Listen for ALL updates from background
    useEffect(() => {
        const listener = (message: any) => {
            switch (message.type) {
                case 'CHAT_UPDATE': {
                    const cleanedContent = message.content ? stripActionLogLines(message.content) : message.content;
                    setSession(prev => {
                        if (!prev) return prev;
                        const updated = { ...prev };
                        updated.messages = updated.messages.map(m => {
                            if (m.id === message.messageId) {
                                return {
                                    ...m,
                                    content: cleanedContent ?? m.content,
                                    status: message.status,
                                };
                            }
                            return m;
                        });
                        return updated;
                    });
                    if (message.status === 'complete' || message.status === 'error') {
                        setIsProcessing(false);
                        // Clear pipeline after a short delay so user can see final state
                        setTimeout(() => setPipelineSteps([]), 2000);
                    }
                    break;
                }

                case 'TOOL_CALL': {
                    setSession(prev => {
                        if (!prev) return prev;
                        const updated = { ...prev };
                        updated.messages = updated.messages.map(m => {
                            if (m.id === message.messageId) {
                                const toolCalls = [...(m.toolCalls || [])];
                                toolCalls.push({
                                    name: message.toolName,
                                    args: message.toolArgs,
                                    status: 'running',
                                });
                                return { ...m, toolCalls };
                            }
                            return m;
                        });
                        return updated;
                    });
                    break;
                }

                case 'TOOL_RESULT': {
                    setSession(prev => {
                        if (!prev) return prev;
                        const updated = { ...prev };
                        updated.messages = updated.messages.map(m => {
                            if (m.id === message.messageId) {
                                const toolCalls = (m.toolCalls || []).map(tc =>
                                    tc.name === message.toolName && tc.status === 'running'
                                        ? { ...tc, status: 'done', result: message.result }
                                        : tc
                                );
                                return { ...m, toolCalls };
                            }
                            return m;
                        });
                        return updated;
                    });
                    break;
                }

                case 'PIPELINE_STEP': {
                    setPipelineSteps(prev => {
                        // Update existing step or add new one
                        const existing = prev.findIndex(s => s.step === message.step);
                        const step: PipelineStep = {
                            id: `${message.step}_${Date.now()}`,
                            step: message.step,
                            status: message.status,
                            detail: message.detail,
                            timestamp: Date.now(),
                        };
                        if (existing >= 0) {
                            const updated = [...prev];
                            updated[existing] = step;
                            return updated;
                        }
                        return [...prev, step];
                    });
                    break;
                }

                case 'ACTIVE_SKILL': {
                    setActiveSkillLabel(message.skillName || '');
                    break;
                }
            }
        };

        chrome.runtime.onMessage.addListener(listener);
        return () => chrome.runtime.onMessage.removeListener(listener);
    }, []);

    async function loadSession() {
        try {
            const response = await chrome.runtime.sendMessage({ type: 'GET_ACTIVE_SESSION' });
            if (response?.session) {
                setSession(response.session);
            }
        } catch (err) {
            console.error('Failed to load session:', err);
        }
    }

    async function checkApiKey() {
        try {
            const response = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
            setHasApiKey(!!response?.apiKey);
        } catch {
            setHasApiKey(false);
        }
    }

    async function getCurrentUrl() {
        try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            setCurrentUrl(tab?.url || '');
        } catch {
            setCurrentUrl('');
        }
    }

    const handleSendMessage = useCallback(async (content: string, skillId?: string) => {
        if (!content.trim() || isProcessing) return;

        setIsProcessing(true);
        setPipelineSteps([]); // Reset pipeline

        const userMsg: ChatMessage = {
            id: `msg_${Date.now()}_user`,
            role: 'user',
            content: content.trim(),
            timestamp: new Date().toISOString(),
            status: 'complete',
        };

        const assistantMsg: ChatMessage = {
            id: `msg_${Date.now()}_assistant`,
            role: 'assistant',
            content: '',
            timestamp: new Date().toISOString(),
            status: 'streaming',
        };

        setSession(prev => {
            if (!prev) {
                return {
                    id: `session_${Date.now()}`,
                    messages: [userMsg, assistantMsg],
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                };
            }
            return {
                ...prev,
                messages: [...prev.messages, userMsg, assistantMsg],
                updatedAt: new Date().toISOString(),
            };
        });

        try {
            await chrome.runtime.sendMessage({
                type: 'CHAT_MESSAGE',
                content: content.trim(),
                skillId,
                userMessageId: userMsg.id,
                assistantMessageId: assistantMsg.id,
            });
        } catch (err) {
            setIsProcessing(false);
            setPipelineSteps([]);
            setSession(prev => {
                if (!prev) return prev;
                return {
                    ...prev,
                    messages: prev.messages.map(m =>
                        m.id === assistantMsg.id
                            ? { ...m, content: `Error: ${err instanceof Error ? err.message : 'Unknown error'}`, status: 'error' as const }
                            : m
                    ),
                };
            });
        }
    }, [isProcessing]);

    const handleNewSession = useCallback(async () => {
        try {
            const response = await chrome.runtime.sendMessage({ type: 'NEW_SESSION' });
            if (response?.session) {
                setSession(response.session);
            }
        } catch (err) {
            console.error('Failed to create new session:', err);
        }
    }, []);

    const handleCancelTask = useCallback(async () => {
        try {
            await chrome.runtime.sendMessage({ type: 'CANCEL_TASK' });
            setIsProcessing(false);
            setPipelineSteps([]);
        } catch (err) {
            console.error('Failed to cancel task:', err);
        }
    }, []);

    const handleSkillSelect = useCallback((skillId: string, prompt: string) => {
        setActiveTab('chat');
        handleSendMessage(prompt, skillId);
    }, [handleSendMessage]);

    const handleRetry = useCallback(() => {
        // Find last user message and resend
        const msgs = session?.messages || [];
        for (let i = msgs.length - 1; i >= 0; i--) {
            if (msgs[i].role === 'user') {
                handleSendMessage(msgs[i].content);
                return;
            }
        }
    }, [session, handleSendMessage]);

    const tabs: Array<{ id: Tab; icon: React.ReactNode; label: string }> = [
        { id: 'chat', icon: <MessageSquare size={16} />, label: 'Chat' },
        { id: 'skills', icon: <Zap size={16} />, label: 'Skills' },
        { id: 'history', icon: <History size={16} />, label: 'History' },
        { id: 'memory', icon: <Brain size={16} />, label: 'Memory' },
        { id: 'settings', icon: <Settings size={16} />, label: 'Settings' },
    ];

    return (
        <div className="app-container">
            {/* Top Bar for tabs */}
            <header className="top-nav">
                <div className="tab-nav">
                    {tabs.map(tab => (
                        <button
                            key={tab.id}
                            className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
                            onClick={() => setActiveTab(tab.id)}
                        >
                            <span className="tab-icon">{tab.icon}</span>
                            {activeTab === tab.id && <span className="tab-label">{tab.label}</span>}
                        </button>
                    ))}
                </div>
                <button className="new-chat-btn" onClick={handleNewSession} title="New Chat">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                </button>
            </header>

            <main className="main-content">
                {activeTab === 'chat' && (
                    <ChatPanel
                        messages={session?.messages || []}
                        onSendMessage={handleSendMessage}
                        isProcessing={isProcessing}
                        onCancel={handleCancelTask}
                        hasApiKey={hasApiKey}
                        pipelineSteps={pipelineSteps}
                        onRetry={handleRetry}
                        activeSkillLabel={activeSkillLabel}
                    />
                )}
                {activeTab === 'skills' && (
                    <div className="scroll-panel">
                        <SkillsPanel
                            currentUrl={currentUrl}
                            onSelectSkill={handleSkillSelect}
                        />
                    </div>
                )}
                {activeTab === 'history' && (
                    <div className="scroll-panel">
                        <HistoryPanel
                            onLoadSession={async (sessionId) => {
                                await chrome.runtime.sendMessage({ type: 'SET_ACTIVE_SESSION', sessionId });
                                await loadSession();
                                setActiveTab('chat');
                            }}
                        />
                    </div>
                )}
                {activeTab === 'memory' && (
                    <div className="scroll-panel">
                        <MemoryPanel />
                    </div>
                )}
                {activeTab === 'settings' && (
                    <div className="scroll-panel">
                        <SettingsPanel onApiKeyChange={(hasKey) => setHasApiKey(hasKey)} />
                    </div>
                )}
            </main>
        </div>
    );
}
