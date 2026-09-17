module.exports = {
  preset: 'jest-expo',
  setupFiles: ['./jest.setup.js'],
  // Windows hosts oversubscribe CPU when jest spawns a worker per core; the
  // heavy ReactTestRenderer suites (17-24s each) then contend and rotate
  // spurious failures across runs (observed 2026-09-17/18: different suites
  // failed per run, all passed standalone, and --maxWorkers=2 went green and
  // ~2x faster). Two workers make the suite deterministic on this repo.
  maxWorkers: 2,
  // jest-expo's own defaults (which prefix-match expo-* packages) extended
  // with @microsoft so the SignalR client is transformed too.
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base|standard-navigation|@microsoft))',
  ],
};
