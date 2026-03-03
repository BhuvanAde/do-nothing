// Session manager — conversation history per tab
// Inspired by nanobot's SessionManager

export interface ChatMessage {
    id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp: string;
    toolCalls?: ToolCallInfo[];
    status?: 'pending' | 'streaming' | 'complete' | 'error';
}

export interface ToolCallInfo {
    name: string;
    args: Record<string, unknown>;
    result?: string;
    status: 'running' | 'done' | 'error';
}

export interface Session {
    id: string;
    messages: ChatMessage[];
    createdAt: string;
    updatedAt: string;
    pageUrl?: string;
    pageTitle?: string;
}

const SESSIONS_KEY = 'donothing_sessions';
const ACTIVE_SESSION_KEY = 'donothing_active_session';

export class SessionManager {
    private sessions: Map<string, Session> = new Map();
    private activeSessionId: string | null = null;
    private saveTimer: ReturnType<typeof setTimeout> | null = null;

    async load(): Promise<void> {
        const result = await chrome.storage.local.get([SESSIONS_KEY, ACTIVE_SESSION_KEY]);
        if (result[SESSIONS_KEY]) {
            const sessionsObj = result[SESSIONS_KEY] as Record<string, Session>;
            this.sessions = new Map(Object.entries(sessionsObj));
        }
        this.activeSessionId = result[ACTIVE_SESSION_KEY] || null;
    }

    async save(): Promise<void> {
        const sessionsObj = Object.fromEntries(this.sessions);
        await chrome.storage.local.set({
            [SESSIONS_KEY]: sessionsObj,
            [ACTIVE_SESSION_KEY]: this.activeSessionId,
        });
    }

    // Debounced auto-save — writes to storage 500ms after last mutation
    private autoSave(): void {
        if (this.saveTimer) clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => {
            this.save().catch(err => console.error('[DoNothing] Auto-save failed:', err));
        }, 500);
    }

    getOrCreate(id?: string): Session {
        if (id && this.sessions.has(id)) {
            return this.sessions.get(id)!;
        }

        const newId = id || `session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const session: Session = {
            id: newId,
            messages: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };
        this.sessions.set(newId, session);
        this.activeSessionId = newId;
        this.autoSave();
        return session;
    }

    getActive(): Session {
        if (this.activeSessionId && this.sessions.has(this.activeSessionId)) {
            return this.sessions.get(this.activeSessionId)!;
        }
        return this.getOrCreate();
    }

    setActive(id: string): void {
        this.activeSessionId = id;
        this.autoSave();
    }

    addMessage(sessionId: string, message: ChatMessage): void {
        const session = this.sessions.get(sessionId);
        if (session) {
            session.messages.push(message);
            session.updatedAt = new Date().toISOString();
            this.autoSave();
        }
    }

    updateMessage(sessionId: string, messageId: string, updates: Partial<ChatMessage>): void {
        const session = this.sessions.get(sessionId);
        if (session) {
            const msg = session.messages.find(m => m.id === messageId);
            if (msg) {
                Object.assign(msg, updates);
                session.updatedAt = new Date().toISOString();
                this.autoSave();
            }
        }
    }

    getHistory(sessionId: string, maxMessages = 50): Array<{ role: string; content: string }> {
        const session = this.sessions.get(sessionId);
        if (!session) return [];

        return session.messages
            .filter(m => m.status === 'complete' || m.role === 'user')
            .slice(-maxMessages)
            .map(m => ({ role: m.role, content: m.content }));
    }

    listSessions(): Session[] {
        return Array.from(this.sessions.values())
            .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    }

    async deleteSession(id: string): Promise<void> {
        this.sessions.delete(id);
        if (this.activeSessionId === id) {
            const remaining = this.listSessions();
            this.activeSessionId = remaining.length > 0 ? remaining[0].id : null;
        }
        await this.save();
    }

    async clearAll(): Promise<void> {
        this.sessions.clear();
        this.activeSessionId = null;
        await this.save();
    }

    async newSession(): Promise<Session> {
        const session = this.getOrCreate();
        this.activeSessionId = session.id;
        await this.save();
        return session;
    }
}

export const sessionManager = new SessionManager();
