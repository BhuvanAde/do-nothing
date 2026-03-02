import { useState, useEffect } from 'react';
import {
  getApiKey,
  setApiKey as saveApiKey,
  getProvider,
  setProvider as saveProvider,
  getModel,
  setModel as saveModel,
} from '../storage';
import { DEFAULT_MODELS, GEMINI_MODEL_IDS, type ProviderId } from '../storage/types';

function maskKey(key: string): string {
  if (key.length <= 8) return '••••••••';
  return key.slice(0, 4) + '…' + key.slice(-4);
}

const PROVIDER_LABELS: Record<ProviderId, string> = {
  openai: 'OpenAI (GPT-4, GPT-4o, etc.)',
  gemini: 'Google Gemini',
};

const OPENAI_MODELS = ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'gpt-4', 'gpt-3.5-turbo'];
const GEMINI_MODELS = [...GEMINI_MODEL_IDS];

export default function App() {
  const [apiKey, setApiKey] = useState('');
  const [provider, setProvider] = useState<ProviderId>('openai');
  const [model, setModel] = useState('');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [keyIsSet, setKeyIsSet] = useState(false);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    Promise.all([getApiKey(), getProvider(), getModel()]).then(([key, prov, mod]) => {
      setApiKey(key);
      setKeyIsSet(key.length > 0);
      setProvider(prov);
      const list = prov === 'openai' ? OPENAI_MODELS : GEMINI_MODELS;
      setModel(list.includes(mod) ? mod : DEFAULT_MODELS[prov]);
      setLoading(false);
    });
  }, []);

  const save = async () => {
    setError('');
    const trimmed = apiKey.trim();
    if (!trimmed) {
      setError('Enter an API key to save.');
      return;
    }
    try {
      const modelToSave = (model && model.trim()) || DEFAULT_MODELS[provider];
      await Promise.all([saveApiKey(trimmed), saveProvider(provider), saveModel(modelToSave)]);
      setKeyIsSet(true);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save');
    }
  };

  const clearKey = async () => {
    setError('');
    try {
      await saveApiKey('');
      setApiKey('');
      setKeyIsSet(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to clear');
    }
  };

  const onProviderChange = (p: ProviderId) => {
    setProvider(p);
    if (!model || (p === 'openai' && GEMINI_MODELS.includes(model)) || (p === 'gemini' && OPENAI_MODELS.includes(model))) {
      setModel(DEFAULT_MODELS[p]);
    }
  };

  if (loading) {
    return (
      <div style={containerStyle}>
        <h1 style={titleStyle}>Do-nothing Settings</h1>
        <p style={{ color: '#6b7280' }}>Loading…</p>
      </div>
    );
  }

  const suggestedModels = provider === 'openai' ? OPENAI_MODELS : GEMINI_MODELS;
  const keyPlaceholder = provider === 'openai' ? 'sk-...' : 'Paste your Google AI API key';
  const keyHelp =
    provider === 'openai'
      ? 'Get your key from platform.openai.com. Supports gpt-4o, gpt-4o-mini, gpt-4-turbo, gpt-3.5-turbo.'
      : 'Get your key from aistudio.google.com (Google AI Studio). Supports Gemini 3.1, 3, 2.5 Pro/Flash, 2.0, 1.5, 1.0.';

  return (
    <div style={containerStyle}>
      <h1 style={titleStyle}>Do-nothing Settings</h1>
      <p style={subtitleStyle}>
        Your API key is stored only on this device and is only sent to the provider you choose. No key is included
        with the extension.
      </p>

      <label style={labelStyle}>Provider</label>
      <select
        value={provider}
        onChange={(e) => onProviderChange(e.target.value as ProviderId)}
        style={selectStyle}
        aria-describedby="provider-help"
      >
        <option value="openai">{PROVIDER_LABELS.openai}</option>
        <option value="gemini">{PROVIDER_LABELS.gemini}</option>
      </select>
      <p id="provider-help" style={helpStyle}>
        {keyHelp}
      </p>

      <label style={labelStyle}>Model</label>
      <select
        value={model}
        onChange={(e) => setModel(e.target.value)}
        style={selectStyle}
        aria-describedby="model-help"
      >
        {suggestedModels.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
      <p id="model-help" style={helpStyle}>
        Choose the model for this provider. Default: {DEFAULT_MODELS[provider]}.
      </p>

      <label style={labelStyle}>API Key</label>
      <div style={{ position: 'relative' }}>
        <input
          type={showKey ? 'text' : 'password'}
          value={apiKey}
          onChange={(e) => {
            setApiKey(e.target.value);
            setError('');
          }}
          placeholder={keyPlaceholder}
          style={inputStyle}
          aria-describedby="key-status"
        />
        {keyIsSet && apiKey.length > 0 && (
          <button
            type="button"
            onClick={() => setShowKey(!showKey)}
            style={toggleVisibilityStyle}
            aria-label={showKey ? 'Hide key' : 'Show key'}
          >
            {showKey ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {keyIsSet && apiKey.length > 0 && (
        <p id="key-status" style={keySetStyle}>
          Key is set: {maskKey(apiKey)}
        </p>
      )}

      <div style={buttonRowStyle}>
        <button type="button" onClick={save} style={primaryButtonStyle} disabled={saved}>
          {saved ? 'Saved' : 'Save'}
        </button>
        {keyIsSet && (
          <button type="button" onClick={clearKey} style={secondaryButtonStyle}>
            Clear key
          </button>
        )}
      </div>

      {error && (
        <div style={errorStyle} role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

const containerStyle: React.CSSProperties = {
  maxWidth: 520,
  margin: 32,
  padding: 24,
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  background: '#fafafa',
  borderRadius: 12,
  minHeight: '80vh',
};

const titleStyle: React.CSSProperties = {
  marginBottom: 8,
  fontSize: 24,
  fontWeight: 700,
  color: '#111827',
};

const subtitleStyle: React.CSSProperties = {
  color: '#6b7280',
  marginBottom: 24,
  fontSize: 14,
  lineHeight: 1.5,
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  marginBottom: 6,
  fontWeight: 600,
  fontSize: 14,
  color: '#374151',
};

const selectStyle: React.CSSProperties = {
  width: '100%',
  padding: 12,
  fontSize: 14,
  border: '1px solid #d1d5db',
  borderRadius: 8,
  boxSizing: 'border-box',
  fontFamily: 'inherit',
  marginBottom: 4,
  background: '#fff',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '12px 80px 12px 12px',
  fontSize: 14,
  border: '1px solid #d1d5db',
  borderRadius: 8,
  boxSizing: 'border-box',
  fontFamily: 'inherit',
  marginBottom: 4,
};

const toggleVisibilityStyle: React.CSSProperties = {
  position: 'absolute',
  right: 12,
  top: '50%',
  transform: 'translateY(-50%)',
  padding: '4px 8px',
  fontSize: 12,
  color: '#4f46e5',
  background: 'transparent',
  border: 'none',
  cursor: 'pointer',
  fontWeight: 500,
};

const helpStyle: React.CSSProperties = {
  marginTop: 4,
  marginBottom: 16,
  fontSize: 13,
  color: '#6b7280',
  lineHeight: 1.5,
};

const keySetStyle: React.CSSProperties = {
  marginBottom: 16,
  fontSize: 13,
  color: '#059669',
  fontWeight: 500,
};

const buttonRowStyle: React.CSSProperties = {
  display: 'flex',
  gap: 12,
  alignItems: 'center',
};

const primaryButtonStyle: React.CSSProperties = {
  padding: '12px 24px',
  fontSize: 15,
  fontWeight: 600,
  color: '#fff',
  background: '#4f46e5',
  border: 'none',
  borderRadius: 8,
  cursor: 'pointer',
};

const secondaryButtonStyle: React.CSSProperties = {
  padding: '12px 24px',
  fontSize: 15,
  fontWeight: 500,
  color: '#374151',
  background: '#f3f4f6',
  border: '1px solid #d1d5db',
  borderRadius: 8,
  cursor: 'pointer',
};

const errorStyle: React.CSSProperties = {
  marginTop: 16,
  padding: 12,
  fontSize: 14,
  color: '#b91c1c',
  background: '#fef2f2',
  border: '1px solid #fecaca',
  borderRadius: 8,
};
