/**
 * PayGuard Mobile — React Native Escrow App
 */
import React from 'react';
import {StatusBar} from 'react-native';
import {useFonts} from 'expo-font';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {AuthProvider} from './src/context/AuthContext';
import {ToastProvider} from './src/context/ToastContext';
import {NoticeProvider} from './src/context/NoticeContext';
import {SignalRProvider} from './src/context/SignalRContext';
import {ThemeProvider, useTheme} from './src/context/ThemeContext';
import RootNavigator from './src/navigation/RootNavigator';

function AppContent() {
  const {isDark} = useTheme();
  return (
    <>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <SafeAreaView edges={['top']} style={{flex: 1, backgroundColor: isDark ? '#080c18' : '#f8fafc'}}>
        <RootNavigator />
      </SafeAreaView>
    </>
  );
}

function App() {
  // Load the app's bundled fonts. Under Expo this makes the custom families
  // (Comfortaa / JetBrains Mono / Ubuntu) available on iOS, Android, and in
  // Expo Go. Rendering is not gated on load so the app never shows a blank
  // screen — fonts swap in as soon as they are ready.
  useFonts({
    'Comfortaa-Regular': require('./assets/fonts/Comfortaa-Regular.ttf'),
    'Comfortaa-Medium': require('./assets/fonts/Comfortaa-Medium.ttf'),
    'Comfortaa-Bold': require('./assets/fonts/Comfortaa-Bold.ttf'),
    'JetBrainsMono-Regular': require('./assets/fonts/JetBrainsMono-Regular.ttf'),
    'JetBrainsMono-Medium': require('./assets/fonts/JetBrainsMono-Medium.ttf'),
    'JetBrainsMono-Bold': require('./assets/fonts/JetBrainsMono-Bold.ttf'),
    'Ubuntu-Regular': require('./assets/fonts/Ubuntu-Regular.ttf'),
    'Ubuntu-Medium': require('./assets/fonts/Ubuntu-Medium.ttf'),
    'Ubuntu-Bold': require('./assets/fonts/Ubuntu-Bold.ttf'),
  });

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <NoticeProvider>
              <SignalRProvider>
                <AppContent />
              </SignalRProvider>
            </NoticeProvider>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

export default App;
