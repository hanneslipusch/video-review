// The icons a link can name. A name says what the link opens; only build.ts knows the drawing behind it, as set and icon.
// To add one, pick its drawing from https://icon-sets.iconify.design.
export const ICONS = {
  github: ['simple-icons', 'github'], gitlab: ['simple-icons', 'gitlab'], bitbucket: ['simple-icons', 'bitbucket'],
  linear: ['simple-icons', 'linear'], jira: ['simple-icons', 'jira'], figma: ['simple-icons', 'figma'],
  notion: ['simple-icons', 'notion'], sentry: ['simple-icons', 'sentry'],
  'pull-request': ['lucide', 'git-pull-request'], issue: ['lucide', 'circle-dot'], code: ['lucide', 'code'], preview: ['lucide', 'monitor-play'],
  design: ['lucide', 'palette'], document: ['lucide', 'file-text'], chat: ['lucide', 'message-square'], test: ['lucide', 'flask-conical'],
  chart: ['lucide', 'chart-line'], logs: ['lucide', 'terminal'],
} as const satisfies Record<string, readonly ['simple-icons' | 'lucide', string]>;
export type Icon = keyof typeof ICONS;
