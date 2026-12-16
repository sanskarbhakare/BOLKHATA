import {
  BarChart3,
  BookUser,
  Boxes,
  History,
  IndianRupee,
  LayoutDashboard,
  Lightbulb,
  Mic,
  ReceiptIndianRupee,
  Settings,
  ShoppingBag,
  Sun,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { ShopLanguage } from '../design-system';

export type NavGroup = 'primary' | 'ledger' | 'insights';

export interface AppRouteConfig {
  id: string;
  path: string;
  label: string;
  shortLabel: string;
  group: NavGroup;
  icon: LucideIcon;
  emptyEmoji: string;
  headline: string;
  description: string;
  voicePrompt: Record<ShopLanguage, string>;
  primaryActionLabel: string;
}

export const APP_ROUTES: AppRouteConfig[] = [
  {
    id: 'voice',
    path: '/',
    label: 'Voice Assistant',
    shortLabel: 'Voice',
    group: 'primary',
    icon: Mic,
    emptyEmoji: '🎙️',
    headline: 'Speak naturally in Marathi, Hindi, or English',
    description:
      'Record sales, purchases, expenses, or customer udhaar just by speaking—Dukaan AI turns your voice into clean entries.',
    voicePrompt: {
      en: '“Add 20 packets Parle-G to stock at 5 rupees each”',
      mr: '“पार्ले-जी चे २० पुडे ५ रुपये दराने स्टॉक मध्ये टाका”',
      hi: '“पार्ले-जी के 20 पैकेट 5 रुपये के भाव से स्टॉक में जोड़ो”',
    },
    primaryActionLabel: 'Start listening',
  },
  {
    id: 'today',
    path: '/today',
    label: 'Today',
    shortLabel: 'Today',
    group: 'primary',
    icon: Sun,
    emptyEmoji: '☀️',
    headline: 'Today at a glance',
    description: 'Check today’s sales, estimated profit, and pending khata in one quick view.',
    voicePrompt: {
      en: '“How much did I earn today?”',
      mr: '“आज किती कमाई झाली?”',
      hi: '“आज मेरी कितनी कमाई हुई?”',
    },
    primaryActionLabel: 'Speak an entry',
  },
  {
    id: 'dashboard',
    path: '/dashboard',
    label: 'Dashboard',
    shortLabel: 'Dashboard',
    group: 'primary',
    icon: LayoutDashboard,
    emptyEmoji: '👋',
    headline: 'Your shop overview',
    description: 'Track daily cashflow, stock health, and voice entries from one calm screen.',
    voicePrompt: {
      en: '“Sold 2 kg sugar and 1 litre oil for 260 rupees”',
      mr: '“दोन किलो साखर आणि एक लिटर तेल २६० रुपयांना विकले”',
      hi: '“दो किलो चीनी और एक लीटर तेल 260 रुपये में बेचा”',
    },
    primaryActionLabel: 'Speak an entry',
  },
  {
    id: 'billing',
    path: '/billing',
    label: 'Smart Billing',
    shortLabel: 'Billing',
    group: 'primary',
    icon: ReceiptIndianRupee,
    emptyEmoji: '🧾',
    headline: 'Fast bills ready for WhatsApp & UPI',
    description:
      'Create itemized customer bills by voice or tap, add your UPI QR, and share crisp digital receipts in seconds.',
    voicePrompt: {
      en: '“Make a bill for Patil ji: 5 kg atta and 1 kg toor dal”',
      mr: '“पाटील काकांचे बिल बनवा: ५ किलो आटा आणि १ किलो तूर डाळ”',
      hi: '“शर्मा जी का बिल बनाओ: 5 किलो आटा और 1 किलो तूर दाल”',
    },
    primaryActionLabel: 'Create first bill',
  },
  {
    id: 'sales',
    path: '/sales',
    label: 'Sales',
    shortLabel: 'Sales',
    group: 'ledger',
    icon: IndianRupee,
    emptyEmoji: '🛒',
    headline: 'Every sale recorded cleanly',
    description:
      'Cash, UPI, and customer credit sales will appear here as soon as you speak or add your first transaction.',
    voicePrompt: {
      en: '“Cash sale 450 rupees to Sunita tai”',
      mr: '“सुनीता ताईंना ४५० रुपयांची रोख विक्री”',
      hi: '“सुनीता जी को 450 रुपये की नकद बिक्री”',
    },
    primaryActionLabel: 'Record a sale',
  },
  {
    id: 'purchases',
    path: '/purchases',
    label: 'Purchases',
    shortLabel: 'Purchases',
    group: 'ledger',
    icon: ShoppingBag,
    emptyEmoji: '📦',
    headline: 'Supplier bills & restocking',
    description:
      'Keep track of wholesale purchases, distributor payments, and incoming stock without flipping through paper registers.',
    voicePrompt: {
      en: '“Bought 50 kg Basmati rice from Metro Wholesalers for 4,200 rupees”',
      mr: '“मेट्रो होलसेल कडून ५० किलो बासमती तांदूळ ४,२०० रुपयांना घेतला”',
      hi: '“मेट्रो होलसेल से 50 किलो बासमती चावल 4,200 रुपये में खरीदा”',
    },
    primaryActionLabel: 'Log a purchase',
  },
  {
    id: 'expenses',
    path: '/expenses',
    label: 'Expenses',
    shortLabel: 'Expenses',
    group: 'ledger',
    icon: Wallet,
    emptyEmoji: '💸',
    headline: 'Shop expenses under control',
    description:
      'Log rent, electricity, staff wages, transport, and daily chai-pani expenses so your real profit is always clear.',
    voicePrompt: {
      en: '“Paid 1,800 rupees electricity bill by UPI”',
      mr: '“वीज बिल १,८०० रुपये यूपीआयने भरले”',
      hi: '“बिजली का बिल 1,800 रुपये यूपीआई से दिया”',
    },
    primaryActionLabel: 'Add an expense',
  },
  {
    id: 'inventory',
    path: '/inventory',
    label: 'Inventory',
    shortLabel: 'Stock',
    group: 'ledger',
    icon: Boxes,
    emptyEmoji: '🏪',
    headline: 'Know what is on your shelves',
    description:
      'Monitor item quantities, low-stock alerts, and MRP pricing across groceries, dairy, snacks, and household essentials.',
    voicePrompt: {
      en: '“Check how much Fortune oil is left in stock”',
      mr: '“फॉर्च्युन तेलाचे किती पॅकेट शिल्लक आहेत?”',
      hi: '“फॉर्च्यून तेल के कितने पैकेट स्टॉक में बचे हैं?”',
    },
    primaryActionLabel: 'Add first item',
  },
  {
    id: 'khata',
    path: '/khata',
    label: 'Khata / Udhaar',
    shortLabel: 'Khata',
    group: 'ledger',
    icon: BookUser,
    emptyEmoji: '📒',
    headline: 'Track customer udhaar with zero guesswork',
    description:
      'Keep clear customer balances, record credit sales and repayments, and send polite WhatsApp reminders.',
    voicePrompt: {
      en: '“Ramesh took 300 rupees groceries on udhaar”',
      mr: '“रमेशने ३०० रुपयांचा माल उधार घेतला”',
      hi: '“रमेश ने 300 रुपये का सामान उधार लिया”',
    },
    primaryActionLabel: 'Add customer',
  },
  {
    id: 'history',
    path: '/history',
    label: 'History',
    shortLabel: 'History',
    group: 'ledger',
    icon: History,
    emptyEmoji: '📜',
    headline: 'Every saved entry with source & transcript',
    description:
      'Review voice, typed, and manual transactions with original transcripts, timestamps, and instant Undo or Edit.',
    voicePrompt: {
      en: '“Sold 2 kg sugar for 90 rupees”',
      mr: '“२ किलो साखर ९० रुपयांना विकली”',
      hi: '“2 किलो चीनी 90 रुपये में बेची”',
    },
    primaryActionLabel: 'Record by voice',
  },
  {
    id: 'reports',
    path: '/reports',
    label: 'Reports',
    shortLabel: 'Reports',
    group: 'insights',
    icon: BarChart3,
    emptyEmoji: '📊',
    headline: 'Clear daily & monthly summaries',
    description:
      'See profit trends, top-selling products, UPI vs cash split, and GST-ready summaries in plain language.',
    voicePrompt: {
      en: '“Show me this week’s total profit”',
      mr: '“या आठवड्याचा एकूण नफा दाखवा”',
      hi: '“इस हफ्ते का कुल मुनाफा दिखाओ”',
    },
    primaryActionLabel: 'Preview report layout',
  },
  {
    id: 'advisor',
    path: '/advisor',
    label: 'AI Advisor',
    shortLabel: 'Advisor',
    group: 'insights',
    icon: Lightbulb,
    emptyEmoji: '💡',
    headline: 'Practical tips for your shop',
    description:
      'Get timely restock reminders, festival demand tips, and margin advice in Marathi, Hindi, or English.',
    voicePrompt: {
      en: '“Which items should I restock before the weekend?”',
      mr: '“शनिवार-रविवार आधी कोणता माल भरून ठेवू?”',
      hi: '“वीकेंड से पहले कौन सा सामान ज़्यादा मंगाऊं?”',
    },
    primaryActionLabel: 'Ask a question',
  },
  {
    id: 'settings',
    path: '/settings',
    label: 'Settings',
    shortLabel: 'Settings',
    group: 'insights',
    icon: Settings,
    emptyEmoji: '⚙️',
    headline: 'Shop preferences & backend setup',
    description:
      'Manage your display theme, language preference, environment readiness, and shared design system primitives.',
    voicePrompt: {
      en: '“Switch language to Marathi”',
      mr: '“भाषा मराठी करा”',
      hi: '“भाषा हिंदी करो”',
    },
    primaryActionLabel: 'Check setup status',
  },
];

export const NAV_GROUPS: { id: NavGroup; label: string }[] = [
  { id: 'primary', label: 'Everyday' },
  { id: 'ledger', label: 'Shop ledger' },
  { id: 'insights', label: 'Insights & setup' },
];

export const MOBILE_PRIMARY_TAB_IDS = ['voice', 'today', 'khata', 'inventory'] as const;

export function getRouteByPath(pathname: string): AppRouteConfig {
  if (pathname === '/voice') {
    return APP_ROUTES[0];
  }
  return APP_ROUTES.find((route) => route.path === pathname) ?? APP_ROUTES[0];
}
