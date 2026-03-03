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
        <div className="dashboard-sections w-full max-w-3xl mx-auto">
            {/* General Settings Section */}
            <div className="dashboard-section">
                <div className="dashboard-section-header" id="api-configuration">
                    <div className="dashboard-section-header-leading-items">
                        <div className="dashboard-section-header-label"><Key size={16} /> API Configuration</div>
                        <div className="dashboard-section-header-description">Manage your Gemini API key securely in local storage.</div>
                    </div>
                    <div className="dashboard-section-header-trailing-items">
                        <button
                            className="dashboard-outline-button"
                            onClick={handleSave}
                        >
                            {saved ? <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--success)' }}><Check size={14} /> Saved</span> : 'Save Config'}
                        </button>
                    </div>
                </div>
                <div className="dashboard-section-list">
                    <div className="dashboard-subSection">
                        <div className="dashboard-subSection-list">
                            <div className="dashboard-cell align-top">
                                <div className="dashboard-cell-divider"></div>
                                <div className="dashboard-cell-leading-items">
                                    <div className="dashboard-cell-content">
                                        <div className="dashboard-cell-label">Gemini API Key</div>
                                        <div className="dashboard-cell-description">
                                            Get your key from{' '}
                                            <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener" style={{ color: 'var(--accent)', textDecoration: 'underline' }}>
                                                Google AI Studio
                                            </a>
                                        </div>
                                    </div>
                                </div>
                                <div className="dashboard-cell-trailing-items">
                                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                        <input
                                            type={showApiKey ? 'text' : 'password'}
                                            className="dashboard-cell-input"
                                            value={settings.apiKey}
                                            onChange={e => updateSetting('apiKey', e.target.value)}
                                            placeholder="Enter your API key..."
                                        />
                                        <button
                                            className="dashboard-outline-button"
                                            style={{ padding: '6px' }}
                                            onClick={() => setShowApiKey(!showApiKey)}
                                            title={showApiKey ? 'Hide' : 'Show'}
                                        >
                                            {showApiKey ? <EyeOff size={14} /> : <Eye size={14} />}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className="dashboard-cell align-top">
                                <div className="dashboard-cell-divider"></div>
                                <div className="dashboard-cell-leading-items">
                                    <div className="dashboard-cell-content">
                                        <div className="dashboard-cell-label">Model Strategy</div>
                                        <div className="dashboard-cell-description">Choose underlying Gemini model.</div>
                                    </div>
                                </div>
                                <div className="dashboard-cell-trailing-items">
                                    <select
                                        className="dashboard-cell-input"
                                        style={{ height: 'auto', padding: '6px 12px' }}
                                        value={settings.model}
                                        onChange={e => updateSetting('model', e.target.value)}
                                    >
                                        {MODELS.map(m => (
                                            <option key={m.id} value={m.id}>
                                                {m.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Automation Section */}
            <div className="dashboard-section">
                <div className="dashboard-section-header" id="automation-behavior">
                    <div className="dashboard-section-header-leading-items">
                        <div className="dashboard-section-header-label"><Zap size={16} /> Automation Behavior</div>
                        <div className="dashboard-section-header-description">Configure DOM interaction and agent limits.</div>
                    </div>
                </div>
                <div className="dashboard-section-list">
                    <div className="dashboard-subSection">
                        <div className="dashboard-subSection-list">
                            <div className="dashboard-cell align-top">
                                <div className="dashboard-cell-divider"></div>
                                <div className="dashboard-cell-leading-items">
                                    <div className="dashboard-cell-content">
                                        <div className="dashboard-cell-label">Action Delay (ms)</div>
                                        <div className="dashboard-cell-description">Delay between DOM actions for human-like behavior.</div>
                                    </div>
                                </div>
                                <div className="dashboard-cell-trailing-items">
                                    <input
                                        type="number"
                                        className="dashboard-cell-input"
                                        style={{ width: '100px' }}
                                        value={settings.actionDelay}
                                        onChange={e => updateSetting('actionDelay', parseInt(e.target.value) || 0)}
                                        min={0}
                                        max={5000}
                                        step={100}
                                    />
                                </div>
                            </div>

                            <div className="dashboard-cell align-top">
                                <div className="dashboard-cell-divider"></div>
                                <div className="dashboard-cell-leading-items">
                                    <div className="dashboard-cell-content">
                                        <div className="dashboard-cell-label">Auto Memory Consolidation</div>
                                        <div className="dashboard-cell-description">Automatically summarize long conversations into memory.</div>
                                    </div>
                                </div>
                                <div className="dashboard-cell-trailing-items">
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
                    </div>
                </div>
            </div>

            {/* About Section */}
            <div className="dashboard-section">
                <div className="dashboard-section-header" id="about-extension">
                    <div className="dashboard-section-header-leading-items">
                        <div className="dashboard-section-header-label"><Info size={16} /> Extension Info</div>
                    </div>
                </div>
                <div className="dashboard-section-list">
                    <div className="dashboard-subSection">
                        <div className="dashboard-subSection-list">
                            <div className="dashboard-cell align-top">
                                <div className="dashboard-cell-divider"></div>
                                <div className="dashboard-cell-leading-items">
                                    <div className="dashboard-cell-content">
                                        <div className="dashboard-cell-label">Do Nothing v1.0.0</div>
                                        <div className="dashboard-cell-description">
                                            AI-powered Chrome extension that uses Google Gemini to automate tasks through DOM interaction. Features 12 built-in skills and a local memory system.
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
