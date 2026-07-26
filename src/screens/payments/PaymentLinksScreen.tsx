import React, {useState, useEffect, useCallback, useRef} from 'react';
import {View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, RefreshControl} from 'react-native';
import {paymentLinkApi} from '../../api/paymentLink';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import EmptyState from '../../components/EmptyState';

export default function PaymentLinksScreen({navigation}: any) {
  const [links, setLinks] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const mountedRef = useRef(true);

  const load = useCallback(async () => {
    try {
      const [l, a] = await Promise.all([
        paymentLinkApi.list(), paymentLinkApi.getAnalytics(),
      ]);
      if (mountedRef.current) {
        setLinks(l);
        setAnalytics(a);
      }
    } catch {}
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        await load();
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    })();
    return () => { mountedRef.current = false; };
  }, [load]);

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const handleDelete = (id: string, desc: string) => {
    Alert.alert('Delete', `Delete "${desc}"?`, [
      {text: 'Cancel', style: 'cancel'},
      {text: 'Delete', style: 'destructive', onPress: async () => {
        try { await paymentLinkApi.delete(id); setLinks(prev => prev.filter(l => l.id !== id)); }
        catch {}
      }},
    ]);
  };

  if (loading) return <LoadingSpinner />;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>
      <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}> Back</Text></TouchableOpacity>
      <View style={styles.header}>
        <Text style={styles.title}>Escrow Links</Text>
        <TouchableOpacity style={styles.newBtn} onPress={() => navigation.navigate('CreatePaymentLink')}>
          <Text style={styles.newBtnText}>+ Create</Text>
        </TouchableOpacity>
      </View>

      {analytics && (
        <View style={styles.analytics}>
          {[{l: 'Total', v: analytics.totalLinks}, {l: 'Active', v: analytics.activeLinks},
            {l: 'Views', v: analytics.totalViews}, {l: 'Conversion', v: analytics.conversionRate?.toFixed(1) + '%'},
          ].map((item, i) => (
            <View key={i} style={styles.statCard}>
              <Text style={styles.statLabel}>{item.l}</Text>
              <Text style={styles.statValue}>{item.v}</Text>
            </View>
          ))}
        </View>
      )}

      {links.length === 0 ? (
        <EmptyState icon="" title="No escrow links yet"
          message="Create an escrow link to receive payments from buyers."
          actionLabel="Create Link" onAction={() => navigation.navigate('CreatePaymentLink')} />
      ) : (
        links.map(link => (
          <View key={link.id} style={styles.linkCard}>
            <View style={styles.linkHeader}>
              <View style={{flex: 1}}>
                {link.category && <Text style={styles.category}>{link.category}</Text>}
                <Text style={styles.linkDesc}>{link.description}</Text>
                <Text style={styles.linkPrice}>{link.totalPrice?.toFixed(2)} <Text style={styles.linkCurrency}>{link.currency}</Text></Text>
              </View>
              <StatusBadge status={link.status} size="sm" />
            </View>
            <View style={styles.linkMeta}>
              <Text> {link.viewCount} views</Text>
              <Text> {new Date(link.createdAt).toLocaleDateString()}</Text>
              <Text> {new Date(link.expiresAt).toLocaleDateString()}</Text>
            </View>
            <Text style={styles.url}>{link.shareUrl}</Text>
            <View style={styles.linkActions}>
              <TouchableOpacity style={styles.copyBtn} onPress={() => Alert.alert('Copied', link.shareUrl)}>
                <Text style={styles.copyBtnText}>Copy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(link.id, link.description)}>
                <Text style={styles.deleteBtnText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'}, content: {padding: Spacing.lg, paddingBottom: 100},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  header: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xl},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.light.text},
  newBtn: {backgroundColor: Colors.accent, borderRadius: Radius.sm, paddingVertical: 6, paddingHorizontal: Spacing.md},
  newBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.sm},
  analytics: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg},
  statCard: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.md, width: '48%'},
  statLabel: {fontSize: 11, fontWeight: '500', color: Colors.light.textMuted, textTransform: 'uppercase'},
  statValue: {fontSize: FontSize['3xl'], fontWeight: '700', color: Colors.light.text, marginTop: 4},
  linkCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.lg, marginBottom: Spacing.md},
  linkHeader: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.sm},
  category: {fontSize: 11, color: Colors.accent, fontWeight: '600'},
  linkDesc: {fontSize: FontSize.md, fontWeight: '600', color: Colors.light.text, marginTop: 4},
  linkPrice: {fontSize: FontSize.xl, fontWeight: '700', color: Colors.light.text, marginTop: 4},
  linkCurrency: {fontSize: FontSize.sm, fontWeight: '500', color: Colors.light.textSecondary},
  linkMeta: {flexDirection: 'row', justifyContent: 'space-between', fontSize: FontSize.xs, color: Colors.light.textMuted, marginBottom: Spacing.sm},
  url: {fontSize: FontSize.xs, color: Colors.accent, marginBottom: Spacing.md},
  linkActions: {flexDirection: 'row', gap: Spacing.sm},
  copyBtn: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.sm, paddingVertical: 8, paddingHorizontal: Spacing.lg},
  copyBtnText: {color: Colors.accent, fontWeight: '600', fontSize: FontSize.sm},
  deleteBtn: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.sm, paddingVertical: 8, paddingHorizontal: Spacing.lg},
  deleteBtnText: {color: Colors.danger, fontWeight: '600', fontSize: FontSize.sm},
});
