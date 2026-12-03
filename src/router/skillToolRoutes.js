export const skillToolRoutes = [
  { path: '/quick-tools/:code', name: 'generated-tool', props: true, component: () => import('../components/tools/GeneratedTool.vue'), meta: { publicEntry: true, showInMenu: false } },
  { path: '/quick-tools', name: 'quick-tools', component: () => import('../components/public/PublicLanding.vue'), meta: { publicEntry: true, showInMenu: false } },
  { path:'/tools/image-generate', name:'image-generate', component:()=>import('../components/tools/ImageGenerate.vue'), meta:{publicEntry:true,showInMenu:false} },
  { path:'/tools/bili-subtitles', name:'bili-subtitles', component:()=>import('../components/tools/VideoSubtitles.vue'), meta:{publicEntry:true,showInMenu:false} },
  ...['white-square', 'image-resize'].map(tool => ({
    path: `/tools/${tool}`, name: tool, component: () => import('../components/tools/ImageFitTool.vue'),
    props: { white: tool === 'white-square' }, meta: { publicEntry: true, showInMenu: false }
  })),
  { path: '/tools/text-check', name: 'text-check', component: () => import('../components/tools/TextCheckTool.vue'), meta: { publicEntry: true, showInMenu: false } }
]
