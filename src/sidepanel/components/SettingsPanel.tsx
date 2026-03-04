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
        <div style={{ display: 'flex', flexDirection: 'column', gap: '32px', width: '100%', maxWidth: '768px', margin: '0 auto', padding: '24px 0', paddingBottom: '96px', position: 'relative' }}>

            {/* API Configuration Card */}
            <div className="card">
                <div className="card-header">
                    <h2 className="card-title"><Key size={20} style={{ color: 'var(--text-secondary)' }} /> API Configuration</h2>
                    <p className="card-description">Manage your Gemini API key securely in local storage.</p>
                </div>
                <div className="card-content" style={{ paddingTop: '24px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <label className="label" style={{ margin: 0 }}>Gemini API Key</label>
                            <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener" style={{ fontSize: '12px', color: 'var(--accent)', textDecoration: 'none' }}>
                                Get key from AI Studio
                            </a>
                        </div>
                        <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                                type={showApiKey ? 'text' : 'password'}
                                className="input"
                                value={settings.apiKey}
                                onChange={e => updateSetting('apiKey', e.target.value)}
                                placeholder="Enter your API key..."
                                style={{ flex: 1 }}
                            />
                            <button
                                className="btn btn-secondary"
                                style={{ padding: '0 12px' }}
                                onClick={() => setShowApiKey(!showApiKey)}
                                title={showApiKey ? 'Hide' : 'Show'}
                            >
                                {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                        </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <label className="label" style={{ margin: 0 }}>Model Strategy</label>
                            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>Choose the underlying Gemini model for reasoning.</p>
                        </div>
                        <select
                            className="select"
                            value={settings.model}
                            onChange={e => updateSetting('model', e.target.value)}
                        >
                            {MODELS.map(m => (
                                <option key={m.id} value={m.id}>
                                    {m.name} - {m.desc}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>
            </div>

            {/* Automation Behavior Card */}
            <div className="card">
                <div className="card-header">
                    <h2 className="card-title"><Zap size={20} style={{ color: 'var(--text-secondary)' }} /> Automation Behavior</h2>
                    <p className="card-description">Configure DOM interaction delays and agent intelligence limits.</p>
                </div>
                <div className="card-content" style={{ paddingTop: '24px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                            <label className="label" style={{ margin: 0 }}>Action Delay (ms)</label>
                            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>Delay between automated DOM actions for human-like behavior.</p>
                        </div>
                        <input
                            type="number"
                            className="input"
                            style={{ width: '120px' }}
                            value={settings.actionDelay}
                            onChange={e => updateSetting('actionDelay', parseInt(e.target.value) || 0)}
                            min={0}
                            max={5000}
                            step={100}
                        />
                    </div>

                    <div className="separator" style={{ margin: 0 }} />

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                            <label className="label" style={{ margin: 0 }}>Auto Memory Consolidation</label>
                            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>Automatically summarize long conversations into encrypted memory.</p>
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

            {/* About Section Card */}
            <div className="card">
                <div className="card-content" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '40px', height: '40px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
                            <Bot size={20} className="text-[var(--text-primary)]" />
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--text-primary)' }}>Do Nothing Automation</span>
                                <span className="badge badge-secondary" style={{ fontSize: '11px', padding: '2px 8px' }}>v1.0.0</span>
                            </div>
                            <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>AI-powered assistant utilizing Google Gemini.</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Sticky Save Button Panel at bottom of scrollable area */}
            <div style={{
                position: 'fixed',
                bottom: 0,
                left: 0,
                right: 0,
                padding: '16px 24px',
                background: 'linear-gradient(to top, var(--bg-primary) 50%, transparent)',
                display: 'flex',
                justifyContent: 'center',
                zIndex: 10,
                pointerEvents: 'none'
            }}>
                <div style={{ display: 'flex', gap: '8px', width: '100%', maxWidth: '768px', pointerEvents: 'auto' }}>
                    <button
                        className={`btn ${saved ? 'btn-secondary' : 'btn-primary'}`}
                        style={{
                            flex: 1,
                            height: '48px',
                            fontSize: '15px',
                            boxShadow: 'var(--shadow-md)',
                            borderColor: saved ? 'var(--success)' : undefined,
                            color: saved ? 'var(--success)' : undefined
                        }}
                        onClick={handleSave}
                        disabled={saved}
                    >
                        {saved ? <><Check size={18} /> Settings Applied</> : 'Save Settings'}
                    </button>
                    <button
                        style={{
                            height: '48px',
                            width: '48px',
                            padding: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            border: 'none',
                            borderRadius: 'var(--radius-md)',
                            background: '#5F7FFF',
                            cursor: 'pointer',
                            transition: 'box-shadow 0.15s ease, transform 0.15s ease',
                            boxShadow: '0 2px 8px rgba(95,127,255,0.3)',
                            fontSize: '20px',
                        }}
                        title="Buy me a coffee"
                        onMouseEnter={e => { e.currentTarget.style.boxShadow = '0 4px 14px rgba(95,127,255,0.5)'; e.currentTarget.style.transform = 'scale(1.05)'; }}
                        onMouseLeave={e => { e.currentTarget.style.boxShadow = '0 2px 8px rgba(95,127,255,0.3)'; e.currentTarget.style.transform = 'scale(1)'; }}
                        onClick={() => window.open('https://buymeacoffee.com/bhuvan_ade', '_blank')}
                    >
                        ☕
                    </button>
                </div>
            </div>
        </div>
    );
}
