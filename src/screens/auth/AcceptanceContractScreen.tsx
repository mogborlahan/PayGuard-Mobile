import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {ConsentContractResponse} from '../../types';
import {Colors, FontFamily, FontSize, Radius, Spacing, type ThemeTokens} from '../../theme';
import {useThemedStyles} from '../../theme/useThemedStyles';
import {resolveApiBaseUrl} from '../../utils/network';

type NetStatus = 'probing' | 'resolving' | 'ok' | 'offline';

/**
 * Human-readable label for the current network status.
 *
 * The host is never shown. This screen sits in front of account creation, and printing a raw
 * internal address ("10.0.2.2:5001", "192.168.0.160:5001") tells a prospective user nothing they
 * can act on while exposing the backend's address to anyone who taps "Register" — a reconnaissance
 * gift with no upside. The address still matters operationally, so it stays in the console log
 * alongside the resolved URL and on the Server settings screen.
 */
function netStatusLabel(status: NetStatus): string {
  switch (status) {
    case 'probing':
      return 'Looking for server…';
    case 'resolving':
      return 'Loading contract…';
    case 'ok':
      return 'Connected';
    case 'offline':
      return 'Offline';
  }
}

/**
 * Build a user-friendly error message from an Axios/API error.
 * Distinguishes between network errors, server errors, and 404s.
 */
function buildContractErrorMessage(err: any): string {
  // Axios network errors (no response received)
  if (err?.code === 'ERR_NETWORK' || err?.message?.includes('Network Error')) {
    return 'Cannot reach the server. Please check your internet connection and that the API server is running.';
  }
  if (err?.code === 'ECONNABORTED' || err?.message?.includes('timeout')) {
    return 'Connection timed out. The server may be unreachable.';
  }
  // HTTP status-based errors
  const status = err?.response?.status;
  if (status === 404) {
    return 'The contract endpoint was not found. The server may need to be restarted or updated.';
  }
  if (status && status >= 500) {
    return `The server encountered an error (${status}). Please try again later.`;
  }
  // Fallback
  return 'We could not load the current contract. Please check your connection and try again.';
}

/**
 * Probe the health endpoint on a specific URL. Returns reachable + message.
 */
async function probeHealth(baseUrl: string, timeoutMs = 3000): Promise<{reachable: boolean; message: string}> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    // Lightweight health endpoint (always 200, no dependency checks) —
    // the full /api/health/ready probe fails the whole screen just because
    // Postgres/Redis are down; the contract only needs the API up.
    const res = await fetch(`${baseUrl}/api/health`, {
      method: 'GET',
      signal: controller.signal,
      headers: {'Content-Type': 'application/json'},
    });
    clearTimeout(timer);
    if (res.ok) return {reachable: true, message: 'Server is reachable.'};
    if (res.status === 404) return {reachable: false, message: 'The server is running but the API endpoint was not found. The backend may need to be restarted or updated.'};
    return {reachable: false, message: `Server responded with status ${res.status}. Please try again later.`};
  } catch (err: any) {
    if (err?.name === 'AbortError') return {reachable: false, message: 'Connection timed out. The server may be unreachable.'};
    return {reachable: false, message: 'Cannot reach the server. Please check your internet connection and that the API server is running.'};
  }
}

export default function AcceptanceContractScreen({navigation}: any) {
  const styles = useThemedStyles(makeStyles);
  const [contract, setContract] = useState<ConsentContractResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasReachedEnd, setHasReachedEnd] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [netStatus, setNetStatus] = useState<NetStatus>('probing');

  // Shared fetch used by both the initial mount and the retry button.
  // Accepts an optional `mounted` guard so the initial effect can cancel
  // stale setState calls on unmount, while the retry path skips it.
  const fetchContract = React.useCallback(async (mounted?: {current: boolean}) => {
    setLoading(true);
    setLoadError(null);
    setNetStatus('probing');

    // Resolve the API base URL (LAN detection + caching)
    const baseUrl = await resolveApiBaseUrl();
    if (mounted && !mounted.current) return;
    // The resolved address is logged for diagnostics but never rendered (see netStatusLabel).
    console.log('[AcceptanceContract] Resolved API URL:', baseUrl);

    // Pre-flight health check using the SAME resolved URL
    const health = await probeHealth(baseUrl, 3000);
    if (mounted && !mounted.current) return;

    if (!health.reachable) {
      console.warn('[AcceptanceContract] Server unreachable:', health.message);
      setNetStatus('offline');
      setLoadError(health.message);
      setLoading(false);
      return;
    }

    setNetStatus('resolving');

    // Fetch the contract using the SAME resolved URL directly,
    // bypassing the API client to guarantee both calls hit the same server.
    const consentUrl = `${baseUrl}/api/v1/consent/current`;
    console.log('[AcceptanceContract] Fetching consent from:', consentUrl);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(consentUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: {'Content-Type': 'application/json'},
      });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`Request failed with status code ${res.status}`);
      }
      const current: ConsentContractResponse = await res.json();
      if (mounted && !mounted.current) return;
      setContract(current);
      setNetStatus('ok');
      setLoading(false);
      setIsRetrying(false);
    } catch (err: any) {
      if (mounted && !mounted.current) return;
      console.warn('[AcceptanceContract] Failed to load contract:', err?.message || err);
      setLoadError(buildContractErrorMessage(err));
      setLoading(false);
      setIsRetrying(false);
    }
  }, []);

  useEffect(() => {
    const mounted = {current: true};
    fetchContract(mounted);
    return () => { mounted.current = false; };
  }, [fetchContract]);

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const {contentOffset, contentSize, layoutMeasurement} = event.nativeEvent;
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    if (contract && distanceFromBottom <= 24) setHasReachedEnd(true);
  };

  const canContinue = !!contract && hasReachedEnd;

  return (
    <View style={styles.container}>
      <ScrollView
        testID="acceptance-contract-scroll"
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator
        scrollEventThrottle={16}
        onScroll={handleScroll}>
        <View style={styles.brandMark}>
          <Text style={styles.brandMarkText}>pg</Text>
        </View>
        <View style={styles.netStatusPill} testID="acceptance-contract-net-status">
          <View
            style={[
              styles.netStatusDot,
              {
                backgroundColor:
                  netStatus === 'probing'
                    ? Colors.warning
                    : netStatus === 'resolving'
                      ? Colors.info
                      : netStatus === 'ok'
                        ? Colors.success
                        : Colors.danger,
              },
            ]}
          />
          <Text style={styles.netStatusText}>{netStatusLabel(netStatus)}</Text>
        </View>
        {contract ? (
          <>
            <Text style={styles.eyebrow}>BEFORE YOU START · {contract.version}</Text>
            <Text style={styles.title}>{contract.title}</Text>
            <Text style={styles.intro}>
              PayGuard protects eligible transactions with escrow controls. Please read this contract before creating an account.
            </Text>

            <View style={styles.notice}>
              <Text style={styles.noticeTitle}>Your identity is part of the service</Text>
              <Text style={styles.noticeBody}>
                Account creation requires identity verification. We will not let you continue until you have reviewed the terms below.
              </Text>
            </View>

            {contract.sections.map(section => (
              <View style={styles.section} key={section.heading}>
                <Text style={styles.sectionTitle}>{section.heading}</Text>
                <Text style={styles.sectionBody}>{section.body}</Text>
              </View>
            ))}

            <View style={styles.endMarker}>
              <Text style={styles.endMarkerText}>END OF CONTRACT</Text>
              <Text style={styles.endMarkerHint}>You have reached the end. You can now continue to registration.</Text>
            </View>
          </>
        ) : (
          <View style={styles.loadingState}>
            {loadError ? <Text style={styles.errorText}>{loadError}</Text> : <ActivityIndicator color={Colors.accent} />}
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        {loading && !contract && !loadError && (
          <View style={styles.loadingFooter}>
            <ActivityIndicator size="small" color={Colors.accent} />
            <Text style={styles.scrollHint}>Connecting to server…</Text>
          </View>
        )}
        {contract && !hasReachedEnd && (
          <Text style={styles.scrollHint}>Scroll to the end to activate Agree and Continue</Text>
        )}
        {loadError && !loading && (
          <View style={styles.errorFooter}>
            <View style={styles.errorIconContainer}>
              <Text style={styles.errorIcon}>!</Text>
            </View>
            <Text style={styles.errorHint}>{loadError}</Text>
            <TouchableOpacity
              testID="acceptance-contract-retry"
              style={styles.retryButton}
              onPress={() => {
                setIsRetrying(true);
                fetchContract();
              }}
              disabled={isRetrying}
              activeOpacity={0.8}>
              {isRetrying ? (
                <ActivityIndicator size="small" color={Colors.accent} />
              ) : (
                <Text style={styles.retryText}>Try Again</Text>
              )}
            </TouchableOpacity>
            {/* Same recovery path as Login: a wrong/unreachable API address is the
                most common cause of this error, and registration cannot start
                without the contract. */}
            <TouchableOpacity
              testID="acceptance-contract-server-settings"
              style={styles.serverSettingsButton}
              accessibilityRole="button"
              accessibilityLabel="Server settings"
              onPress={() => navigation.navigate('ServerSettings')}
              activeOpacity={0.8}>
              <Text style={styles.serverSettingsText}>Server settings</Text>
            </TouchableOpacity>
          </View>
        )}
        <TouchableOpacity
          testID="acceptance-contract-continue"
          style={[styles.button, !canContinue && styles.buttonDisabled]}
          disabled={!canContinue}
          accessibilityRole="button"
          accessibilityState={{disabled: !canContinue}}
          accessibilityLabel="Agree and Continue"
          onPress={() => navigation.replace('Register', {
            contractAccepted: true,
            startFresh: true,
            contractVersion: contract?.version,
          })}
          activeOpacity={0.8}>
          <Text style={styles.buttonText}>Agree and Continue</Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="acceptance-contract-back"
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Not now"
          onPress={() => navigation.goBack()}
          activeOpacity={0.8}>
          <Text style={styles.backText}>Not now</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.bg},
  scroll: {flex: 1},
  content: {padding: Spacing.xl, paddingBottom: Spacing['3xl']},
  brandMark: {
    width: 42,
    height: 42,
    borderRadius: Radius.sm,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xl,
  },
  brandMarkText: {color: colors.onAccent, fontSize: FontSize['xl'], fontFamily: FontFamily.brand},
  eyebrow: {color: Colors.accent, fontSize: FontSize.xs, fontWeight: '700', letterSpacing: 1.2},
  title: {color: colors.text, fontSize: FontSize['4xl'], fontWeight: '700', lineHeight: 31, marginTop: Spacing.sm},
  intro: {color: colors.textSecondary, fontSize: FontSize.md, lineHeight: 21, marginTop: Spacing.md},
  notice: {
    backgroundColor: Colors.accentLight,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.35)',
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginTop: Spacing.xl,
  },
  noticeTitle: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '700', marginBottom: Spacing.xs},
  noticeBody: {color: colors.textSecondary, fontSize: FontSize.sm, lineHeight: 19},
  section: {marginTop: Spacing.xl},
  sectionTitle: {color: colors.text, fontSize: FontSize.lg, fontWeight: '700', marginBottom: Spacing.sm},
  sectionBody: {color: colors.textSecondary, fontSize: FontSize.sm, lineHeight: 21},
  endMarker: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: Spacing['3xl'],
    paddingTop: Spacing.xl,
    alignItems: 'center',
  },
  netStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    marginBottom: Spacing.md,
  },
  netStatusDot: {width: 8, height: 8, borderRadius: 4},
  netStatusText: {color: colors.textSecondary, fontSize: FontSize.xs},
  endMarkerText: {color: Colors.success, fontSize: FontSize.xs, fontWeight: '700', letterSpacing: 1},
  endMarkerHint: {color: colors.textMuted, fontSize: FontSize.xs, textAlign: 'center', marginTop: Spacing.sm},
  loadingState: {minHeight: 260, alignItems: 'center', justifyContent: 'center'},
  errorText: {color: Colors.danger, fontSize: FontSize.md, textAlign: 'center', lineHeight: 21},
  footer: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  loadingFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  errorFooter: {
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  errorIconContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.dangerLight,
    borderWidth: 1,
    borderColor: Colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  errorIcon: {
    color: Colors.danger,
    fontSize: FontSize.xl,
    fontWeight: '800',
  },
  errorHint: {
    color: Colors.danger,
    fontSize: FontSize.sm,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: Spacing.md,
    paddingHorizontal: Spacing.md,
  },
  scrollHint: {color: Colors.warning, fontSize: FontSize.xs, textAlign: 'center', marginBottom: Spacing.sm},
  button: {
    backgroundColor: Colors.accent,
    borderRadius: Radius.lg,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  buttonDisabled: {opacity: 0.45},
  buttonText: {color: colors.onAccent, fontSize: FontSize.lg, fontWeight: '700'},
  backButton: {minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.xs},
  backText: {color: colors.textSecondary, fontSize: FontSize.sm},
  retryButton: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: Colors.accent,
    borderRadius: Radius.lg,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  retryText: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '700'},
  serverSettingsButton: {minHeight: 44, alignItems: 'center', justifyContent: 'center'},
  serverSettingsText: {color: Colors.accent, fontSize: FontSize.sm, fontWeight: '600'},
});
