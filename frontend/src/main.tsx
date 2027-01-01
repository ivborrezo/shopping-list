import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { initI18n } from './i18n';
import './index.css';

const container = document.getElementById('root');

if (!container) {
  throw new Error('No se ha encontrado el elemento raíz de la aplicación');
}

void initI18n().then(() => {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
