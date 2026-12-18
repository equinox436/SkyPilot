// Desktop control: the Rust side of the Tauri shell exposes these commands.
//
// The web build has no Tauri IPC, so every call fails with the same clear
// error and the Desktop Control screen explains what to open instead of
// pretending the browser can drive the machine.

import { isDesktop } from './client.js'

export class DesktopUnavailable extends Error {
  constructor() {
    super('Desktop control runs in the SkyPilot desktop app.')
    this.name = 'DesktopUnavailable'
  }
}

function invoke(command, args = {}) {
  // Tauri v2 exposes the raw IPC on __TAURI_INTERNALS__; withGlobalTauri also
  // publishes the nicer __TAURI__ namespace. Either is enough.
  const internals = window.__TAURI_INTERNALS__
  if (typeof internals?.invoke === 'function') return internals.invoke(command, args)
  if (typeof window.__TAURI__?.core?.invoke === 'function') {
    return window.__TAURI__.core.invoke(command, args)
  }
  return Promise.reject(new DesktopUnavailable())
}

export const desktop = {
  available: isDesktop,
  /** @returns {Promise<{width:number,height:number,name:string}>} */
  screenInfo: () => invoke('screen_info'),
  /** @returns {Promise<{width:number,height:number,png:string,captured_at:string}>} */
  captureScreen: () => invoke('capture_screen'),
  mouseMove: (x, y) => invoke('mouse_move', { x, y }),
  mouseClick: (button) => invoke('mouse_click', { button }),
  mouseScroll: (dy) => invoke('mouse_scroll', { dy }),
  typeText: (text) => invoke('type_text', { text }),
  keyPress: (key) => invoke('key_press', { key }),
}
