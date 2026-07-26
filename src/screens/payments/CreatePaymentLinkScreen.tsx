import React, {useState} from 'react';
import {View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator, Alert} from 'react-native';
import {paymentLinkApi} from '../../api/paymentLink';
import {Colors, Spacing, FontSize, Radius} from '../../theme';

const CATEGORIES = ['Electronics','Fashion','Services','Vehicles','RealEstate','Collectibles','Art','Food','Health','Sports','Books','Music','Toys','Home','Office','Other'];

export default function CreatePaymentLinkScreen({navigation}: any) {
  const [cat, setCat] = useState(''); const [desc, setDesc] = useState(''); const [detailed, setDetailed] = useState('');
  const [inspection, setInspection] = useState(48); const [qty, setQty] = useState(1); const [price, setPrice] = useState(0);
  const [currency, setCurrency] = useState('NGN'); const [expiry, setExpiry] = useState(7);
  const [submitting, setSubmitting] = useState(false); const [createdUrl, setCreatedUrl] = useState<string|null>(null);

  const subtotal = qty * price;
  const buyerFee = subtotal * 0.01;
  const sellerFee = subtotal * 0.01;
  const sellerPayout = subtotal - sellerFee;
  const totalPrice = subtotal + buyerFee;

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const result = await paymentLinkApi.create({
        description: desc, detailedDescription: detailed, category: cat,
        quantity: qty, unitPrice: price, currency,
        expiresAt: new Date(Date.now() + expiry * 86400000).toISOString(),
        inspectionWindowHours: inspection,
      });
      setCreatedUrl(result.shareUrl);
    } catch (e: any) { Alert.alert('Error', e?.response?.data?.error || e.message); }
    setSubmitting(false);
  };

  if (createdUrl) return (
    <View style={styles.container}><View style={styles.content}>
      <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}> Back</Text></TouchableOpacity>
      <View style={styles.successCard}>
        <Text style={styles.successTitle}>Escrow Contract Created!</Text>
        <Text style={styles.code}>{createdUrl}</Text>
        <TouchableOpacity style={styles.btnPrimary} onPress={() => navigation.navigate('PaymentLinks')}>
          <Text style={styles.btnPrimaryText}>View All Contracts</Text>
        </TouchableOpacity>
      </View>
    </View></View>
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}> Back</Text></TouchableOpacity>
      <Text style={styles.title}>Create Escrow Contract</Text>

      <Text style={styles.label}>Category</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom: Spacing.md}}>
        {CATEGORIES.map(c => (
          <TouchableOpacity key={c} style={[styles.chip, cat === c && styles.chipActive]} onPress={() => setCat(c)}>
            <Text style={[styles.chipText, cat === c && styles.chipTextActive]}>{c}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View><Text style={styles.label}>Short Description</Text><TextInput style={styles.input} value={desc} onChangeText={setDesc} placeholder="e.g., Used iPhone 14" placeholderTextColor={Colors.dark.textMuted} /></View>
      <View><Text style={styles.label}>Detailed Description</Text><TextInput style={[styles.input, {minHeight: 80}]} value={detailed} onChangeText={setDetailed} placeholder="Describe the item in detail..." placeholderTextColor={Colors.dark.textMuted} multiline /><Text style={styles.hint}>{detailed.length}/10 min</Text></View>
      <View style={styles.row}><View style={{flex:1}}><Text style={styles.label}>Inspection (hours)</Text><TextInput style={styles.input} value={String(inspection)} onChangeText={v => setInspection(Number(v) || 0)} keyboardType="numeric" /></View>
        <View style={{flex:2}}><Text style={styles.label}>Quantity</Text><TextInput style={styles.input} value={String(qty)} onChangeText={v => setQty(Number(v) || 0)} keyboardType="numeric" /></View></View>
      <View style={styles.row}><View style={{flex:2}}><Text style={styles.label}>Unit Price</Text><TextInput style={styles.input} value={String(price)} onChangeText={v => setPrice(Number(v) || 0)} keyboardType="decimal-pad" /></View>
        <View style={{flex:1}}><Text style={styles.label}>Currency</Text>
          <View style={styles.currencyRow}>
            <TouchableOpacity style={[styles.currencyBtn, currency === 'NGN' && styles.currencyActive]} onPress={() => setCurrency('NGN')}>
              <Text style={[styles.currencyText, currency === 'NGN' && styles.currencyTextActive]}>NGN</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.currencyBtn, currency === 'USD' && styles.currencyActive]} onPress={() => setCurrency('USD')}>
              <Text style={[styles.currencyText, currency === 'USD' && styles.currencyTextActive]}>USD</Text>
            </TouchableOpacity>
          </View></View></View>
      <View><Text style={styles.label}>Expiry (days)</Text><TextInput style={styles.input} value={String(expiry)} onChangeText={v => setExpiry(Number(v) || 0)} keyboardType="numeric" /></View>

      <View style={styles.feeCard}>
        <Text style={styles.feeTitle}>Your Payout Preview</Text>
        <View style={styles.feeRow}><Text>Item Price ({qty} x {price.toFixed(2)})</Text><Text style={styles.feeAmt}>{currency} {subtotal.toFixed(2)}</Text></View>
        <View style={styles.feeRow}><Text style={{color: Colors.light.textMuted}}>Platform Fee (1%)</Text><Text style={[styles.feeAmt, {color: Colors.light.textMuted}]}>-{currency} {sellerFee.toFixed(2)}</Text></View>
        <View style={styles.divider} />
        <View style={styles.feeRow}><Text style={{fontWeight:'700'}}>Your Payout</Text><Text style={[styles.feeAmt, {color: Colors.success, fontSize: 16}]}>{currency} {sellerPayout.toFixed(2)}</Text></View>
        <Text style={styles.feeNote}>Buyer pays: {currency} {totalPrice.toFixed(2)} (incl. 1% buyer fee of {currency} {buyerFee.toFixed(2)})</Text>
      </View>

      <TouchableOpacity style={[styles.btnPrimary, submitting && {opacity: 0.5}]} onPress={handleSubmit} disabled={submitting}>
        {submitting ? <ActivityIndicator color="#000" /> : <Text style={styles.btnPrimaryText}>Create Escrow Contract</Text>}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'}, content: {padding: Spacing.lg, paddingBottom: 100},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.light.text, marginBottom: Spacing.xl},
  label: {fontSize: FontSize.md, fontWeight: '500', color: Colors.light.text, marginBottom: 4, marginTop: Spacing.md},
  input: {backgroundColor: '#0d1117', borderWidth: 1.5, borderColor: '#30363d', borderRadius: Radius.lg, padding: Spacing.md, color: '#e6edf3', fontSize: FontSize.md},
  hint: {fontSize: FontSize.xs, color: Colors.light.textMuted, marginTop: 4},
  row: {flexDirection: 'row', gap: Spacing.md},
  chip: {paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.pill, borderWidth: 1, borderColor: '#30363d', marginRight: Spacing.sm},
  chipActive: {backgroundColor: Colors.accent, borderColor: Colors.accent},
  chipText: {fontSize: FontSize.sm, color: Colors.light.textSecondary},
  chipTextActive: {color: '#000', fontWeight: '600'},
  feeCard: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d', borderRadius: Radius.md, padding: Spacing.lg, marginVertical: Spacing.xl},
  feeTitle: {fontSize: FontSize.xl, fontWeight: '600', color: Colors.light.text, marginBottom: Spacing.md},
  feeRow: {flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4},
  feeAmt: {fontWeight: '600'},
  divider: {height: 1, backgroundColor: '#30363d', marginVertical: Spacing.sm},
  feeNote: {fontSize: FontSize.xs, color: Colors.light.textMuted, marginTop: Spacing.md},
  btnPrimary: {backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.lg, alignItems: 'center', minHeight: 48, justifyContent: 'center', marginTop: Spacing.md},
  btnPrimaryText: {color: '#000', fontWeight: '700', fontSize: FontSize.xl},
  successCard: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: Colors.success, borderRadius: Radius.xl, padding: Spacing.xl, alignItems: 'center'},
  successTitle: {fontSize: FontSize.xl, fontWeight: '600', color: Colors.success, marginBottom: Spacing.lg},
  code: {fontSize: FontSize.sm, color: Colors.accent, marginBottom: Spacing.lg},
  // Currency picker
  currencyRow: {flexDirection: 'row', gap: Spacing.sm, marginTop: 4},
  currencyBtn: {flex: 1, paddingVertical: Spacing.md, borderRadius: Radius.md, borderWidth: 1.5, borderColor: '#30363d', alignItems: 'center', backgroundColor: '#0d1117'},
  currencyActive: {borderColor: Colors.accent, backgroundColor: Colors.accentLight},
  currencyText: {color: Colors.light.textSecondary, fontWeight: '600', fontSize: FontSize.md},
  currencyTextActive: {color: Colors.accent, fontWeight: '700'},
});
