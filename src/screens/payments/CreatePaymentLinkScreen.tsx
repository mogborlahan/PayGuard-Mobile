import React, {useState, useEffect, useCallback} from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator,
} from 'react-native';
import {useAuth} from '../../context/AuthContext';
import {useToast} from '../../context/ToastContext';
import {useNotice} from '../../context/NoticeContext';
import {escrowApi} from '../../api/escrow';
import {paymentLinkApi} from '../../api/paymentLink';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius, TouchSlop} from '../../theme';
import {useTheme} from '../../context/ThemeContext';
import {useThemedStyles} from '../../theme/useThemedStyles';
import type {ThemeTokens} from '../../theme';
import {useSnapStrip} from '../../hooks/useSnapStrip';

const CATEGORIES = ['Electronics','Fashion','Services','Vehicles','RealEstate','Food','Other'];
const INSPECTION_OPTIONS = [
  {label: 'None', value: 0},
  {label: '24 hours', value: 24},
  {label: '48 hours', value: 48},
  {label: '72 hours', value: 72},
  {label: '7 days', value: 168},
];

type Step = 'verify-buyer' | 'create-link' | 'done';

export default function CreatePaymentLinkScreen({navigation}: any) {
  const {user, activeRole} = useAuth();
  const toast = useToast();
  const notice = useNotice();
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);

  // Step tracking
  const [step, setStep] = useState<Step>('verify-buyer');

  // Step 1: Verify buyer
  const [escrowIdInput, setEscrowIdInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifiedBuyer, setVerifiedBuyer] = useState<{
    id: string; firstName: string; lastName: string; trustBand: string; trustScore: number;
  } | null>(null);
  // The buyer's 9-character public Escrow ID (no hyphens). Kept separately from
  // verifiedBuyer.id — the resolve endpoint returns the buyer's internal GUID there,
  // but the create-link endpoint requires the public Escrow ID (backend validates
  // exactly 9 chars + checksum, which a GUID fails with 400).
  const [buyerPublicId, setBuyerPublicId] = useState('');

  // Explicit link classification (spec §5.3): Directed = locked to a specific
  // intended buyer; Open = any verified buyer may claim (first valid claim wins).
  const [linkType, setLinkType] = useState<'Directed' | 'Open'>('Directed');
  const selectLinkType = useCallback((t: 'Directed' | 'Open') => {
    setLinkType(t);
    if (t === 'Open') {
      setVerifiedBuyer(null);
      setBuyerPublicId('');
      setEscrowIdInput('');
    }
  }, []);

  // Step 2: Create link form
  const [title, setTitle] = useState('');
  const [detailedDesc, setDetailedDesc] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [unitPrice, setUnitPrice] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [deliveryFee, setDeliveryFee] = useState('0');
  const [inspection, setInspection] = useState(48);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [imageInput, setImageInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [showCopyModal, setShowCopyModal] = useState(false);

  // Scroll-snap for the category + inspection-option chip strips
  const categorySnap = useSnapStrip(0);
  const inspectionSnap = useSnapStrip(0);

  const isKycOk = !!user?.kycEscrowId;

  // Fee preview
  const priceNum = parseFloat(unitPrice) || 0;
  const qtyNum = parseInt(quantity, 10) || 1;
  const deliveryNum = parseFloat(deliveryFee) || 0;
  const itemTotal = priceNum * qtyNum;
  const sellerFee = itemTotal * 0.01;
  const payout = itemTotal - sellerFee + deliveryNum;

  // KYC guard
  useEffect(() => {
    if (!isKycOk) {
      notice.info(
        'KYC Required',
        'Your KYC status must be Verified to generate payment links. Complete KYC verification first.',
        'Go Back',
        () => navigation.goBack(),
      );
    }
  }, [isKycOk, navigation, notice]);

  // Step 1: Verify buyer
  const handleVerifyBuyer = useCallback(async () => {
    const id = escrowIdInput.trim().toUpperCase();
    if (!id) { toast.warning('Please enter the buyer EscrowID'); return; }
    setVerifying(true);
    try {
      const res = await escrowApi.resolveEscrowId(id);
      setVerifiedBuyer(res);
      // Strip hyphens — backend expects exactly 9 chars (no hyphens).
      setBuyerPublicId(id.replace(/-/g, '').trim().toUpperCase());
      toast.success('Buyer verified!');
    } catch {
      notice.error('Buyer not found', 'We couldn\u2019t find that EscrowID. Double-check it and try again.');
    } finally {
      setVerifying(false);
    }
  }, [escrowIdInput, toast, notice]);

  // Step 2: Create link
  const handleCreate = useCallback(async () => {
    const isOpen = linkType === 'Open';
    if (!isOpen && !verifiedBuyer) { toast.warning('Please verify the intended buyer first'); return; }
    if (!title.trim()) { toast.warning('Item title is required'); return; }
    if (priceNum <= 0) { toast.warning('Price must be positive'); return; }
    if (imageUrls.length === 0) { toast.warning('Please add at least 1 product image URL'); return; }

    const desc = title.trim();
    let detailDesc = detailedDesc.trim() || desc;
    if (detailDesc.length < 10) detailDesc = desc + ' - ' + (detailDesc || 'standard item');

    setSubmitting(true);
    try {
      const result = await paymentLinkApi.create({
        description: desc,
        detailedDescription: detailDesc,
        category,
        quantity: qtyNum,
        unitPrice: priceNum,
        currency: 'NGN',
        // OPEN links omit an expiry so the server applies the shorter OPEN default
        // (24h) and hard cap; DIRECTED links keep the 30-day client default.
        expiresAt: isOpen ? undefined : new Date(Date.now() + 30 * 86400000).toISOString(),
        inspectionWindowHours: inspection,
        deliveryFee: deliveryNum,
        imageUrls: imageUrls.filter(Boolean),
        linkType,
        buyerPublicId: isOpen ? undefined : buyerPublicId,
      } as any);
      setCreatedUrl(result.shareUrl);
      setShowCopyModal(true);
      toast.success('Payment link created!');
    } catch {
      notice.error();
    } finally {
      setSubmitting(false);
    }
  }, [verifiedBuyer, buyerPublicId, linkType, title, detailedDesc, category, priceNum, qtyNum, deliveryNum, inspection, imageUrls, toast, notice]);

  const addImageUrl = () => {
    const url = imageInput.trim();
    if (!url) return;
    if (imageUrls.length >= 5) { toast.warning('Max 5 images allowed'); return; }
    setImageUrls(prev => [...prev, url]);
    setImageInput('');
  };

  const removeImage = (index: number) => {
    setImageUrls(prev => prev.filter((_, i) => i !== index));
  };

  const trustBandColor = (band: string) => {
    if (band === 'Excellent') return Colors.success;
    if (band === 'Average') return Colors.warning;
    return Colors.danger;
  };

  // Done state
  if (showCopyModal && createdUrl) {
    return (
      <View style={styles.container}>
        <View style={styles.content}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
            accessibilityRole="button" accessibilityLabel="Go back">
            <Icons.ArrowLeft size={20} color={Colors.accent} />
          </TouchableOpacity>
          <View style={styles.successCard}>
            <View style={styles.successIcon}>
              <Icons.CheckCircle size={32} color={Colors.success} />
            </View>
            <Text style={styles.successTitle}>Payment Link Generated</Text>
            <Text style={styles.successDesc}>Share this link with buyers. They can view the item details and pay into escrow.</Text>
            {linkType === 'Directed' && (
              <View style={styles.antiPhishingBox}>
                <Text style={styles.antiPhishingText}>
                  ⚠ Directed link — send it ONLY to the intended buyer. If forwarded,
                  only the intended buyer can open or redeem it.
                </Text>
              </View>
            )}
            <View style={styles.urlBox}>
              <Text style={styles.urlText}>{createdUrl}</Text>
            </View>
            <View style={styles.successActions}>
              <TouchableOpacity style={styles.copyBtn} onPress={() => {
                notice.success('Copied', 'Link copied to clipboard');
              }} accessibilityRole="button" accessibilityLabel="Copy payment link">
                <Icons.Copy size={16} color={colors.onAccent} />
                <Text style={styles.copyBtnText}>Copy Link</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.doneBtn} onPress={() => navigation.navigate('PaymentLinks')}
                accessibilityRole="button" accessibilityLabel="View all links">
                <Text style={styles.doneBtnText}>View All Links</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    );
  }

  // Role guard
  if (activeRole !== 'Seller') {
    return (
      <View style={styles.container}>
        <View style={styles.content}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
            accessibilityRole="button" accessibilityLabel="Go back">
            <Icons.ArrowLeft size={20} color={Colors.accent} />
          </TouchableOpacity>
          <View style={styles.centerCard}>
            <Icons.Shield size={48} color={Colors.warning} />
            <Text style={styles.centerTitle}>Seller Role Required</Text>
            <Text style={styles.centerDesc}>Switch to Seller role to create payment links.</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.goBack()}
              accessibilityRole="button" accessibilityLabel="Go back">
              <Text style={styles.primaryBtnText}>Go Back</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
          accessibilityRole="button" accessibilityLabel="Go back">
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>
            {step === 'verify-buyer' ? 'Link Type & Buyer' : 'Generate Escrow Link'}
          </Text>
          <Text style={styles.subtitle}>
            {step === 'verify-buyer'
              ? 'Choose Directed (locked to a buyer) or Open (anyone can claim), then verify the buyer for Directed links'
              : 'Fill in the item details to create a payment link'}
          </Text>
        </View>
      </View>

      {/* Step indicator */}
      <View style={styles.stepsRow}>
        <View style={[styles.stepDot, step !== 'verify-buyer' && styles.stepDotDone]}>
          {step === 'verify-buyer' ? (
            <Text style={styles.stepDotText}>1</Text>
          ) : (
            <Icons.Check size={12} color={colors.onAccent} />
          )}
        </View>
        <View style={styles.stepLine} />
        <View style={[styles.stepDot, step === 'create-link' && styles.stepDotActive]}>
          <Text style={[styles.stepDotText, step === 'create-link' && styles.stepDotTextActive]}>2</Text>
        </View>
      </View>

      {/* ──────── STEP 1: Link Type & (Directed) Buyer ──────── */}
      {step === 'verify-buyer' && (
        <>
          <View style={styles.verifyCard}>
            <Icons.Users size={20} color={Colors.accent} />
            <Text style={styles.verifyCardTitle}>Link Type</Text>
            <Text style={styles.verifyCardDesc}>
              Directed links are locked to one intended buyer (recommended). Open links can be claimed by the first verified buyer who accepts them — they expire sooner (24h default) and redemption is rate-limited.
            </Text>

            <View style={styles.row}>
              <TouchableOpacity style={[styles.chip, styles.Flex6, linkType === 'Directed' && styles.chipActive]}
                onPress={() => selectLinkType('Directed')} hitSlop={TouchSlop.compact}
                accessibilityRole="button" accessibilityState={{selected: linkType === 'Directed'}}
                accessibilityLabel="Directed escrow link">
                <Text style={[styles.chipText, linkType === 'Directed' && styles.chipTextActive]}>Directed</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.chip, styles.Flex6, linkType === 'Open' && styles.chipActive]}
                onPress={() => selectLinkType('Open')} hitSlop={TouchSlop.compact}
                accessibilityRole="button" accessibilityState={{selected: linkType === 'Open'}}
                accessibilityLabel="Open escrow link">
                <Text style={[styles.chipText, linkType === 'Open' && styles.chipTextActive]}>Open</Text>
              </TouchableOpacity>
            </View>

            {linkType === 'Open' ? (
              <Text style={styles.verifyCardDesc}>
                No buyer is locked. Share the link anywhere — the first verified buyer who accepts it becomes the buyer.
              </Text>
            ) : (
              <>
                <Text style={styles.inputLabel}>Intended Buyer EscrowID *</Text>
                <TextInput style={[styles.input, styles.monoInput]}
                  placeholder="e.g. 7K4M-8QRT-C"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  value={escrowIdInput}
                  onChangeText={setEscrowIdInput}
                  onSubmitEditing={handleVerifyBuyer}
                  placeholderTextColor={colors.textMuted} />

                {verifiedBuyer && (
                  <View style={styles.verifiedBanner}>
                    <View style={styles.verifiedAvatar}>
                      <Text style={styles.verifiedAvatarText}>
                        {((verifiedBuyer.firstName?.[0] || 'B') + (verifiedBuyer.lastName?.[0] || '')).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.verifiedInfo}>
                      <Text style={styles.verifiedName}>
                        {verifiedBuyer.firstName} {verifiedBuyer.lastName}
                      </Text>
                      <View style={styles.verifiedTrustRow}>
                        <Text style={styles.verifiedTrustLabel}>Trust Score: </Text>
                        <Text style={[styles.verifiedTrustValue, {color: trustBandColor(verifiedBuyer.trustBand)}]}>
                          {Math.round(verifiedBuyer.trustScore)}
                        </Text>
                        <View style={[styles.trustBadge, {backgroundColor: trustBandColor(verifiedBuyer.trustBand) + '20', borderColor: trustBandColor(verifiedBuyer.trustBand)}]}>
                          <Text style={[styles.trustBadgeText, {color: trustBandColor(verifiedBuyer.trustBand)}]}>
                            {verifiedBuyer.trustBand}
                          </Text>
                        </View>
                      </View>
                    </View>
                    <View style={styles.verifiedCheck}>
                      <Icons.CheckCircle size={20} color={Colors.success} />
                    </View>
                  </View>
                )}
                <Text style={styles.errorText} id="verifyError" />
              </>
            )}
          </View>

          <View style={styles.actions}>
            {linkType === 'Open' ? (
              <TouchableOpacity style={styles.primaryBtn} onPress={() => setStep('create-link')}
                accessibilityRole="button" accessibilityLabel="Continue to create link">
                <Icons.ChevronRight size={16} color={colors.onAccent} />
                <Text style={styles.primaryBtnText}>Continue to Create Link</Text>
              </TouchableOpacity>
            ) : !verifiedBuyer ? (
              <TouchableOpacity style={[styles.primaryBtn, verifying && styles.Opacity]}
                onPress={handleVerifyBuyer} disabled={verifying}
                accessibilityRole="button" accessibilityLabel="Verify buyer by Escrow ID"
                accessibilityState={{disabled: verifying, busy: verifying}}>
                {verifying ? (
                  <ActivityIndicator color={colors.onAccent} size="small" />
                ) : (
                  <>
                    <Icons.CheckCircle size={16} color={colors.onAccent} />
                    <Text style={styles.primaryBtnText}>Verify Buyer</Text>
                  </>
                )}
              </TouchableOpacity>
            ) : (
              <>
                <TouchableOpacity style={styles.outlineBtn} onPress={() => {setVerifiedBuyer(null); setEscrowIdInput('');}}
                  accessibilityRole="button" accessibilityLabel="Change buyer">
                  <Icons.X size={16} color={colors.textMuted} />
                  <Text style={styles.outlineBtnText}>Change Buyer</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.primaryBtn} onPress={() => setStep('create-link')}
                  accessibilityRole="button" accessibilityLabel="Continue to create link">
                  <Icons.ChevronRight size={16} color={colors.onAccent} />
                  <Text style={styles.primaryBtnText}>Continue to Create Link</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </>
      )}

      {/* ──────── STEP 2: Create Link Form ──────── */}
      {step === 'create-link' && (linkType === 'Open' || verifiedBuyer) && (
        <>
          {/* Buyer info banner (Directed only — Open links have no intended buyer) */}
          {verifiedBuyer && (
          <View style={styles.buyerBanner}>
            <View style={styles.buyerBannerAvatar}>
              <Text style={styles.buyerBannerAvatarText}>
                {((verifiedBuyer.firstName?.[0] || 'B') + (verifiedBuyer.lastName?.[0] || '')).toUpperCase()}
              </Text>
            </View>
            <View style={styles.buyerBannerInfo}>
              <Text style={styles.buyerBannerName}>
                {verifiedBuyer.firstName} {verifiedBuyer.lastName}
              </Text>
              <Text style={styles.buyerBannerTrust}>
                Trust Score: <Text style={{color: trustBandColor(verifiedBuyer.trustBand)}}>{Math.round(verifiedBuyer.trustScore)}</Text>
                {' '}<Text style={[styles.buyerBannerBand, {color: trustBandColor(verifiedBuyer.trustBand)}]}>{verifiedBuyer.trustBand}</Text>
              </Text>
            </View>
            <View style={styles.buyerBannerTag}>
              <Text style={styles.buyerBannerTagText}>Locked To</Text>
            </View>
          </View>
          )}

          {/* Item Title */}
          <Text style={styles.inputLabel}>Item Title *</Text>
          <TextInput style={styles.input} placeholder="e.g. iPhone 14 Pro"
            value={title} onChangeText={setTitle} placeholderTextColor={colors.textMuted} />

          {/* Price + Quantity row */}
          <View style={styles.row}>
            <View style={styles.Flex}>
              <Text style={styles.inputLabel}>Unit Price (₦) *</Text>
              <TextInput style={styles.input} placeholder="e.g. 500000" keyboardType="decimal-pad"
                value={unitPrice} onChangeText={setUnitPrice} placeholderTextColor={colors.textMuted} />
            </View>
            <View style={styles.Flex2}>
              <Text style={styles.inputLabel}>Quantity</Text>
              <TextInput style={styles.input} placeholder="1" keyboardType="number-pad"
                value={quantity} onChangeText={v => setQuantity(v.replace(/[^0-9]/g, ''))} placeholderTextColor={colors.textMuted} />
            </View>
          </View>

          {/* Delivery Fee */}
          <Text style={styles.inputLabel}>Delivery Fee (₦) <Text style={styles.inputHintTag}>— no 1% fee on delivery</Text></Text>
          <TextInput style={styles.input} placeholder="0" keyboardType="decimal-pad"
            value={deliveryFee} onChangeText={setDeliveryFee} placeholderTextColor={colors.textMuted} />

          {/* Category + Inspection row */}
          <View style={styles.row}>
            <View style={styles.Flex3}>
              <Text style={styles.inputLabel}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}
                onLayout={e => categorySnap.setViewport(e.nativeEvent.layout.width)}
                {...categorySnap.snapProps}
                contentContainerStyle={{paddingRight: categorySnap.contentPad}}>
                {CATEGORIES.map(c => (
                  <TouchableOpacity key={c} style={[styles.chip, category === c && styles.chipActive]}
                    onPress={() => setCategory(c)} hitSlop={TouchSlop.compact}
                    onLayout={e => categorySnap.registerItem(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
                    accessibilityRole="button" accessibilityState={{selected: category === c}}
                    accessibilityLabel={`Category ${c}`}>
                    <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </View>

          {/* Currency + Inspection */}
          <View style={styles.row}>
            <View style={styles.Flex4}>
              <Text style={styles.inputLabel}>Currency</Text>
              <View style={styles.currencyBox}>
                <Icons.DollarSign size={14} color={Colors.accent} />
                <Text style={styles.currencyText}>NGN</Text>
              </View>
            </View>
            <View style={styles.Flex5}>
              <Text style={styles.inputLabel}>Inspection Window</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}
                onLayout={e => inspectionSnap.setViewport(e.nativeEvent.layout.width)}
                {...inspectionSnap.snapProps}
                contentContainerStyle={{paddingRight: inspectionSnap.contentPad}}>
                {INSPECTION_OPTIONS.map(opt => (
                  <TouchableOpacity key={opt.value}
                    style={[styles.chip, inspection === opt.value && styles.chipActive]}
                    onPress={() => setInspection(opt.value)} hitSlop={TouchSlop.compact}
                    onLayout={e => inspectionSnap.registerItem(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
                    accessibilityRole="button" accessibilityState={{selected: inspection === opt.value}}
                    accessibilityLabel={`Inspection window ${opt.label}`}>
                    <Text style={[styles.chipText, inspection === opt.value && styles.chipTextActive]}>{opt.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </View>

          {/* Detailed Description */}
          <Text style={styles.inputLabel}>Detailed Description</Text>
          <TextInput style={[styles.input, styles.textarea]} placeholder="Describe the item in detail..."
            value={detailedDesc} onChangeText={setDetailedDesc} multiline
            placeholderTextColor={colors.textMuted} />
          <Text style={styles.inputHint}>{detailedDesc.length}/10 min chars</Text>

          {/* Product Images */}
          <Text style={styles.inputLabel}>Product Image URLs * <Text style={styles.inputHintTag}>(at least 1 required)</Text></Text>
          <View style={styles.imageInputRow}>
            <TextInput style={[styles.input, styles.Flex6]} placeholder="https://example.com/product.jpg"
              value={imageInput} onChangeText={setImageInput} autoCapitalize="none" autoCorrect={false}
              placeholderTextColor={colors.textMuted} />
            <TouchableOpacity style={styles.addImageBtn} onPress={addImageUrl}
              accessibilityRole="button" accessibilityLabel="Add product image URL">
              <Icons.PlusCircle size={20} color={Colors.accent} />
            </TouchableOpacity>
          </View>
          {imageUrls.length > 0 && (
            <View style={styles.imageList}>
              {imageUrls.map((url, i) => (
                <View key={i} style={styles.imageItem}>
                  <Text style={styles.imageItemUrl} numberOfLines={1}>{url}</Text>
                  <TouchableOpacity onPress={() => removeImage(i)}
                    accessibilityRole="button" accessibilityLabel={`Remove image ${i + 1}`}>
                    <Icons.X size={14} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
          <Text style={styles.inputHint}>{imageUrls.length}/5 images added</Text>

          {/* Fee Preview */}
          <View style={styles.feeCard}>
            <View style={styles.feeHeader}>
              <Icons.Info size={14} color={colors.textMuted} />
              <Text style={styles.feeTitle}>Fee Preview</Text>
            </View>
            <View style={styles.feeRow}>
              <Text style={styles.feeLabel}>Item Price ({qtyNum} x {priceNum.toFixed(2)})</Text>
              <Text style={styles.feeValue}>₦{itemTotal.toLocaleString()}</Text>
            </View>
            {deliveryNum > 0 && (
              <View style={styles.feeRow}>
                <Text style={styles.feeLabel}>Delivery Fee <Text style={styles.feeHint}>(no 1% fee)</Text></Text>
                <Text style={styles.feeValue}>₦{deliveryNum.toLocaleString()}</Text>
              </View>
            )}
            <View style={styles.feeRow}>
              <Text style={styles.feeLabel}>Platform Fee (1%)</Text>
              <Text style={[styles.feeValue, {color: Colors.warning}]}>-₦{sellerFee.toLocaleString()}</Text>
            </View>
            <View style={styles.feeDivider} />
            <View style={styles.feeRow}>
              <Text style={styles.feeTotalLabel}>Your Payout</Text>
              <Text style={styles.feeTotalValue}>₦{payout.toLocaleString()}</Text>
            </View>
          </View>

          {/* Submit */}
          <TouchableOpacity style={[styles.primaryBtn, styles.submitBtn, submitting && styles.Opacity]}
            onPress={handleCreate} disabled={submitting}
            accessibilityRole="button" accessibilityLabel="Generate payment link"
            accessibilityState={{disabled: submitting, busy: submitting}}>
            {submitting ? (
              <ActivityIndicator color={colors.onAccent} size="small" />
            ) : (
              <>
                <Icons.PlusCircle size={18} color={colors.onAccent} />
                <Text style={styles.primaryBtnText}>Generate Link</Text>
              </>
            )}
          </TouchableOpacity>
        </>
      )}
    </ScrollView>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  Flex6: { flex: 1 },
  Opacity: { opacity: 0.6 },
  Flex: { flex: 2 },
  Flex2: { flex: 1 },
  Flex3: { flex: 1 },
  Flex4: { flex: 1 },
  Flex5: { flex: 2 },
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: 100},

  // Header
  headerRow: {flexDirection: 'row', alignItems: 'flex-start', marginBottom: Spacing.xl, gap: Spacing.md},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginTop: 2},
  headerTextWrap: {flex: 1},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: colors.text},
  subtitle: {fontSize: FontSize.sm, color: colors.textMuted, marginTop: 2, lineHeight: 18},

  // Steps
  stepsRow: {flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.xl, gap: Spacing.sm},
  stepDot: {width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center', borderWidth: 1.5, borderColor: colors.border},
  stepDotDone: {backgroundColor: Colors.success, borderColor: Colors.success},
  stepDotActive: {borderColor: Colors.accent},
  stepDotText: {fontSize: FontSize.sm, fontWeight: '700', color: colors.textMuted},
  stepDotTextActive: {color: Colors.accent},
  stepLine: {flex: 1, height: 1.5, backgroundColor: colors.border},

  // Step 1: Verify buyer
  verifyCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.xl, gap: Spacing.md},
  verifyCardTitle: {fontSize: FontSize.xl, fontWeight: '700', color: colors.text},
  verifyCardDesc: {fontSize: FontSize.sm, color: colors.textSecondary, lineHeight: 20},
  inputLabel: {fontSize: FontSize.sm, fontWeight: '600', color: colors.text, marginBottom: 6, marginTop: Spacing.md},
  input: {backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: colors.text, fontSize: FontSize.md, marginBottom: Spacing.sm},
  monoInput: {fontFamily: 'monospace', letterSpacing: 1},
  errorText: {fontSize: FontSize.sm, color: Colors.danger},

  verifiedBanner: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    backgroundColor: Colors.successLight, borderWidth: 1, borderColor: Colors.successLight,
    borderRadius: Radius.lg, padding: Spacing.lg, marginTop: Spacing.md},
  verifiedAvatar: {width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.successLight,
    justifyContent: 'center', alignItems: 'center'},
  verifiedAvatarText: {fontSize: FontSize.lg, fontWeight: '700', color: Colors.success},
  verifiedInfo: {flex: 1},
  verifiedName: {fontSize: FontSize.md, fontWeight: '600', color: colors.text},
  verifiedTrustRow: {flexDirection: 'row', alignItems: 'center', marginTop: 2, flexWrap: 'wrap'},
  verifiedTrustLabel: {fontSize: FontSize.xs, color: colors.textMuted},
  verifiedTrustValue: {fontSize: FontSize.sm, fontWeight: '700'},
  trustBadge: {borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 2, marginLeft: 6, borderWidth: 1},
  trustBadgeText: {fontSize: FontSize.xs2, fontWeight: '700'},
  verifiedCheck: {},

  // Step 2: Buyer banner
  buyerBanner: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: Colors.successLight,
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.xl},
  buyerBannerAvatar: {width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.successLight,
    justifyContent: 'center', alignItems: 'center'},
  buyerBannerAvatarText: {fontSize: FontSize.md, fontWeight: '700', color: Colors.success},
  buyerBannerInfo: {flex: 1},
  buyerBannerName: {fontSize: FontSize.md, fontWeight: '600', color: colors.text},
  buyerBannerTrust: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: 1},
  buyerBannerBand: {fontWeight: '700'},
  buyerBannerTag: {backgroundColor: Colors.successLight, borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 3},
  buyerBannerTagText: {fontSize: FontSize.xs2, fontWeight: '700', color: Colors.success},

  // Form
  row: {flexDirection: 'row', gap: Spacing.md},
  inputHintTag: {fontWeight: '400', fontSize: FontSize.xs2, color: colors.textMuted},
  chip: {paddingHorizontal: Spacing.lg, paddingVertical: Spacing.xs, minHeight: 32, borderRadius: Radius.pill,
    borderWidth: 1.5, borderColor: colors.border, marginRight: Spacing.sm, marginTop: 4,
    justifyContent: 'center',
    alignItems: 'center',},
  chipActive: {backgroundColor: Colors.accentLight, borderColor: Colors.accent},
  chipText: {fontSize: FontSize.sm, color: colors.textSecondary,
    textAlign: 'center',},
  chipTextActive: {color: Colors.accent, fontWeight: '600'},
  textarea: {minHeight: 80, textAlignVertical: 'top'},
  inputHint: {fontSize: FontSize.xs, color: colors.textMuted, marginTop: -4, marginBottom: Spacing.sm},

  // Currency
  currencyBox: {flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.border,
    borderRadius: Radius.lg, padding: Spacing.md, marginTop: 4},
  currencyText: {fontSize: FontSize.md, fontWeight: '700', color: colors.text},

  // Images
  imageInputRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  addImageBtn: {width: 44, height: 44, borderRadius: Radius.lg, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center', borderWidth: 1.5, borderColor: colors.border},
  imageList: {gap: Spacing.xs, marginBottom: Spacing.sm},
  imageItem: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    backgroundColor: colors.surfaceHover, borderRadius: Radius.md, padding: Spacing.sm},
  imageItemUrl: {flex: 1, fontSize: FontSize.xs, color: Colors.accent},

  // Fee preview
  feeCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.xl, marginVertical: Spacing.xl},
  feeHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.md},
  feeTitle: {fontSize: FontSize.md, fontWeight: '600', color: colors.text},
  feeRow: {flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4},
  feeLabel: {fontSize: FontSize.sm, color: colors.textSecondary},
  feeValue: {fontSize: FontSize.sm, fontWeight: '600', color: colors.text},
  feeHint: {fontSize: FontSize.xs2, color: colors.textMuted, fontWeight: '400'},
  feeDivider: {height: 1, backgroundColor: colors.border, marginVertical: Spacing.sm},
  feeTotalLabel: {fontSize: FontSize.md, fontWeight: '700', color: colors.text},
  feeTotalValue: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.success},

  // Actions
  actions: {flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.lg},
  primaryBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg, paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    justifyContent: 'center',
    boxShadow: `inset 0 1px 0 ${Colors.accent}, inset 0 -2px 0 rgba(0,0,0,0.03), 0 1px 2px rgba(0,0,0,0.06), 0 8px 24px -6px ${Colors.accent}`,},
  primaryBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center',},
  outlineBtn: {borderRadius: Radius.lg, paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl,
    flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.border,
    justifyContent: 'center',},
  outlineBtnText: {color: colors.textMuted, fontWeight: '600', fontSize: FontSize.md,
    textAlign: 'center',},
  submitBtn: {alignSelf: 'stretch', justifyContent: 'center', marginTop: Spacing.md},

  // Success/Done
  successCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: Colors.successLight,
    borderRadius: Radius.xl, padding: Spacing['2xl'], alignItems: 'center', marginTop: Spacing.xl},
  successIcon: {width: 64, height: 64, borderRadius: 32, backgroundColor: Colors.successLight,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.lg},
  successTitle: {fontSize: FontSize['2xl'], fontWeight: '700', color: colors.text, marginBottom: Spacing.sm, textAlign: 'center'},
  successDesc: {fontSize: FontSize.sm, color: colors.textSecondary, textAlign: 'center', marginBottom: Spacing.xl, lineHeight: 20},
  // §27.11/T-1: anti-phishing guidance on directed-link creation
  antiPhishingBox: {backgroundColor: 'rgba(248,113,113,0.10)', borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.30)', borderRadius: Radius.md,
    padding: Spacing.md, width: '100%', marginBottom: Spacing.md},
  antiPhishingText: {color: Colors.danger, fontSize: FontSize.xs, lineHeight: 17, fontWeight: '600'},
  urlBox: {backgroundColor: colors.bg, borderWidth: 1, borderColor: Colors.accent,
    borderRadius: Radius.md, padding: Spacing.md, width: '100%', marginBottom: Spacing.xl},
  urlText: {fontSize: FontSize.xs, color: Colors.accent, fontFamily: 'monospace'},
  successActions: {flexDirection: 'row', gap: Spacing.md, flexWrap: 'wrap', justifyContent: 'center'},
  copyBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg, paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl, flexDirection: 'row', alignItems: 'center', gap: 6,
    justifyContent: 'center',},
  copyBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center',},
  doneBtn: {borderRadius: Radius.lg, paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl,
    borderWidth: 1, borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',},
  doneBtnText: {color: colors.textMuted, fontWeight: '600', fontSize: FontSize.md,
    textAlign: 'center',},

  // KYC / Role guard
  centerCard: {alignItems: 'center', gap: Spacing.md, padding: Spacing['2xl'], marginTop: '30%'},
  centerTitle: {fontSize: FontSize['2xl'], fontWeight: '700', color: colors.text, textAlign: 'center'},
  centerDesc: {fontSize: FontSize.md, color: colors.textSecondary, textAlign: 'center', marginBottom: Spacing.lg},
});
