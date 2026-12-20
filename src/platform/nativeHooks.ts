import { App } from '@capacitor/app'
import { StatusBar, Style } from '@capacitor/status-bar'
import { isNativeApp } from './runtime'

export function backHandler(back: () => boolean, notify: (message: string) => void) {
  let first: number | undefined
  return () => {
    if (back()) {
      first = undefined
      return
    }
    const now = performance.now()
    if (first !== undefined && now - first < 2000) {
      first = undefined
      void App.exitApp().catch(() => notify('无法退出，请使用系统手势返回桌面'))
    } else {
      first = now
      notify('再按一次退出拾课')
    }
  }
}

export function connectAndroid(back: () => boolean, notify: (message: string) => void) {
  if (!isNativeApp()) return
  // 状态栏样式不可用时仍保留返回键。
  void StatusBar.setStyle({ style: Style.Light }).catch(() => {})
  const handle = App.addListener('backButton', backHandler(back, notify)).catch(() => {
    notify('无法连接系统返回键，请使用面板中的关闭按钮')
  })
  return () => {
    void handle.then((listener) => listener?.remove())
  }
}
