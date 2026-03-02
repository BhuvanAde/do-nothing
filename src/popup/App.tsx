import { useState, useEffect, useRef } from 'react';

type Status = 'idle' | 'running' | 'done' | 'error';

export default function App() {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState('');
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null);
  const respondedRef = useRef(false);

  useEffect(() => {
    chrome.storage.local.get(['apiKey'], (result) => {
      setHasApiKey(typeof result.apiKey === 'string' && result.apiKey.length > 0);
    });
    const listener = (
      changes: { [key: string]: chrome.storage.StorageChange },
      areaName: string
    ) => {
      if (areaName === 'local' && changes.apiKey) {
        setHasApiKey(typeof changes.apiKey.newValue === 'string' && changes.apiKey.newValue.length > 0);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);

  const openOptions = () => {
    chrome.runtime.openOptionsPage();
    window.close();
  };

  const send = () => {
    const q = query.trim();
    if (!q) return;
    respondedRef.current = false;
    setStatus('running');
    setMessage('');
    const timeout = window.setTimeout(() => {
      if (respondedRef.current) return;
      setStatus('error');
      setMessage('No response after 15s. Keep popup open; use a normal webpage (not chrome://) and set API key in Settings.');
    }, 15000);
    let port: chrome.runtime.Port;
    try {
      port = chrome.runtime.connect();
    } catch (e) {
      setStatus('error');
      setMessage('Could not connect to extension. Reload the extension (chrome://extensions → Reload) and try again.');
      return;
    }
    port.onMessage.addListener((response: { success?: boolean; message?: string }) => {
      respondedRef.current = true;
      window.clearTimeout(timeout);
      if (response?.success) {
        setStatus('done');
        setMessage(response.message ?? 'Done.');
      } else {
        setStatus('error');
        setMessage(response?.message ?? 'Something went wrong.');
      }
    });
    port.onDisconnect.addListener(() => {
      if (respondedRef.current) return;
      window.clearTimeout(timeout);
      setStatus('error');
      const err = chrome.runtime?.lastError?.message;
      if (err && (err.includes('Receiving end does not exist') || err.includes('Could not establish connection'))) {
        setMessage('Reload the extension (chrome://extensions → find Do-nothing → Reload), then open a normal webpage (e.g. google.com) and try again.');
      } else {
        setMessage(err ?? 'Connection lost. Try again.');
      }
    });
    port.postMessage({ type: 'RUN_QUERY', query: q });
  };

  const containerStyle: React.CSSProperties = {
    width: 380,
    minHeight: 280,
    maxHeight: 560,
    padding: 20,
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    background: '#fafafa',
  };

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottom: '1px solid #e5e7eb',
  };

  const titleStyle: React.CSSProperties = {
    margin: 0,
    fontSize: 20,
    fontWeight: 600,
    color: '#111827',
  };

  const settingsBtnStyle: React.CSSProperties = {
    padding: '6px 12px',
    fontSize: 13,
    color: '#4f46e5',
    background: 'transparent',
    border: '1px solid #c7d2fe',
    borderRadius: 6,
    cursor: 'pointer',
    fontWeight: 500,
  };

  const textareaStyle: React.CSSProperties = {
    width: '100%',
    marginBottom: 12,
    padding: 12,
    fontSize: 14,
    lineHeight: 1.5,
    border: '1px solid #e5e7eb',
    borderRadius: 8,
    resize: 'vertical' as const,
    boxSizing: 'border-box',
    fontFamily: 'inherit',
    minHeight: 80,
  };

  const sendBtnStyle: React.CSSProperties = {
    width: '100%',
    padding: '12px 16px',
    fontSize: 15,
    fontWeight: 600,
    color: '#fff',
    background: status === 'running' ? '#9ca3af' : '#4f46e5',
    border: 'none',
    borderRadius: 8,
    cursor: status === 'running' ? 'not-allowed' : 'pointer',
    marginBottom: 12,
  };

  const noKeyStyle: React.CSSProperties = {
    padding: 16,
    background: '#fef3c7',
    border: '1px solid #f59e0b',
    borderRadius: 8,
    marginBottom: 16,
    fontSize: 13,
    color: '#92400e',
  };

  const noKeyBtnStyle: React.CSSProperties = {
    marginTop: 12,
    padding: '10px 16px',
    fontSize: 14,
    fontWeight: 600,
    color: '#92400e',
    background: '#fef3c7',
    border: '1px solid #f59e0b',
    borderRadius: 6,
    cursor: 'pointer',
    width: '100%',
  };

  const resultBoxStyle: React.CSSProperties = {
    marginTop: 8,
    padding: 12,
    borderRadius: 8,
    fontSize: 13,
    lineHeight: 1.5,
    whiteSpace: 'pre-wrap' as const,
    overflow: 'auto',
    maxHeight: 220,
    flex: 1,
    minHeight: 0,
  };

  if (hasApiKey === null) {
    return (
      <div style={containerStyle}>
        <div style={headerStyle}>
          <h1 style={titleStyle}>Do-nothing</h1>
        </div>
        <p style={{ color: '#6b7280', fontSize: 14 }}>Loading…</p>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <h1 style={titleStyle}>Do-nothing</h1>
        <button type="button" onClick={openOptions} style={settingsBtnStyle}>
          Settings
        </button>
      </div>

      {!hasApiKey && (
        <div style={noKeyStyle}>
          <strong>API key required</strong>
          <p style={{ margin: '8px 0 0' }}>
            Set your API key (e.g. OpenAI) in Settings to use the extension. It is stored locally on your device.
          </p>
          <button type="button" onClick={openOptions} style={noKeyBtnStyle}>
            Open Settings
          </button>
        </div>
      )}

      <textarea
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="e.g. Follow 50 people on this page who are UX designers"
        rows={3}
        disabled={status === 'running' || !hasApiKey}
        style={textareaStyle}
      />
      <button
        type="button"
        onClick={send}
        disabled={status === 'running' || !query.trim() || !hasApiKey}
        style={sendBtnStyle}
      >
        {status === 'running' ? 'Working…' : 'Send'}
      </button>

      {status === 'running' && (
        <p style={{ margin: 0, color: '#6b7280', fontSize: 13 }}>
          Working on the page. You can watch the tab; do not close it.
        </p>
      )}
      {status === 'done' && message && (
        <div
          style={{
            ...resultBoxStyle,
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            color: '#1e40af',
          }}
        >
          {message}
        </div>
      )}
      {status === 'error' && message && (
        <div
          style={{
            ...resultBoxStyle,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
          }}
        >
          {message}
        </div>
      )}
    </div>
  );
}
