import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.nammacable.app',
  appName: 'NammaCable',
  webDir: 'dist',
  plugins: {
    SplashScreen: { launchShowDuration: 0, backgroundColor: '#FAF7F0' },
  },
}

export default config
