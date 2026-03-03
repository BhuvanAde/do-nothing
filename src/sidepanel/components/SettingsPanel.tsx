import React, { useEffect, useState } from 'react';
import { Key, Eye, EyeOff, Bot, Zap, Info, Check } from 'lucide-react';

interface Settings {
    apiKey: string;
    model: string;
    actionDelay: number;
    autoConsolidate: boolean;
}

interface SettingsPanelProps {
    onApiKeyChange: (hasKey: boolean) => void;
}

const MODELS = [
    { id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro', desc: 'Latest & smartest' },
    { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash', desc: 'Fast + frontier-class' },
    { id: 'gemini-3-pro-preview', name: 'Gemini 3 Pro', desc: 'Advanced reasoning' },
    { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', desc: 'Stable & efficient' },
    { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', desc: 'Powerful & stable' },
    { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash', desc: 'Legacy fast' },
];

export function SettingsPanel({ onApiKeyChange }: SettingsPanelProps) {
    const [settings, setSettings] = useState<Settings>({
        apiKey: '',
        model: 'gemini-2.5-flash',
        actionDelay: 600,
        autoConsolidate: true,
    });
    const [saved, setSaved] = useState(false);
    const [showApiKey, setShowApiKey] = useState(false);

    useEffect(() => {
        loadSettings();
    }, []);

    async function loadSettings() {
        try {
            const response = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
            if (response) {
                setSettings(response);
            }
        } catch (err) {
            console.error('Failed to load settings:', err);
        }
    }

    async function handleSave() {
        try {
            await chrome.runtime.sendMessage({
                type: 'SAVE_SETTINGS',
                settings,
            });
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
            onApiKeyChange(!!settings.apiKey);
        } catch (err) {
            console.error('Failed to save settings:', err);
        }
    }

    function updateSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
        setSettings(prev => ({ ...prev, [key]: value }));
    }

    return (
        <div className="flex-col gap-6 w-full max-w-2xl mx-auto">
            {/* API Key */}
            <div className="card" style={{ marginBottom: '24px' }}>
                <div className="card-header pb-4">
                    <h3 className="card-title"><Key size={18} /> API Configuration</h3>
                    <p className="card-description">Manage your Gemini API key securely in local storage.</p>
                </div>
                <div className="card-content">
                    <label className="label">Gemini API Key</label>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <input
                            type={showApiKey ? 'text' : 'password'}
                            className="input flex-1"
                            value={settings.apiKey}
                            onChange={e => updateSetting('apiKey', e.target.value)}
                            placeholder="Enter your Gemini API key..."
                        />
                        <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => setShowApiKey(!showApiKey)}
                        >
                            {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                    </div>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '8px', display: 'block' }}>
                        Get your key from{' '}
                        <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener" style={{ color: 'var(--accent)', textDecoration: 'underline' }}>
                            Google AI Studio
                        </a>
                    </span>
                </div>
            </div>

            {/* Model Selection */}
            <div className="card" style={{ marginBottom: '24px' }}>
                <div className="card-header pb-4">
                    <h3 className="card-title"><Bot size={18} /> Model Strategy</h3>
                    <p className="card-description">Choose which underlying Gemini model to use for automation.</p>
                </div>
                <div className="card-content">
                    <label className="label">Gemini Model</label>
                    <select
                        className="select w-full"
                        value={settings.model}
                        onChange={e => updateSetting('model', e.target.value)}
                    >
                        {MODELS.map(m => (
                            <option key={m.id} value={m.id}>
                                {m.name} — {m.desc}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            {/* Automation */}
            <div className="card" style={{ marginBottom: '24px' }}>
                <div className="card-header pb-4">
                    <h3 className="card-title"><Zap size={18} /> Automation Behavior</h3>
                    <p className="card-description">Configure how the extension interacts with pages.</p>
                </div>
                <div className="card-content" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    <div>
                        <label className="label">Action Delay (ms)</label>
                        <input
                            type="number"
                            className="input w-full"
                            value={settings.actionDelay}
                            onChange={e => updateSetting('actionDelay', parseInt(e.target.value) || 0)}
                            min={0}
                            max={5000}
                            step={100}
                        />
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '8px', display: 'block' }}>
                            Delay between DOM actions for human-like behavior. 0 = instant.
                        </span>
                    </div>

                    <div className="separator" style={{ margin: '0' }} />

                    <div className="switch-wrapper">
                        <div>
                            <label className="label" onClick={() => updateSetting('autoConsolidate', !settings.autoConsolidate)} style={{ marginBottom: 4, cursor: 'pointer' }}>
                                Auto Memory Consolidation
                            </label>
                            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                Automatically summarize long conversations into memory
                            </span>
                        </div>
                        <button
                            type="button"
                            className="switch"
                            data-state={settings.autoConsolidate ? 'checked' : 'unchecked'}
                            onClick={() => updateSetting('autoConsolidate', !settings.autoConsolidate)}
                        >
                            <span className="switch-thumb" />
                        </button>
                    </div>
                </div>
            </div>

            {/* About */}
            <div className="card" style={{ marginBottom: '24px' }}>
                <div className="card-header pb-4">
                    <h3 className="card-title"><Info size={18} /> About</h3>
                </div>
                <div className="card-content" style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                    <p><strong style={{ color: 'var(--text-primary)' }}>Do Nothing</strong> v1.0.0</p>
                    <p style={{ marginTop: '8px' }}>
                        AI-powered Chrome extension that can do anything on the web.
                        Uses Google Gemini to understand pages and automate tasks through DOM interaction.
                    </p>
                    <p style={{ marginTop: '12px', fontSize: '12px', color: 'var(--text-muted)' }}>
                        12 built-in skills · Memory system · DOM automation
                    </p>
                </div>
            </div>

            {/* Save Button */}
            <button
                className="btn btn-primary"
                onClick={handleSave}
                style={{ width: '100%', height: '44px' }}
            >
                {saved ? <><Check size={16} /> Saved Successfully</> : 'Save Settings'}
            </button>
        </div>
    );
}
