export const skillToolRoutes = [
  { path: '/quick-tools/:code/history', name: 'tool-history-result', props: true, component: () => import('../components/tools/ToolHistoryResult.vue'), meta: { publicEntry: true, showInMenu: false } },
  { path: '/quick-tools/:code/draft', name: 'tool-draft-preview', props: route => ({ code: route.params.code, draft: true }), component: () => import('../components/tools/GeneratedTool.vue'), meta: { standaloneHeader: true, showInMenu: false } },
  { path: '/quick-tools/:code', name: 'generated-tool', props: true, component: () => import('../components/tools/GeneratedTool.vue'), meta: { publicEntry: true, showInMenu: false } },
  { path: '/quick-tools', name: 'quick-tools', component: () => import('../components/public/PublicLanding.vue'), meta: { publicEntry: true, showInMenu: false } },
]
