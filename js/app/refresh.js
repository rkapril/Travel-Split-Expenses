/** @type {() => void} */
let refresh = () => {};

export function setAppRefresh(fn) {
  refresh = fn;
}

export function refreshApp() {
  refresh();
}