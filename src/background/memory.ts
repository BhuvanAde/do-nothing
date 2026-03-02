// Memory system — two-layer: long-term facts + history log
// Inspired by nanobot's MemoryStore

export interface MemoryData {
    longTerm: string;
    history: HistoryEntry[];
    lastConsolidated: number;
}

export interface HistoryEntry {
    timestamp: string;
    summary: string;
}

const STORAGE_KEY = 'donothing_memory';

export class MemoryStore {
    private data: MemoryData = {
        longTerm: '',
        history: [],
        lastConsolidated: 0,
    };

    async load(): Promise<void> {
        const result = await chrome.storage.local.get(STORAGE_KEY);
        if (result[STORAGE_KEY]) {
            this.data = result[STORAGE_KEY];
        }
    }

    async save(): Promise<void> {
        await chrome.storage.local.set({ [STORAGE_KEY]: this.data });
    }

    getLongTerm(): string {
        return this.data.longTerm;
    }

    async setLongTerm(content: string): Promise<void> {
        this.data.longTerm = content;
        await this.save();
    }

    async appendHistory(entry: HistoryEntry): Promise<void> {
        this.data.history.push(entry);
        await this.save();
    }

    getHistory(): HistoryEntry[] {
        return this.data.history;
    }

    getMemoryContext(): string {
        if (!this.data.longTerm) return '';
        return `## Long-term Memory\n${this.data.longTerm}`;
    }

    async clearAll(): Promise<void> {
        this.data = { longTerm: '', history: [], lastConsolidated: 0 };
        await this.save();
    }

    async consolidate(
        messages: Array<{ role: string; content: string; timestamp?: string }>,
        generateFn: (prompt: string) => Promise<string>
    ): Promise<boolean> {
        if (messages.length < 10) return true;

        const lines = messages
            .filter(m => m.content)
            .map(m => `[${m.timestamp || '?'}] ${m.role.toUpperCase()}: ${m.content}`)
            .join('\n');

        const prompt = `You are a memory consolidation agent. Process this conversation and output a JSON object with two fields:
1. "history_entry": A paragraph (2-5 sentences) summarizing key events/decisions/topics. Start with the date.
2. "memory_update": Full updated long-term memory as markdown. Include all existing facts plus new ones.

Current Long-term Memory:
${this.data.longTerm || '(empty)'}

Conversation to Process:
${lines}

Respond ONLY with valid JSON. No markdown code blocks.`;

        try {
            const response = await generateFn(prompt);
            const cleaned = response.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
            const result = JSON.parse(cleaned);

            if (result.history_entry) {
                await this.appendHistory({
                    timestamp: new Date().toISOString(),
                    summary: result.history_entry,
                });
            }
            if (result.memory_update && result.memory_update !== this.data.longTerm) {
                this.data.longTerm = result.memory_update;
            }
            this.data.lastConsolidated = messages.length;
            await this.save();
            return true;
        } catch (err) {
            console.error('Memory consolidation failed:', err);
            return false;
        }
    }

    getStats() {
        return {
            longTermLength: this.data.longTerm.length,
            historyEntries: this.data.history.length,
            lastConsolidated: this.data.lastConsolidated,
        };
    }
}

export const memoryStore = new MemoryStore();
