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
import {Icons} from '../../icons';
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
  const {user, activeRole} = useAuth();
  // Verified when the profile says so OR the Escrow IDs are present (IDs are only
  // minted when BVN + bank account complete). The ID fallback prevents a verified
  // seller from being locked out of escrow creation while kycStatus is stale.
  const isKycVerified = user?.kycStatus === 'Verified' || !!user?.kycEscrowId || !!user?.buyerEscrowId;

  // Escrow creation is restricted to sellers only — buyers accept payment links instead.
  const isSeller = activeRole === 'Seller';

  const [sellerId, setSellerId] = useState('');
  const [seller, setSeller] = useState<ResolvedSeller | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolved, setResolved] = useState(false);

  const [amount, setAmount] = useState('');
  const [currency] = useState('NGN');
  const [description, setDescription] = useState('');
  const [timelineDays, setTimelineDays] = useState('7');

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
      case 'Excellent': return Colors.success;
      case 'Average': return Colors.warning;
      default: return Colors.danger;
    }
  };

  // ── Seller-only guard ────────────────────────────────────────────
  if (!isSeller) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}>
            <Icons.ArrowLeft size={20} color={Colors.accent} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>New Escrow</Text>
          <View style={{width: 36}} />
        </View>
        <View style={styles.restrictedWrap}>
          <Icons.Lock size={32} color={Colors.warning} />
          <Text style={styles.restrictedTitle}>Sellers Only</Text>
          <Text style={styles.restrictedText}>
            Creating an escrow is restricted to sellers. As a buyer, accept a seller's payment
            link to start a protected transaction.
          </Text>
          <TouchableOpacity
            style={styles.kycBlockBtn}
            onPress={() => navigation.navigate('More', {screen: 'PaymentLinks'})}>
            <Text style={styles.kycBlockBtnText}>Browse Payment Links</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}>
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>New Escrow</Text>
        <View style={{width: 36}} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <Text style={styles.pageDesc}>
          Create a secure escrow. Funds are held securely with our licensed banking partners and only released when both parties confirm.
        </Text>

        {!isKycVerified && (
          <View style={styles.kycBlockBanner}>
            <Icons.Lock size={24} color={Colors.warning} />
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

        <View style={styles.infoBox}>
          <Icons.Shield size={16} color={Colors.accent} />
          <Text style={styles.infoText}>
            Funds are held securely in escrow with our licensed banking partners until both parties confirm satisfaction. A 1% platform fee is deducted from the seller's payout.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: Colors.dark.bg},
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.dark.border,
  },
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.dark.surfaceHover,
    justifyContent: 'center', alignItems: 'center'},
  headerTitle: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.dark.text},
  content: {padding: 16, paddingBottom: 40},
  pageDesc: {fontSize: 13, color: Colors.dark.textSecondary, lineHeight: 18, marginBottom: 20},

  card: {
    backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg,
  },
  stepLabel: {
    fontSize: 10, fontWeight: '700', color: Colors.accent,
    textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4,
  },
  sectionTitle: {fontSize: 16, fontWeight: '700', color: Colors.dark.text, marginBottom: 4},
  sectionDesc: {fontSize: 12, color: Colors.dark.textSecondary, marginBottom: 14, lineHeight: 16},

  inputLabel: {fontSize: 12, fontWeight: '600', color: Colors.dark.text, marginBottom: 6, marginTop: 12},
  input: {
    backgroundColor: Colors.dark.bgSecondary, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.lg, paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, color: Colors.dark.text,
  },
  inputDone: {borderColor: Colors.success, backgroundColor: Colors.dark.bgSecondary},
  inputHint: {fontSize: 11, color: Colors.dark.textMuted, marginTop: 4},
  textArea: {minHeight: 80, textAlignVertical: 'top'},
  charCount: {fontSize: 10, color: Colors.dark.textMuted, textAlign: 'right', marginTop: 4},

  amountRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  currencyBadge: {
    backgroundColor: Colors.accentLight, borderRadius: Radius.lg, paddingHorizontal: 14,
    paddingVertical: 12, borderWidth: 1, borderColor: Colors.accent,
  },
  currencyText: {fontSize: 15, fontWeight: '700', color: Colors.accent},
  amountInput: {flex: 1, fontSize: 20, fontWeight: '700'},

  feePreview: {backgroundColor: Colors.dark.bgSecondary, borderRadius: 10, padding: 12, marginTop: 8},
  feeRow: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4},
  feeLabel: {fontSize: 12, color: Colors.dark.textSecondary},
  feeValue: {fontSize: 12, color: Colors.dark.textSecondary},
  feeValueBold: {fontSize: 13, fontWeight: '700', color: Colors.dark.text},

  resolveBtn: {
    backgroundColor: Colors.accent, borderRadius: Radius.lg, paddingVertical: 12,
    alignItems: 'center', marginTop: 12,
  
    justifyContent: 'center',},
  resolveBtnText: {color: '#000', fontSize: 14, fontWeight: '600',
    textAlign: 'center',},

  sellerInfo: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.dark.bgSecondary, borderRadius: 12, padding: 14, marginTop: 8,
    borderWidth: 1, borderColor: Colors.dark.border,
  },
  sellerAvatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: Colors.accent, justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  sellerAvatarText: {color: '#000', fontSize: 16, fontWeight: '700'},
  sellerDetails: {flex: 1},
  sellerName: {fontSize: 15, fontWeight: '700', color: Colors.dark.text},
  sellerTrustRow: {flexDirection: 'row', alignItems: 'center', marginTop: 4},
  trustDot: {width: 8, height: 8, borderRadius: 4, marginRight: 6},
  trustText: {fontSize: 12, fontWeight: '600'},
  changeBtn: {fontSize: 13, color: Colors.accent, fontWeight: '600'},

  createBtn: {
    backgroundColor: Colors.success, borderRadius: Radius.xl, paddingVertical: 16,
    alignItems: 'center', marginTop: 20,
  
    justifyContent: 'center',},
  createBtnText: {color: '#FFF', fontSize: 16, fontWeight: '700',
    textAlign: 'center',},

  infoBox: {
    flexDirection: 'row', backgroundColor: Colors.accentLight, borderRadius: Radius.lg,
    padding: 14, alignItems: 'flex-start',
  },
  infoText: {flex: 1, fontSize: 12, color: Colors.accent, lineHeight: 17},

  kycBlockBanner: {
    backgroundColor: Colors.dark.bgSecondary, borderWidth: 1, borderColor: Colors.warning,
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg,
    alignItems: 'center',
  },
  kycBlockContent: {alignItems: 'center', marginBottom: Spacing.lg, marginTop: Spacing.md},
  kycBlockTitle: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.warning, marginBottom: Spacing.sm, textAlign: 'center'},
  kycBlockText: {
    fontSize: FontSize.sm, color: Colors.dark.textSecondary, textAlign: 'center',
    lineHeight: 20, paddingHorizontal: Spacing.md,
  },
  kycBlockBtn: {
    backgroundColor: Colors.warning, borderRadius: Radius.lg,
    paddingVertical: Spacing.md, paddingHorizontal: Spacing['3xl'],
  
    justifyContent: 'center',
    alignItems: 'center',},
  kycBlockBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center',},

  // Seller-only restriction view
  restrictedWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing['3xl'],
    gap: Spacing.md,
  },
  restrictedTitle: {fontSize: FontSize['2xl'], fontWeight: '700', color: Colors.warning, textAlign: 'center'},
  restrictedText: {
    fontSize: FontSize.md,
    color: Colors.dark.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
});
