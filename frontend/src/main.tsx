import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AuthProvider } from './auth/AuthContext';
import { BrowserRouter } from 'react-router-dom';
import { ThemeProvider } from './themes/ThemeContext';
import NativeShell from './components/NativeShell';
import '@fontsource/oswald/500.css';
import '@fontsource/oswald/600.css';
import '@fontsource/oswald/700.css';
import '@fontsource/sora/400.css';
import '@fontsource/sora/500.css';
import '@fontsource/sora/600.css';
import '@fontsource/sora/700.css';
import './styles/variables.css';
import './styles/globals.css';
import './styles/components.css';
import './styles/mobile.css';
import './styles/app-ui.css';
import { reloadForNewBundle } from './platform/staleBundle';
import { installErrorReporter } from './platform/errorReporter';

installErrorReporter();

window.addEventListener('vite:preloadError', event => {
  if (reloadForNewBundle()) event.preventDefault();
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <NativeShell />
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  </React.StrictMode>,
);
