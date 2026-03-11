import React, { useRef, useEffect, useState } from 'react';
import type { PipelineStep } from '../App';
import { AnimatePresence, motion } from 'framer-motion';
import { FileText, BarChart, Link, Mail, Check, X, Loader2, User, ChevronUp, ChevronDown } from 'lucide-react';
import { OrbLoader } from './OrbLoader';
import { SearchingLoader } from './SearchingLoader';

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

type ActivityStepStatus = 'running' | 'done' | 'error';

interface ActivityStep {
    key: string;
    name: string;
    detail?: string;
    status: ActivityStepStatus;
}

const STEP_LABELS: Record<string, string> = {
    page: 'Page',
    context: 'Context',
    init: 'Init',
    llm: 'Thinking',
    action: 'Action',
    complete: 'Complete',
    error: 'Error',
    snapshot: 'Taking snapshot',
    extract: 'Extracting data',
    scroll: 'Scrolling',
    click: 'Clicking',
};

function formatStepName(step: string): string {
    if (STEP_LABELS[step]) return STEP_LABELS[step];
    return step
        .split(/[_\s-]+/)
        .filter(Boolean)
        .map(part => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
}

function mapPipelineStepStatus(status: PipelineStep['status']): ActivityStepStatus {
    if (status === 'start') return 'running';
    if (status === 'error') return 'error';
    return 'done';
}

interface ActivityPipelineProps {
    pipelineSteps: PipelineStep[];
    isProcessing: boolean;
}

function ActivityPipeline({ pipelineSteps, isProcessing }: ActivityPipelineProps) {
    const [historySteps, setHistorySteps] = useState<PipelineStep[]>([]);
    const [isExpanded, setIsExpanded] = useState(false);
    const prevIsProcessingRef = useRef(isProcessing);
    const viewportRef = useRef<HTMLDivElement>(null);
    const previousStatusesRef = useRef<Record<string, ActivityStepStatus>>({});
    const [centerLockKey, setCenterLockKey] = useState<string | null>(null);

    useEffect(() => {
        if (isProcessing && pipelineSteps.length === 0) {
            setHistorySteps([]);
            setIsExpanded(false);
            return;
        }
        if (pipelineSteps.length > 0) {
            setHistorySteps(pipelineSteps);
        }
    }, [pipelineSteps, isProcessing]);

    const visibleSteps = pipelineSteps.length > 0 ? pipelineSteps : historySteps;
    const activitySteps = React.useMemo<ActivityStep[]>(() => {
        const mapped = visibleSteps.map((ps, index) => ({
            key: ps.step,
            name: formatStepName(ps.step),
            detail: ps.detail,
            status: mapPipelineStepStatus(ps.status),
        }));

        if (isProcessing && !mapped.some(step => step.status === 'running')) {
            mapped.push({
                key: 'running-automation',
                name: 'Automation',
                detail: 'Running automation...',
                status: 'running',
            });
        }

        return mapped;
    }, [visibleSteps, isProcessing]);

    const hasError = activitySteps.some(step => step.status === 'error');
    const completedCount = activitySteps.filter(step => step.status === 'done').length;

    useEffect(() => {
        const previousStatuses = previousStatusesRef.current;
        let completedTransitionKey: string | null = null;

        for (const step of activitySteps) {
            if (previousStatuses[step.key] === 'running' && step.status === 'done') {
                completedTransitionKey = step.key;
                break;
            }
        }

        previousStatusesRef.current = Object.fromEntries(activitySteps.map(step => [step.key, step.status]));

        if (completedTransitionKey) {
            setCenterLockKey(completedTransitionKey);
            const timer = window.setTimeout(() => setCenterLockKey(null), 280);
            return () => window.clearTimeout(timer);
        }
    }, [activitySteps]);

    const runningStep = activitySteps.find(step => step.status === 'running');
    const centerKey = centerLockKey && activitySteps.some(step => step.key === centerLockKey)
        ? centerLockKey
        : runningStep?.key ?? activitySteps[activitySteps.length - 1]?.key;
    const centeredIndex = Math.max(
        activitySteps.findIndex(step => step.key === centerKey),
        0
    );

    useEffect(() => {
        const wasProcessing = prevIsProcessingRef.current;
        prevIsProcessingRef.current = isProcessing;

        if (!wasProcessing && isProcessing) {
            setIsExpanded(false);
            return;
        }

        if (wasProcessing && !isProcessing && activitySteps.length > 0) {
            const timer = window.setTimeout(() => setIsExpanded(false), 850);
            return () => window.clearTimeout(timer);
        }
    }, [isProcessing, activitySteps.length]);

    useEffect(() => {
        if (!isExpanded) return;
        const viewport = viewportRef.current;
        if (!viewport || activitySteps.length === 0) return;

        const target = viewport.querySelector<HTMLElement>(`[data-step-index="${centeredIndex}"]`);
        if (!target) return;

        const top = target.offsetTop - viewport.clientHeight / 2 + target.clientHeight / 2;
        viewport.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }, [centeredIndex, activitySteps.length, isExpanded]);

    if (activitySteps.length === 0) return null;

    const stateText = isProcessing ? 'Running' : hasError ? 'Needs attention' : 'Completed';

    return (
        <motion.section layout className="activity-log-shell">
            <AnimatePresence mode="wait" initial={false}>
                {(isProcessing || isExpanded) ? (
                    <motion.div
                        key="expanded"
                        layout
                        initial={{ opacity: 0, y: 18, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -10, scale: 0.98 }}
                        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                        className="activity-log-panel"
                    >
                        <div className="activity-log-header">
                            <div className="activity-log-header-main">
                                <motion.span
                                    className={`activity-log-status-dot ${hasError ? 'error' : isProcessing ? 'running' : 'done'}`}
                                    animate={isProcessing ? { scale: [1, 1.12, 1], opacity: [0.78, 1, 0.78] } : { scale: 1, opacity: 1 }}
                                    transition={isProcessing ? { duration: 1.6, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.2 }}
                                />
                                <span className="activity-log-title">Automation steps</span>
                                <span className="activity-log-meta">{activitySteps.length} steps</span>
                                <span className="activity-log-meta">{stateText}</span>
                            </div>
                            {!isProcessing && (
                                <button type="button" className="activity-log-toggle" onClick={() => setIsExpanded(false)}>
                                    <ChevronUp size={14} />
                                </button>
                            )}
                        </div>

                        <div className="activity-log-viewport-shell">
                            <div ref={viewportRef} className="activity-log-viewport">
                                <div className="activity-log-track">
                                    <AnimatePresence initial={false}>
                                        {activitySteps.map((step, index) => {
                                            const isFocused = index === centeredIndex;
                                            return (
                                                <motion.div
                                                    layout
                                                    key={step.key}
                                                    data-step-index={index}
                                                    initial={{ opacity: 0, x: -8 }}
                                                    animate={{
                                                        opacity: isFocused ? 1 : 0.5,
                                                        x: 0,
                                                    }}
                                                    exit={{ opacity: 0, x: -8 }}
                                                    transition={{ duration: 0.25, ease: 'easeOut' }}
                                                    className={`activity-step-row ${step.status} ${isFocused ? 'focused' : ''}`}
                                                >
                                                    <div className="activity-step-connector">
                                                        <div className={`activity-step-dot ${step.status}`}>
                                                            {step.status === 'running' ? (
                                                                <motion.div
                                                                    className="activity-dot-pulse"
                                                                    animate={{ scale: [1, 1.6, 1], opacity: [1, 0.3, 1] }}
                                                                    transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
                                                                />
                                                            ) : null}
                                                        </div>
                                                        {index < activitySteps.length - 1 && (
                                                            <div className={`activity-step-line ${activitySteps[index + 1]?.status === 'done' || step.status === 'done' ? 'done' : ''}`} />
                                                        )}
                                                    </div>
                                                    <div className="activity-step-text">
                                                        <span className="activity-step-name">{step.name}</span>
                                                        {step.detail && <span className="activity-step-detail"> - {step.detail}</span>}
                                                    </div>
                                                </motion.div>
                                            );
                                        })}
                                    </AnimatePresence>
                                </div>
                            </div>
                        </div>
                    </motion.div>
                ) : (
                    <motion.button
                        key="collapsed"
                        type="button"
                        onClick={() => setIsExpanded(true)}
                        initial={{ opacity: 0, y: 12, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.98 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="activity-log-collapsed"
                    >
                        <div className="activity-log-collapsed-main">
                            <motion.span
                                className={`activity-log-status-dot ${hasError ? 'error' : 'done'}`}
                                initial={{ scale: 0.9, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={{ duration: 0.22 }}
                            />
                            <span className="activity-log-title">Activity log</span>
                            <span className="activity-log-meta">{completedCount}/{activitySteps.length} done</span>
                        </div>
                        <ChevronDown size={14} />
                    </motion.button>
                )}
            </AnimatePresence>
        </motion.section>
    );
}

export function ChatPanel({ messages, onSendMessage, isProcessing, onCancel, hasApiKey, pipelineSteps, onRetry, activeSkillLabel }: ChatPanelProps) {
    const [input, setInput] = useState('');
    const [isListening, setIsListening] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const recognitionRef = useRef<any>(null);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, pipelineSteps]);

    useEffect(() => {
        if (textareaRef.current) {
            textareaRef.current.style.height = 'auto';
            textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px';
        }
    }, [input]);

    useEffect(() => {
        return () => {
            try {
                recognitionRef.current?.abort?.();
            } catch {
                // Ignore cleanup failures during unmount.
            }
        };
    }, []);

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

    async function toggleVoice() {
        if (isListening) {
            recognitionRef.current?.stop();
            setIsListening(false);
            return;
        }

        if (!navigator.mediaDevices?.getUserMedia) {
            alert('Microphone access is not available in this context.');
            return;
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach(track => track.stop());
        } catch {
            alert('Microphone permission is blocked. Allow microphone access for this extension and try again.');
            return;
        }

        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (!SpeechRecognition) {
            alert('Speech recognition is not supported in this browser.');
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.lang = 'en-US';
        recognition.interimResults = true;
        recognition.continuous = true;
        recognitionRef.current = recognition;

        let finalTranscript = '';
        const baseInput = input.replace(/\s*\[[^\]]*]$/, '').trim();

        recognition.onresult = (event: any) => {
            let interim = '';
            const finalParts: string[] = [];
            for (let i = event.resultIndex; i < event.results.length; i++) {
                const transcript = event.results[i][0].transcript.trim();
                if (event.results[i].isFinal) {
                    if (transcript) finalParts.push(transcript);
                } else {
                    interim = transcript;
                }
            }

            if (finalParts.length > 0) {
                finalTranscript = [finalTranscript, finalParts.join(' ')].filter(Boolean).join(' ').trim();
            }

            const combined = [baseInput, finalTranscript, interim ? `[${interim}]` : '']
                .filter(Boolean)
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim();

            setInput(combined);
        };

        recognition.onend = () => {
            setIsListening(false);
            recognitionRef.current = null;
            // Clean up interim brackets
            setInput(prev => prev.replace(/\s*\[[^\]]*]$/, '').trim());
        };

        recognition.onerror = (event: any) => {
            console.error('Speech recognition error:', event.error);
            setIsListening(false);
            recognitionRef.current = null;
            if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
                alert('Microphone permission was denied. Enable mic access for this extension and retry.');
            } else if (event.error === 'no-speech') {
                alert('No speech detected. Try again and speak closer to the microphone.');
            } else if (event.error === 'audio-capture') {
                alert('No microphone input detected. Check your selected input device.');
            } else if (event.error === 'network') {
                alert('Speech service network error. Check your internet connection and try again.');
            }
        };

        try {
            recognition.start();
            setIsListening(true);
        } catch (err) {
            console.error('Speech recognition start failed:', err);
            recognitionRef.current = null;
            setIsListening(false);
            alert('Could not start voice typing. Try again in a moment.');
        }
    }

    function renderPipeline() {
        return <ActivityPipeline pipelineSteps={pipelineSteps} isProcessing={isProcessing} />;
    }

    function renderToolCalls(toolCalls: ChatMessage['toolCalls']) {
        if (!toolCalls || toolCalls.length === 0) return null;
        return (
            <div className="tool-calls">
                {toolCalls.map((tc, i) => {
                    const label = tc.name.replace(/^(dom_|browser_)/, '').replace('_', ' ');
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
                                {msg.role === 'assistant' && msg.status === 'streaming' && !msg.content ? (
                                    <div className="message-content">
                                        <div className="message-bubble">
                                            <StreamingStatus pipelineSteps={pipelineSteps} />
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        <div className="message-avatar">
                                            {msg.role === 'user' ? <User size={20} /> : <div className="bot-orb-avatar" />}
                                        </div>
                                        <div className="message-content">
                                            <div className={`message-bubble ${msg.status === 'error' ? 'error' : ''}`}>
                                                {msg.content && (
                                                    <ActionStreamText text={msg.content} isStreaming={msg.status === 'streaming'} pipelineSteps={pipelineSteps} />
                                                )}
                                                {msg.status === 'error' && (
                                                    <button className="retry-btn" onClick={onRetry} disabled={isProcessing}>
                                                        Retry
                                                    </button>
                                                )}
                                            </div>
                                            {renderToolCalls(msg.toolCalls)}
                                        </div>
                                    </>
                                )}
                            </div>
                        ))}

                        {renderPipeline()}
                        <div ref={messagesEndRef} />
                    </div>
                </div>
            )}

            {/* Input Container (Centered initially, stuck to bottom when chat is active) */}
            <div className="chat-center-container">
                {isInitialEmpty && (
                    <OrbLoader />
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
                                {activeSkillLabel ? (
                                    <div className="skill-active-tag">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                        {activeSkillLabel}
                                    </div>
                                ) : (
                                    <div className="auto-skill-tag">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4"></path><path d="M12 8h.01"></path></svg>
                                        Auto skill select
                                    </div>
                                )}
                            </div>

                            {isProcessing ? (
                                <button type="button" className="send-action-btn cancel-action-btn" onClick={onCancel}>
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect></svg>
                                </button>
                            ) : (
                                <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                                    <button
                                        type="button"
                                        className={`send-action-btn mic-btn ${isListening ? 'listening' : ''}`}
                                        onClick={toggleVoice}
                                        title={isListening ? 'Stop listening' : 'Voice input'}
                                    >
                                        {isListening ? (
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="none">
                                                <rect x="6" y="4" width="4" height="16" rx="1" />
                                                <rect x="14" y="4" width="4" height="16" rx="1" />
                                            </svg>
                                        ) : (
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path>
                                                <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
                                                <line x1="12" y1="19" x2="12" y2="23"></line>
                                                <line x1="8" y1="23" x2="16" y2="23"></line>
                                            </svg>
                                        )}
                                    </button>
                                    <button type="submit" className="send-action-btn" disabled={!input.trim() || !hasApiKey}>
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                                    </button>
                                </div>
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

const ACTION_TOKENS = ['snapshot', 'extract', 'click', 'scroll', 'navigate', 'wait', 'type', 'fill', 'form', 'list', 'action'];

function isActionLogLine(line: string): boolean {
    // Strip trailing dots/ellipsis and whitespace
    const cleaned = line.replace(/\.+$/g, '').trim();
    const low = cleaned.toLowerCase();
    const words = low.split(/\s+/).filter(Boolean);
    if (words.length === 0) return true; // empty lines are noise
    // If the line is short (<=5 words) and at least one word is an action token, it's a log line
    if (words.length <= 5 && words.some(w => ACTION_TOKENS.includes(w))) return true;
    // Single word lines that are very short are likely action logs
    if (words.length === 1 && cleaned.length <= 20) return true;
    return false;
}

function humanizeAction(line: string): string {
    const low = line.toLowerCase().replace(/\.+$/g, '').trim();
    if (low.includes('click')) return 'Clicking...';
    if (low.includes('scroll')) return 'Scrolling...';
    if (low.includes('extract')) return 'Extracting data...';
    if (low.includes('snapshot')) return 'Taking snapshot...';
    if (low.includes('wait')) return 'Waiting...';
    if (low.includes('type')) return 'Typing...';
    if (low.includes('fill')) return 'Filling form...';
    if (low.includes('navigate')) return 'Navigating...';
    if (low.includes('action')) return 'Performing action...';
    return 'Working...';
}

function getStreamingLabel(pipelineSteps: PipelineStep[]): string {
    if (pipelineSteps.length === 0) return 'Searching';
    const lastStep = pipelineSteps[pipelineSteps.length - 1].step;
    const low = lastStep.toLowerCase();
    if (low.includes('click')) return 'Clicking';
    if (low.includes('scroll')) return 'Scrolling';
    if (low.includes('extract')) return 'Extracting';
    if (low.includes('snapshot')) return 'Scanning';
    if (low.includes('wait')) return 'Waiting';
    if (low.includes('type')) return 'Typing';
    if (low.includes('fill')) return 'Filling form';
    if (low.includes('navigate')) return 'Navigating';
    if (low.includes('llm')) return 'Thinking';
    if (low.includes('action')) return 'Performing';
    if (low.includes('complete')) return 'Finishing';
    return formatStepName(lastStep);
}

function StreamingStatus({ pipelineSteps }: { pipelineSteps: PipelineStep[] }) {
    const label = getStreamingLabel(pipelineSteps);
    return <SearchingLoader text={label} />;
}

function ActionStreamText({ text, isStreaming, pipelineSteps }: { text: string; isStreaming?: boolean; pipelineSteps?: PipelineStep[] }) {
    const lines = text.split('\n').map((l: string) => l.trim()).filter(Boolean);
    if (lines.length === 0) return null;

    // ALWAYS filter out action log lines from content
    const realLines = lines.filter(l => !isActionLogLine(l));
    const actionLines = lines.filter(l => isActionLogLine(l));

    // If there's real content, render only that (strip action noise)
    if (realLines.length > 0) {
        const realContent = realLines.join('\n');
        return <div dangerouslySetInnerHTML={{ __html: formatMarkdown(realContent) }} />;
    }

    // All lines are action logs
    if (isStreaming && actionLines.length > 0) {
        // Show SearchingLoader with the humanized action
        const lastAction = actionLines[actionLines.length - 1];
        const low = lastAction.toLowerCase().replace(/\.+$/g, '').trim();
        let label = 'Working';
        if (low.includes('click')) label = 'Clicking';
        else if (low.includes('scroll')) label = 'Scrolling';
        else if (low.includes('extract')) label = 'Extracting';
        else if (low.includes('snapshot')) label = 'Scanning';
        else if (low.includes('wait')) label = 'Waiting';
        else if (low.includes('type')) label = 'Typing';
        else if (low.includes('fill')) label = 'Filling form';
        else if (low.includes('navigate')) label = 'Navigating';
        else if (low.includes('action')) label = 'Performing';

        return <SearchingLoader text={label} />;
    }

    // Completed message that was all action logs — hide entirely
    return null;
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
