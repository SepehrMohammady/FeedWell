// The order of the start: the loading screen first. JavaScript can't do anything
// else while it turns the stored feeds and articles into lists, and with many of
// them that is the very moment the loading screen is for. So this work waits until
// the screen is with Android, which then shows it and turns its spinner without
// JavaScript (LoadingScreen.js). Reading them from storage doesn't wait.
let open;
let gate;

// Shut again before a restore starts the app over (App.js)
export const shutGate = () => {
  gate = new Promise((resolve) => { open = resolve; });
};
shutGate();

export const openGate = () => open();
export const afterLoadingScreen = () => gate;
