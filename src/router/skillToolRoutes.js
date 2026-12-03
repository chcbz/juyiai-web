export const skillToolRoutes = [
  { path: '/quick-tools/:code', name: 'generated-tool', props: true, component: () => import('../components/tools/GeneratedTool.vue'), meta: { publicEntry: true, showInMenu: false } },
  { path: '/quick-tools', name: 'quick-tools', component: () => import('../components/public/PublicLanding.vue'), meta: { publicEntry: true, showInMenu: false } },
]
