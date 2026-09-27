import React, {useState, useEffect, useRef} from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, ActivityIndicator,
} from 'react-native';
import {disputeApi} from '../../api/dispute';
import {DisputeResult, DisputeMessage} from '../../types';
import {disputeChatService} from '../../services/disputeChatService';
import {Icons} from '../../icons';
import {Colors, Spacing, FontSize, Radius, type ThemeTokens} from '../../theme';
import {useTheme} from '../../context/ThemeContext';
import {useThemedStyles} from '../../theme/useThemedStyles';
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
  // ── R7: live chat state (messages stream in over SignalR while this screen is open) ──
  const [liveMsgs, setLiveMsgs] = useState<DisputeMessage[]>([]);
  const [adminTyping, setAdminTyping] = useState(false);
  const [chatLocked, setChatLocked] = useState(false);
  const typingSentAt = useRef(0);
  const typingClearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ── Evidence submission (URL-based — no image-picker dependency) ──
  const [showEvidenceForm, setShowEvidenceForm] = useState(false);
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [evidenceDesc, setEvidenceDesc] = useState('');
  const [submittingEvidence, setSubmittingEvidence] = useState(false);
  // ── Appeal (one-time, after a ruling) ──
  const [showAppealForm, setShowAppealForm] = useState(false);
  const [appealNotes, setAppealNotes] = useState('');
  const [submittingAppeal, setSubmittingAppeal] = useState(false);
  const mountedRef = useRef(true);
  const {colors} = useTheme();
  const styles = useThemedStyles(makeStyles);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        const data = await disputeApi.get(id);
        if (mountedRef.current) {
          setDispute(data);
          setLiveMsgs(data.messages || []);
          if (['Resolved', 'Dismissed', 'Finalized'].includes(data.status)) setChatLocked(true);
        }
      } catch {}
      if (mountedRef.current) setLoading(false);
    })();

    // R7: join the dispute chat group for live messages/typing/locks while the
    // screen is open. Silent failure — REST send + refresh remains the fallback.
    disputeChatService.connect(id, {
      onNewMessage: m => {
        setLiveMsgs(prev => (prev.some(x => x.id === m.id) ? prev : [...prev, m]));
        setAdminTyping(false);
      },
      onTyping: (senderId, isTyping) => {
        // The hub's typing payload carries no role marker — any non-self sender is
        // "the other side" (the counterparty or PayGuard).
        const mine = String(senderId).toLowerCase() === String(user?.userId || '').toLowerCase();
        if (!mine) setAdminTyping(isTyping);
      },
      onLocked: () => setChatLocked(true),
    }).catch(() => {});

    return () => {
      mountedRef.current = false;
      setAdminTyping(false);
      if (typingClearTimer.current) clearTimeout(typingClearTimer.current);
      disputeChatService.disconnect().catch(() => {});
    };
  }, [id, user?.userId]);

  const handleMsgChange = (t: string) => {
    setMsg(t);
    // R1 typing broadcast (throttled) so the admin sees "typing…" live.
    if (!disputeChatService.live) return;
    const now = Date.now();
    if (now - typingSentAt.current > 2500) {
      typingSentAt.current = now;
      disputeChatService.setTyping(id, true).catch(() => {});
    }
    if (typingClearTimer.current) clearTimeout(typingClearTimer.current);
    typingClearTimer.current = setTimeout(() => {
      disputeChatService.setTyping(id, false).catch(() => {});
    }, 3000);
  };

  const handleSend = async () => {
    if (!msg.trim() || chatLocked) return;
    setSending(true);
    try {
      if (disputeChatService.live) {
        // R7: live path — the server broadcasts the message to the whole group.
        disputeChatService.setTyping(id, false).catch(() => {});
        await disputeChatService.send(id, msg);
        setMsg('');
        setSending(false);
        return;
      }
      await disputeApi.addMessage(id, msg);
      setMsg('');
      const updated = await disputeApi.get(id);
      setDispute(updated);
      setLiveMsgs(updated.messages || []);
    } catch {
      notice.error('Couldn\u2019t send', 'We couldn\u2019t send your message. Please retry.');
    }
    setSending(false);
  };

  // Evidence is accepted while the dispute is active. A valid URL is required
  // (cloud-stored proof); the same contract as the web AddEvidence endpoint.
  const handleAddEvidence = async () => {
    const url = evidenceUrl.trim();
    if (!url) { notice.error('Link required', 'Paste a link to your proof first.'); return; }
    setSubmittingEvidence(true);
    try {
      await disputeApi.addEvidence(id, url, evidenceDesc.trim() || undefined);
      setEvidenceUrl('');
      setEvidenceDesc('');
      setShowEvidenceForm(false);
      const updated = await disputeApi.get(id);
      setDispute(updated);
      notice.success('Evidence submitted');
    } catch {
      notice.error('Couldn\u2019t submit', 'We couldn\u2019t save your evidence. Please retry.');
    }
    setSubmittingEvidence(false);
  };

  const handleAppeal = async () => {
    setSubmittingAppeal(true);
    try {
      await disputeApi.appeal(id, appealNotes.trim() || undefined);
      setAppealNotes('');
      setShowAppealForm(false);
      const updated = await disputeApi.get(id);
      setDispute(updated);
      notice.success('Appeal filed');
    } catch {
      notice.error('Couldn\u2019t appeal', 'We couldn\u2019t file your appeal. Please retry.');
    }
    setSubmittingAppeal(false);
  };

  const canSubmitEvidence = ['Open', 'UnderReview', 'Escalated'].includes(dispute?.status || '');
  const canAppeal = ['Resolved', 'Dismissed'].includes(dispute?.status || '') && !dispute?.appealed;

  if (loading) return <LoadingSpinner />;
  if (!dispute) return <View style={styles.container}><Text style={styles.notFound}>Dispute not found</Text></View>;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
          accessibilityRole="button" accessibilityLabel="Go back">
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
            <Icons.Clock size={12} color={colors.textMuted} />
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
            {dispute.evidence.map(ev => {
              const mine = ev.uploadedBy?.toLowerCase() === user?.userId?.toLowerCase();
              const who = mine ? 'You' : 'Other party';
              return (
                <View key={ev.id} style={styles.evidenceItem}>
                  <Icons.Upload size={20} color={Colors.accent} />
                  <View style={styles.Flex}>
                    <Text style={styles.evidenceDesc}>{ev.description || 'Evidence file'}</Text>
                    <Text style={styles.evidenceMeta}>Uploaded {new Date(ev.uploadedAt).toLocaleDateString()} by {who}</Text>
                    {ev.fileHash ? <Text style={styles.evidenceHash} numberOfLines={1}>sha256 {ev.fileHash}</Text> : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {canSubmitEvidence && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Add Evidence</Text>
            {!showEvidenceForm ? (
              <TouchableOpacity style={[styles.fullDetailBtn, styles.evidenceBtnDashed, {backgroundColor: colors.surface, borderColor: Colors.accent}]}
                onPress={() => setShowEvidenceForm(true)}
                accessibilityRole="button" accessibilityLabel="Add proof or evidence link">
                <Icons.Upload size={18} color={Colors.accent} />
                <Text style={[styles.fullDetailBtnText, {color: Colors.accent}]}> Add Proof / Evidence Link</Text>
              </TouchableOpacity>
            ) : (
              <>
                <Text style={styles.evidenceHint}>File must be JPG, PNG, WebP, PDF or TXT and at most 25MB — hosted at the link you paste.</Text>
                <TextInput style={styles.input} value={evidenceUrl} onChangeText={setEvidenceUrl}
                  placeholder="Paste a link to your proof (photo/PDF online)" placeholderTextColor={colors.textMuted}
                  autoCapitalize="none" keyboardType="url" />
                <TextInput style={styles.input} value={evidenceDesc} onChangeText={setEvidenceDesc}
                  placeholder="Description (optional)" placeholderTextColor={colors.textMuted} />
                <View style={styles.evidenceActions}>
                  <TouchableOpacity style={styles.msgCancelBtn} onPress={() => setShowEvidenceForm(false)} disabled={submittingEvidence}
                    accessibilityRole="button" accessibilityLabel="Cancel evidence submission"
                    accessibilityState={{disabled: submittingEvidence}}>
                    <Text style={styles.msgCancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.submitBtn, !evidenceUrl.trim() && styles.Opacity]}
                    onPress={handleAddEvidence} disabled={submittingEvidence || !evidenceUrl.trim()}
                    accessibilityRole="button" accessibilityLabel="Submit evidence"
                    accessibilityState={{disabled: submittingEvidence || !evidenceUrl.trim(), busy: submittingEvidence}}>
                    {submittingEvidence ? <ActivityIndicator color={colors.onAccent} size="small" /> : <Text style={styles.submitBtnText}>Submit Evidence</Text>}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        )}

        {canAppeal && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Appeal This Ruling</Text>
            <Text style={styles.appealHint}>
              You can appeal once{dispute.appealDeadline ? ` before ${new Date(dispute.appealDeadline).toLocaleString()}` : ''} — the case moves to the senior review tier for a final decision.
            </Text>
            {!showAppealForm ? (
              <TouchableOpacity style={[styles.fullDetailBtn, {backgroundColor: Colors.warning}]}
                onPress={() => setShowAppealForm(true)}
                accessibilityRole="button" accessibilityLabel="File appeal against ruling">
                <Icons.Flag size={18} color={colors.onAccent} />
                <Text style={styles.fullDetailBtnText}> File Appeal</Text>
              </TouchableOpacity>
            ) : (
              <>
                <TextInput style={styles.input} value={appealNotes} onChangeText={setAppealNotes}
                  placeholder="Why are you appealing? (optional)" placeholderTextColor={colors.textMuted} multiline />
                <View style={styles.evidenceActions}>
                  <TouchableOpacity style={styles.msgCancelBtn} onPress={() => setShowAppealForm(false)} disabled={submittingAppeal}
                    accessibilityRole="button" accessibilityLabel="Cancel appeal"
                    accessibilityState={{disabled: submittingAppeal}}>
                    <Text style={styles.msgCancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.submitBtn} onPress={handleAppeal} disabled={submittingAppeal}
                    accessibilityRole="button" accessibilityLabel="File appeal"
                    accessibilityState={{disabled: submittingAppeal, busy: submittingAppeal}}>
                    {submittingAppeal ? <ActivityIndicator color={colors.onAccent} size="small" /> : <Text style={styles.submitBtnText}>File Appeal</Text>}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        )}

        {dispute.appealed && (
          <View style={styles.appealedBadge}>
            <Icons.Info size={14} color={Colors.warning} />
            <Text style={styles.appealedBadgeText}> Appeal already filed — case is with the senior review tier.</Text>
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Messages ({liveMsgs.length})</Text>
          {liveMsgs.length === 0 ? (
            <Text style={styles.emptyMsgs}>No messages yet. Start the conversation.</Text>
          ) : (
            liveMsgs.map(m => {
              const isMe = m.senderId === user?.userId;
              return (
                <View key={m.id} style={[styles.msgBubble, isMe && styles.msgBubbleMine, m.isAdminMessage && styles.msgBubbleAdmin]}>
                  <Text style={[styles.msgText, m.isAdminMessage && styles.msgAdminText]}>{m.message}</Text>
                  {!!m.flagged && <Text style={styles.msgFlagged}>⚑ Flagged{ m.flaggedReason ? ': ' + m.flaggedReason : ''}</Text>}
                  <View style={styles.msgMeta}>
                    {m.isAdminMessage && <Text style={styles.msgAdmin}>🛡 Admin</Text>}
                    <Text style={styles.msgTime}>{new Date(m.createdAt).toLocaleTimeString()}</Text>
                  </View>
                </View>
              );
            })
          )}
          {adminTyping && <Text style={styles.typingRow}>The other side is typing…</Text>}
          {chatLocked && (
            <View style={styles.lockedBanner}>
              <Text style={styles.lockedText}>🔒 Conversation locked — this dispute has been resolved.</Text>
            </View>
          )}
        </View>
      </ScrollView>

      <View style={styles.inputBar}>
        <TextInput style={styles.msgInput} value={msg} onChangeText={handleMsgChange}
          placeholder={chatLocked ? 'Conversation locked' : 'Type a message...'}
          placeholderTextColor={colors.textMuted} multiline editable={!chatLocked}
          accessibilityLabel="Type a message" />
        <TouchableOpacity style={[styles.sendBtn, (!msg.trim() || chatLocked) && styles.Opacity]}
          onPress={handleSend} disabled={sending || !msg.trim() || chatLocked}
          accessibilityRole="button" accessibilityLabel="Send message"
          accessibilityState={{disabled: sending || !msg.trim() || chatLocked, busy: sending}}>
          {sending ? <ActivityIndicator color={colors.onAccent} size="small" /> :
            <Icons.Send size={18} color={colors.onAccent} />}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  evidenceBtnDashed: {borderWidth: 1, borderStyle: 'dashed'},
  Opacity: { opacity: 0.4 },
  Flex: { flex: 1 },
  container: {flex: 1, backgroundColor: colors.bg},
  content: {padding: Spacing.lg, paddingBottom: 120},
  backBtn: {width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceHover,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.md},
  notFound: {color: colors.textMuted, textAlign: 'center', marginTop: 100, fontSize: FontSize.xl},
  headerCard: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.xl, padding: Spacing.xl, marginBottom: Spacing.lg},
  headerRow: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.md, alignItems: 'center'},
  headerLeft: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  txnId: {fontSize: FontSize.xs, color: colors.textMuted},
  reason: {fontSize: FontSize.lg, fontWeight: '600', color: colors.text, marginBottom: Spacing.sm},
  dateRow: {flexDirection: 'row', alignItems: 'center', marginBottom: 2},
  date: {fontSize: FontSize.xs2, color: colors.textMuted},
  resolution: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.successLight, borderRadius: Radius.sm,
    padding: Spacing.md, marginTop: Spacing.md},
  resolutionText: {color: Colors.success, fontWeight: '500'},
  notes: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.infoLight, borderRadius: Radius.sm,
    padding: Spacing.md, marginTop: Spacing.md},
  notesText: {color: Colors.info, fontWeight: '500'},
  section: {marginBottom: Spacing.lg},
  sectionTitle: {fontSize: FontSize.xl, fontWeight: '600', color: colors.text, marginBottom: Spacing.md},
  evidenceItem: {flexDirection: 'row', gap: Spacing.md, backgroundColor: colors.bgSecondary,
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm,
    borderWidth: 1, borderColor: colors.border},
  evidenceDesc: {color: colors.text, fontSize: FontSize.sm, fontWeight: '500'},
  evidenceMeta: {color: colors.textMuted, fontSize: FontSize.xs2, marginTop: 2},
  emptyMsgs: {color: colors.textMuted, fontStyle: 'italic', fontSize: FontSize.sm},
  msgBubble: {backgroundColor: colors.bgSecondary, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm},
  msgBubbleMine: {backgroundColor: Colors.accentLight, borderColor: 'rgba(212,175,55,0.2)'},
  // Admin conversations are gold-on-black so they stand out from buyer/seller messages.
  msgBubbleAdmin: {backgroundColor: colors.bg, borderColor: Colors.accent, borderWidth: 1.5},
  msgAdminText: {color: Colors.accent, fontWeight: '600'},
  msgText: {color: colors.text, fontSize: FontSize.md, lineHeight: 20},
  msgMeta: {flexDirection: 'row', gap: Spacing.sm, marginTop: 4},
  msgAdmin: {fontSize: FontSize.xs2, color: Colors.accent, fontWeight: '600'},
  msgTime: {fontSize: FontSize.xs2, color: colors.textMuted},
  inputBar: {flexDirection: 'row', gap: Spacing.sm, padding: Spacing.md,
    borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bgSecondary},
  msgInput: {flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: colors.text, fontSize: FontSize.md,
    maxHeight: 80},
  sendBtn: {backgroundColor: Colors.accent, borderRadius: Radius.lg,
    paddingHorizontal: Spacing.xl, justifyContent: 'center', minWidth: 60, alignItems: 'center'},
  input: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: Radius.lg, padding: Spacing.md, color: colors.text, fontSize: FontSize.md,
    marginBottom: Spacing.sm},
  fullDetailBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: Spacing.md,
    marginTop: Spacing.sm, marginBottom: Spacing.sm,
  },
  fullDetailBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.md,
    textAlign: 'center'},
  evidenceActions: {flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs},
  msgCancelBtn: {flex: 1, borderWidth: 1.5, borderColor: colors.border, borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center', justifyContent: 'center'},
  msgCancelBtnText: {color: colors.textSecondary, fontWeight: '600', fontSize: FontSize.md},
  submitBtn: {flex: 2, backgroundColor: Colors.accent, borderRadius: Radius.lg,
    padding: Spacing.md, alignItems: 'center', justifyContent: 'center'},
  submitBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.md, textAlign: 'center'},
  appealHint: {color: colors.textMuted, fontSize: FontSize.sm, lineHeight: 20, marginBottom: Spacing.md},
  appealedBadge: {flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.warning + '22',
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.lg, borderWidth: 1, borderColor: Colors.warning},
  appealedBadgeText: {color: Colors.warning, fontWeight: '500', fontSize: FontSize.sm},
  evidenceHint: {color: colors.textMuted, fontSize: FontSize.xs2, lineHeight: 16, marginBottom: Spacing.sm},
  evidenceHash: {color: colors.textMuted, fontSize: FontSize.xs2, fontFamily: 'monospace', marginTop: 2},
  msgFlagged: {color: '#f87171', fontSize: FontSize.xs2, marginTop: 2},
  typingRow: {color: colors.textMuted, fontStyle: 'italic', fontSize: FontSize.sm, marginBottom: Spacing.sm},
  lockedBanner: {flexDirection: 'row', alignItems: 'center', backgroundColor: '#ef444422',
    borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1, borderColor: '#ef444466'},
  lockedText: {color: '#f87171', fontWeight: '600', fontSize: FontSize.sm, flex: 1},
});
