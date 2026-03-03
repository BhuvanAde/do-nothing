import React, { useState, useEffect, useCallback } from 'react';
import { ChatPanel } from './components/ChatPanel';
import { SkillsPanel } from './components/SkillsPanel';
import { MemoryPanel } from './components/MemoryPanel';
import { SettingsPanel } from './components/SettingsPanel';

type Tab = 'chat' | 'skills' | 'memory' | 'settings';

interface ChatMessage {
    id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp: string;
    status?: 'pending' | 'streaming' | 'complete' | 'error';
    toolCalls?: Array<{ name: string; args: Record<string, unknown>; status: string; result?: string }>;
}

interface Session {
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
                    setSession(prev => {
                        if (!prev) return prev;
                        const updated = { ...prev };
                        updated.messages = updated.messages.map(m => {
                            if (m.id === message.messageId) {
                                return {
                                    ...m,
                                    content: message.content ?? m.content,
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

    const tabs: Array<{ id: Tab; icon: string; label: string }> = [
        { id: 'chat', icon: '💬', label: 'Chat' },
        { id: 'skills', icon: '⚡', label: 'Skills' },
        { id: 'memory', icon: '🧠', label: 'Memory' },
        { id: 'settings', icon: '⚙️', label: 'Settings' },
    ];

    return (
        <div className="app">
            <header className="header">
                <div className="header-logo">
                    <span className="logo-icon">🚀</span>
                    <h1>Do Nothing</h1>
                </div>
                <div className="header-actions">
                    <button className="header-btn" onClick={handleNewSession} title="New Chat">
                        ✨
                    </button>
                </div>
            </header>

            <nav className="tab-nav">
                {tabs.map(tab => (
                    <button
                        key={tab.id}
                        className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
                        onClick={() => setActiveTab(tab.id)}
                    >
                        <span className="tab-icon">{tab.icon}</span>
                        {tab.label}
                    </button>
                ))}
            </nav>

            <div className="panel-container">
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
                    <SkillsPanel
                        currentUrl={currentUrl}
                        onSelectSkill={handleSkillSelect}
                    />
                )}
                {activeTab === 'memory' && <MemoryPanel />}
                {activeTab === 'settings' && (
                    <SettingsPanel onApiKeyChange={(hasKey) => setHasApiKey(hasKey)} />
                )}
            </div>

            <div className="status-bar">
                <span className={`status-dot ${!hasApiKey ? 'no-key' : ''}`} />
                <span>
                    {!hasApiKey
                        ? 'API key required — go to Settings'
                        : isProcessing
                            ? 'Processing...'
                            : 'Ready'}
                </span>
            </div>
        </div>
    );
}
