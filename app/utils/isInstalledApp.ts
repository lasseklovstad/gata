/** Opened from the home screen instead of in a browser tab */
export const isInstalledApp = () => window.matchMedia("(display-mode: standalone)").matches;
