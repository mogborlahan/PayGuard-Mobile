import React, {useState, useEffect, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, ActivityIndicator,
} from 'react-native';
import {disputeApi} from '../../api/dispute';
import {DisputeResult} from '../../types';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius} from '../../theme';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import {useAuth} from '../../context/AuthContext';
import {useNotice} from '../../context/NoticeContext';

export default function DisputeDetailScreen({route, navigation}: any) {
  const {id} = route.params;
  const {user} = useAuth();
  const notice = useNotice();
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
    } catch {
      notice.error('Couldn\u2019t send', 'We couldn\u2019t send your message. Please retry.');
    }
    setSending(false);
  };

  if (loading) return <LoadingSpinner />;
  if (!dispute) return <View style={styles.container}><Text style={styles.notFound}>Dispute not found</Text></View>;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}>
          <Icons.ArrowLeft size={20} color={Colors.accent} />
        </TouchableOpacity>

        <View style={styles.headerCard}>
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <Icons.Flag size={16} color={Colors.accent} />
              <StatusBadge status={dispute.status} />
            </View>
            <Text style={styles.txnId}>Tx: {dispute.transactionId?.slice(0, 8)}...</Text>
          </View>
          <Text style={styles.reason}>{dispute.reason}</Text>
          <View style={styles.dateRow}>
            <Icons.Clock size={12} color={Colors.dark.textMuted} />
            <Text style={styles.date}> Opened {new Date(dispute.createdAt).toLocaleString()}</Text>
          </View>
          {dispute.resolvedAt && (
            <View style={styles.dateRow}>
              <Icons.CheckCircle size={12} color={Colors.success} />
              <Text style={[styles.date, {color: Colors.success}]}> Resolved {new Date(dispute.resolvedAt).toLocaleString()}</Text>
            </View>
          )}
          {dispute.resolution && (
            <View style={styles.resolution}>
              <Icons.CheckCircle size={14} color={Colors.success} />
              <Text style={styles.resolutionText}> {dispute.resolution}</Text>
            </View>
          )}
          {dispute.adminNotes && (
            <View style={styles.notes}>
              <Icons.Info size={14} color={Colors.info} />
              <Text style={styles.notesText}> {dispute.adminNotes}</Text>
            </View>
          )}
        </View>

        {dispute.evidence?.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Evidence ({dispute.evidence.length})</Text>
            {dispute.evidence.map(ev => (
              <View key={ev.id} style={styles.evidenceItem}>
                <Icons.Upload size={20} color={Colors.accent} />
                <View>
                  <Text style={styles.evidenceDesc}>{ev.description || 'Evidence file'}</Text>
                  <Text style={styles.evidenceMeta}>Uploaded {new Date(ev.uploadedAt).toLocaleDateString()}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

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

      <View style={styles.inputBar}>
        <TextInput style={styles.msgInput} value={msg} onChangeText={setMsg}
          placeholder="Type a message..." placeholderTextColor={Colors.dark.textMuted} multiline />
        <TouchableOpacity style={[styles.sendBtn, !msg.trim() && {opacity: 0.4}]}
          onPress={handleSend} disabled={sending || !msg.trim()}>
          {sending ? <ActivityIndicator color="#000" size="small" /> :
            <Icons.Send size={18} color="#000" />}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: Colors.dark.bg},
  content: {padding: Spacing.lg, paddingBottom: 120},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.dark.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.md},
  notFound: {color: Colors.dark.textMuted, textAlign: 'center', marginTop: 100, fontSize: FontSize.xl},
  headerCard: {backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  headerRow: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.md, alignItems: 'center'},
  headerLeft: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  txnId: {fontSize: FontSize.xs, color: Colors.dark.textMuted},
  reason: {fontSize: FontSize.lg, fontWeight: '600', color: Colors.dark.text, marginBottom: Spacing.sm},
  dateRow: {flexDirection: 'row', alignItems: 'center', marginBottom: 2},
  date: {fontSize: 11, color: Colors.dark.textMuted},
  resolution: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.successLight, borderRadius: Radius.sm,
    padding: Spacing.md, marginTop: Spacing.md},
  resolutionText: {color: Colors.success, fontWeight: '500'},
  notes: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.infoLight, borderRadius: Radius.sm,
    padding: Spacing.md, marginTop: Spacing.md},
  notesText: {color: Colors.info, fontWeight: '500'},
  section: {marginBottom: Spacing.lg},
  sectionTitle: {fontSize: FontSize.xl, fontWeight: '600', color: Colors.dark.text, marginBottom: Spacing.md},
  evidenceItem: {flexDirection: 'row', gap: Spacing.md, backgroundColor: Colors.dark.bgSecondary,
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm,
    borderWidth: 1, borderColor: Colors.dark.border},
  evidenceDesc: {color: Colors.dark.text, fontSize: FontSize.sm, fontWeight: '500'},
  evidenceMeta: {color: Colors.dark.textMuted, fontSize: 11, marginTop: 2},
  emptyMsgs: {color: Colors.dark.textMuted, fontStyle: 'italic', fontSize: FontSize.sm},
  msgBubble: {backgroundColor: Colors.dark.bgSecondary, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm},
  msgBubbleMine: {backgroundColor: Colors.accentLight, borderColor: 'rgba(212,175,55,0.2)'},
  msgText: {color: Colors.dark.text, fontSize: FontSize.md, lineHeight: 20},
  msgMeta: {flexDirection: 'row', gap: Spacing.sm, marginTop: 4},
  msgAdmin: {fontSize: 10, color: Colors.accent, fontWeight: '600'},
  msgTime: {fontSize: 10, color: Colors.dark.textMuted},
  inputBar: {flexDirection: 'row', gap: Spacing.sm, padding: Spacing.md,
    borderTopWidth: 1, borderTopColor: Colors.dark.border, backgroundColor: Colors.dark.bgSecondary},
  msgInput: {flex: 1, backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: Colors.dark.text, fontSize: FontSize.md,
    maxHeight: 80},
  sendBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg,
    paddingHorizontal: Spacing.xl, justifyContent: 'center', minWidth: 60, alignItems: 'center'},
});
