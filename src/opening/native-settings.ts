const nativeSettings = '[data-shortcut-modal="settings"]';

export const nativeSettingsPriorityCss = `
  html:has(${nativeSettings}) :is(.bfs-layer, .bfi-root, [data-bfi-startup-cover]) {
    visibility: hidden;
  }
`;

export function nativeSettingsOpen() {
  return document.querySelector(nativeSettings) !== null;
}
