/**
 * Theme, Palette, Accent & Button Customization Engine.
 *
 * Persisted local preferences (safe defaults when keys do not exist):
 *   - 'yrn.theme':        'light' | 'dark' | 'system'
 *   - 'yrn.palette':      'default' | 'dusty-purple' | 'forest-cream' | 'navy-sand'
 *   - 'yrn.accent':       preset id | 'custom' | 'palette'
 *   - 'yrn.accentCustom': '#rrggbb'
 *   - 'yrn.buttonColors': JSON map { [buttonId]: { bg: '#rrggbb', text: '#rrggbb' | null } }
 */

const MODE_KEY = 'yrn.theme';
const PALETTE_KEY = 'yrn.palette';
const ACCENT_KEY = 'yrn.accent';
const CUSTOM_KEY = 'yrn.accentCustom';
const BUTTONS_KEY = 'yrn.buttonColors';
const CACHE_PREFIX = 'yrn.accentCache.';
const THEME_CACHE_PREFIX = 'yrn.themeVarsCache.';

const MODES = ['light', 'dark', 'system'];

export const DEFAULT_ACCENT = 'indigo';
export const DEFAULT_PALETTE = 'default';

export const ACCENT_PRESETS = [
  { id: 'indigo', label: 'Studio Indigo', light: '#5b47e6', dark: '#8b7eff' },
  { id: 'teal', label: 'Calm Teal', light: '#0f766e', dark: '#2dd4bf' },
  { id: 'cobalt', label: 'Crisp Blue', light: '#1d4ed8', dark: '#60a5fa' },
  { id: 'rose', label: 'Dusk Rose', light: '#be185d', dark: '#f472b6' },
  { id: 'amber', label: 'Warm Ochre', light: '#b45309', dark: '#fbbf24' },
  { id: 'graphite', label: 'Neutral Slate', light: '#334155', dark: '#94a3b8' },
];

/**
 * Three complete coordinated built-in color palettes plus Classic Neutral.
 * Supplied brand HEX values are preserved verbatim without approximation.
 */
export const COLOR_PALETTES = [
  {
    id: 'default',
    label: 'Classic Neutral',
    subtitle: 'Restrained cool slate foundation',
    exactColors: Object.freeze({ neutral: '#F6F7F9', accent: '#5B47E6', dark: '#0C0E12' }),
    swatches: Object.freeze(['#F6F7F9', '#5B47E6', '#0C0E12']),
    accent: { light: '#5b47e6', dark: '#8b7eff' },
    surfaces: { light: '#ffffff', dark: '#14171f' },
    light: {},
    dark: {},
  },
  {
    id: 'dusty-purple',
    label: 'Dusty Purple',
    subtitle: 'Charcoal #2B2B2E · Dusty Purple #6B5B7B · Gold #F2C14E',
    exactColors: Object.freeze({ charcoal: '#2B2B2E', primary: '#6B5B7B', secondary: '#F2C14E' }),
    swatches: Object.freeze(['#2B2B2E', '#6B5B7B', '#F2C14E']),
    accent: { light: '#6B5B7B', dark: '#6B5B7B' },
    buttonBg: { light: '#F2C14E', dark: '#F2C14E' },
    buttonFg: { light: '#2B2B2E', dark: '#2B2B2E' },
    surfaces: { light: '#f4f0fa', dark: '#3c3248' },
    light: {
      '--bg': '#efeaf4',
      '--workspace-bg': 'linear-gradient(to bottom right, #efeaf4 0%, #efeaf4 49.85%, #d6cce2 50.15%, #d6cce2 100%)',
      '--bg-elevated': 'rgba(246, 242, 251, 0.94)',
      '--bg-text': '#2B2B2E',
      '--bg-text-secondary': '#454150',
      '--bg-text-muted': '#575264',
      '--bg-heading': '#6a4802',
      '--bg-heading-sm': '#6a4802',
      '--heading-color': '#6a4802',
      '--sidebar-bg': 'rgba(225, 217, 236, 0.94)',
      '--sidebar-border': 'rgba(107, 91, 123, 0.28)',
      '--sidebar-shadow': '4px 0 22px -10px rgba(43, 43, 46, 0.16)',
      '--sidebar-text': '#2B2B2E',
      '--sidebar-text-secondary': '#454150',
      '--sidebar-text-muted': '#4e495a',
      '--sidebar-hover': 'rgba(107, 91, 123, 0.14)',
      '--surface': 'rgba(246, 242, 251, 0.88)',
      '--surface-elevated': 'rgba(250, 247, 253, 0.97)',
      '--surface-hover': 'rgba(235, 227, 245, 0.92)',
      '--surface-muted': 'rgba(107, 91, 123, 0.12)',
      '--surface-sunken': 'rgba(107, 91, 123, 0.18)',
      '--input-bg': 'rgba(248, 245, 252, 0.92)',
      '--border': 'rgba(181, 134, 23, 0.45)',
      '--border-subtle': 'rgba(107, 91, 123, 0.16)',
      '--border-strong': 'rgba(107, 91, 123, 0.45)',
      '--glass-bg': 'rgba(239, 234, 244, 0.88)',
      '--glass-border': 'rgba(218, 168, 52, 0.52)',
      '--glass-glow-border': 'rgba(218, 168, 52, 0.65)',
      '--glass-glow-shadow': '0 0 22px -5px rgba(242, 193, 78, 0.30)',
      '--shadow-card': '0 10px 28px -8px rgba(43, 43, 46, 0.14), inset 0 1px 0 rgba(242, 193, 78, 0.22)',
      '--text': '#2B2B2E',
      '--text-secondary': '#454150',
      '--text-muted': '#524d5f',
      '--text-inverse': '#efeaf4',
      '--secondary': '#F2C14E',
      '--secondary-ink': '#6a4802',
      '--secondary-contrast': '#2B2B2E',
      '--secondary-soft': 'rgba(242, 193, 78, 0.24)',
      '--secondary-border': 'rgba(181, 134, 23, 0.44)',
      '--chart-2': '#6B5B7B',
      '--chart-3': '#F2C14E',
      '--chart-4': '#d97706',
    },
    dark: {
      '--bg': '#2B2B2E',
      '--workspace-bg': 'linear-gradient(to bottom right, #2B2B2E 0%, #2B2B2E 49.85%, #6B5B7B 50.15%, #6B5B7B 100%)',
      '--bg-elevated': 'rgba(43, 43, 46, 0.94)',
      '--bg-text': '#eadab0',
      '--bg-text-secondary': '#d8c69b',
      '--bg-text-muted': '#c8b58a',
      '--bg-heading': '#F2C14E',
      '--bg-heading-sm': '#F2C14E',
      '--heading-color': '#F2C14E',
      '--sidebar-bg': 'rgba(30, 29, 34, 0.94)',
      '--sidebar-border': 'rgba(242, 193, 78, 0.22)',
      '--sidebar-shadow': '6px 0 26px -10px rgba(0, 0, 0, 0.56)',
      '--sidebar-text': '#eadab0',
      '--sidebar-text-secondary': '#d4c297',
      '--sidebar-text-muted': '#b8a682',
      '--sidebar-hover': 'rgba(107, 91, 123, 0.30)',
      '--surface': 'rgba(60, 50, 72, 0.88)',
      '--surface-elevated': 'rgba(50, 42, 61, 0.96)',
      '--surface-hover': 'rgba(78, 65, 93, 0.90)',
      '--surface-muted': 'rgba(52, 43, 63, 0.82)',
      '--surface-sunken': 'rgba(31, 28, 37, 0.86)',
      '--input-bg': 'rgba(33, 30, 39, 0.85)',
      '--border': 'rgba(242, 193, 78, 0.34)',
      '--border-subtle': 'rgba(242, 193, 78, 0.16)',
      '--border-strong': 'rgba(242, 193, 78, 0.54)',
      '--glass-bg': 'rgba(43, 43, 46, 0.84)',
      '--glass-border': 'rgba(242, 193, 78, 0.36)',
      '--glass-glow-border': 'rgba(242, 193, 78, 0.46)',
      '--glass-glow-shadow': '0 0 24px -5px rgba(242, 193, 78, 0.24)',
      '--shadow-card': '0 14px 34px -10px rgba(0, 0, 0, 0.46), inset 0 1px 0 rgba(242, 193, 78, 0.14)',
      '--text': '#eadab0',
      '--text-secondary': '#d8c69b',
      '--text-muted': '#c8b58a',
      '--text-inverse': '#2B2B2E',
      '--secondary': '#F2C14E',
      '--secondary-ink': '#F2C14E',
      '--secondary-contrast': '#2B2B2E',
      '--secondary-soft': 'rgba(242, 193, 78, 0.20)',
      '--secondary-border': 'rgba(242, 193, 78, 0.42)',
      '--chart-2': '#b19fc4',
      '--chart-3': '#F2C14E',
      '--chart-4': '#f5b041',
    },
    roles: {
      light: {
        '--btn-primary-bg': '#F2C14E',
        '--btn-primary-hover': '#e5b33e',
        '--btn-primary-active': '#d6a430',
        '--btn-primary-fg': '#2B2B2E',
        '--btn-primary-border': 'rgba(43, 43, 46, 0.18)',
        '--focus-ring-fill': '#6B5B7B',
        '--focus-ring-track': 'rgba(107, 91, 123, 0.26)',
        '--focus-ring-border': 'rgba(242, 193, 78, 0.48)',
        '--focus-dial-bg': 'rgba(246, 242, 251, 0.94)',
        '--focus-dial-border': 'rgba(107, 91, 123, 0.28)',
        '--focus-dial-text': '#6a4802',
        '--focus-dial-label': '#4e435d',
        '--bubble-bg': 'rgba(107, 91, 123, 0.14)',
        '--bubble-fg': '#3c2e4a',
        '--bubble-border': 'rgba(218, 168, 52, 0.48)',
        '--sidebar-active-bg': 'rgba(107, 91, 123, 0.16)',
        '--sidebar-active-fg': '#5e3f02',
        '--sidebar-indicator': '#F2C14E',
        '--accent-ink': '#6a4802',
        '--accent-soft': 'rgba(242, 193, 78, 0.24)',
        '--accent-mid': 'rgba(242, 193, 78, 0.34)',
        '--accent-border': 'rgba(181, 134, 23, 0.56)',
        '--filter-active-bg': 'rgba(107, 91, 123, 0.16)',
        '--filter-active-fg': '#5e3f02',
        '--filter-active-border': 'rgba(181, 134, 23, 0.56)',
        '--banner-bg': 'rgba(246, 242, 251, 0.94)',
        '--banner-fg': '#2B2B2E',
        '--banner-border': 'rgba(180, 83, 9, 0.42)',
        '--banner-icon': '#8a4306',
      },
      dark: {
        '--btn-primary-bg': '#F2C14E',
        '--btn-primary-hover': '#e5b33e',
        '--btn-primary-active': '#d6a430',
        '--btn-primary-fg': '#2B2B2E',
        '--btn-primary-border': 'transparent',
        '--focus-ring-fill': '#8d79a1',
        '--focus-ring-track': 'rgba(107, 91, 123, 0.54)',
        '--focus-ring-border': 'rgba(242, 193, 78, 0.48)',
        '--focus-dial-bg': 'rgba(43, 43, 46, 0.90)',
        '--focus-dial-border': 'rgba(242, 193, 78, 0.36)',
        '--focus-dial-text': '#F2C14E',
        '--focus-dial-label': '#eadab0',
        '--bubble-bg': 'rgba(54, 45, 66, 0.82)',
        '--bubble-fg': '#F2C14E',
        '--bubble-border': 'rgba(242, 193, 78, 0.42)',
        '--sidebar-active-bg': 'rgba(107, 91, 123, 0.48)',
        '--sidebar-active-fg': '#F2C14E',
        '--sidebar-indicator': '#F2C14E',
        '--accent-ink': '#F2C14E',
        '--accent-soft': 'rgba(242, 193, 78, 0.16)',
        '--accent-mid': 'rgba(242, 193, 78, 0.26)',
        '--accent-border': 'rgba(242, 193, 78, 0.44)',
        '--filter-active-bg': 'rgba(60, 50, 72, 0.92)',
        '--filter-active-fg': '#F2C14E',
        '--filter-active-border': 'rgba(242, 193, 78, 0.56)',
        '--banner-bg': 'rgba(50, 42, 61, 0.95)',
        '--banner-fg': '#eadab0',
        '--banner-border': 'rgba(251, 191, 36, 0.45)',
        '--banner-icon': '#fbbf24',
      },
    },
  },
  {
    id: 'forest-cream',
    label: 'Forest & Cream',
    subtitle: 'Forest #2F4A3A · Cream #F3E8D0 · Coral #C46858',
    exactColors: Object.freeze({ forest: '#2F4A3A', cream: '#F3E8D0', secondary: '#C46858' }),
    swatches: Object.freeze(['#F3E8D0', '#2F4A3A', '#C46858']),
    accent: { light: '#2F4A3A', dark: '#2F4A3A' },
    buttonBg: { light: '#C46858', dark: '#C46858' },
    buttonFg: { light: '#101a14', dark: '#101a14' },
    surfaces: { light: '#2F4A3A', dark: '#243c2e' },
    light: {
      '--bg': '#F3E8D0',
      '--workspace-bg': 'linear-gradient(to bottom right, #F3E8D0 0%, #F3E8D0 49.85%, #2F4A3A 50.15%, #2F4A3A 100%)',
      '--bg-elevated': 'rgba(243, 232, 208, 0.94)',
      '--bg-text': '#2F4A3A',
      '--bg-text-secondary': '#355040',
      '--bg-text-muted': '#395343',
      '--bg-heading': '#C46858',
      '--bg-heading-sm': '#9e4334',
      '--heading-color': '#f6aba0',
      '--sidebar-bg': 'rgba(227, 214, 184, 0.94)',
      '--sidebar-border': 'rgba(47, 74, 58, 0.24)',
      '--sidebar-shadow': '4px 0 22px -10px rgba(27, 45, 34, 0.16)',
      '--sidebar-text': '#2F4A3A',
      '--sidebar-text-secondary': '#355040',
      '--sidebar-text-muted': '#395343',
      '--sidebar-hover': 'rgba(47, 74, 58, 0.10)',
      '--surface': 'rgba(36, 61, 46, 0.94)',
      '--surface-elevated': 'rgba(33, 55, 42, 0.97)',
      '--surface-hover': 'rgba(46, 74, 57, 0.95)',
      '--surface-muted': 'rgba(29, 49, 37, 0.90)',
      '--surface-sunken': 'rgba(22, 38, 28, 0.92)',
      '--input-bg': 'rgba(24, 41, 31, 0.90)',
      '--border': 'rgba(196, 104, 88, 0.44)',
      '--border-subtle': 'rgba(243, 232, 208, 0.14)',
      '--border-strong': 'rgba(196, 104, 88, 0.65)',
      '--glass-bg': 'rgba(243, 232, 208, 0.88)',
      '--glass-border': 'rgba(196, 104, 88, 0.46)',
      '--glass-glow-border': 'rgba(196, 104, 88, 0.62)',
      '--glass-glow-shadow': '0 0 22px -5px rgba(196, 104, 88, 0.30)',
      '--shadow-card': '0 12px 30px -8px rgba(27, 45, 34, 0.26), inset 0 1px 0 rgba(196, 104, 88, 0.20)',
      '--text': '#F3E8D0',
      '--text-secondary': '#e2d7c0',
      '--text-muted': '#c8cfbc',
      '--text-inverse': '#1b2d22',
      '--success-ink': '#6ee7b7',
      '--success-soft': 'rgba(110, 231, 183, 0.16)',
      '--success-border': 'rgba(110, 231, 183, 0.34)',
      '--warning-ink': '#fcd34d',
      '--warning-soft': 'rgba(252, 211, 77, 0.16)',
      '--warning-border': 'rgba(252, 211, 77, 0.34)',
      '--danger-ink': '#fda4af',
      '--danger-soft': 'rgba(253, 164, 175, 0.16)',
      '--danger-border': 'rgba(253, 164, 175, 0.36)',
      '--error': '#fda4af',
      '--error-soft': 'rgba(253, 164, 175, 0.16)',
      '--secondary': '#C46858',
      '--secondary-ink': '#f6aba0',
      '--secondary-contrast': '#101a14',
      '--secondary-soft': 'rgba(196, 104, 88, 0.24)',
      '--secondary-border': 'rgba(196, 104, 88, 0.50)',
      '--chart-2': '#84b897',
      '--chart-3': '#C46858',
      '--chart-4': '#e5b769',
    },
    dark: {
      '--bg': '#2F4A3A',
      '--workspace-bg': 'linear-gradient(to bottom right, #2F4A3A 0%, #2F4A3A 49.85%, #F3E8D0 50.15%, #F3E8D0 100%)',
      '--bg-elevated': 'rgba(38, 60, 47, 0.94)',
      '--bg-text': '#F3E8D0',
      '--bg-text-secondary': '#e2d7c0',
      '--bg-text-muted': '#c4cfbc',
      '--bg-heading': '#f6aba0',
      '--bg-heading-sm': '#f6aba0',
      '--heading-color': '#f6aba0',
      '--sidebar-bg': 'rgba(24, 40, 31, 0.95)',
      '--sidebar-border': 'rgba(196, 104, 88, 0.26)',
      '--sidebar-shadow': '6px 0 26px -10px rgba(0, 0, 0, 0.56)',
      '--sidebar-text': '#F3E8D0',
      '--sidebar-text-secondary': '#cdd6c7',
      '--sidebar-text-muted': '#b2c2b4',
      '--sidebar-hover': 'rgba(47, 74, 58, 0.65)',
      '--surface': 'rgba(31, 52, 39, 0.95)',
      '--surface-elevated': 'rgba(28, 47, 36, 0.97)',
      '--surface-hover': 'rgba(40, 65, 50, 0.95)',
      '--surface-muted': 'rgba(24, 42, 32, 0.90)',
      '--surface-sunken': 'rgba(18, 31, 23, 0.92)',
      '--input-bg': 'rgba(20, 34, 26, 0.90)',
      '--border': 'rgba(196, 104, 88, 0.44)',
      '--border-subtle': 'rgba(243, 232, 208, 0.14)',
      '--border-strong': 'rgba(196, 104, 88, 0.64)',
      '--glass-bg': 'rgba(38, 60, 47, 0.86)',
      '--glass-border': 'rgba(196, 104, 88, 0.46)',
      '--glass-glow-border': 'rgba(196, 104, 88, 0.62)',
      '--glass-glow-shadow': '0 0 24px -5px rgba(196, 104, 88, 0.28)',
      '--shadow-card': '0 14px 34px -10px rgba(0, 0, 0, 0.46), inset 0 1px 0 rgba(196, 104, 88, 0.16)',
      '--text': '#F3E8D0',
      '--text-secondary': '#e0d5be',
      '--text-muted': '#c0cbb9',
      '--text-inverse': '#18281f',
      '--secondary': '#C46858',
      '--secondary-ink': '#f6aba0',
      '--secondary-contrast': '#101a14',
      '--secondary-soft': 'rgba(196, 104, 88, 0.24)',
      '--secondary-border': 'rgba(196, 104, 88, 0.48)',
      '--chart-2': '#84b897',
      '--chart-3': '#C46858',
      '--chart-4': '#e5b769',
    },
    roles: {
      light: {
        '--btn-primary-bg': '#C46858',
        '--btn-primary-hover': '#b85a4a',
        '--btn-primary-active': '#a64d3e',
        '--btn-primary-fg': '#101a14',
        '--btn-primary-border': 'transparent',
        '--focus-ring-fill': '#85b898',
        '--focus-ring-track': 'rgba(243, 232, 208, 0.30)',
        '--focus-ring-border': 'rgba(196, 104, 88, 0.52)',
        '--focus-dial-bg': '#F3E8D0',
        '--focus-dial-border': 'rgba(196, 104, 88, 0.42)',
        '--focus-dial-text': '#9e4334',
        '--focus-dial-label': '#2F4A3A',
        '--bubble-bg': 'rgba(22, 38, 28, 0.85)',
        '--bubble-fg': '#f6aba0',
        '--bubble-border': 'rgba(196, 104, 88, 0.52)',
        '--sidebar-active-bg': '#2F4A3A',
        '--sidebar-active-fg': '#F3E8D0',
        '--sidebar-indicator': '#C46858',
        '--accent-ink': '#f6aba0',
        '--accent-soft': 'rgba(22, 38, 28, 0.72)',
        '--accent-mid': 'rgba(22, 38, 28, 0.85)',
        '--accent-border': 'rgba(196, 104, 88, 0.62)',
        '--filter-active-bg': '#2F4A3A',
        '--filter-active-fg': '#f6aba0',
        '--filter-active-border': '#C46858',
        '--banner-bg': 'rgba(36, 61, 46, 0.95)',
        '--banner-fg': '#F3E8D0',
        '--banner-border': '#e5b769',
        '--banner-icon': '#fcd34d',
        '--settings-dot-bg': '#C46858',
        '--settings-dot-border': '#F3E8D0',
        '--chart-1': '#84b897',
      },
      dark: {
        '--btn-primary-bg': '#C46858',
        '--btn-primary-hover': '#d07464',
        '--btn-primary-active': '#b85a4a',
        '--btn-primary-fg': '#101a14',
        '--btn-primary-border': 'transparent',
        '--focus-ring-fill': '#79ad8c',
        '--focus-ring-track': 'rgba(47, 74, 58, 0.72)',
        '--focus-ring-border': 'rgba(196, 104, 88, 0.48)',
        '--focus-dial-bg': 'rgba(24, 40, 31, 0.92)',
        '--focus-dial-border': 'rgba(196, 104, 88, 0.44)',
        '--focus-dial-text': '#f6aba0',
        '--focus-dial-label': '#F3E8D0',
        '--bubble-bg': 'rgba(22, 38, 28, 0.86)',
        '--bubble-fg': '#f6aba0',
        '--bubble-border': 'rgba(196, 104, 88, 0.48)',
        '--sidebar-active-bg': 'rgba(47, 74, 58, 0.88)',
        '--sidebar-active-fg': '#F3E8D0',
        '--sidebar-indicator': '#C46858',
        '--accent-ink': '#f6aba0',
        '--accent-soft': 'rgba(22, 38, 28, 0.72)',
        '--accent-mid': 'rgba(22, 38, 28, 0.85)',
        '--accent-border': 'rgba(196, 104, 88, 0.56)',
        '--filter-active-bg': '#2F4A3A',
        '--filter-active-fg': '#f6aba0',
        '--filter-active-border': '#C46858',
        '--banner-bg': 'rgba(24, 42, 31, 0.96)',
        '--banner-fg': '#F3E8D0',
        '--banner-border': '#e5b769',
        '--banner-icon': '#fcd34d',
        '--settings-dot-bg': '#C46858',
        '--settings-dot-border': '#F3E8D0',
        '--chart-1': '#84b897',
      },
    },
  },
  {
    id: 'navy-sand',
    label: 'Navy & Sand',
    subtitle: 'Navy #1B2B4A · Sand #E8DCC5 · Tangerine #D97736',
    exactColors: Object.freeze({ navy: '#1B2B4A', sand: '#E8DCC5', secondary: '#D97736' }),
    swatches: Object.freeze(['#E8DCC5', '#1B2B4A', '#D97736']),
    accent: { light: '#1B2B4A', dark: '#E8DCC5' },
    buttonBg: { light: '#D97736', dark: '#D97736' },
    buttonFg: { light: '#121e36', dark: '#121e36' },
    surfaces: { light: '#f6f1e6', dark: '#2a406b' },
    light: {
      '--bg': '#E8DCC5',
      '--bg-elevated': 'rgba(250, 246, 237, 0.94)',
      '--bg-text': '#1B2B4A',
      '--bg-text-secondary': '#374764',
      '--bg-text-muted': '#415069',
      '--sidebar-bg': 'rgba(215, 202, 176, 0.92)',
      '--sidebar-border': 'rgba(27, 43, 74, 0.18)',
      '--sidebar-shadow': '4px 0 22px -10px rgba(27, 43, 74, 0.16)',
      '--sidebar-text': '#1B2B4A',
      '--sidebar-text-secondary': '#374764',
      '--sidebar-text-muted': '#415069',
      '--sidebar-hover': 'rgba(27, 43, 74, 0.08)',
      '--surface': 'rgba(250, 246, 237, 0.82)',
      '--surface-elevated': 'rgba(252, 249, 242, 0.96)',
      '--surface-hover': 'rgba(255, 252, 246, 0.90)',
      '--surface-muted': 'rgba(222, 209, 183, 0.78)',
      '--surface-sunken': 'rgba(211, 195, 163, 0.80)',
      '--input-bg': 'rgba(255, 252, 247, 0.88)',
      '--border': 'rgba(27, 43, 74, 0.18)',
      '--border-subtle': 'rgba(27, 43, 74, 0.10)',
      '--border-strong': 'rgba(27, 43, 74, 0.36)',
      '--glass-bg': 'rgba(232, 220, 197, 0.86)',
      '--glass-border': 'rgba(27, 43, 74, 0.18)',
      '--shadow-card': '0 10px 28px -8px rgba(27, 43, 74, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.65)',
      '--text': '#1B2B4A',
      '--text-secondary': '#374764',
      '--text-muted': '#50607b',
      '--text-inverse': '#faf6ed',
      '--secondary': '#D97736',
      '--secondary-ink': '#9c4a14',
      '--secondary-contrast': '#121e36',
      '--secondary-soft': 'rgba(217, 119, 54, 0.16)',
      '--secondary-border': 'rgba(217, 119, 54, 0.36)',
      '--chart-2': '#2e4e83',
      '--chart-3': '#D97736',
      '--chart-4': '#a16207',
    },
    dark: {
      '--bg': '#1B2B4A',
      '--bg-elevated': 'rgba(35, 54, 91, 0.94)',
      '--bg-text': '#f3ede0',
      '--bg-text-secondary': '#c7d0df',
      '--bg-text-muted': '#9ca8bf',
      '--sidebar-bg': 'rgba(16, 27, 49, 0.94)',
      '--sidebar-border': 'rgba(232, 220, 197, 0.16)',
      '--sidebar-shadow': '6px 0 26px -10px rgba(6, 12, 24, 0.56)',
      '--sidebar-text': '#f3ede0',
      '--sidebar-text-secondary': '#b4bfd2',
      '--sidebar-text-muted': '#8a97ae',
      '--sidebar-hover': 'rgba(232, 220, 197, 0.09)',
      '--surface': 'rgba(42, 64, 107, 0.56)',
      '--surface-elevated': 'rgba(35, 54, 91, 0.96)',
      '--surface-hover': 'rgba(52, 78, 128, 0.64)',
      '--surface-muted': 'rgba(20, 34, 61, 0.78)',
      '--surface-sunken': 'rgba(16, 26, 46, 0.84)',
      '--input-bg': 'rgba(18, 30, 54, 0.78)',
      '--border': 'rgba(164, 186, 228, 0.24)',
      '--border-subtle': 'rgba(164, 186, 228, 0.13)',
      '--border-strong': 'rgba(186, 206, 240, 0.44)',
      '--glass-bg': 'rgba(27, 43, 74, 0.84)',
      '--glass-border': 'rgba(164, 186, 228, 0.24)',
      '--shadow-card': '0 14px 34px -10px rgba(6, 12, 24, 0.50), inset 0 1px 0 rgba(232, 220, 197, 0.10)',
      '--text': '#f3ede0',
      '--text-secondary': '#cbd3e1',
      '--text-muted': '#a1aebf',
      '--text-inverse': '#1B2B4A',
      '--secondary': '#D97736',
      '--secondary-ink': '#f29c63',
      '--secondary-contrast': '#121e36',
      '--secondary-soft': 'rgba(217, 119, 54, 0.20)',
      '--secondary-border': 'rgba(217, 119, 54, 0.40)',
      '--chart-2': '#89ace6',
      '--chart-3': '#D97736',
      '--chart-4': '#f2c14e',
    },
    roles: {
      light: {
        '--btn-primary-bg': '#D97736',
        '--btn-primary-hover': '#cc6b2c',
        '--btn-primary-active': '#bc5f22',
        '--btn-primary-fg': '#121e36',
        '--btn-primary-border': 'transparent',
        '--focus-ring-fill': '#1B2B4A',
        '--focus-ring-track': 'rgba(27, 43, 74, 0.22)',
        '--focus-ring-border': 'rgba(27, 43, 74, 0.28)',
        '--focus-dial-bg': 'rgba(255, 252, 247, 0.90)',
        '--focus-dial-border': 'rgba(27, 43, 74, 0.20)',
        '--focus-dial-text': '#1B2B4A',
        '--focus-dial-label': '#4c5d7a',
        '--bubble-bg': 'rgba(27, 43, 74, 0.14)',
        '--bubble-fg': '#1B2B4A',
        '--bubble-border': 'rgba(27, 43, 74, 0.24)',
        '--sidebar-active-bg': '#1B2B4A',
        '--sidebar-active-fg': '#E8DCC5',
        '--sidebar-indicator': '#D97736',
      },
      dark: {
        '--btn-primary-bg': '#D97736',
        '--btn-primary-hover': '#e18242',
        '--btn-primary-active': '#c96a29',
        '--btn-primary-fg': '#121e36',
        '--btn-primary-border': 'transparent',
        '--focus-ring-fill': '#E8DCC5',
        '--focus-ring-track': 'rgba(232, 220, 197, 0.28)',
        '--focus-ring-border': 'rgba(232, 220, 197, 0.38)',
        '--focus-dial-bg': 'rgba(27, 43, 74, 0.88)',
        '--focus-dial-border': 'rgba(232, 220, 197, 0.30)',
        '--focus-dial-text': '#E8DCC5',
        '--focus-dial-label': '#c2ccde',
        '--bubble-bg': 'rgba(232, 220, 197, 0.20)',
        '--bubble-fg': '#E8DCC5',
        '--bubble-border': 'rgba(232, 220, 197, 0.34)',
        '--sidebar-active-bg': '#1B2B4A',
        '--sidebar-active-fg': '#E8DCC5',
        '--sidebar-indicator': '#D97736',
        '--accent-ink': '#E8DCC5',
        '--accent-soft': 'rgba(232, 220, 197, 0.16)',
        '--accent-mid': 'rgba(232, 220, 197, 0.26)',
        '--accent-border': 'rgba(232, 220, 197, 0.38)',
        '--chart-1': '#E8DCC5',
      },
    },
  },
];

/** Stable semantic button identifiers exposed in Settings -> Appearance. */
export const CUSTOMIZABLE_BUTTONS = Object.freeze([
  {
    id: 'save',
    label: 'Save',
    description: 'Save changes in Tasks, Daily Plan, and Daily Planner dialogs',
    variant: 'primary',
    sampleLabel: 'Save changes',
  },
  {
    id: 'add-task',
    label: 'Add Task',
    description: 'New task and Add task buttons across Tasks',
    variant: 'primary',
    sampleLabel: 'Add task',
  },
  {
    id: 'start-focus',
    label: 'Start Focus',
    description: 'Primary timer start / resume button on Home and Focus',
    variant: 'primary',
    sampleLabel: 'Start focus',
  },
  {
    id: 'add-block',
    label: 'Add Block',
    description: 'Add block controls in Daily Plan',
    variant: 'primary',
    sampleLabel: 'Add block',
  },
  {
    id: 'plan-day',
    label: 'Plan Day / Planner',
    description: 'Plan day, Daily planner, and Generate schedule buttons',
    variant: 'secondary',
    sampleLabel: 'Plan day',
  },
  {
    id: 'quick-focus',
    label: 'Quick Focus',
    description: 'Inline Focus launch buttons on tasks and time blocks',
    variant: 'soft',
    sampleLabel: 'Focus',
  },
]);

const PRESET_MAP = new Map(ACCENT_PRESETS.map((p) => [p.id, p]));
const PALETTE_MAP = new Map(COLOR_PALETTES.map((p) => [p.id, p]));
const BUTTON_MAP = new Map(CUSTOMIZABLE_BUTTONS.map((b) => [b.id, b]));
const ALLOWED_ACCENTS = new Set([...PRESET_MAP.keys(), 'custom', 'palette']);

const SURFACE_HEX = {
  light: '#ffffff',
  dark: '#14171f',
};

const listeners = new Set();
let previewState = null;
let previewPaletteId = null;
let previewButtonMap = null;
const appliedCustomProps = new Set();

/* ---------------- Color math & conversions ---------------- */

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function normalizeHex(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) {
    s = s.split('').map((ch) => ch + ch).join('');
  }
  if (!/^[0-9a-f]{6}$/i.test(s)) return null;
  return `#${s.toLowerCase()}`;
}

export function hexToRgb(hex) {
  const clean = normalizeHex(hex);
  if (!clean) return null;
  return {
    r: parseInt(clean.slice(1, 3), 16),
    g: parseInt(clean.slice(3, 5), 16),
    b: parseInt(clean.slice(5, 7), 16),
  };
}

export function rgbToHex(r, g, b) {
  const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHsv(r, g, b) {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h: Math.round(h) % 360, s: Math.round(s), v: Math.round(v) };
}

export function hsvToRgb(h, s, v) {
  const hue = ((Number(h) % 360) + 360) % 360;
  const sat = clamp(Number(s), 0, 100) / 100;
  const val = clamp(Number(v), 0, 100) / 100;
  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;
  let r1 = 0; let g1 = 0; let b1 = 0;
  if (hue < 60) [r1, g1, b1] = [c, x, 0];
  else if (hue < 120) [r1, g1, b1] = [x, c, 0];
  else if (hue < 180) [r1, g1, b1] = [0, c, x];
  else if (hue < 240) [r1, g1, b1] = [0, x, c];
  else if (hue < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function rgbToHsl(r, g, b) {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d > 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h: Math.round(h) % 360, s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToRgb(h, s, l) {
  const hue = ((Number(h) % 360) + 360) % 360;
  const sat = clamp(Number(s), 0, 100) / 100;
  const lig = clamp(Number(l), 0, 100) / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r1 = 0; let g1 = 0; let b1 = 0;
  if (hue < 60) [r1, g1, b1] = [c, x, 0];
  else if (hue < 120) [r1, g1, b1] = [x, c, 0];
  else if (hue < 180) [r1, g1, b1] = [0, c, x];
  else if (hue < 240) [r1, g1, b1] = [0, x, c];
  else if (hue < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function rgbToCmyk(r, g, b) {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const k = 1 - Math.max(rn, gn, bn);
  if (k >= 1 - 1e-6) return { c: 0, m: 0, y: 0, k: 100 };
  const c = ((1 - rn - k) / (1 - k)) * 100;
  const m = ((1 - gn - k) / (1 - k)) * 100;
  const y = ((1 - bn - k) / (1 - k)) * 100;
  return {
    c: Math.round(c),
    m: Math.round(m),
    y: Math.round(y),
    k: Math.round(k * 100),
  };
}

function relativeLuminance(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = [rgb.r, rgb.g, rgb.b].map((ch) => {
    const n = ch / 255;
    return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function blendOver(fgRgb, alpha, bgHex) {
  const bg = hexToRgb(bgHex);
  return rgbToHex(
    fgRgb.r * alpha + bg.r * (1 - alpha),
    fgRgb.g * alpha + bg.g * (1 - alpha),
    fgRgb.b * alpha + bg.b * (1 - alpha)
  );
}

function shiftLightness(hex, deltaL) {
  const rgb = hexToRgb(hex);
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const shifted = hslToRgb(hsl.h, hsl.s, clamp(hsl.l + deltaL, 4, 96));
  return rgbToHex(shifted.r, shifted.g, shifted.b);
}

function bestButtonContrast(fillHex) {
  const crWhite = contrastRatio('#ffffff', fillHex);
  const crDark = contrastRatio('#0c0e12', fillHex);
  return crWhite >= crDark
    ? { color: '#ffffff', ratio: crWhite }
    : { color: '#0c0e12', ratio: crDark };
}

/**
 * Derive an accessible 9-token accent bundle for Light or Dark mode from any
 * candidate HEX color and target surface HEX.
 */
export function deriveAccentTokens(rawHex, appliedTheme = 'light', customSurface = null) {
  const isDark = appliedTheme === 'dark';
  const surface = normalizeHex(customSurface) || (isDark ? SURFACE_HEX.dark : SURFACE_HEX.light);
  const fallback = isDark ? '#8b7eff' : '#5b47e6';
  const inputHex = normalizeHex(rawHex) || fallback;
  const origRgb = hexToRgb(inputHex);
  const origHsl = rgbToHsl(origRgb.r, origRgb.g, origRgb.b);

  let fillHex = inputHex;
  let contrastClamped = false;

  if (contrastRatio(fillHex, surface) < 1.6) {
    contrastClamped = true;
    let lo = isDark ? origHsl.l : 8;
    let hi = isDark ? 88 : origHsl.l;
    for (let i = 0; i < 14; i += 1) {
      const mid = (lo + hi) / 2;
      const cand = hslToRgb(origHsl.h, origHsl.s, mid);
      const candHex = rgbToHex(cand.r, cand.g, cand.b);
      if (contrastRatio(candHex, surface) >= 2.2) {
        fillHex = candHex;
        if (isDark) hi = mid;
        else lo = mid;
      } else {
        if (isDark) lo = mid;
        else hi = mid;
      }
    }
  }

  let btnText = bestButtonContrast(fillHex);
  if (btnText.ratio < 4.5) {
    contrastClamped = true;
    const fillRgb = hexToRgb(fillHex);
    const fillHsl = rgbToHsl(fillRgb.r, fillRgb.g, fillRgb.b);
    const stepDir = isDark ? 2 : -2;
    for (let l = fillHsl.l; l >= 8 && l <= 92; l += stepDir) {
      const cand = hslToRgb(fillHsl.h, fillHsl.s, l);
      const candHex = rgbToHex(cand.r, cand.g, cand.b);
      const check = bestButtonContrast(candHex);
      if (check.ratio >= 4.65 && contrastRatio(candHex, surface) >= 1.6) {
        fillHex = candHex;
        btnText = check;
        break;
      }
    }
  }

  const hoverDir = btnText.color === '#ffffff' ? -6 : 6;
  const activeDir = btnText.color === '#ffffff' ? -12 : 12;
  let hoverHex = shiftLightness(fillHex, hoverDir);
  if (contrastRatio(btnText.color, hoverHex) < 4.5) hoverHex = fillHex;
  let activeHex = shiftLightness(fillHex, activeDir);
  if (contrastRatio(btnText.color, activeHex) < 4.5) activeHex = hoverHex;

  const tintRgb = contrastRatio(inputHex, surface) >= 1.35 ? origRgb : hexToRgb(fillHex);
  const softAlpha = isDark ? 0.14 : 0.11;
  const midAlpha = isDark ? 0.22 : 0.18;
  const borderAlpha = isDark ? 0.34 : 0.28;
  const softBgHex = blendOver(tintRgb, softAlpha, surface);

  let inkHex = fillHex;
  if (contrastRatio(inkHex, surface) < 4.6 || contrastRatio(inkHex, softBgHex) < 4.55) {
    const startHsl = rgbToHsl(tintRgb.r, tintRgb.g, tintRgb.b);
    let lo = isDark ? startHsl.l : 10;
    let hi = isDark ? 92 : startHsl.l;
    let best = isDark ? '#f3f4f6' : '#111827';
    for (let i = 0; i < 16; i += 1) {
      const mid = (lo + hi) / 2;
      const cand = hslToRgb(startHsl.h, startHsl.s, mid);
      const candHex = rgbToHex(cand.r, cand.g, cand.b);
      const ok = contrastRatio(candHex, surface) >= 4.7 && contrastRatio(candHex, softBgHex) >= 4.6;
      if (ok) {
        best = candHex;
        if (isDark) hi = mid;
        else lo = mid;
      } else {
        if (isDark) lo = mid;
        else hi = mid;
      }
    }
    inkHex = best;
  }

  return {
    hex: inputHex,
    appliedAccent: fillHex,
    appliedInk: inkHex,
    contrastClamped,
    tokens: {
      '--accent': fillHex,
      '--accent-hover': hoverHex,
      '--accent-active': activeHex,
      '--accent-contrast': btnText.color,
      '--accent-ink': inkHex,
      '--accent-soft': `rgba(${tintRgb.r}, ${tintRgb.g}, ${tintRgb.b}, ${softAlpha})`,
      '--accent-mid': `rgba(${tintRgb.r}, ${tintRgb.g}, ${tintRgb.b}, ${midAlpha})`,
      '--accent-border': `rgba(${tintRgb.r}, ${tintRgb.g}, ${tintRgb.b}, ${borderAlpha})`,
      '--chart-1': contrastRatio(fillHex, surface) >= 3.0 ? fillHex : inkHex,
    },
  };
}

/**
 * Derive button hover, active, border, and contrast diagnostics for an
 * individual customized semantic button. Never discards user text choice,
 * while clearly flagging poor contrast and returning an accessible alternative.
 */
export function evaluateButtonColor(bgHex, requestedTextHex = null, surfaceHex = '#ffffff') {
  const cleanBg = normalizeHex(bgHex);
  if (!cleanBg) return null;
  const cleanSurface = normalizeHex(surfaceHex) || '#ffffff';
  const best = bestButtonContrast(cleanBg);
  const requested = requestedTextHex ? normalizeHex(requestedTextHex) : null;
  const effectiveText = requested || best.color;
  const textContrastRatio = contrastRatio(effectiveText, cleanBg);
  const poorTextContrast = textContrastRatio < 4.5;
  const surfaceContrastRatio = contrastRatio(cleanBg, cleanSurface);
  const lowSurfaceContrast = surfaceContrastRatio < 1.6;

  // Derive hover/active from background luminance (keep text contrast intact when readable).
  const isLightFill = relativeLuminance(cleanBg) > 0.36;
  const hoverDir = isLightFill ? -6 : 7;
  const activeDir = isLightFill ? -12 : 14;
  let hover = shiftLightness(cleanBg, hoverDir);
  let active = shiftLightness(cleanBg, activeDir);
  if (cleanBg === '#000000') {
    hover = '#1a1a1d';
    active = '#2a2a2f';
  } else if (cleanBg === '#ffffff') {
    hover = '#f1f3f5';
    active = '#e4e7ec';
  }
  if (!poorTextContrast) {
    if (contrastRatio(effectiveText, hover) < 4.5) hover = cleanBg;
    if (contrastRatio(effectiveText, active) < 4.5) active = hover;
  }

  const border = lowSurfaceContrast
    ? (relativeLuminance(cleanSurface) < 0.2 ? 'rgba(255, 255, 255, 0.24)' : 'rgba(15, 23, 42, 0.22)')
    : 'transparent';

  return {
    bg: cleanBg,
    requestedText: requested,
    effectiveText,
    suggestedText: best.color,
    suggestedRatio: best.ratio,
    textContrastRatio,
    poorTextContrast,
    surfaceContrastRatio,
    lowSurfaceContrast,
    hover,
    active,
    border,
  };
}

/* ---------------- Storage helpers ---------------- */

function systemTheme() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function readStorage(key) {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    /* storage may be unavailable */
  }
}

function removeStorage(key) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {
    /* storage may be unavailable */
  }
}

function sanitizeButtonColorsMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean = {};
  for (const [id, entry] of Object.entries(raw)) {
    if (!BUTTON_MAP.has(id) || !entry || typeof entry !== 'object') continue;
    const bg = normalizeHex(entry.bg);
    if (!bg) continue;
    const text = entry.text ? normalizeHex(entry.text) : null;
    clean[id] = { bg, text };
  }
  return clean;
}

export function getMode() {
  const v = readStorage(MODE_KEY);
  return MODES.includes(v) ? v : 'system';
}

export function getPalette() {
  const v = readStorage(PALETTE_KEY);
  return PALETTE_MAP.has(v) ? v : DEFAULT_PALETTE;
}

export function getPaletteInfo(id = getPalette()) {
  return PALETTE_MAP.get(id) || PALETTE_MAP.get(DEFAULT_PALETTE);
}

/** Selected accent id: preset key, 'custom', or 'palette'. Defaults safely for existing installs. */
export function getAccent() {
  const v = readStorage(ACCENT_KEY);
  if (ALLOWED_ACCENTS.has(v)) return v;
  const pal = getPalette();
  return pal !== DEFAULT_PALETTE ? 'palette' : DEFAULT_ACCENT;
}

export function getCustomColor() {
  return normalizeHex(readStorage(CUSTOM_KEY)) || PRESET_MAP.get(DEFAULT_ACCENT).light;
}

export function getButtonColors() {
  const raw = readStorage(BUTTONS_KEY);
  if (!raw) return {};
  try {
    return sanitizeButtonColorsMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function getButtonColor(id) {
  if (!BUTTON_MAP.has(id)) return null;
  return getButtonColors()[id] || null;
}

export function getActiveSurfaceHex(appliedTheme = getApplied(), paletteId = previewPaletteId || getPalette()) {
  const palette = getPaletteInfo(paletteId);
  return palette.surfaces?.[appliedTheme] || SURFACE_HEX[appliedTheme] || SURFACE_HEX.light;
}

/** Return the active raw hex color representing the current persisted accent in `appliedTheme`. */
export function getResolvedAccentHex(appliedTheme = getApplied()) {
  const accent = getAccent();
  if (accent === 'custom') return getCustomColor();
  if (accent === 'palette') {
    const palette = getPaletteInfo(getPalette());
    return palette.accent?.[appliedTheme] || PRESET_MAP.get(DEFAULT_ACCENT)[appliedTheme];
  }
  const preset = PRESET_MAP.get(accent) || PRESET_MAP.get(DEFAULT_ACCENT);
  return appliedTheme === 'dark' ? preset.dark : preset.light;
}

export function getApplied() {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

/* ---------------- Token resolution & DOM application ---------------- */

function resolveAllTokensForTheme(applied, { paletteId, accentId, customHex, buttonMap }) {
  const palette = getPaletteInfo(paletteId);
  const surface = palette.surfaces?.[applied] || SURFACE_HEX[applied];
  const tokens = {};

  // 1. Coordinated Light/Dark palette tokens (surface, glass, sidebar, text, secondary).
  const palTokens = palette[applied] || {};
  Object.assign(tokens, palTokens);

  // 2. Accent tokens resolved against the active palette's card surface.
  let rawHex;
  if (accentId === 'custom') {
    rawHex = customHex;
  } else if (accentId === 'palette') {
    rawHex = palette.accent?.[applied] || PRESET_MAP.get(DEFAULT_ACCENT)[applied];
  } else {
    const preset = PRESET_MAP.get(accentId) || PRESET_MAP.get(DEFAULT_ACCENT);
    rawHex = applied === 'dark' ? preset.dark : preset.light;
  }

  const derived = deriveAccentTokens(rawHex, applied, surface);
  Object.assign(tokens, derived.tokens);

  // Apply palette's intentional button, focus-ring, bubble, and sidebar roles when using palette default.
  if (accentId === 'palette') {
    const roleTokens = palette.roles?.[applied] || {};
    Object.assign(tokens, roleTokens);
  } else {
    // Explicit custom/preset accent override drives button fill, focus ring, and active bubbles.
    tokens['--btn-primary-bg'] = derived.tokens['--accent'];
    tokens['--btn-primary-hover'] = derived.tokens['--accent-hover'];
    tokens['--btn-primary-active'] = derived.tokens['--accent-active'];
    tokens['--btn-primary-fg'] = derived.tokens['--accent-contrast'];
    tokens['--focus-ring-fill'] = derived.tokens['--accent'];
    tokens['--bubble-bg'] = derived.tokens['--accent-soft'];
    tokens['--bubble-fg'] = derived.tokens['--accent-ink'];
    tokens['--sidebar-active-bg'] = derived.tokens['--accent'];
    tokens['--sidebar-active-fg'] = derived.tokens['--accent-contrast'];
    tokens['--sidebar-indicator'] = derived.tokens['--accent'];
    tokens['--filter-active-bg'] = derived.tokens['--accent'];
    tokens['--filter-active-fg'] = derived.tokens['--accent-contrast'];
    tokens['--filter-active-border'] = derived.tokens['--accent'];
    tokens['--settings-dot-bg'] = derived.tokens['--accent'];
  }

  // 3. Individual semantic button overrides (highest priority; preserved across palette switches).
  for (const [id, entry] of Object.entries(buttonMap || {})) {
    const evalRes = evaluateButtonColor(entry.bg, entry.text, surface);
    if (!evalRes) continue;
    tokens[`--btn-${id}-bg`] = evalRes.bg;
    tokens[`--btn-${id}-fg`] = evalRes.effectiveText;
    tokens[`--btn-${id}-hover`] = evalRes.hover;
    tokens[`--btn-${id}-active`] = evalRes.active;
    tokens[`--btn-${id}-border`] = evalRes.border;
  }

  return { tokens, rawHex, derived };
}

function writeThemeTokens(root, nextTokens) {
  for (const prop of [...appliedCustomProps]) {
    if (!(prop in nextTokens)) {
      root.style.removeProperty(prop);
      appliedCustomProps.delete(prop);
    }
  }
  for (const [prop, val] of Object.entries(nextTokens)) {
    root.style.setProperty(prop, val);
    appliedCustomProps.add(prop);
  }
}

function cacheDerivedForBoot(paletteId, accentId, customHex, buttonMap) {
  const hasButtons = Object.keys(buttonMap || {}).length > 0;
  if (paletteId === DEFAULT_PALETTE && accentId === DEFAULT_ACCENT && !hasButtons) {
    removeStorage(`${CACHE_PREFIX}light`);
    removeStorage(`${CACHE_PREFIX}dark`);
    removeStorage(`${THEME_CACHE_PREFIX}light`);
    removeStorage(`${THEME_CACHE_PREFIX}dark`);
    return;
  }

  const lightResolved = resolveAllTokensForTheme('light', { paletteId, accentId, customHex, buttonMap });
  const darkResolved = resolveAllTokensForTheme('dark', { paletteId, accentId, customHex, buttonMap });
  writeStorage(`${THEME_CACHE_PREFIX}light`, JSON.stringify(lightResolved.tokens));
  writeStorage(`${THEME_CACHE_PREFIX}dark`, JSON.stringify(darkResolved.tokens));

  // Keep backward-compatible accent cache keys populated too.
  writeStorage(`${CACHE_PREFIX}light`, JSON.stringify(lightResolved.derived.tokens));
  writeStorage(`${CACHE_PREFIX}dark`, JSON.stringify(darkResolved.derived.tokens));
}

function apply() {
  if (typeof document === 'undefined') return;
  const mode = getMode();
  const applied = mode === 'system' ? systemTheme() : mode;
  const paletteId = previewPaletteId || getPalette();
  const accentId = previewState ? previewState.accentId : getAccent();
  const customHex = previewState?.customHex ?? getCustomColor();
  const buttonMap = previewButtonMap ?? getButtonColors();

  const { tokens, rawHex } = resolveAllTokensForTheme(applied, {
    paletteId,
    accentId,
    customHex,
    buttonMap,
  });

  const root = document.documentElement;
  root.dataset.theme = applied;
  root.dataset.palette = paletteId;
  root.dataset.accent = accentId;
  writeThemeTokens(root, tokens);

  if (!previewState && !previewPaletteId && !previewButtonMap) {
    cacheDerivedForBoot(paletteId, accentId, customHex, buttonMap);
  }

  for (const fn of listeners) {
    try { fn(applied, mode, accentId, rawHex, paletteId); } catch (err) { console.error('theme listener failed', err); }
  }
}

/* ---------------- Public mutation API ---------------- */

export function setMode(mode) {
  if (!MODES.includes(mode)) return;
  writeStorage(MODE_KEY, mode);
  apply();
}

export function setPalette(paletteId) {
  if (!PALETTE_MAP.has(paletteId)) return;
  previewPaletteId = null;
  previewState = null;
  writeStorage(PALETTE_KEY, paletteId);
  // Apply palette's own coordinated accent cleanly while keeping yrn.accentCustom & yrn.buttonColors intact.
  writeStorage(ACCENT_KEY, paletteId === DEFAULT_PALETTE ? DEFAULT_ACCENT : 'palette');
  apply();
}

export function previewPalette(paletteId) {
  if (!PALETTE_MAP.has(paletteId)) return;
  previewPaletteId = paletteId;
  previewState = {
    accentId: paletteId === DEFAULT_PALETTE ? DEFAULT_ACCENT : 'palette',
    customHex: null,
  };
  apply();
}

export function cancelPalettePreview() {
  if (!previewPaletteId) return;
  previewPaletteId = null;
  previewState = null;
  apply();
}

export function setAccent(accentId) {
  if (!ALLOWED_ACCENTS.has(accentId)) return;
  previewState = null;
  writeStorage(ACCENT_KEY, accentId);
  apply();
}

export function setCustomAccent(hex) {
  const clean = normalizeHex(hex);
  if (!clean) return false;
  previewState = null;
  writeStorage(ACCENT_KEY, 'custom');
  writeStorage(CUSTOM_KEY, clean);
  apply();
  return true;
}

/** Live in-app preview without touching persisted preferences. */
export function previewAccent({ presetId = null, hex = null } = {}) {
  const clean = hex ? normalizeHex(hex) : null;
  if (presetId === 'palette') {
    const pal = previewPaletteId || getPalette();
    previewState = {
      accentId: pal === DEFAULT_PALETTE ? DEFAULT_ACCENT : 'palette',
      customHex: null,
    };
  } else if (presetId && PRESET_MAP.has(presetId)) {
    previewState = { accentId: presetId, customHex: null };
  } else if (clean) {
    previewState = { accentId: 'custom', customHex: clean };
  } else {
    return;
  }
  apply();
}

export function cancelAccentPreview() {
  if (!previewState) return;
  previewState = null;
  apply();
}

export function resetAccent() {
  previewState = null;
  const pal = getPalette();
  writeStorage(ACCENT_KEY, pal === DEFAULT_PALETTE ? DEFAULT_ACCENT : 'palette');
  removeStorage(CUSTOM_KEY);
  apply();
}

export function setButtonColor(id, { bg, text = null } = {}) {
  if (!BUTTON_MAP.has(id)) return false;
  const cleanBg = normalizeHex(bg);
  if (!cleanBg) return false;
  const cleanText = text ? normalizeHex(text) : null;
  previewButtonMap = null;
  const next = getButtonColors();
  next[id] = { bg: cleanBg, text: cleanText };
  writeStorage(BUTTONS_KEY, JSON.stringify(next));
  apply();
  return true;
}

export function resetButtonColor(id) {
  if (!BUTTON_MAP.has(id)) return;
  previewButtonMap = null;
  const next = getButtonColors();
  delete next[id];
  if (Object.keys(next).length) writeStorage(BUTTONS_KEY, JSON.stringify(next));
  else removeStorage(BUTTONS_KEY);
  apply();
}

export function resetAllButtonColors() {
  previewButtonMap = null;
  removeStorage(BUTTONS_KEY);
  apply();
}

/** Live preview of individual button customizations before Apply. */
export function previewButtonColors(nextMap) {
  previewButtonMap = sanitizeButtonColorsMap(nextMap);
  apply();
}

export function cancelButtonPreview() {
  if (!previewButtonMap) return;
  previewButtonMap = null;
  apply();
}

/** Reset Palette, Custom Accent, and all Individual Button Colors to defaults. */
export function resetAppearance() {
  previewState = null;
  previewPaletteId = null;
  previewButtonMap = null;
  removeStorage(PALETTE_KEY);
  writeStorage(ACCENT_KEY, DEFAULT_ACCENT);
  removeStorage(CUSTOM_KEY);
  removeStorage(BUTTONS_KEY);
  apply();
}

export function toggle() {
  setMode(getApplied() === 'dark' ? 'light' : 'dark');
}

/** fn(appliedTheme, mode, accentId, rawHex, paletteId) — called on any theme/palette/accent change. */
export function onThemeChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function initTheme() {
  if (typeof window !== 'undefined' && window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (getMode() === 'system') apply();
    });
  }
  apply();
}
