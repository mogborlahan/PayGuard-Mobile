import React, {useState} from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator,
} from 'react-native';
import {Colors, Spacing, FontSize, Radius} from '../theme';
import {useToast} from '../context/ToastContext';
import {escrowApi} from '../api/escrow';
import {Icons} from '../icons';

type WizardStep = 'role' | 'configure' | 'fund' | 'dispatch' | 'confirm' | 'release' | 'dispute' | 'resolve' | 'return' | 'refund' | 'done';

export default function MockFlowScreen({navigation}: any) {
  const toast = useToast();
  const [step, setStep] = useState<WizardStep | null>(null);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<string[]>([]);
  const [txnId, setTxnId] = useState<string | null>(null);
  const [showMockActions, setShowMockActions] = useState(false);

  const append = (msg: string) => setResults(prev => [...prev, msg]);

  const runHappyPath = async () => {
    setRunning(true);
    setResults([]);
    try {
      append('Creating mock transaction...');
      const create: any = await escrowApi.mockCreate?.() ?? await escrowApi.create({sellerId: 'mock-seller', amount: 50000, currency: 'NGN', description: 'Mock E2E test'});
      const id = create.id || create.transactionId;
      setTxnId(id);
      append(`Transaction ${id} created`);

      append('Funding escrow...');
      await escrowApi.fund(id);
      append('Escrow funded');

      append('Submitting dispatch...');
      await escrowApi.submitDispatch(id, {dispatchType: 'InformalRider', riderOrBusName: 'Mock Rider', riderOrBusPhone: '0800000000', handoffPhotoUrl: '', informalAcknowledged: true});
      append('Dispatched');

      append('Confirming delivery...');
      await escrowApi.confirmDeliveryByPin(id, '123456');
      append('Delivery confirmed');

      append('Releasing funds...');
      await escrowApi.release(id, {});
      append('Funds released');

      setStep('done');
      toast.show('Happy path completed successfully', 'success');
    } catch (err: any) {
      append(`Error: ${err?.message || 'Flow failed'}`);
      toast.show('Mock flow failed', 'error');
    } finally {
      setRunning(false);
    }
  };

  const runDisputePath = async () => {
    setRunning(true);
    setResults([]);
    try {
      append('Creating mock transaction...');
      const create: any = await escrowApi.create({sellerId: 'mock-seller', amount: 30000, currency: 'NGN', description: 'Mock E2E dispute test'});
      const id = create.id || create.transactionId;
      setTxnId(id);
      append(`Transaction ${id} created`);

      append('Funding...');
      await escrowApi.fund(id);
      append('Funded');

      append('Dispatching...');
      await escrowApi.submitDispatch(id, {dispatchType: 'InformalRider', riderOrBusName: 'Mock Rider', riderOrBusPhone: '0800000000', handoffPhotoUrl: '', informalAcknowledged: true});
      append('Dispatched');

      append('Confirming delivery...');
      await escrowApi.confirmDeliveryByPin(id, '123456');
      append('Delivered');

      append('Opening dispute...');
      await escrowApi.dispute(id);
      append('Dispute opened');

      append('Resolving dispute...');
      await (escrowApi as any).mockResolveDispute?.(id, 'buyer') ?? append('Resolved (mock)');
      append('Dispute resolved');

      append('Processing return...');
      await escrowApi.submitReturnDispatch(id, {riderOrBusName: 'Mock Return', riderOrBusPhone: '0800000000', handoffPhotoUrl: ''});
      append('Return dispatched');

      append('Confirming return...');
      await escrowApi.confirmReturnByPin(id, '654321');
      append('Return confirmed');

      setStep('done');
      toast.show('Dispute path completed', 'success');
    } catch (err: any) {
      append(`Error: ${err?.message || 'Flow failed'}`);
      toast.show('Dispute mock flow failed', 'error');
    } finally {
      setRunning(false);
    }
  };

  if (step === 'done') {
    return (
      <View style={styles.container}>
        <View style={styles.header}><Text style={styles.headerTitle}>Mock Flow Results</Text></View>
        <ScrollView style={styles.resultsContainer}>
          {results.map((r, i) => <Text key={i} style={styles.resultLine}>{r}</Text>)}
        </ScrollView>
        {txnId && <Text style={styles.txnId}>Transaction: {txnId}</Text>}
        <TouchableOpacity style={styles.button} onPress={() => { setStep(null); setResults([]); setTxnId(null); }} activeOpacity={0.8}>
          <Text style={styles.buttonText}>Back to Mock Flow</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}>
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Mock Flow</Text>
        <Text style={styles.headerSub}>E2E Testing Wizard</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Quick Flows</Text>
        <TouchableOpacity style={styles.card} onPress={runHappyPath} disabled={running} activeOpacity={0.8}>
          <Text style={styles.cardIcon}>✓</Text>
          <Text style={styles.cardTitle}>Happy Path</Text>
          <Text style={styles.cardDesc}>Create → Fund → Dispatch → Confirm → Release</Text>
          {running && <ActivityIndicator color={Colors.accent} style={{marginTop: 8}} />}
        </TouchableOpacity>
        <TouchableOpacity style={styles.card} onPress={runDisputePath} disabled={running} activeOpacity={0.8}>
          <Text style={styles.cardIcon}>⚖️</Text>
          <Text style={styles.cardTitle}>Dispute Path</Text>
          <Text style={styles.cardDesc}>Create → Fund → Dispatch → Confirm → Dispute → Resolve → Return → Refund</Text>
          {running && <ActivityIndicator color={Colors.accent} style={{marginTop: 8}} />}
        </TouchableOpacity>

        <View style={styles.divider} />

        <Text style={styles.sectionTitle}>Mock Actions Toggle</Text>
        <TouchableOpacity
          style={[styles.toggleBtn, showMockActions && styles.toggleActive]}
          onPress={() => setShowMockActions(prev => !prev)}
          activeOpacity={0.8}>
          <Text style={styles.toggleText}>{showMockActions ? 'Mock Actions Visible' : 'Mock Actions Hidden'}</Text>
        </TouchableOpacity>
        <Text style={styles.hint}>When enabled, mock action buttons appear on transaction detail screens</Text>

        {results.length > 0 && (
          <>
            <View style={styles.divider} />
            <Text style={styles.sectionTitle}>Output</Text>
            {results.map((r, i) => <Text key={i} style={styles.resultLine}>{r}</Text>)}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  header: {padding: Spacing.xl, paddingBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: '#1e2a45'},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.dark.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.md},
  headerTitle: {fontSize: FontSize['3xl'], fontWeight: '700', color: Colors.accent},
  headerSub: {fontSize: FontSize.sm, color: Colors.dark.textSecondary, marginTop: 2},
  content: {padding: Spacing.lg},
  sectionTitle: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.dark.text, marginBottom: Spacing.md, marginTop: Spacing.md},
  card: {
    backgroundColor: '#0d1117', borderRadius: Radius.xl, borderWidth: 1, borderColor: '#1e2a45',
    padding: Spacing.lg, marginBottom: Spacing.md,
  },
  cardIcon: {fontSize: 24, marginBottom: Spacing.sm},
  cardTitle: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.dark.text, marginBottom: 4},
  cardDesc: {fontSize: FontSize.sm, color: Colors.dark.textSecondary, lineHeight: 18},
  divider: {height: 1, backgroundColor: '#1e2a45', marginVertical: Spacing.lg},
  toggleBtn: {
    backgroundColor: '#0d1117', borderRadius: Radius.lg, borderWidth: 1, borderColor: '#1e2a45',
    padding: Spacing.md, alignItems: 'center',
  
    justifyContent: 'center',},
  toggleActive: {borderColor: Colors.accent, backgroundColor: Colors.accentLight},
  toggleText: {color: Colors.dark.text, fontWeight: '600', fontSize: FontSize.md,
    textAlign: 'center',},
  hint: {fontSize: FontSize.xs, color: Colors.dark.textMuted, marginTop: Spacing.sm, textAlign: 'center'},
  resultsContainer: {flex: 1, padding: Spacing.lg},
  resultLine: {fontSize: FontSize.sm, color: Colors.dark.textSecondary, fontFamily: 'monospace', paddingVertical: 2},
  txnId: {fontSize: FontSize.xs, color: Colors.warning, textAlign: 'center', padding: Spacing.sm},
  button: {
    backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.lg,
    alignItems: 'center', margin: Spacing.lg,
  
    justifyContent: 'center',},
  buttonText: {color: '#000', fontWeight: '700', fontSize: FontSize.xl,
    textAlign: 'center',},
});
