// The link to the application, for the QR code that opens it on the other screens of a class (as in the other Thymio 3 apps). The codes
// always hold the published address, never the one the page is on now: a test on `localhost` still gives a link that others can reach.
export const APP_URL = 'https://francescomondada.github.io/thymio3-assistant/';

// `web`: the plain address, opened by the browser the camera chooses. `ios`: the scheme of Bluefy, the browser with Web Bluetooth for iPad and
// iPhone, that must be installed (the same link as in the other apps).
export const APP_LINKS = {
  web: APP_URL,
  ios: `bluefy://open?url=${encodeURIComponent(APP_URL)}`,
};
