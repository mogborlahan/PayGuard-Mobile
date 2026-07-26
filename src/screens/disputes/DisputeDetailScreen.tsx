import React, {useState, useEffect, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, ActivityIndicator, Alert,
} from 'react-native';
import {disputeApi} from '../../api/dispute';
import {DisputeResult, DisputeMessage} from '../../types';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import {useAuth} from '../../context/AuthContext';

export default function DisputeDetailScreen({route, navigation}: any) {
  const {id} = route.params;
  const {user} = useAuth();
  const [dispute, setDispute] = useState<DisputeResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [sending, setSending] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        const data = await disputeApi.get(id);
        if (mountedRef.current) setDispute(data);
      } catch {}
      if (mountedRef.current) setLoading(false);
    })();
    return () => { mountedRef.current = false; };
  }, [id]);

  const handleSend = async () => {
    if (!msg.trim()) return;
    setSending(true);
    try {
      await disputeApi.addMessage(id, msg);
      setMsg('');
      const updated = await disputeApi.get(id);
      setDispute(updated);
    } catch (e: any) {
      Alert.alert('Error', e?.response?.data?.error || e.message || 'Failed to send');
    }
    setSending(false);
  };

  if (loading) return <LoadingSpinner />;
  if (!dispute) return <View style={styles.container}><Text style={styles.notFound}>Dispute not found</Text></View>;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}> Back</Text></TouchableOpacity>

        <View style={styles.headerCard}>
          <View style={styles.headerRow}>
            <StatusBadge status={dispute.status} />
            <Text style={styles.txnId}>Transaction: {dispute.transactionId?.slice(0, 8)}...</Text>
          </View>
          <Text style={styles.reason}>{dispute.reason}</Text>
          <Text style={styles.date}>Opened {new Date(dispute.createdAt).toLocaleString()}</Text>
          {dispute.resolvedAt && (
            <Text style={styles.date}>Resolved {new Date(dispute.resolvedAt).toLocaleString()}</Text>
          )}
          {dispute.resolution && (
            <View style={styles.resolution}><Text style={styles.resolutionText}>Resolution: {dispute.resolution}</Text></View>
          )}
          {dispute.adminNotes && (
            <View style={styles.notes}><Text style={styles.notesText}>Admin: {dispute.adminNotes}</Text></View>
          )}
        </View>

        {/* Evidence */}
        {dispute.evidence?.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Evidence ({dispute.evidence.length})</Text>
            {dispute.evidence.map((ev, i) => (
              <View key={ev.id} style={styles.evidenceItem}>
                <Text style={styles.evidenceIcon}></Text>
                <View>
                  <Text style={styles.evidenceDesc}>{ev.description || 'Evidence file'}</Text>
                  <Text style={styles.evidenceMeta}>Uploaded {new Date(ev.uploadedAt).toLocaleDateString()}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Messages */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Messages ({dispute.messages?.length || 0})</Text>
          {(!dispute.messages || dispute.messages.length === 0) ? (
            <Text style={styles.emptyMsgs}>No messages yet. Start the conversation.</Text>
          ) : (
            dispute.messages.map(m => {
              const isMe = m.senderId === user?.userId;
              return (
                <View key={m.id} style={[styles.msgBubble, isMe && styles.msgBubbleMine]}>
                  <Text style={styles.msgText}>{m.message}</Text>
                  <View style={styles.msgMeta}>
                    {m.isAdminMessage && <Text style={styles.msgAdmin}>Admin</Text>}
                    <Text style={styles.msgTime}>{new Date(m.createdAt).toLocaleTimeString()}</Text>
                  </View>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* Message Input */}
      <View style={styles.inputBar}>
        <TextInput style={styles.msgInput} value={msg} onChangeText={setMsg}
          placeholder="Type a message..." placeholderTextColor={Colors.dark.textMuted} multiline />
        <TouchableOpacity style={[styles.sendBtn, !msg.trim() && {opacity: 0.4}]}
          onPress={handleSend} disabled={sending || !msg.trim()}>
          {sending ? <ActivityIndicator color="#000" size="small" /> :
            <Text style={styles.sendBtnText}>Send</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000'},
  content: {padding: Spacing.lg, paddingBottom: 120},
  back: {color: Colors.accent, fontSize: FontSize.md, fontWeight: '500', marginBottom: Spacing.md},
  notFound: {color: Colors.light.textMuted, textAlign: 'center', marginTop: 100, fontSize: FontSize.xl},
  headerCard: {backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  headerRow: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.md},
  txnId: {fontSize: FontSize.xs, color: Colors.light.textMuted},
  reason: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.light.text, marginBottom: Spacing.sm},
  date: {fontSize: 11, color: Colors.light.textMuted, marginBottom: 2},
  resolution: {backgroundColor: Colors.successLight, borderRadius: Radius.sm,
    padding: Spacing.md, marginTop: Spacing.md},
  resolutionText: {color: Colors.success, fontWeight: '500'},
  notes: {backgroundColor: 'rgba(96,165,250,0.12)', borderRadius: Radius.sm,
    padding: Spacing.md, marginTop: Spacing.md},
  notesText: {color: '#60a5fa', fontWeight: '500'},
  section: {marginBottom: Spacing.lg},
  sectionTitle: {fontSize: FontSize.xl, fontWeight: '600', color: Colors.light.text, marginBottom: Spacing.md},
  evidenceItem: {flexDirection: 'row', gap: Spacing.md, backgroundColor: '#0d1117',
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm,
    borderWidth: 1, borderColor: '#30363d'},
  evidenceIcon: {fontSize: 20},
  evidenceDesc: {color: Colors.light.text, fontSize: FontSize.sm, fontWeight: '500'},
  evidenceMeta: {color: Colors.light.textMuted, fontSize: 11, marginTop: 2},
  emptyMsgs: {color: Colors.light.textMuted, fontStyle: 'italic', fontSize: FontSize.sm},
  msgBubble: {backgroundColor: '#0d1117', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm},
  msgBubbleMine: {backgroundColor: 'rgba(212,175,55,0.08)', borderColor: 'rgba(212,175,55,0.2)'},
  msgText: {color: Colors.light.text, fontSize: FontSize.md, lineHeight: 20},
  msgMeta: {flexDirection: 'row', gap: Spacing.sm, marginTop: 4},
  msgAdmin: {fontSize: 10, color: Colors.accent, fontWeight: '600'},
  msgTime: {fontSize: 10, color: Colors.light.textMuted},
  inputBar: {flexDirection: 'row', gap: Spacing.sm, padding: Spacing.md,
    borderTopWidth: 1, borderTopColor: '#30363d', backgroundColor: '#0d1117'},
  msgInput: {flex: 1, backgroundColor: '#161b22', borderWidth: 1, borderColor: '#30363d',
    borderRadius: Radius.lg, padding: Spacing.md, color: '#e6edf3', fontSize: FontSize.md,
    maxHeight: 80},
  sendBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg,
    paddingHorizontal: Spacing.xl, justifyContent: 'center', minWidth: 60, alignItems: 'center'},
  sendBtnText: {color: '#000', fontWeight: '700', fontSize: FontSize.md},
});
