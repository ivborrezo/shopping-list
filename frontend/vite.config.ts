import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    include: ['src/**/*.test.{ts,tsx}'],
    env: {
      VITE_API_BASE_URL: 'http://localhost:8080',
      VITE_OIDC_BASE_URL: 'http://localhost:8083',
      VITE_OIDC_CLIENT_ID: 'gateway-client',
      VITE_OIDC_REGISTRATION_URL:
        'http://localhost:8083/realms/shopping-list/protocol/openid-connect/registrations',
      VITE_OIDC_RECOVERY_URL:
        'http://localhost:8083/realms/shopping-list/protocol/openid-connect/forgot-credentials',
    },
  },
});
