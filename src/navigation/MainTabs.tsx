import React, {useRef, useState} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  Animated,
} from 'react-native';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {
  MainTabParamList,
  TxnStackParamList,
  DisputeStackParamList,
  MoreStackParamList,
} from '../types';
import {Colors, FontSize, Radius, Shadow, type ThemeTokens} from '../theme';
import {useThemedStyles} from '../theme/useThemedStyles';

import {Icons} from '../icons';
import {useAuth} from '../context/AuthContext';
import {isKycVerified} from '../utils/kyc';
import {resetMoreStackTo} from './resetMoreStack';

import DashboardScreen from '../screens/home/DashboardScreen';
import TransactionsScreen from '../screens/transactions/TransactionsScreen';
import TransactionDetailScreen from '../screens/transactions/TransactionDetailScreen';
import DisputesScreen from '../screens/disputes/DisputesScreen';
import DisputeDetailScreen from '../screens/disputes/DisputeDetailScreen';
import PaymentLinksScreen from '../screens/payments/PaymentLinksScreen';
import PaymentScreen from '../screens/payments/PaymentScreen';
import CreatePaymentLinkScreen from '../screens/payments/CreatePaymentLinkScreen';
import DelegationsScreen from '../screens/delegations/DelegationsScreen';
import KycScreen from '../screens/kyc/KycScreen';
import NotificationsScreen from '../screens/notifications/NotificationsScreen';
import SettingsScreen from '../screens/settings/SettingsScreen';
import ProfileScreen from '../screens/settings/ProfileScreen';
import TrustScoreScreen from '../screens/TrustScoreScreen';
import MockFlowScreen from '../screens/MockFlowScreen';
import {useMockCapability} from '../hooks/useMockCapability';
import AboutScreen from '../screens/about/AboutScreen';
import NotFoundScreen from '../screens/NotFoundScreen';

const Tab = createBottomTabNavigator<MainTabParamList>();
const TxnStack = createNativeStackNavigator<TxnStackParamList>();
const DisputeStack = createNativeStackNavigator<DisputeStackParamList>();
const MoreStack = createNativeStackNavigator<MoreStackParamList>();

function TransactionStackScreen() {
  return (
    <TxnStack.Navigator screenOptions={{headerShown: false}}>
      <TxnStack.Screen name="TransactionsList" component={TransactionsScreen} />
      <TxnStack.Screen name="TransactionDetail" component={TransactionDetailScreen} />
      <TxnStack.Screen name="Payment" component={PaymentScreen} />
    </TxnStack.Navigator>
  );
}

function DisputeStackScreen() {
  return (
    <DisputeStack.Navigator screenOptions={{headerShown: false}}>
      <DisputeStack.Screen name="DisputesList" component={DisputesScreen} />
      <DisputeStack.Screen name="DisputeDetail" component={DisputeDetailScreen} />
    </DisputeStack.Navigator>
  );
}

function MoreStackScreen() {
  // A scripted money-moving wizard has no place in a store build: it fabricates a
  // consent record and skips every dispatch guard (DD-02). The server capability flag
  // decides whether it is registered at all — false until the server says otherwise.
  const mockEnabled = useMockCapability();
  return (
    <MoreStack.Navigator id="MoreStack" screenOptions={{headerShown: false}}>
      <MoreStack.Screen name="MoreMenu" component={MoreMenuScreen} />
      <MoreStack.Screen name="PaymentLinks" component={PaymentLinksScreen} />
      <MoreStack.Screen name="Payment" component={PaymentScreen} />
      <MoreStack.Screen name="CreatePaymentLink" component={CreatePaymentLinkScreen} />
      <MoreStack.Screen name="Delegations" component={DelegationsScreen} />
      <MoreStack.Screen name="Kyc" component={KycScreen} />
      <MoreStack.Screen name="Notifications" component={NotificationsScreen} />
      <MoreStack.Screen name="Settings" component={SettingsScreen} />
      <MoreStack.Screen name="Profile" component={ProfileScreen} />
      <MoreStack.Screen name="TrustScore" component={TrustScoreScreen} />
      {mockEnabled ? <MoreStack.Screen name="MockFlow" component={MockFlowScreen} /> : null}
      <MoreStack.Screen name="About" component={AboutScreen} />
      <MoreStack.Screen name="NotFound" component={NotFoundScreen} />
    </MoreStack.Navigator>
  );
}

// Resets the More stack to its root menu + the target screen, so back
// navigation never lands on intermediate screens (Kyc, TrustScore, etc.).
// Same-util as the FAB; context-aware (MoreMenuScreen's stack navigation vs
// the tab-level navigation object) via resetMoreStackTo.
function MoreMenuScreen({navigation}: any) {
  // Mock Flow creates escrows — hidden for buyers (escrow creation is seller-only), and
  // hidden entirely unless the server advertises mock capability.
  const {activeRole} = useAuth();
  const isBuyer = activeRole === 'Buyer';
  const mockEnabled = useMockCapability();
  const styles = useThemedStyles(makeMoreStyles);

  const menuItems = [
    {title: 'Trust Profile', route: 'TrustScore'},
    {title: 'Delegations', route: 'Delegations'},
    {title: 'KYC Verification', route: 'Kyc'},
    // Mock Flow creates escrows — hidden for buyers (escrow creation is seller-only)
    // and for any environment that does not serve mock endpoints.
    ...(isBuyer || !mockEnabled ? [] : [{title: 'Mock Flow (E2E)', route: 'MockFlow'}]),
    {title: 'Notifications', route: 'Notifications'},
    {title: 'Settings', route: 'Settings'},
    {title: 'About', route: 'About'},
  ];

  return (
    <View style={styles.container}>
      <Text style={styles.title}>More</Text>
      {menuItems.map((item, i) => (
        <TouchableOpacity key={i} style={styles.menuItem}
          onPress={() => resetMoreStackTo(navigation, item.route)} activeOpacity={0.6}>
          <Text style={styles.menuText}>{item.title}</Text>
          <Text style={styles.arrow}>›</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const makeMoreStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.bg, padding: 16},
  title: {fontSize: FontSize['5xl'], fontWeight: '700', color: colors.text, marginBottom: 20, marginTop: 10},
  menuItem: {flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.border},
  menuText: {flex: 1, fontSize: FontSize.xl, color: colors.text},
  arrow: {fontSize: FontSize['3xl'], color: colors.textMuted},
});

// ── Expanded Floating Action Button (FAB) tab navigation ───────────────────
const FAB_ITEMS = [
  {name: 'Home', label: 'Home', icon: <Icons.Dashboard size={20} color="#000" />},
  {name: 'Transactions', label: 'Transactions', icon: <Icons.Transactions size={20} color="#000" />},
  {name: 'Escrow', label: 'Escrow', icon: <Icons.PaymentLinks size={20} color="#000" />},
  {name: 'Disputes', label: 'Disputes', icon: <Icons.Disputes size={20} color="#000" />},
  {name: 'Profile', label: 'Profile', icon: <Icons.Profile size={20} color="#000" />},
  {name: 'More', label: 'More', icon: <Icons.MoreHorizontal size={20} color="#000" />},
] as const;

// Screens that push onto a stack as standalone FLOW pages (details, chat,
// payment, forms) own the full screen and often have bottom-edge controls of
// their own — the floating FAB would hover over them and steal taps (e.g. it
// covered the dispute-chat Send button at the bottom-right). Hide the whole
// FAB (plus its backdrop) on those. Section pages — every stack root, plus the
// Escrow links page (PaymentLinks) and Profile — keep the FAB for quick tab
// jumps, since they have no competing bottom-right controls.
const FAB_HIDDEN_FLOW_SCREENS = new Set([
  'TransactionDetail', 'DisputeDetail', 'Payment', 'CreatePaymentLink', 'Kyc',
  'Notifications', 'Settings', 'TrustScore', 'MockFlow', 'About', 'NotFound',
]);

function FloatingTabBar({state, navigation}: any) {
  const [open, setOpen] = useState(false);
  const busyRef = useRef(false);
  const progress = useRef(new Animated.Value(0)).current;
  const {user} = useAuth();
  const escrowKycOk = isKycVerified(user);

  // Resolve the active FAB item from both the tab and its nested stack state,
  // so Profile (not More) highlights when the More stack is showing Profile,
  // and the Escrow item highlights on the Escrow Links / create pages.
  const activeTabState = state?.routes?.[state?.index ?? 0]?.state;
  const activeRoute = state?.routes?.[state?.index ?? 0]?.name;
  const activeNested = activeTabState?.routes?.[activeTabState?.index ?? 0]?.name;
  const activeKey =
    activeNested === 'Profile' ? 'Profile'
    : (activeNested === 'PaymentLinks' || activeNested === 'CreatePaymentLink') ? 'Escrow'
    : activeRoute;

  const isPushedScreen = activeNested != null && FAB_HIDDEN_FLOW_SCREENS.has(activeNested);
  if (isPushedScreen) return null;

  const toggle = () => {
    if (busyRef.current) return; // ignore taps during the close-then-navigate window
    const next = !open;
    setOpen(next);
    Animated.spring(progress, {
      toValue: next ? 1 : 0,
      useNativeDriver: true,
      friction: 7,
      tension: 60,
    }).start();
  };

  // Resets the More stack to [MoreMenu, screen] so back navigation never
  // lands on intermediate screens (Kyc, TrustScore, etc.).
  const resetMoreTo = (screen: string) => {
    resetMoreStackTo(navigation, screen);
  };

  const go = (name: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    if (open) {
      setOpen(false);
      Animated.spring(progress, {toValue: 0, useNativeDriver: true, friction: 7, tension: 60}).start();
    }
    // Small delay so the reveal animation starts before the screen switches
    setTimeout(() => {
      // Always route to each menu's default (root) page. Targeting the nested
      // screen pops the stack back to it, so re-tapping a menu item never leaves
      // you stranded on a detail page inside that section.
      switch (name) {
        case 'Transactions':
          // pop: true — v7 idiom to pop back to an existing screen in the stack
          navigation?.navigate('Transactions', {screen: 'TransactionsList', pop: true});
          break;
        case 'Escrow':
          // Escrow routes to the Escrow Links page only after the user has completed
          // KYC (BVN + payout bank). Before that, show the KYC screen so they cannot
          // verify/accept payment links prematurely — mirrors the Dashboard gating.
          resetMoreTo(escrowKycOk ? 'PaymentLinks' : 'Kyc');
          break;
        case 'Disputes':
          navigation?.navigate('Disputes', {screen: 'DisputesList', pop: true});
          break;
        case 'Profile':
          // Profile lives inside the More stack — reset the stack and open it
          resetMoreTo('Profile');
          break;
        case 'More':
          // Always reset the More stack to its menu so every option is reachable
          navigation?.navigate('More', {screen: 'MoreMenu', pop: true});
          break;
        default: // Home
          navigation?.navigate('Home');
      }
      busyRef.current = false;
    }, open ? 120 : 0);
  };

  // Balanced hamburger → X morph: the menu lines rotate out while the close
  // cross rotates in, both settling at the same angle so the icon stays centered.
  const fabMenuOpacity = progress.interpolate({inputRange: [0, 1], outputRange: [1, 0]});
  const fabMenuRotate = progress.interpolate({inputRange: [0, 1], outputRange: ['0deg', '90deg']});
  const fabCloseOpacity = progress.interpolate({inputRange: [0, 1], outputRange: [0, 1]});
  const fabCloseRotate = progress.interpolate({inputRange: [0, 1], outputRange: ['-90deg', '0deg']});
  const fabScale = progress.interpolate({inputRange: [0, 1], outputRange: [1, 1.08]});
  const itemOpacity = progress.interpolate({inputRange: [0, 1], outputRange: [0, 1]});
  const itemTranslate = progress.interpolate({inputRange: [0, 1], outputRange: [24, 0]});
  const backdropOpacity = progress.interpolate({inputRange: [0, 1], outputRange: [0, 0.55]});

  return (
    <View style={fabStyles.wrap} pointerEvents="box-none">
      {/* Full-screen dim backdrop to dismiss */}
      <Animated.View
        style={[fabStyles.backdrop, {opacity: backdropOpacity}]}
        pointerEvents={open ? 'auto' : 'none'}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}>
        <Pressable
          style={fabStyles.backdropPress}
          onPress={toggle}
          accessibilityRole="button"
          accessibilityLabel="Close navigation menu"
        />
      </Animated.View>

      {/* FAB cluster anchored bottom-right; the App-level SafeAreaView 'bottom'
          edge already keeps it off the home indicator */}
      <View style={[fabStyles.cluster, fabStyles.clusterBottom]} pointerEvents="box-none">
        {/* Revealed items */}
        <Animated.View
          style={[fabStyles.items, {opacity: itemOpacity, transform: [{translateY: itemTranslate}]}]}
          pointerEvents={open ? 'auto' : 'none'}
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
          accessibilityViewIsModal={open}>
          {FAB_ITEMS.map(item => {
            const isActive = item.name === activeKey;
            return (
              <TouchableOpacity
                key={item.name}
                style={fabStyles.item}
                onPress={() => go(item.name)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Navigate to ${item.label}`}
                accessibilityHint={`Opens the ${item.label} screen`}>
                <View style={[fabStyles.itemChip, isActive && fabStyles.itemChipActive]}>
                  <Text style={[fabStyles.itemLabel, isActive && fabStyles.itemLabelActive]}>{item.label}</Text>
                </View>
                <View style={[fabStyles.itemCircle, isActive && fabStyles.itemCircleActive]}>
                  {React.cloneElement(item.icon, {
                    color: isActive ? '#000' : Colors.accent,
                    size: 20,
                  })}
                </View>
              </TouchableOpacity>
            );
          })}
        </Animated.View>

        {/* Main FAB */}
        <TouchableOpacity
          style={fabStyles.fab}
          onPress={toggle}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={open ? 'Close navigation menu' : 'Open navigation menu'}
          accessibilityHint="Shows or hides the navigation options"
          accessibilityState={{expanded: open}}>
          <Animated.View style={{transform: [{scale: fabScale}]}}>
            <View style={fabStyles.fabIconWrap}>
              <Animated.View style={[fabStyles.fabIconAbs, {opacity: fabMenuOpacity, transform: [{rotate: fabMenuRotate}]}]}>
                <Icons.Menu size={24} color="#000" />
              </Animated.View>
              <Animated.View style={[fabStyles.fabIconAbs, {opacity: fabCloseOpacity, transform: [{rotate: fabCloseRotate}]}]}>
                <Icons.X size={24} color="#000" />
              </Animated.View>
            </View>
          </Animated.View>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const fabStyles = StyleSheet.create({
  clusterBottom: {paddingBottom: 16},
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#000',
  },
  backdropPress: {flex: 1},
  cluster: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    paddingRight: 20,
  },
  items: {
    marginBottom: 12,
    alignItems: 'flex-end',
    gap: 12,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  itemChip: {
    backgroundColor: 'rgba(13,17,23,0.92)',
    borderWidth: 1,
    borderColor: Colors.dark.border,
    borderRadius: Radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  itemChipActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  itemLabel: {
    color: Colors.dark.text,
    fontSize: FontSize.sm,
    fontWeight: '600',
  },
  itemLabelActive: {
    color: '#000',
  },
  itemCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.border,
    justifyContent: 'center',
    alignItems: 'center',
    ...Shadow.sm,
  },
  itemCircleActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  fab: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: Colors.accent,
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: {width: 0, height: 6},
  },
  fabIconWrap: {
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fabIconAbs: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
});

export default function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
      }}
      // Android back at a tab root returns to the previously viewed tab (not the
      // first route / app exit), so "previous screen" stays reachable everywhere.
      backBehavior="history"
      // bottom-tabs CALLS `tabBar(props)` directly (BottomTabView), so it must stay a
      // render function returning an element — passing the component type breaks hooks.
      // The eslint rule's suggestion (pass the component itself) doesn't fit this API.
      // eslint-disable-next-line react/no-unstable-nested-components
      tabBar={props => <FloatingTabBar {...props} />}>
      <Tab.Screen name="Home" component={DashboardScreen} />
      <Tab.Screen name="Transactions" component={TransactionStackScreen} />
      <Tab.Screen name="Disputes" component={DisputeStackScreen} />
      <Tab.Screen name="More" component={MoreStackScreen} />
    </Tab.Navigator>
  );
}
