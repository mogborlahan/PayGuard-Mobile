/**
 * @format
 */

// MUST be imported before anything that touches the global URL object.
// Hermes ships a native URL whose properties (pathname, search, etc.) are
// getter-only, and @microsoft/signalr writes to `pathname` when building the
// negotiate URL — which throws "Cannot assign to property 'pathname' which
// has only a getter". react-native-url-polyfill replaces global.URL with a
// writable implementation so SignalR (and any other URL-mutating code) works.
import 'react-native-url-polyfill/auto';

import {registerRootComponent} from 'expo';
import App from './App';

registerRootComponent(App);
