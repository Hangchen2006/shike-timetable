import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'local.shike.timetable',
  appName: '拾课',
  webDir: 'dist',
  server: { androidScheme: 'https' },
  android: { adjustMarginsForEdgeToEdge: 'auto', loggingBehavior: 'none' },
  plugins: {
    StatusBar: { overlaysWebView: false, style: 'LIGHT', backgroundColor: '#ffffff' },
  },
}
export default config
