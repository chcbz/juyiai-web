export const skillToolRoutes = [
  ...['white-square', 'image-resize'].map(tool => ({
    path: `/tools/${tool}`, name: tool, component: () => import('../components/tools/ImageFitTool.vue'),
    props: { white: tool === 'white-square' }, meta: { publicEntry: true, showInMenu: false }
  })),
  { path: '/tools/text-check', name: 'text-check', component: () => import('../components/tools/TextCheckTool.vue'), meta: { publicEntry: true, showInMenu: false } }
]
