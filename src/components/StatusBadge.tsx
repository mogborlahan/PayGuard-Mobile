import React from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {Colors, Radius, FontSize, type ThemeTokens} from '../theme';
import {useTheme} from '../context/ThemeContext';
import {Icons, IconName} from '../icons';
import {statusToneFor} from '../constants/statusTones';

interface Props {
  /**
   * Raw status key ('AwaitingFunding'). Optional because API payloads can
   * occasionally omit the field (e.g. a status-less delivery/return record) —
   * the badge must never crash on a missing value, or it blanks the whole
   * screen.
   */
  status?: string | null;
  size?: 'sm' | 'md';
}

// Humanized labels — raw status keys ('AwaitingFunding') become readable
// ('Awaiting Funding'). Unknown statuses fall back to the raw value, and a
// missing/empty status renders a neutral 'Unknown' chip instead of crashing.
function humanize(status: string | null | undefined): string {
  if (!status) return 'Unknown';
  return status
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, c => c.toUpperCase());
}

// Semantic status colors + icon pairing per the dashboard design review:
//   green  = completed / verified   (Check)
//   blue   = in progress           (Send / Lock)
//   amber  = awaiting user action  (Clock)
//   red    = dispute / failed      (AlertTriangle / XCircle)
//   gray   = archived / cancelled  (XCircle)
// The icon dot pairs with color so statuses never rely on color alone.
//
// The table itself is generated (src/constants/statusTones.ts, from
// config/delivery-status-tones.json) so this badge, the web app and both admin surfaces
// cannot each invent their own answer for a status. The token *names* in the table are
// resolved against the active theme here, which is what makes them work in dark mode.
type StatusConfig = {bg: string; text: string; icon: IconName};

// `muted` is not a theme token — the badge has always used a fixed translucent grey for
// archived states, so the name is mapped here rather than hardcoding a hex in the table.
const MUTED_BG = 'rgba(122,139,168,0.12)';

const resolve = (token: string, colors: ThemeTokens): string => {
  if (token === 'muted') return MUTED_BG;
  if (token === 'textMuted') return colors.textMuted;
  if (token === 'textSecondary') return colors.textSecondary;
  // Colors also holds the `light`/`dark` sub-palettes, hence the unknown check rather than
  // a Record<string, string> cast: a token that resolves to a palette object rather than a
  // colour string is a bug in the table, and must not reach <View backgroundColor>.
  const value = (Colors as Record<string, unknown>)[token];
  return typeof value === 'string' ? value : colors.textSecondary;
};

const getConfig = (s: string | null | undefined, colors: ThemeTokens): StatusConfig => {
  const tone = statusToneFor(s);
  return {
    bg: resolve(tone.bg, colors),
    text: resolve(tone.text, colors),
    icon: tone.icon,
  };
};

export default function StatusBadge({status, size = 'md'}: Props) {
  const {colors} = useTheme();
  const config = getConfig(status, colors);
  const isSmall = size === 'sm';
  const Icon = Icons[config.icon];

  return (
    <View
      accessible
      accessibilityLabel={`Status: ${humanize(status)}`}
      style={[
        styles.badge,
        {backgroundColor: config.bg},
        isSmall && styles.small,
      ]}>
      <Icon size={isSmall ? 10 : 12} color={config.text} />
      <Text
        style={[
          styles.text,
          {color: config.text},
          isSmall && styles.smallText,
        ]}>
        {humanize(status)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: Radius.pill,
    paddingVertical: 3,
    paddingHorizontal: 10,
    alignSelf: 'flex-start',
    minHeight: 22,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  small: {paddingVertical: 2, paddingHorizontal: 8, minHeight: 20, gap: 4},
  text: {fontSize: FontSize.xs, fontWeight: '700', letterSpacing: 0.2},
  smallText: {fontSize: FontSize.xs2},
});
