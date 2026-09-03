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
import {installGlobalErrorHandler} from './src/services/errorReporter';

// Capture unhandled JS exceptions and report them to the backend error-events
// pipeline so they show up in the admin "Error Events" section under Source = Mobile.
installGlobalErrorHandler();

registerRootComponent(App);
