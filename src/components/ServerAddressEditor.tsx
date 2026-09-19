import React, {useCallback, useEffect, useState} from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, ActivityIndicator,
} from 'react-native';
import {useTheme} from '../context/ThemeContext';
import {useToast} from '../context/ToastContext';
import {useSignalR} from '../context/SignalRContext';
import {resetApiClient} from '../api/client';
import {
  SERVER_CHOICE_ENABLED,
  SERVER_OVERRIDE_ENABLED,
  getDefaultBaseUrl,
  getSelectableServers,
  resolveApiBaseUrl,
  setApiBaseUrlOverride,
  testApiConnection,
} from '../utils/network';
import {SecureStorage} from '../utils/storage';
import {Colors, Spacing, FontSize, Radius, type ThemeTokens} from '../theme';
import {useThemedStyles} from '../theme/useThemedStyles';

/** A reachable API address must be an absolute http(s) URL. */
const SERVER_URL_PATTERN = /^https?:\/\/\S+$/i;

interface Props {
  /** Heading shown above the input. */
  title?: string;
}

/**
 * Lets the user pin the API server address on the device.
 *
 * Automatic discovery cannot rescue every setup (a host PC whose DHCP lease
 * moved, a firewall that blocks the LAN probes, a tunnel), and when the server
 * is unreachable the login screen cannot be used at all — so this editor is
 * shared by the pre-login "Server settings" screen AND Settings → Connection.
 *
 * Saving checks reachability first: pinning a typo would otherwise lock the app
 * out of its own API with no way to tell why.
 *
 * Three modes, decided by the build (see SERVER_OVERRIDE_ENABLED / SERVER_CHOICE_ENABLED):
 *  - dev builds: free-text editor (any address);
 *  - release builds built with EXPO_PUBLIC_ALT_SERVERS: pick one of that build-time list;
 *  - other release builds: a notice explaining the address is fixed at build time.
 */
export default function ServerAddressEditor({title = 'API Server Address'}: Props) {
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);
  const toast = useToast();
  const {reconnect} = useSignalR();

  const [serverUrl, setServerUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ok: boolean; message: string} | null>(null);
  const [overrideActive, setOverrideActive] = useState(false);
  const [effectiveUrl, setEffectiveUrl] = useState(getDefaultBaseUrl());
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = testing || saving;

  const canChoose = SERVER_OVERRIDE_ENABLED || SERVER_CHOICE_ENABLED;
  const selectableServers = getSelectableServers();

  const refresh = useCallback(async () => {
    const override = canChoose ? await SecureStorage.getApiBaseUrlOverride() : null;
    const effective = await resolveApiBaseUrl();
    return {override, effective};
  }, [canChoose]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const {override, effective} = await refresh();
      if (!mounted) return;
      setOverrideActive(!!override);
      setServerUrl(override ?? '');
      setEffectiveUrl(effective);
    })();
    return () => {
      mounted = false;
    };
  }, [refresh]);

  /** Validate the typed address; returns the normalized value or null. */
  const validate = (url: string): string | null => {
    const trimmed = url.trim();
    if (!SERVER_URL_PATTERN.test(trimmed)) {
      setError('Enter a full address, for example http://192.168.0.160:5001');
      return null;
    }
    setError(null);
    return trimmed;
  };

  const handleTest = useCallback(async (url: string) => {
    const trimmed = validate(url);
    if (!trimmed) {
      setTestResult(null);
      return false;
    }
    setTesting(true);
    try {
      const result = await testApiConnection(trimmed);
      setTestResult(result);
      return result.ok;
    } finally {
      setTesting(false);
    }
  }, []);

  const applyChange = useCallback(async () => {
    // Rebuild the axios client so the next request uses the new address, then
    // re-point SignalR at the same server.
    await resetApiClient();
    await reconnect();
    const {effective} = await refresh();
    setEffectiveUrl(effective);
  }, [reconnect, refresh]);

  const handleSave = useCallback(async () => {
    const trimmed = validate(serverUrl);
    if (!trimmed) return;

    setSaving(true);
    try {
      // Reachability gate — a saved address that cannot answer would break every
      // request, and the user would have no hint that the address is the cause.
      const reachable = await testApiConnection(trimmed);
      setTestResult(reachable);
      if (!reachable.ok) {
        setError(reachable.message);
        return;
      }

      await setApiBaseUrlOverride(trimmed);
      await applyChange();
      setOverrideActive(true);
      toast.success('Server address saved and reachable');
    } catch {
      toast.error('Could not save the server address');
    } finally {
      setSaving(false);
    }
  }, [applyChange, serverUrl, toast]);

  const handleClear = useCallback(async () => {
    setSaving(true);
    setError(null);
    setTestResult(null);
    try {
      await setApiBaseUrlOverride(null);
      await applyChange();
      setOverrideActive(false);
      setServerUrl('');
      toast.success('Using automatic server discovery');
    } catch {
      toast.error('Could not update the server address');
    } finally {
      setSaving(false);
    }
  }, [applyChange, toast]);

  /** Switch to one of the build-time allowed servers (release builds with a server list). */
  const handleChoose = useCallback(
    async (url: string) => {
      setSaving(true);
      setError(null);
      setTestResult(null);
      try {
        await setApiBaseUrlOverride(url);
        await applyChange();
        setOverrideActive(true);
        setServerUrl(url);
        toast.success(`Using ${url}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not switch server');
      } finally {
        setSaving(false);
      }
    },
    [applyChange, toast],
  );

  // Release builds pin the server address at build time. An editor that cannot take
  // effect is worse than none: the user would repoint the app and still be talking to
  // the built-in server (see SERVER_OVERRIDE_ENABLED).
  if (!canChoose) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.hint} testID="server-editor-fixed">
          This build connects to a fixed server address and cannot be repointed.
        </Text>
        <Text style={styles.inUse}>In use: {effectiveUrl}</Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.hint}>
        {SERVER_OVERRIDE_ENABLED
          ? overrideActive
            ? 'Pinned address — automatic discovery is off.'
            : 'Automatic discovery is on. Pin an address if the server cannot be found.'
          : 'This build may connect to the servers it was built with. Choose one if the default cannot be reached.'}
      </Text>

      {!SERVER_OVERRIDE_ENABLED && (
        <View style={styles.choiceList}>
          {selectableServers.map((url, index) => {
            const selected = overrideActive && serverUrl === url;
            return (
              <TouchableOpacity
                key={url}
                style={[styles.choiceRow, selected && styles.choiceRowSelected, busy && styles.btnDisabled]}
                onPress={() => handleChoose(url)}
                disabled={busy}
                activeOpacity={0.8}
                testID={`server-editor-choice-${index}`}
                accessibilityRole="button"
                accessibilityState={{selected, disabled: busy}}
                accessibilityLabel={`Use ${url}`}>
                <Text style={styles.choiceText}>{url}</Text>
                {selected && <Text style={styles.choiceCheck}>✓</Text>}
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity
            style={[styles.btn, styles.btnGhost, busy && styles.btnDisabled]}
            onPress={handleClear}
            disabled={busy}
            activeOpacity={0.8}
            testID="server-editor-choose-automatic"
            accessibilityRole="button"
            accessibilityLabel="Use automatic server discovery">
            <Text style={styles.btnGhostText}>Use the default (automatic)</Text>
          </TouchableOpacity>
        </View>
      )}

      {SERVER_OVERRIDE_ENABLED && (
      <TextInput
        style={styles.input}
        value={serverUrl}
        onChangeText={setServerUrl}
        placeholder={effectiveUrl}
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        editable={!busy}
        testID="server-editor-input"
        accessibilityLabel="API server address"
      />
      )}

      {error && <Text style={styles.errorText} testID="server-editor-error">{error}</Text>}
      {!error && testResult && (
        <Text
          style={testResult.ok ? styles.successText : styles.errorText}
          testID="server-editor-test-result">
          {testResult.message}
        </Text>
      )}

      {SERVER_OVERRIDE_ENABLED && (
      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.btn, styles.btnGhost, busy && styles.btnDisabled]}
          onPress={() => handleTest(serverUrl)}
          disabled={busy}
          activeOpacity={0.8}
          testID="server-editor-test"
          accessibilityRole="button"
          accessibilityLabel="Test connection"
          accessibilityState={{disabled: busy, busy: testing}}>
          {testing ? (
            <ActivityIndicator size="small" color={Colors.accent} />
          ) : (
            <Text style={styles.btnGhostText}>Test connection</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.btn, busy && styles.btnDisabled]}
          onPress={handleSave}
          disabled={busy}
          activeOpacity={0.8}
          testID="server-editor-save"
          accessibilityRole="button"
          accessibilityLabel="Save server address"
          accessibilityState={{disabled: busy, busy: saving}}>
          {saving ? (
            <ActivityIndicator size="small" color={colors.onAccent} />
          ) : (
            <Text style={styles.btnText}>Save</Text>
          )}
        </TouchableOpacity>
      </View>
      )}

      {SERVER_OVERRIDE_ENABLED && overrideActive && (
        <TouchableOpacity
          style={[styles.btn, styles.btnGhost, styles.resetBtn, busy && styles.btnDisabled]}
          onPress={handleClear}
          disabled={busy}
          activeOpacity={0.8}
          testID="server-editor-reset"
          accessibilityRole="button"
          accessibilityLabel="Use automatic server discovery"
          accessibilityState={{disabled: busy}}>
          <Text style={styles.btnGhostText}>Use automatic</Text>
        </TouchableOpacity>
      )}

      <Text style={styles.inUse}>In use: {effectiveUrl}</Text>
    </View>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  title: {fontSize: FontSize.md, fontWeight: '600', color: colors.text},
  hint: {fontSize: FontSize.xs, color: colors.textMuted, lineHeight: 16},
  input: {
    backgroundColor: colors.inputBg, borderWidth: 1.5, borderColor: colors.inputBorder,
    borderRadius: Radius.lg, padding: Spacing.md, color: colors.text,
    fontSize: FontSize.md, minHeight: 48, marginTop: Spacing.xs,
  },
  errorText: {fontSize: FontSize.xs, color: Colors.danger, lineHeight: 16},
  successText: {fontSize: FontSize.xs, color: Colors.success, lineHeight: 16},
  actions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xs},
  btn: {
    flex: 1, backgroundColor: Colors.accent, borderRadius: Radius.lg, minHeight: 44,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md,
  },
  btnDisabled: {opacity: 0.5},
  btnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.md},
  btnGhost: {backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.border},
  btnGhostText: {color: colors.text, fontWeight: '700', fontSize: FontSize.md},
  resetBtn: {marginTop: 0},
  choiceList: {gap: Spacing.sm, marginTop: Spacing.xs},
  choiceRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderWidth: 1.5, borderColor: colors.border, borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md, minHeight: 44,
  },
  choiceRowSelected: {borderColor: Colors.accent},
  choiceText: {color: colors.text, fontSize: FontSize.sm, flexShrink: 1},
  choiceCheck: {color: Colors.accent, fontWeight: '700'},
  inUse: {fontSize: FontSize.sm, color: colors.textMuted, marginTop: Spacing.xs},
});
