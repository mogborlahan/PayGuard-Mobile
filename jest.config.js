module.exports = {
  preset: 'jest-expo',
  setupFiles: ['./jest.setup.js'],
  // jest-expo's own defaults (which prefix-match expo-* packages) extended
  // with @microsoft so the SignalR client is transformed too.
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base|standard-navigation|@microsoft))',
  ],
};
