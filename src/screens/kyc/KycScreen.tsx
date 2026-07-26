import React, {useState, useEffect, useCallback, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, Alert, ActivityIndicator,
} from 'react-native';
import {kycApi} from '../../api/kyc';
import {KycDocument, KycStatus} from '../../types';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import LoadingSpinner from '../../components/LoadingSpinner';
import EmptyState from '../../components/EmptyState';

const DOC_TYPES = [
  {id: 'NationalId', label: 'National ID', icon: null},
  {id: 'Passport', label: 'International Passport', icon: null},
  {id: 'DriversLicense', label: "Driver's License", icon: null},
  {id: 'UtilityBill', label: 'Utility Bill', icon: null},
  {id: 'Selfie', label: 'Selfie', icon: null},
  {id: 'BusinessRegistration', label: 'Business Registration', icon: null},
];

export default function KycScreen({navigation}: any) {
  const [status, setStatus] = useState<KycStatus | null>(null);
  const [docs, setDocs] = useState<KycDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedType, setSelectedType] = useState('');
  const [uploading, setUploading] = useState(false);
  const mountedRef = useRef(true);
  const loadedRef = useRef(false);

  const loadData = useCallback(async () => {
    try {
      const [s, d] = await Promise.all([
        kycApi.getStatus(),
        kycApi.getDocuments(),
      ]);
      if (mountedRef.current) {
        setStatus(s);
        setDocs(d);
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
      try {
        await loadData();
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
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
      // In a real app, we'd use react-native-image-picker or document-picker
      // For now, simulate with a placeholder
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

  const statusColors: Record<string, string> = {
    NotSubmitted: Colors.light.textMuted,
    Pending: Colors.warning,
    Verified: Colors.success,
    Rejected: Colors.danger,
  };

  if (loading) return <LoadingSpinner message="Loading KYC data..." />;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}>
      <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}> Back</Text></TouchableOpacity>

      <Text style={styles.title}>Identity Verification</Text>

      {/* Error Banner */}
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {/* Status Card */}
      <View style={styles.statusCard}>
        <Text style={styles.statusLabel}>Verification Status</Text>
        <Text style={[styles.statusValue, {color: statusColors[status?.status || 'NotSubmitted'] || Colors.light.textMuted}]}>
          {status?.status === 'Verified' ? 'Completed' : (status?.status || 'Not Submitted')}
        </Text>
        {status?.status === 'Verified' && (
          <View style={styles.verifiedCard}>
            <Text style={styles.verifiedIcon}></Text>
            <Text style={styles.verifiedText}>Your identity has been verified. You can now create escrow transactions and receive payments.</Text>
          </View>
        )}
        {status?.status === 'Rejected' && (
          <View style={styles.rejectedCard}>
            <Text style={styles.rejectedIcon}></Text>
            <Text style={styles.rejectedText}>Your verification was rejected. Please upload correct documents.</Text>
          </View>
        )}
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
                  color: doc.status === 'Approved' ? Colors.success :
                    doc.status === 'Rejected' ? Colors.danger : Colors.warning}]}>
                  {doc.status}
                </Text>
              </View>
              <Text style={styles.docDate}>Submitted {new Date(doc.uploadedAt).toLocaleDateString()}</Text>
              {doc.rejectionReason && (
                <Text style={styles.docRejection}>Reason: {doc.rejectionReason}</Text>
              )}
            </View>
          ))}
        </View>
      )}

      {/* Upload New Document */}
      {status?.status !== 'Verified' && (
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
                <Text style={styles.docOptionIcon}>{dt.icon}</Text>
                <Text style={[styles.docOptionLabel, selectedType === dt.id && styles.docOptionLabelActive]}>
                  {dt.label}</Text>
                {docs.find(d => d.documentType === dt.id) && <Text style={styles.docUsedBadge}></Text>}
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

      <View style={styles.infoCard}>
        <Text style={styles.infoTitle}>Why verify?</Text>
        <Text style={styles.infoText}> Unlock higher transaction limits</Text>
        <Text style={styles.infoText}> Build trust with buyers and sellers</Text>
        <Text style={styles.infoText}> Withdraw funds to your bank account</Text>
        <Text style={styles.infoText}> Get seller protection benefits</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 100},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  title: {fontSize: FontSize['4xl'], fontWeight: '700', color: Colors.light.text, marginBottom: Spacing.xl},
  // Status
  statusCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  statusLabel: {fontSize: FontSize.sm, color: Colors.light.textMuted, marginBottom: 4},
  statusValue: {fontSize: FontSize['3xl'], fontWeight: '700'},
  verifiedCard: {backgroundColor: Colors.successLight, borderRadius: Radius.md,
    padding: Spacing.lg, marginTop: Spacing.md, flexDirection: 'row', gap: Spacing.md},
  verifiedIcon: {fontSize: 20},
  verifiedText: {color: Colors.success, flex: 1, fontSize: FontSize.sm, lineHeight: 20},
  rejectedCard: {backgroundColor: Colors.dangerLight, borderRadius: Radius.md,
    padding: Spacing.lg, marginTop: Spacing.md, flexDirection: 'row', gap: Spacing.md},
  rejectedIcon: {fontSize: 20},
  rejectedText: {color: Colors.danger, flex: 1, fontSize: FontSize.sm, lineHeight: 20},
  // Documents
  section: {marginBottom: Spacing.xl},
  sectionTitle: {fontSize: FontSize.xl, fontWeight: '600', color: Colors.light.text, marginBottom: Spacing.md},
  helpText: {fontSize: FontSize.sm, color: Colors.light.textSecondary, marginBottom: Spacing.lg, lineHeight: 20},
  docCard: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm},
  docHeader: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4},
  docType: {fontSize: FontSize.md, fontWeight: '600', color: Colors.light.text},
  docStatus: {fontSize: FontSize.sm, fontWeight: '600'},
  docDate: {fontSize: 11, color: Colors.light.textMuted},
  docRejection: {fontSize: FontSize.xs, color: Colors.danger, marginTop: 2},
  // Upload
  docGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg},
  docOption: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.md, alignItems: 'center', width: '31%'},
  docOptionActive: {borderColor: Colors.accent, backgroundColor: Colors.accentLight},
  docOptionUsed: {opacity: 0.5},
  docOptionIcon: {fontSize: 24, marginBottom: 4},
  docOptionLabel: {fontSize: 10, color: Colors.light.textSecondary, textAlign: 'center', fontWeight: '500'},
  docOptionLabelActive: {color: Colors.accent},
  docUsedBadge: {color: Colors.success, fontSize: 16, position: 'absolute', top: 4, right: 8},
  uploadBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.lg,
    alignItems: 'center', minHeight: 48, justifyContent: 'center'},
  uploadBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.xl},
  // Error
  errorBanner: {backgroundColor: Colors.dangerLight, borderWidth: 1, borderColor: 'rgba(248,113,113,0.3)',
    borderRadius: Radius.md, padding: Spacing.lg, marginBottom: Spacing.lg},
  errorText: {color: Colors.danger, fontSize: FontSize.md, textAlign: 'center', fontWeight: '500'},
  // Info
  infoCard: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.lg, marginBottom: Spacing.xl},
  infoTitle: {fontSize: FontSize.md, fontWeight: '600', color: Colors.light.text, marginBottom: Spacing.sm},
  infoText: {fontSize: FontSize.sm, color: Colors.light.textSecondary, lineHeight: 22},
});
