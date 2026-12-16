export const colorTokens = {
  brand: {
    navy: '#101828',
    navyElevated: '#162033',
    navySubtle: '#1D2939',
    emerald: '#10B981',
    emeraldHover: '#059669',
    emeraldDeep: '#047857',
  },
  light: {
    background: '#F8FAFC',
    surface: '#FFFFFF',
    subtle: '#F1F5F9',
    border: '#E2E8F0',
    heading: '#101828',
    text: '#1E293B',
    secondary: '#64748B',
  },
  dark: {
    background: '#101828',
    surface: '#162033',
    subtle: '#1D2939',
    border: '#263449',
    heading: '#F8FAFC',
    text: '#E2E8F0',
    secondary: '#94A3B8',
  },
  semantic: {
    success: '#10B981',
    warning: '#D97706',
    danger: '#DC2626',
    info: '#2563EB',
  },
} as const;

export const typographyTokens = {
  fontSans: '"Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif',
  fontMono: '"JetBrains Mono", ui-monospace, monospace',
  scale: {
    display: { size: '2rem', lineHeight: '1.15', weight: 800, label: 'Display / Greeting' },
    h1: { size: '1.5rem', lineHeight: '1.25', weight: 700, label: 'Page Heading' },
    h2: { size: '1.125rem', lineHeight: '1.35', weight: 700, label: 'Section Title' },
    body: { size: '0.9375rem', lineHeight: '1.6', weight: 400, label: 'Body Copy' },
    caption: { size: '0.8125rem', lineHeight: '1.45', weight: 500, label: 'Helper / Meta' },
    metric: { size: '1.75rem', lineHeight: '1.1', weight: 700, label: 'Tabular Metric' },
  },
} as const;

export const spacingTokens = {
  touchTargetMin: '44px',
  cardPaddingSm: '16px',
  cardPaddingMd: '20px',
  cardPaddingLg: '24px',
  gridGap: '16px',
  sectionGap: '24px',
} as const;

export const radiusTokens = {
  control: '14px',
  card: '20px',
  cardLarge: '24px',
  pill: '9999px',
} as const;
