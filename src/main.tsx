// Placeholder entry so the scaffold builds. The UI thread replaces this file.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { realtimeMode } from './config';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 32 }}>
      <h1>Monopardy</h1>
      <p>Realtime mode: {realtimeMode}</p>
    </main>
  </StrictMode>,
);
