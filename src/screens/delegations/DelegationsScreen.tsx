import React, {useState, useEffect, useCallback, useRef} from 'react';
import {Icons} from '../../icons';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  TextInput,
  Modal,
  Switch,
  Alert,
} from 'react-native';
import {useToast} from '../../context/ToastContext';
import {useTheme} from '../../context/ThemeContext';
import {useThemedStyles} from '../../theme/useThemedStyles';
import type {ThemeTokens} from '../../theme';
import {Colors, FontSize, Radius} from '../../theme';
import {delegationApi} from '../../api/delegation';
import {DelegationResult, CreateDelegationRequest, DelegationScopeFlag} from '../../types';

const SCOPE_OPTIONS: {value: number; label: string; flag: DelegationScopeFlag; highRisk: boolean}[] = [
  {value: 1, label: 'Create escrows (unrestricted)', flag: 'CreateEscrow', highRisk: true},
  {value: 2, label: 'Create payment links', flag: 'CreateEscrowLink', highRisk: false},
  {value: 4, label: 'Use my reputation (sponsor)', flag: 'UseReputation', highRisk: true},
  {value: 8, label: 'Specific transaction only', flag: 'SpecificTransaction', highRisk: false},
  {value: 16, label: 'Specific counterparty only', flag: 'SpecificCounterparty', highRisk: false},
];

function scopeLabel(scope: number | string): string {
  const n = typeof scope === 'string' ? Number(scope) : scope;
  if (!n) return 'None';
  // Bitwise AND is the point: scope flags are a bitmask, so the test is
  // "all bits of o.value are set", not "nonzero overlap".
  // eslint-disable-next-line no-bitwise
  const parts = SCOPE_OPTIONS.filter(o => (n & o.value) === o.value).map(o => o.label);
  return parts.length ? parts.join(', ') : String(n);
}

function statusColor(s: string | undefined, colors: ThemeTokens): string {
  if (!s) return colors.textMuted;
  const st = s.toLowerCase();
  if (st === 'active') return Colors.success;
  if (st === 'revoked' || st === 'expired') return Colors.danger;
  return colors.textMuted;
}

function formatDate(d?: string): string {
  if (!d) return '-';
  return new Date(d).toLocaleDateString('en-NG', {day: 'numeric', month: 'short', year: 'numeric'});
}

export default function DelegationsScreen({navigation}: any) {
  const toast = useToast();
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);

  const [tab, setTab] = useState<'granted' | 'received'>('granted');
  const [granted, setGranted] = useState<DelegationResult[]>([]);
  const [received, setReceived] = useState<DelegationResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const mountedRef = useRef(true);

  const [showCreate, setShowCreate] = useState(false);
  const [delegatePublicId, setDelegatePublicId] = useState('');
  const [purpose, setPurpose] = useState('');
  const [scope, setScope] = useState<number>(1);
  const [expiryDays, setExpiryDays] = useState('30');
  const [allowRedelegation, setAllowRedelegation] = useState(false);
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const [g, r] = await Promise.all([
        delegationApi.granted().catch(() => []),
        delegationApi.received().catch(() => []),
      ]);
      if (mountedRef.current) {
        setGranted(Array.isArray(g) ? g : []);
        setReceived(Array.isArray(r) ? r : []);
      }
    } catch {
      if (mountedRef.current) {
        setGranted([]);
        setReceived([]);
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    return () => {
      mountedRef.current = false;
    };
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const selectedScopeHighRisk = SCOPE_OPTIONS.some(o => o.value === scope && o.highRisk);

  const openCreate = () => {
    setDelegatePublicId('');
    setPurpose('');
    setScope(1);
    setExpiryDays('30');
    setAllowRedelegation(false);
    setPassword('');
    setShowCreate(true);
  };

  const submitCreate = async () => {
    if (!delegatePublicId.trim()) {
      toast.error(
        'What happened: Delegate ID missing\nWhy it happened: The delegate\'s public Escrow ID is required to create a delegation\nAction: Enter the delegate\'s public Escrow ID and try again'
      );
      return;
    }
    if (purpose.trim().length < 5) {
      toast.error(
        'What happened: Purpose too short\nWhy it happened: The delegation purpose must be at least 5 characters\nAction: Provide a clear purpose for the delegation and try again'
      );
      return;
    }
    if (selectedScopeHighRisk && !password.trim()) {
      toast.error(
        'What happened: Step-up required\nWhy it happened: This delegation scope requires step-up authentication\nAction: Enter your account password to authorize the delegation'
      );
      return;
    }
    const days = parseInt(expiryDays || '30', 10);
    const expiresAt =
      !Number.isNaN(days) && days > 0
        ? new Date(Date.now() + days * 86400000).toISOString()
        : null;

    setCreating(true);
    try {
      const req: CreateDelegationRequest = {
        delegatePublicId: delegatePublicId.trim(),
        purpose: purpose.trim(),
        scope,
        expiresAt,
        allowRedelegation,
      };
      await delegationApi.create(req, selectedScopeHighRisk ? password : undefined);
      toast.success('Delegation issued');
      setShowCreate(false);
      await load();
    } catch (e: any) {
      toast.error(
        'What happened: Failed to create delegation\nWhy it happened: The delegation could not be created due to a server or validation error\nAction: Check your inputs and try again, or contact support if the issue persists'
      );
    } finally {
      setCreating(false);
    }
  };

  const confirmRevoke = (d: DelegationResult) => {
    Alert.alert(
      'Revoke delegation',
      `Revoke \u201c${d.purpose}\u201d? Outstanding sponsored links created under it will be invalidated.`,
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: async () => {
            try {
              await delegationApi.revoke(d.id);
              toast.success('Delegation revoked');
              await load();
            } catch (e: any) {
              toast.error(
                'What happened: Failed to revoke delegation\nWhy it happened: The delegation could not be revoked, possibly because it is already inactive or an error occurred\nAction: Try again or contact support if the issue persists'
              );
            }
          },
        },
      ],
    );
  };

  const list = tab === 'granted' ? granted : received;
  const isGrantedTab = tab === 'granted';

  const renderItem = (d: DelegationResult) => {
    const active = d.status?.toLowerCase() === 'active';
    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardPurpose} numberOfLines={2}>
            {d.purpose}
          </Text>
          <View style={[styles.statusBadge, {backgroundColor: statusColor(d.status, colors)}]}>
            <Text style={styles.statusText}>{d.status}</Text>
          </View>
        </View>
        <Text style={styles.cardMeta}>
          {isGrantedTab
            ? `Delegate: ${d.delegateDisplayName || d.delegateUsername || d.delegateUserId.slice(0, 8)}`
            : `Granted by: ${d.delegatorUserId.slice(0, 8)}`}
        </Text>
        <Text style={styles.cardMeta}>Scope: {scopeLabel(d.scope)}</Text>
        <Text style={styles.cardMeta}>
          Expires {formatDate(d.expiresAt)}
          {d.allowRedelegation ? ' \u00b7 re-delegation allowed' : ''}
        </Text>
        {isGrantedTab && active && (
          <TouchableOpacity style={styles.revokeBtn} onPress={() => confirmRevoke(d)}>
            <Text style={styles.revokeText}>Revoke</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => navigation.goBack?.()} style={styles.backBtn}>
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>
        <Text style={styles.title}>Delegations</Text>
        <TouchableOpacity onPress={openCreate} style={styles.addBtn}>
          <Text style={styles.addText}>+ New</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.tabs}>
        {(['granted', 'received'] as const).map(t => (
          <TouchableOpacity
            key={t}
            style={[styles.tab, tab === t && styles.tabActive]}
            onPress={() => setTab(t)}>
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
              {t === 'granted' ? 'Granted' : 'Received'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Colors.accent} />
        </View>
      ) : list.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.center}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />
          }>
          <Text style={styles.emptyText}>
            {isGrantedTab
              ? 'No delegations granted yet. Tap + New to delegate a scoped, time-bounded authority.'
              : 'No delegations received yet.'}
          </Text>
        </ScrollView>
      ) : (
        <ScrollView
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />
          }>
          {list.map(d => (
            <View key={d.id}>{renderItem(d)}</View>
          ))}
        </ScrollView>
      )}

      <Modal visible={showCreate} animationType="slide" transparent onRequestClose={() => setShowCreate(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>New delegation</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Delegate public Escrow ID</Text>
              <TextInput
                style={styles.input}
                value={delegatePublicId}
                onChangeText={setDelegatePublicId}
                placeholder="e.g. PG-XXXXXX"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
              />

              <Text style={styles.label}>Purpose</Text>
              <TextInput
                style={styles.input}
                value={purpose}
                onChangeText={setPurpose}
                placeholder="Why are you delegating?"
                placeholderTextColor={colors.textMuted}
                maxLength={500}
              />

              <Text style={styles.label}>Scope</Text>
              {SCOPE_OPTIONS.map(o => (
                <TouchableOpacity
                  key={o.value}
                  style={[styles.scopeOption, scope === o.value && styles.scopeOptionActive]}
                  onPress={() => setScope(o.value)}>
                  <Text style={[styles.scopeOptionText, scope === o.value && styles.scopeOptionTextActive]}>
                    {o.label}
                    {o.highRisk ? ' \u26a0 step-up' : ''}
                  </Text>
                </TouchableOpacity>
              ))}

              <Text style={styles.label}>Expires in (days)</Text>
              <TextInput
                style={styles.input}
                value={expiryDays}
                onChangeText={setExpiryDays}
                keyboardType="number-pad"
                placeholder="30"
                placeholderTextColor={colors.textMuted}
              />

              <View style={styles.switchRow}>
                <Text style={styles.label}>Allow re-delegation</Text>
                <Switch value={allowRedelegation} onValueChange={setAllowRedelegation} />
              </View>

              {selectedScopeHighRisk && (
                <>
                  <Text style={styles.highRiskNote}>
                    This scope grants reputation-backed authority \u2014 confirm with your password (step-up).
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Account password"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry
                  />
                </>
              )}

              <TouchableOpacity
                style={[styles.submitBtn, creating && styles.Opacity]}
                onPress={submitCreate}
                disabled={creating}>
                {creating ? (
                  <ActivityIndicator size="small" color="#000" />
                ) : (
                  <Text style={styles.submitText}>Issue delegation</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowCreate(false)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const makeStyles = (colors: ThemeTokens) =>
  StyleSheet.create({
  Opacity: { opacity: 0.6 },
    container: {flex: 1, backgroundColor: colors.bg},
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 8,
    },
    backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceHover, justifyContent: 'center', alignItems: 'center', marginTop: 2},
    title: {flex: 1, fontSize: FontSize['2xl'], fontWeight: '700', color: colors.text},
    addBtn: {paddingVertical: 6, paddingHorizontal: 12},
    addText: {fontSize: FontSize.md, fontWeight: '600', color: Colors.accent},
    tabs: {flexDirection: 'row', paddingHorizontal: 16, marginBottom: 8, gap: 8},
    tab: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: Radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
    },
    tabActive: {backgroundColor: Colors.accent, borderColor: Colors.accent},
    tabText: {fontSize: FontSize.md, color: colors.textMuted, fontWeight: '600'},
    tabTextActive: {color: '#000'},
    center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
    emptyText: {color: colors.textMuted, fontSize: FontSize.md, textAlign: 'center'},
    card: {
      marginHorizontal: 16,
      marginBottom: 12,
      padding: 14,
      borderRadius: Radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardHeader: {flexDirection: 'row', alignItems: 'flex-start', gap: 8},
    cardPurpose: {flex: 1, fontSize: FontSize.md, fontWeight: '600', color: colors.text},
    statusBadge: {paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill},
    statusText: {fontSize: FontSize.xs, fontWeight: '700', color: '#fff'},
    cardMeta: {fontSize: FontSize.sm, color: colors.textMuted, marginTop: 6},
    revokeBtn: {
      marginTop: 10,
      alignSelf: 'flex-start',
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: Colors.danger,
    },
    revokeText: {color: Colors.danger, fontSize: FontSize.sm, fontWeight: '600'},
    modalBackdrop: {flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end'},
    modalSheet: {
      backgroundColor: colors.bg,
      borderTopLeftRadius: Radius.lg,
      borderTopRightRadius: Radius.lg,
      padding: 20,
      maxHeight: '88%',
    },
    modalTitle: {fontSize: FontSize['2xl'], fontWeight: '700', color: colors.text, marginBottom: 16},
    label: {fontSize: FontSize.sm, fontWeight: '600', color: colors.text, marginTop: 12, marginBottom: 4},
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: Radius.md,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: colors.text,
      fontSize: FontSize.md,
      backgroundColor: colors.surface,
    },
    scopeOption: {
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 6,
    },
    scopeOptionActive: {borderColor: Colors.accent, backgroundColor: 'rgba(255,196,0,0.08)'},
    scopeOptionText: {color: colors.text, fontSize: FontSize.md},
    scopeOptionTextActive: {color: Colors.accent, fontWeight: '600'},
    switchRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8},
    highRiskNote: {fontSize: FontSize.sm, color: Colors.danger, marginTop: 12, marginBottom: 4},
    submitBtn: {
      marginTop: 20,
      backgroundColor: Colors.accent,
      borderRadius: Radius.md,
      paddingVertical: 14,
      alignItems: 'center',
    },
    submitText: {color: '#000', fontWeight: '700', fontSize: FontSize.md},
    cancelBtn: {paddingVertical: 12, alignItems: 'center', marginTop: 4},
    cancelText: {color: colors.textMuted, fontSize: FontSize.md},
  });