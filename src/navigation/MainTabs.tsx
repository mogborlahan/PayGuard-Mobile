import React from 'react';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {View, Text, StyleSheet, TouchableOpacity} from 'react-native';
import {
  MainTabParamList,
  TxnStackParamList,
  DisputeStackParamList,
  MoreStackParamList,
} from '../types';
import {Colors, Spacing, FontSize} from '../theme';

import {Icons} from '../icons';

import DashboardScreen from '../screens/home/DashboardScreen';
import TransactionsScreen from '../screens/transactions/TransactionsScreen';
import TransactionDetailScreen from '../screens/transactions/TransactionDetailScreen';
import EscrowCreationScreen from '../screens/transactions/EscrowCreationScreen';
import DisputesScreen from '../screens/disputes/DisputesScreen';
import DisputeDetailScreen from '../screens/disputes/DisputeDetailScreen';
import ContractsScreen from '../screens/contracts/ContractsScreen';
import PaymentLinksScreen from '../screens/payments/PaymentLinksScreen';
import CreatePaymentLinkScreen from '../screens/payments/CreatePaymentLinkScreen';
import KycScreen from '../screens/kyc/KycScreen';
import NotificationsScreen from '../screens/notifications/NotificationsScreen';
import SettingsScreen from '../screens/settings/SettingsScreen';
import ProfileScreen from '../screens/settings/ProfileScreen';
import TrustScoreScreen from '../screens/TrustScoreScreen';
import MockFlowScreen from '../screens/MockFlowScreen';
import AboutScreen from '../screens/about/AboutScreen';
import NotFoundScreen from '../screens/NotFoundScreen';

const Tab = createBottomTabNavigator<MainTabParamList>();
const TxnStack = createNativeStackNavigator<TxnStackParamList>();
const DisputeStack = createNativeStackNavigator<DisputeStackParamList>();
const MoreStack = createNativeStackNavigator<MoreStackParamList>();

function TabIcon({name, focused}: {name: string; focused: boolean}) {
  const color = focused ? Colors.accent : '#8b949e';
  const size = 22;
  switch (name) {
    case 'Home':         return <Icons.Dashboard size={size} color={color} />;
    case 'Transactions': return <Icons.Transactions size={size} color={color} />;
    case 'Disputes':     return <Icons.Disputes size={size} color={color} />;
    case 'More':         return <Icons.Menu size={size} color={color} />;
    default:             return <Icons.Dashboard size={size} color={color} />;
  }
}

function TransactionStackScreen() {
  return (
    <TxnStack.Navigator screenOptions={{headerShown: false}}>
      <TxnStack.Screen name="TransactionsList" component={TransactionsScreen} />
      <TxnStack.Screen name="TransactionDetail" component={TransactionDetailScreen} />
      <TxnStack.Screen name="CreateEscrow" component={EscrowCreationScreen} />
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
  return (
    <MoreStack.Navigator screenOptions={{headerShown: false}}>
      <MoreStack.Screen name="MoreMenu" component={MoreMenuScreen} />
      <MoreStack.Screen name="Contracts" component={ContractsScreen} />
      <MoreStack.Screen name="PaymentLinks" component={PaymentLinksScreen} />
      <MoreStack.Screen name="CreatePaymentLink" component={CreatePaymentLinkScreen} />
      <MoreStack.Screen name="Kyc" component={KycScreen} />
      <MoreStack.Screen name="Notifications" component={NotificationsScreen} />
      <MoreStack.Screen name="Settings" component={SettingsScreen} />
      <MoreStack.Screen name="Profile" component={ProfileScreen} />
      <MoreStack.Screen name="TrustScore" component={TrustScoreScreen} />
      <MoreStack.Screen name="MockFlow" component={MockFlowScreen} />
      <MoreStack.Screen name="About" component={AboutScreen} />
      <MoreStack.Screen name="NotFound" component={NotFoundScreen} />
    </MoreStack.Navigator>
  );
}

function MoreMenuScreen({navigation}: any) {
  const menuItems = [
    {title: 'Contracts', route: 'Contracts'},
    {title: 'Payment Links', route: 'PaymentLinks'},
    {title: 'Trust Profile', route: 'TrustScore'},
    {title: 'KYC Verification', route: 'Kyc'},
    {title: 'Mock Flow (E2E)', route: 'MockFlow'},
    {title: 'Notifications', route: 'Notifications'},
    {title: 'Profile', route: 'Profile'},
    {title: 'Settings', route: 'Settings'},
    {title: 'About', route: 'About'},
  ];

  return (
    <View style={moreStyles.container}>
      <Text style={moreStyles.title}>More</Text>
      {menuItems.map((item, i) => (
        <TouchableOpacity key={i} style={moreStyles.menuItem} onPress={() => navigation.navigate(item.route)} activeOpacity={0.6}>
          <Text style={moreStyles.menuText}>{item.title}</Text>
          <Text style={moreStyles.arrow}>›</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const moreStyles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000', padding: 16},
  title: {fontSize: 28, fontWeight: '700', color: '#e6edf3', marginBottom: 20, marginTop: 10},
  menuItem: {flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: Colors.dark.border},
  menuText: {flex: 1, fontSize: 16, color: '#e6edf3'},
  arrow: {fontSize: 20, color: '#8b949e'},
});

export default function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={({route}) => ({
        headerShown: false,
        tabBarIcon: ({focused}) => <TabIcon name={route.name} focused={focused} />,
        tabBarActiveTintColor: Colors.accent,
        tabBarInactiveTintColor: '#8b949e',
        tabBarStyle: {backgroundColor: '#0d1117', borderTopColor: '#30363d', paddingBottom: 4, height: 60},
        tabBarLabelStyle: {fontSize: 11, fontWeight: '600'},
      })}>
      <Tab.Screen name="Home" component={DashboardScreen} options={{tabBarLabel: 'Home'}} />
      <Tab.Screen name="Transactions" component={TransactionStackScreen} options={{tabBarLabel: 'Transactions'}} />
      <Tab.Screen name="Disputes" component={DisputeStackScreen} options={{tabBarLabel: 'Disputes'}} />
      <Tab.Screen name="More" component={MoreStackScreen} options={{tabBarLabel: 'More'}} />
    </Tab.Navigator>
  );
}
