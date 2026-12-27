import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.comentaai.app',
  appName: 'Comenta Aí',
  webDir: 'dist',
  backgroundColor: '#4C1D95',
  plugins: {
    StatusBar: {
      overlaysWebView: false,
      backgroundColor: '#4C1D95',
    },
  },
};

export default config;
