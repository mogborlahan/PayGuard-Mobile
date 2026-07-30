/**
 * KYC Verification Screen
 *
 * Merged implementation combining:
 * - .Mobile: Document management (upload, list with status)
 * - .RN: NIN verification, BVN verification, bank account setup, trust score
 *
 * Uses .Mobile's modular API (kycApi) with the new NIN/BVN/bank endpoints.
 */

import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View,
  Text,
  StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, Alert, ActivityIndicator,
  TextInput, Modal,
} from 'react-native';
import {kycApi} from '../../api/kyc';
import {KycDocument, KycStatus} from '../../types';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import LoadingSpinner from '../../components/LoadingSpinner';
import EmptyState from '../../components/EmptyState';

const BANKS = [
  'Access Bank', 'Citibank', 'Ecobank', 'Fidelity Bank', 'First Bank',
  'First City Monument Bank (FCMB)', 'Globus Bank', 'GTBank', 'Heritage Bank',
  'Jaiz Bank', 'Keystone Bank', 'Kuda Bank', 'Moniepoint', 'OPay',
  'Polaris Bank', 'Providus Bank', 'Stanbic IBTC Bank', 'Standard Chartered',
  'Sterling Bank', 'Suntrust Bank', 'Titan Trust Bank', 'Union Bank',
  'United Bank for Africa (UBA)', 'Unity Bank', 'VFD Microfinance Bank',
  'Wema Bank', 'Zenith Bank',
];

interface KycStatusFull {
  ninVerified: boolean;
  ninVerificationRef?: string;
  phoneVerified: boolean;
  faceMatched: boolean;
  faceMatchRef?: string;
  bvnVerified: boolean;
  bvnVerificationRef?: string;
  trustScore: number;
  kycStatus: string;
  bankName?: string;
  bankAccountNumber?: string;
  escrowId?: string | null;
  buyerEscrowId?: string | null;
  bankAccountName?: string;
  scoring?: {
    nin: number;
    phone: number;
    faceMatch: number;
    bvn: number;
    bankAccount: number;
    total: number;
  };
}

const DOC_TYPES = [
  {id: 'NationalId', label: 'National ID'},
  {id: 'Passport', label: 'International Passport'},
  {id: 'DriversLicense', label: "Driver's License"},
  {id: 'UtilityBill', label: 'Utility Bill'},
  {id: 'Selfie', label: 'Selfie'},
  {id: 'BusinessRegistration', label: 'Business Registration'},
];

export default function KycScreen({navigation}: any) {
  const [status, setStatus] = useState<KycStatusFull | null>(null);
  const [docs, setDocs] = useState<KycDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedType, setSelectedType] = useState('');
  const [uploading, setUploading] = useState(false);
  const mountedRef = useRef(true);
  const loadedRef = useRef(false);

  // NIN form state
  const [showNinModal, setShowNinModal] = useState(false);
  const [ninNumber, setNinNumber] = useState('');
  const [ninSelfie, setNinSelfie] = useState('');
  const [ninSubmitting, setNinSubmitting] = useState(false);

  // BVN form state
  const [showBvnModal, setShowBvnModal] = useState(false);
  const [bvnNumber, setBvnNumber] = useState('');
  const [bvnSelfie, setBvnSelfie] = useState('');
  const [bvnSubmitting, setBvnSubmitting] = useState(false);

  // Bank account state
  const [showBankModal, setShowBankModal] = useState(false);
  const [selectedBank, setSelectedBank] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [bankSubmitting, setBankSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [s, d] = await Promise.all([
        kycApi.getStatus(),
        kycApi.getDocuments(),
      ]);
      if (mountedRef.current) {
        setStatus(s);
        setDocs(Array.isArray(d) ? d : []);
        setError(null);
        loadedRef.current = true;
      }
    } catch (e: any) {
      if (mountedRef.current) {
        setError(e?.message || 'Failed to load KYC data. Pull to retry.');
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    loadedRef.current = false;
    const timer = setTimeout(() => {
      if (mountedRef.current && !loadedRef.current) {
        setLoading(false);
        setError('Request timed out. Pull down to retry.');
      }
    }, 15000);

    (async () => {
      try { await loadData(); }
      finally { if (mountedRef.current) setLoading(false); }
    })();

    return () => {
      mountedRef.current = false;
      loadedRef.current = false;
      clearTimeout(timer);
    };
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleUpload = async () => {
    if (!selectedType) {
      Alert.alert('Error', 'Please select a document type');
      return;
    }
    setUploading(true);
    try {
      await kycApi.upload(
        selectedType,
        'file://placeholder/' + selectedType + '.jpg',
        selectedType + '.jpg',
      );
      Alert.alert('Success', `${DOC_TYPES.find(d => d.id === selectedType)?.label} submitted for review`);
      setSelectedType('');
      await loadData();
    } catch (e: any) {
      Alert.alert('Error', e?.response?.data?.error || e.message || 'Upload failed');
    }
    setUploading(false);
  };

  // NIN verification
  const handleVerifyNin = useCallback(async () => {
    if (!ninNumber || ninNumber.length !== 11) {
      Alert.alert('Error', 'NIN must be exactly 11 digits');
      return;
    }
    setNinSubmitting(true);
    try {
      if (ninSelfie.trim()) {
        await kycApi.verifyNinWithFace(ninNumber.trim(), ninSelfie.trim());
      } else {
        await kycApi.verifyNin(ninNumber.trim());
      }
      Alert.alert('Success', 'NIN verified! Trust score updated.');
      setShowNinModal(false);
      setNinNumber('');
      setNinSelfie('');
      await loadData();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'NIN verification failed');
    } finally {
      setNinSubmitting(false);
    }
  }, [ninNumber, ninSelfie, loadData]);

  // BVN verification
  const handleVerifyBvn = useCallback(async () => {
    if (!bvnNumber || bvnNumber.length !== 11) {
      Alert.alert('Error', 'BVN must be exactly 11 digits');
      return;
    }
    setBvnSubmitting(true);
    try {
      if (bvnSelfie.trim()) {
        await kycApi.verifyBvnWithFace(bvnNumber.trim(), bvnSelfie.trim());
      } else {
        await kycApi.verifyBvn(bvnNumber.trim());
      }
      Alert.alert('Success', 'BVN verified! Trust score updated.');
      setShowBvnModal(false);
      setBvnNumber('');
      setBvnSelfie('');
      await loadData();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'BVN verification failed');
    } finally {
      setBvnSubmitting(false);
    }
  }, [bvnNumber, bvnSelfie, loadData]);

  // Bank account
  const handleSetBankAccount = useCallback(async () => {
    if (!selectedBank) {
      Alert.alert('Error', 'Please select a bank');
      return;
    }
    if (!accountNumber || accountNumber.length !== 10) {
      Alert.alert('Error', 'Account number must be 10 digits');
      return;
    }
    setBankSubmitting(true);
    try {
      await kycApi.setBankAccount(
        selectedBank,
        accountNumber.trim(),
        accountName.trim() || undefined,
      );
      Alert.alert('Success', 'Bank account saved! Trust score updated.');
      setShowBankModal(false);
      setSelectedBank('');
      setAccountNumber('');
      setAccountName('');
      await loadData();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to save bank account');
    } finally {
      setBankSubmitting(false);
    }
  }, [selectedBank, accountNumber, accountName, loadData]);

  const statusColors: Record<string, string> = {
    NotSubmitted: Colors.light.textMuted,
    Pending: Colors.warning,
    Verified: Colors.success,
    Rejected: Colors.danger,
  };

  const ninVerified = status?.ninVerified ?? false;
  const faceMatched = status?.faceMatched ?? false;
  const bvnVerified = status?.bvnVerified ?? false;
  const bankAdded = !!(status?.bankName && status?.bankAccountNumber);
  const scorePercent = Math.round(((status?.trustScore || 0) / 100) * 100);
  const scoreColor = scorePercent >= 75 ? '#00C853' : scorePercent >= 40 ? '#F59E0B' : '#FF3B30';

  if (loading) return <LoadingSpinner message="Loading KYC data..." />;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>
      <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}>← Back</Text></TouchableOpacity>
      <Text style={styles.title}>Identity Verification</Text>

      {/* Error Banner */}
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {/* Trust Score Card */}
      <View style={styles.scoreCard}>
        <View style={styles.scoreRow}>
          <View style={[styles.scoreCircle, {borderColor: scoreColor}]}>
            <Text style={[styles.scoreText, {color: scoreColor}]}>{scorePercent}%</Text>
          </View>
          <View style={styles.scoreInfo}>
            <Text style={styles.scoreTitle}>KYC Trust Score</Text>
            <Text style={styles.scoreSubtitle}>{status?.trustScore || 0} / 100 points</Text>
          </View>
        </View>
      </View>

      {/* Verification Progress */}
      <Text style={styles.sectionTitle}>Verification Progress</Text>

      {/* BVN Card — Primary verification */}
      <TouchableOpacity
        style={[styles.actionCard, bvnVerified && styles.actionCardDone]}
        onPress={() => !bvnVerified && setShowBvnModal(true)}
        activeOpacity={bvnVerified ? 1 : 0.7}
        disabled={bvnVerified}>
        <View style={styles.actionCardLeft}>
          <View style={[styles.actionIcon, {backgroundColor: bvnVerified ? '#D1FAE5' : '#FEF3C7'}]}>
            <Text style={styles.actionIconText}>{bvnVerified ? '✓' : '!'}</Text>
          </View>
          <View style={styles.actionCardInfo}>
            <Text style={styles.actionCardTitle}>
              {bvnVerified ? 'BVN Verified' : 'Verify BVN (Required)'}
            </Text>
            <Text style={styles.actionCardDesc}>
              {bvnVerified
                ? `Ref: ${status?.bvnVerificationRef || '-'}`
                : 'Verify your Bank Verification Number (+10 pts) to enable bank account setup'}
            </Text>
          </View>
        </View>
        {bvnVerified && (
          <View style={[styles.actionBadge, {backgroundColor: '#D1FAE5'}]}>
            <Text style={[styles.actionBadgeText, {color: '#065F46'}]}>Done</Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Bank Account Card (after BVN) */}
      {bvnVerified && (
        <TouchableOpacity
          style={[styles.actionCard, bankAdded && styles.actionCardDone]}
          onPress={() => !bankAdded && setShowBankModal(true)}
          activeOpacity={bankAdded ? 1 : 0.7}
          disabled={bankAdded}>
          <View style={styles.actionCardLeft}>
            <View style={[styles.actionIcon, {backgroundColor: bankAdded ? '#D1FAE5' : '#FEF3C7'}]}>
              <Text style={styles.actionIconText}>{bankAdded ? '✓' : '!'}</Text>
            </View>
            <View style={styles.actionCardInfo}>
              <Text style={styles.actionCardTitle}>
                {bankAdded ? status?.bankName || 'Bank Account' : 'Add Payout Bank Account'}
              </Text>
              <Text style={styles.actionCardDesc}>
                {bankAdded
                  ? `****${(status?.bankAccountNumber || '').slice(-4)}${status?.bankAccountName ? ` (${status.bankAccountName})` : ''}`
                  : 'Link your bank account to receive payouts (+5 pts)'}
              </Text>
            </View>
          </View>
          {bankAdded && (
            <View style={[styles.actionBadge, {backgroundColor: '#D1FAE5'}]}>
              <Text style={[styles.actionBadgeText, {color: '#065F46'}]}>Saved</Text>
            </View>
          )}
        </TouchableOpacity>
      )}

      {/* NIN Status Card — Optional / secondary */}
      <Text style={styles.optionalSectionTitle}>Optional Verification</Text>

      <TouchableOpacity
        style={[styles.actionCard, ninVerified && faceMatched && styles.actionCardDone]}
        onPress={() => { if (!ninVerified || !faceMatched) { setNinNumber(''); setNinSelfie(''); setShowNinModal(true); } }}
        activeOpacity={ninVerified && faceMatched ? 1 : 0.7}
        disabled={ninVerified && faceMatched}>
        <View style={styles.actionCardLeft}>
          <View style={[styles.actionIcon, {backgroundColor: ninVerified && faceMatched ? '#D1FAE5' : '#FEF3C7'}]}>
            <Text style={styles.actionIconText}>{ninVerified && faceMatched ? '✓' : '!'}</Text>
          </View>
          <View style={styles.actionCardInfo}>
            <Text style={styles.actionCardTitle}>
              {ninVerified && faceMatched ? 'NIN + Face Verified' : ninVerified ? 'NIN Verified (Face pending)' : 'Verify NIN (Optional)'}
            </Text>
            <Text style={styles.actionCardDesc}>
              {ninVerified && faceMatched
                ? `Ref: ${status?.ninVerificationRef || '-'}`
                : ninVerified
                  ? 'NIN verified, complete face match for more points'
                  : 'National Identification Number (+15 pts)'}
            </Text>
          </View>
        </View>
        {ninVerified && faceMatched && (
          <View style={[styles.actionBadge, {backgroundColor: '#D1FAE5'}]}>
            <Text style={[styles.actionBadgeText, {color: '#065F46'}]}>Done</Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Face Match hint */}
      {ninVerified && !faceMatched && (
        <View style={[styles.actionCard, {borderColor: '#FEF3C7', borderWidth: 1}]}>
          <View style={styles.actionCardLeft}>
            <View style={[styles.actionIcon, {backgroundColor: '#FEF3C7'}]}>
              <Text style={styles.actionIconText}>👤</Text>
            </View>
            <View style={styles.actionCardInfo}>
              <Text style={styles.actionCardTitle}>Face Match Pending</Text>
              <Text style={styles.actionCardDesc}>
                Submit a selfie to complete face match for bonus points
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* Status Banner */}
      <View style={styles.statusBanner}>
        <Text style={styles.statusLabel}>Status: </Text>
        <Text style={[styles.statusValue, {color: statusColors[status?.kycStatus || 'NotSubmitted'] || Colors.light.textMuted}]}>
          {status?.kycStatus === 'Verified' ? 'Completed' : (status?.kycStatus || 'Incomplete')}
        </Text>
      </View>

      {/* Submitted Documents */}
      {docs.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Submitted Documents ({docs.length})</Text>
          {docs.map(doc => (
            <View key={doc.id} style={styles.docCard}>
              <View style={styles.docHeader}>
                <Text style={styles.docType}>{doc.documentType}</Text>
                <Text style={[styles.docStatus, {
                  color: doc.status === 'Verified' ? Colors.success :
                    doc.status === 'Rejected' ? Colors.danger : Colors.warning}]}>
                  {doc.status}
                </Text>
              </View>
              <Text style={styles.docDate}>Submitted {new Date(doc.uploadedAt).toLocaleDateString()}</Text>
              {doc.rejectionReason && (
                <Text style={styles.docRejection}>Reason: {doc.rejectionReason}</Text>
              )}
              {(doc.status === 'Rejected' || doc.status === 'Expired') && (
                <TouchableOpacity
                  onPress={async () => {
                    try {
                      await kycApi.resubmit(doc.id, doc.documentType);
                      Alert.alert('Resubmitted', 'Document resubmitted for review');
                      await loadData();
                    } catch (e: any) {
                      Alert.alert('Error', e?.message || 'Resubmit failed');
                    }
                  }}>
                  <Text style={styles.resubmitLink}>Resubmit</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
        </View>
      )}

      {/* Upload New Document */}
      {status?.kycStatus !== 'Verified' && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {docs.length > 0 ? 'Upload Additional Document' : 'Upload a Document'}
          </Text>
          <Text style={styles.helpText}>
            Select a document type and upload a clear photo or scan.
          </Text>

          <View style={styles.docGrid}>
            {DOC_TYPES.map(dt => (
              <TouchableOpacity key={dt.id}
                style={[styles.docOption, selectedType === dt.id && styles.docOptionActive,
                  docs.find(d => d.documentType === dt.id) && styles.docOptionUsed]}
                onPress={() => setSelectedType(dt.id)}>
                <Text style={[styles.docOptionLabel, selectedType === dt.id && styles.docOptionLabelActive]}>
                  {dt.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {selectedType && (
            <TouchableOpacity style={[styles.uploadBtn, uploading && {opacity: 0.5}]}
              onPress={handleUpload} disabled={uploading}>
              {uploading ? <ActivityIndicator color="#000" size="small" /> :
                <Text style={styles.uploadBtnText}>Upload {DOC_TYPES.find(d => d.id === selectedType)?.label}</Text>}
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* NIN Modal */}
      <Modal visible={showNinModal} transparent animationType="slide" onRequestClose={() => setShowNinModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Verify NIN</Text>
            <Text style={styles.modalDesc}>Enter your 11-digit NIN. Add a selfie for combined liveness check (faster).</Text>
            <Text style={styles.inputLabel}>NIN (11 digits) *</Text>
            <TextInput style={styles.modalInput} placeholder="12345678901" keyboardType="number-pad" maxLength={11}
              value={ninNumber} onChangeText={setNinNumber} placeholderTextColor={Colors.dark.textMuted} />
            <Text style={styles.inputLabel}>Selfie URL (optional)</Text>
            <TextInput style={styles.modalInput} placeholder="https://example.com/selfie.jpg"
              autoCapitalize="none" autoCorrect={false} value={ninSelfie} onChangeText={setNinSelfie}
              placeholderTextColor={Colors.dark.textMuted} />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn}
                onPress={() => { setShowNinModal(false); setNinNumber(''); setNinSelfie(''); }}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.primaryBtn, ninSubmitting && {opacity: 0.6}]}
                onPress={handleVerifyNin} disabled={ninSubmitting}>
                {ninSubmitting ? <ActivityIndicator color="#FFF" size="small" /> :
                  <Text style={styles.primaryBtnText}>Verify NIN</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* BVN Modal */}
      <Modal visible={showBvnModal} transparent animationType="slide" onRequestClose={() => setShowBvnModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Verify BVN</Text>
            <Text style={styles.modalDesc}>Enter your 11-digit BVN to enable bank account setup.</Text>
            <Text style={styles.inputLabel}>BVN (11 digits)</Text>
            <TextInput style={styles.modalInput} placeholder="22123456781" keyboardType="number-pad" maxLength={11}
              value={bvnNumber} onChangeText={setBvnNumber} placeholderTextColor={Colors.dark.textMuted} />
            <Text style={styles.inputLabel}>Selfie URL (optional)</Text>
            <TextInput style={styles.modalInput} placeholder="https://example.com/selfie.jpg"
              autoCapitalize="none" autoCorrect={false} value={bvnSelfie} onChangeText={setBvnSelfie}
              placeholderTextColor={Colors.dark.textMuted} />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn}
                onPress={() => { setShowBvnModal(false); setBvnNumber(''); setBvnSelfie(''); }}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.primaryBtn, bvnSubmitting && {opacity: 0.6}]}
                onPress={handleVerifyBvn} disabled={bvnSubmitting}>
                {bvnSubmitting ? <ActivityIndicator color="#FFF" size="small" /> :
                  <Text style={styles.primaryBtnText}>Verify BVN</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Bank Account Modal */}
      <Modal visible={showBankModal} transparent animationType="slide" onRequestClose={() => setShowBankModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Add Payout Bank Account</Text>
            <Text style={styles.modalDesc}>The name on this account MUST match your verified BVN/NIN name.</Text>
            <Text style={styles.inputLabel}>Bank Name *</Text>
            <ScrollView style={styles.pickerScroll} nestedScrollEnabled>
              {BANKS.map(bank => (
                <TouchableOpacity key={bank}
                  style={[styles.pickerItem, selectedBank === bank && {backgroundColor: Colors.accentLight}]}
                  onPress={() => setSelectedBank(bank)}>
                  <Text style={[styles.pickerItemText, selectedBank === bank && {color: Colors.accent}]}>{bank}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <Text style={styles.inputLabel}>Account Number * (10 digits)</Text>
            <TextInput style={styles.modalInput} placeholder="0123456789" keyboardType="number-pad" maxLength={10}
              value={accountNumber} onChangeText={setAccountNumber} placeholderTextColor={Colors.dark.textMuted} />
            <Text style={styles.inputLabel}>Account Holder Name (optional)</Text>
            <TextInput style={styles.modalInput} placeholder="John Doe" value={accountName}
              onChangeText={setAccountName} placeholderTextColor={Colors.dark.textMuted} />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn}
                onPress={() => { setShowBankModal(false); setSelectedBank(''); setAccountNumber(''); setAccountName(''); }}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.primaryBtn, bankSubmitting && {opacity: 0.6}]}
                onPress={handleSetBankAccount} disabled={bankSubmitting}>
                {bankSubmitting ? <ActivityIndicator color="#FFF" size="small" /> :
                  <Text style={styles.primaryBtnText}>Save Account</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Info Card */}
      <View style={styles.infoCard}>
        <Text style={styles.infoTitle}>Why verify?</Text>
        <Text style={styles.infoText}>✓ Unlock higher transaction limits</Text>
        <Text style={styles.infoText}>✓ Build trust with buyers and sellers</Text>
        <Text style={styles.infoText}>✓ Withdraw funds to your bank account</Text>
        <Text style={styles.infoText}>✓ Get seller protection benefits</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 100},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.light.text, marginBottom: Spacing.xl},
  errorBanner: {backgroundColor: Colors.dangerLight, borderWidth: 1, borderColor: 'rgba(248,113,113,0.3)',
    borderRadius: Radius.md, padding: Spacing.lg, marginBottom: Spacing.lg},
  errorText: {color: Colors.danger, fontSize: FontSize.md, textAlign: 'center', fontWeight: '500'},
  // Trust Score
  scoreCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  scoreRow: {flexDirection: 'row', alignItems: 'center'},
  scoreCircle: {width: 56, height: 56, borderRadius: 28, borderWidth: 3,
    justifyContent: 'center', alignItems: 'center', marginRight: Spacing.lg},
  scoreText: {fontSize: 18, fontWeight: '700'},
  scoreInfo: {flex: 1},
  scoreTitle: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.light.text},
  scoreSubtitle: {fontSize: FontSize.sm, color: Colors.light.textMuted, marginTop: 2},
  // Action cards
  sectionTitle: {fontSize: FontSize.xl, fontWeight: '600', color: Colors.light.text, marginBottom: Spacing.md, marginTop: Spacing.lg},
  optionalSectionTitle: {fontSize: FontSize.md, fontWeight: '600', color: Colors.light.textMuted, marginBottom: Spacing.md, marginTop: Spacing.xl, textTransform: 'uppercase', letterSpacing: 0.5},
  actionCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.sm, flexDirection: 'row', alignItems: 'center'},
  actionCardDone: {opacity: 0.7},
  actionCardLeft: {flex: 1, flexDirection: 'row', alignItems: 'center'},
  actionIcon: {width: 36, height: 36, borderRadius: 18,
    justifyContent: 'center', alignItems: 'center', marginRight: Spacing.md},
  actionIconText: {fontSize: 16, fontWeight: '700'},
  actionCardInfo: {flex: 1},
  actionCardTitle: {fontSize: FontSize.md, fontWeight: '600', color: Colors.light.text},
  actionCardDesc: {fontSize: FontSize.xs, color: Colors.light.textMuted, marginTop: 2, lineHeight: 16},
  actionBadge: {borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 3, marginLeft: 8},
  actionBadgeText: {fontSize: 11, fontWeight: '600'},
  // Status banner
  statusBanner: {flexDirection: 'row', alignItems: 'center', marginVertical: Spacing.lg,
    paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md,
    backgroundColor: '#0d1117', borderRadius: Radius.md},
  statusLabel: {fontSize: FontSize.sm, color: Colors.light.textMuted},
  statusValue: {fontSize: FontSize.md, fontWeight: '700'},
  // Documents
  section: {marginBottom: Spacing.xl},
  helpText: {fontSize: FontSize.sm, color: Colors.light.textSecondary, marginBottom: Spacing.lg, lineHeight: 20},
  docCard: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm},
  docHeader: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4},
  docType: {fontSize: FontSize.md, fontWeight: '600', color: Colors.light.text},
  docStatus: {fontSize: FontSize.sm, fontWeight: '600'},
  docDate: {fontSize: 11, color: Colors.light.textMuted},
  docRejection: {fontSize: FontSize.xs, color: Colors.danger, marginTop: 2},
  resubmitLink: {fontSize: FontSize.sm, color: Colors.accent, fontWeight: '500', marginTop: 4},
  // Upload grid
  docGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg},
  docOption: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.md, alignItems: 'center', width: '31%'},
  docOptionActive: {borderColor: Colors.accent, backgroundColor: Colors.accentLight},
  docOptionUsed: {opacity: 0.5},
  docOptionLabel: {fontSize: 10, color: Colors.light.textSecondary, textAlign: 'center', fontWeight: '500'},
  docOptionLabelActive: {color: Colors.accent},
  uploadBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.lg,
    alignItems: 'center', minHeight: 48, justifyContent: 'center'},
  uploadBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.xl},
  // Modals
  modalOverlay: {flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end'},
  modal: {backgroundColor: '#161b22', borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    padding: Spacing.xl, maxHeight: '80%'},
  modalTitle: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.light.text, marginBottom: Spacing.sm},
  modalDesc: {fontSize: FontSize.sm, color: Colors.light.textSecondary, marginBottom: Spacing.lg, lineHeight: 20},
  inputLabel: {fontSize: FontSize.sm, fontWeight: '600', color: Colors.light.text, marginBottom: 6, marginTop: Spacing.md},
  modalInput: {backgroundColor: '#0d1117', borderWidth: 1.5, borderColor: '#30363d',
    borderRadius: Radius.lg, padding: Spacing.md, color: '#e6edf3', fontSize: FontSize.md, marginBottom: Spacing.sm},
  modalActions: {flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.md, marginTop: Spacing.lg},
  cancelBtn: {paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl},
  cancelBtnText: {color: Colors.light.textMuted, fontSize: FontSize.md, fontWeight: '500'},
  primaryBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg, paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl},
  primaryBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.md},
  pickerScroll: {maxHeight: 160, backgroundColor: '#0d1117', borderRadius: Radius.md, marginBottom: Spacing.sm},
  pickerItem: {paddingVertical: 10, paddingHorizontal: Spacing.md, borderBottomWidth: 1, borderBottomColor: '#30363d'},
  pickerItemText: {fontSize: FontSize.sm, color: Colors.light.textSecondary},
  // Info
  infoCard: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.lg, marginBottom: Spacing.xl},
  infoTitle: {fontSize: FontSize.md, fontWeight: '600', color: Colors.light.text, marginBottom: Spacing.sm},
  infoText: {fontSize: FontSize.sm, color: Colors.light.textSecondary, lineHeight: 22},
});
