import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.comentaai.app',
  appName: 'Comenta Aí',
  webDir: 'dist',
  backgroundColor: '#F8F9FC',
  plugins: {
    StatusBar: {
      overlaysWebView: false,
      backgroundColor: '#F8F9FC',
    },
  },
};

export default config;
