/**
 * Escrow Creation Screen
 *
 * Allows the authenticated user to create a new escrow transaction:
 * 1. Enter the seller's Escrow ID → resolves to seller name/trust
 * 2. Enter amount, description, timeline
 * 3. Create the escrow → navigates to TransactionDetail
 *
 * Adapted from .RN version to use .Mobile's modular API (escrowApi).
 */

import React, {useState, useCallback} from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  TextInput,
} from 'react-native';
import {escrowApi} from '../../api/escrow';
import {parseApiError} from '../../api/client';
import {useAuth} from '../../context/AuthContext';
import {Colors, Spacing, FontSize, Radius} from '../../theme';

interface ResolvedSeller {
  id: string;
  firstName: string;
  lastName: string;
  trustBand: string;
  trustScore: number;
}

export default function EscrowCreationScreen({navigation}: any) {
  const {user} = useAuth();
  const isKycVerified = user?.kycStatus === 'Verified';

  // Step 1: Resolve seller
  const [sellerId, setSellerId] = useState('');
  const [seller, setSeller] = useState<ResolvedSeller | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolved, setResolved] = useState(false);

  // Step 2: Transaction details
  const [amount, setAmount] = useState('');
  const [currency] = useState('NGN');
  const [description, setDescription] = useState('');
  const [timelineDays, setTimelineDays] = useState('7');

  // Submission
  const [submitting, setSubmitting] = useState(false);

  const handleResolveSeller = useCallback(async () => {
    const clean = sellerId.replace(/-/g, '').trim();
    if (!clean || clean.length < 5) {
      Alert.alert('Error', 'Please enter a valid Escrow ID');
      return;
    }
    setResolving(true);
    setSeller(null);
    try {
      const result = await escrowApi.resolveEscrowId(clean);
      setSeller({
        id: result.id,
        firstName: result.firstName,
        lastName: result.lastName,
        trustBand: result.trustBand,
        trustScore: result.trustScore,
      });
      setResolved(true);
    } catch (err: any) {
      const apiErr = parseApiError(err);
      Alert.alert('Not Found', apiErr.message || 'No user found with that Escrow ID');
      setSeller(null);
      setResolved(false);
    } finally {
      setResolving(false);
    }
  }, [sellerId]);

  const handleCreateEscrow = useCallback(async () => {
    if (!seller) {
      Alert.alert('Error', 'Please resolve the seller first');
      return;
    }
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) {
      Alert.alert('Error', 'Please enter a valid amount');
      return;
    }
    if (amt > 50000000) {
      Alert.alert('Error', 'Amount cannot exceed NGN 50,000,000');
      return;
    }
    if (!description.trim()) {
      Alert.alert('Error', 'Please describe the transaction');
      return;
    }
    const days = parseInt(timelineDays, 10);
    if (!days || days < 1 || days > 90) {
      Alert.alert('Error', 'Timeline must be between 1 and 90 days');
      return;
    }
    setSubmitting(true);
    try {
      const txn = await escrowApi.create({
        sellerId: seller.id,
        amount: amt,
        currency: currency,
        description: description.trim(),
        timelineDays: days,
      });
      Alert.alert('Escrow Created!', 'Reference: ' + (txn.reference || txn.id?.substring(0, 8)), [
        {
          text: 'View Transaction',
          onPress: () => {
            navigation.replace('TransactionDetail', {id: txn.id});
          },
        },
        {
          text: 'Done',
          style: 'cancel',
        },
      ]);
    } catch (err: any) {
      const apiErr = parseApiError(err);
      Alert.alert('Error', apiErr.message || 'Failed to create escrow');
    } finally {
      setSubmitting(false);
    }
  }, [seller, amount, currency, description, timelineDays, navigation]);

  const handleReset = useCallback(() => {
    setSellerId('');
    setSeller(null);
    setResolved(false);
    setAmount('');
    setDescription('');
    setTimelineDays('7');
  }, []);

  const trustColor = (band: string) => {
    switch (band) {
      case 'Excellent': return '#00C853';
      case 'Average': return '#F59E0B';
      default: return '#FF3B30';
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={styles.backButton}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>New Escrow</Text>
        <View style={{width: 60}} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <Text style={styles.pageDesc}>
          Create a secure escrow. Funds are held by PayGuard and only released when both parties confirm.
        </Text>

        {/* KYC Prerequisite Banner */}
        {!isKycVerified && (
          <View style={styles.kycBlockBanner}>
            <View style={styles.kycBlockIcon}>
              <Text style={{fontSize: 24}}>🔒</Text>
            </View>
            <View style={styles.kycBlockContent}>
              <Text style={styles.kycBlockTitle}>KYC Verification Required</Text>
              <Text style={styles.kycBlockText}>
                You must complete identity verification before you can create or fund escrows. This is required by regulations to prevent fraud.
              </Text>
            </View>
            <TouchableOpacity
              style={styles.kycBlockBtn}
              onPress={() => navigation.navigate('More', {screen: 'Kyc'})}>
              <Text style={styles.kycBlockBtnText}>Verify Now</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Step 1: Seller Lookup */}
        <View style={[styles.card, !isKycVerified && {opacity: 0.5}]} pointerEvents={isKycVerified ? 'auto' : 'none'}>
          <Text style={styles.stepLabel}>Step 1</Text>
          <Text style={styles.sectionTitle}>Seller Escrow ID</Text>
          <Text style={styles.sectionDesc}>
            Enter the seller's Escrow ID to look up their identity.
          </Text>

          <TextInput
            style={[styles.input, resolved && styles.inputDone]}
            placeholder="e.g. 7K4M-8QRT-C"
            autoCapitalize="characters"
            autoCorrect={false}
            value={sellerId}
            onChangeText={(t) => {
              setSellerId(t.toUpperCase());
              if (resolved) { setResolved(false); setSeller(null); }
            }}
            editable={!resolved}
            placeholderTextColor={Colors.dark.textMuted}
          />

          {resolved && seller ? (
            <View style={styles.sellerInfo}>
              <View style={styles.sellerAvatar}>
                <Text style={styles.sellerAvatarText}>
                  {seller.firstName[0]}{seller.lastName[0]}
                </Text>
              </View>
              <View style={styles.sellerDetails}>
                <Text style={styles.sellerName}>{seller.firstName} {seller.lastName}</Text>
                <View style={styles.sellerTrustRow}>
                  <View style={[styles.trustDot, {backgroundColor: trustColor(seller.trustBand)}]} />
                  <Text style={[styles.trustText, {color: trustColor(seller.trustBand)}]}>
                    {seller.trustBand} ({seller.trustScore})
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={handleReset} activeOpacity={0.7}>
                <Text style={styles.changeBtn}>Change</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.resolveBtn, resolving && {opacity: 0.6}]}
              onPress={handleResolveSeller}
              disabled={resolving}>
              {resolving ? (
                <ActivityIndicator color="#000" size="small" />
              ) : (
                <Text style={styles.resolveBtnText}>Look Up Seller</Text>
              )}
            </TouchableOpacity>
          )}
        </View>

        {/* Step 2: Transaction Details */}
        {resolved && seller && (
          <View style={[styles.card, !isKycVerified && {opacity: 0.5}]} pointerEvents={isKycVerified ? 'auto' : 'none'}>
            <Text style={styles.stepLabel}>Step 2</Text>
            <Text style={styles.sectionTitle}>Transaction Details</Text>

            <Text style={styles.inputLabel}>Amount *</Text>
            <View style={styles.amountRow}>
              <View style={styles.currencyBadge}>
                <Text style={styles.currencyText}>{currency}</Text>
              </View>
              <TextInput
                style={[styles.input, styles.amountInput]}
                placeholder="0.00"
                keyboardType="decimal-pad"
                value={amount}
                onChangeText={setAmount}
                placeholderTextColor={Colors.dark.textMuted}
              />
            </View>

            {parseFloat(amount) > 0 && (
              <View style={styles.feePreview}>
                <View style={styles.feeRow}>
                  <Text style={styles.feeLabel}>Platform Fee (1%)</Text>
                  <Text style={styles.feeValue}>-₦{(parseFloat(amount) * 0.01).toFixed(2)}</Text>
                </View>
                <View style={styles.feeRow}>
                  <Text style={styles.feeLabel}>Seller Payout</Text>
                  <Text style={styles.feeValueBold}>₦{(parseFloat(amount) * 0.99).toFixed(2)}</Text>
                </View>
              </View>
            )}

            <Text style={styles.inputLabel}>Description *</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="What are you buying/selling? Include key details..."
              multiline
              numberOfLines={3}
              maxLength={1000}
              value={description}
              onChangeText={setDescription}
              placeholderTextColor={Colors.dark.textMuted}
            />
            <Text style={styles.charCount}>{description.length}/1000</Text>

            <Text style={styles.inputLabel}>Inspection Window (days) *</Text>
            <TextInput
              style={styles.input}
              placeholder="7"
              keyboardType="number-pad"
              maxLength={2}
              value={timelineDays}
              onChangeText={setTimelineDays}
              placeholderTextColor={Colors.dark.textMuted}
            />
            <Text style={styles.inputHint}>
              Buyer has this many days to inspect the item before auto-release.
            </Text>

            <TouchableOpacity
              style={[styles.createBtn, submitting && {opacity: 0.6}]}
              onPress={handleCreateEscrow}
              disabled={submitting}>
              {submitting ? (
                <ActivityIndicator color="#FFF" size="small" />
              ) : (
                <Text style={styles.createBtnText}>Create Escrow</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* Info Box */}
        <View style={styles.infoBox}>
          <Text style={styles.infoIcon}>🔒</Text>
          <Text style={styles.infoText}>
            PayGuard holds funds in escrow until both parties confirm satisfaction. A 1% platform fee is deducted from the seller's payout.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: '#30363d',
  },
  backButton: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500'},
  headerTitle: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.light.text},
  content: {padding: 16, paddingBottom: 40},
  pageDesc: {fontSize: 13, color: Colors.light.textSecondary, lineHeight: 18, marginBottom: 20},

  card: {
    backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg,
  },
  stepLabel: {
    fontSize: 10, fontWeight: '700', color: Colors.accent,
    textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4,
  },
  sectionTitle: {fontSize: 16, fontWeight: '700', color: Colors.light.text, marginBottom: 4},
  sectionDesc: {fontSize: 12, color: Colors.light.textSecondary, marginBottom: 14, lineHeight: 16},

  inputLabel: {fontSize: 12, fontWeight: '600', color: Colors.light.text, marginBottom: 6, marginTop: 12},
  input: {
    backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.lg, paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, color: '#e6edf3',
  },
  inputDone: {borderColor: '#D1FAE5', backgroundColor: '#0d1117'},
  inputHint: {fontSize: 11, color: Colors.light.textMuted, marginTop: 4},
  textArea: {minHeight: 80, textAlignVertical: 'top'},
  charCount: {fontSize: 10, color: Colors.light.textMuted, textAlign: 'right', marginTop: 4},

  amountRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  currencyBadge: {
    backgroundColor: Colors.accentLight, borderRadius: Radius.lg, paddingHorizontal: 14,
    paddingVertical: 12, borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)',
  },
  currencyText: {fontSize: 15, fontWeight: '700', color: Colors.accent},
  amountInput: {flex: 1, fontSize: 20, fontWeight: '700'},

  feePreview: {backgroundColor: '#0d1117', borderRadius: 10, padding: 12, marginTop: 8},
  feeRow: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4},
  feeLabel: {fontSize: 12, color: Colors.light.textSecondary},
  feeValue: {fontSize: 12, color: Colors.light.textSecondary},
  feeValueBold: {fontSize: 13, fontWeight: '700', color: Colors.light.text},

  resolveBtn: {
    backgroundColor: Colors.accent, borderRadius: Radius.lg, paddingVertical: 12,
    alignItems: 'center', marginTop: 12,
  },
  resolveBtnText: {color: '#000', fontSize: 14, fontWeight: '600'},

  sellerInfo: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#0d1117', borderRadius: 12, padding: 14, marginTop: 8,
    borderWidth: 1, borderColor: '#30363d',
  },
  sellerAvatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: Colors.accent, justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  sellerAvatarText: {color: '#000', fontSize: 16, fontWeight: '700'},
  sellerDetails: {flex: 1},
  sellerName: {fontSize: 15, fontWeight: '700', color: Colors.light.text},
  sellerTrustRow: {flexDirection: 'row', alignItems: 'center', marginTop: 4},
  trustDot: {width: 8, height: 8, borderRadius: 4, marginRight: 6},
  trustText: {fontSize: 12, fontWeight: '600'},
  changeBtn: {fontSize: 13, color: Colors.accent, fontWeight: '600'},

  createBtn: {
    backgroundColor: '#00C853', borderRadius: Radius.xl, paddingVertical: 16,
    alignItems: 'center', marginTop: 20,
  },
  createBtnText: {color: '#FFF', fontSize: 16, fontWeight: '700'},

  infoBox: {
    flexDirection: 'row', backgroundColor: Colors.accentLight, borderRadius: Radius.lg,
    padding: 14, alignItems: 'flex-start',
  },
  infoIcon: {fontSize: 16, marginRight: 10, marginTop: 1},
  infoText: {flex: 1, fontSize: 12, color: Colors.accent, lineHeight: 17},

  // KYC Block
  kycBlockBanner: {
    backgroundColor: '#0f1525', borderWidth: 1, borderColor: 'rgba(245,158,11,0.3)',
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg,
    alignItems: 'center',
  },
  kycBlockIcon: {marginBottom: Spacing.md},
  kycBlockContent: {alignItems: 'center', marginBottom: Spacing.lg},
  kycBlockTitle: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.warning, marginBottom: Spacing.sm, textAlign: 'center'},
  kycBlockText: {
    fontSize: FontSize.sm, color: Colors.light.textSecondary, textAlign: 'center',
    lineHeight: 20, paddingHorizontal: Spacing.md,
  },
  kycBlockBtn: {
    backgroundColor: Colors.warning, borderRadius: Radius.lg,
    paddingVertical: Spacing.md, paddingHorizontal: Spacing['3xl'],
  },
  kycBlockBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.md},
});
