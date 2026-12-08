import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor configuration for wrapping NudgeList as a native Android app
 * opened and built directly inside Android Studio (`android/`).
 */
const config: CapacitorConfig = {
  appId: 'com.nudgelist.app',
  appName: 'NudgeList',
  webDir: 'dist',
  android: {
    backgroundColor: '#0f172a',
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_nudgelist',
      iconColor: '#4f46e5',
    },
  },
};

export default config;
