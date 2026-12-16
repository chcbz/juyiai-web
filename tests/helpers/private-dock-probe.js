import { defineComponent, h } from 'vue'
import { compile } from './compile-vue-component.js'
import * as sessions from '../../src/composables/juyiting/usePrivateDockSession.js'
import * as panels from '../../src/composables/juyiting/useHallPanels.js'
import * as pageReturn from '../../src/composables/juyiting/useHallPageReturn.js'
const Probe = defineComponent({ props: ['draft', 'initialPrivateInputs'], setup (props, { emit, expose }) {
  let inputs = props.initialPrivateInputs || []
  expose({ captureView: () => ({}), resumeView () {}, materialDraft: () => ({ inputs }),
    applyMaterialDraft: value => { inputs = value; return true },
    attach: value => { inputs = value }, get materialOccupied () { return inputs.length > 0 } })
  return () => h('textarea', {
  value: props.draft, onInput: e => emit('update:draft', e.target.value) })
} })
export const Dock = compile('src/components/juyiting/HallPrivateDock.vue', 'dock', {
  '../../composables/juyiting/usePrivateDockSession.js': sessions, '../../composables/juyiting/useHallPanels.js': panels,
  '../../composables/juyiting/useHallPageReturn.js': pageReturn, './PrivateDiscussionPanel.vue': Probe })
