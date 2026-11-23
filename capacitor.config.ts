import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'org.juliankaiser.apex',
  appName: 'Apex',
  webDir: 'dist',
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    GoogleSignIn: {
      clientId: '911926116096-2mmmjmr6a9r27u2rsdq2goqbhetmtdfk.apps.googleusercontent.com',
      scopes: [],
    }
  }
};

export default config;
