import { defineComponent, h } from 'vue'
import { compile } from './compile-vue-component.js'
import * as inbox from '../../src/composables/juyiting/usePrivateInbox.js'
import * as sessions from '../../src/composables/juyiting/usePrivateDockSession.js'
import * as panels from '../../src/composables/juyiting/useHallPanels.js'
import * as pageReturn from '../../src/composables/juyiting/useHallPageReturn.js'
const Probe = defineComponent({ props: ['draft', 'initialPrivateInputs'], setup (props, { emit, expose, slots }) {
  let inputs = props.initialPrivateInputs || []
  expose({ captureView: () => ({}), resumeView () {}, materialDraft: () => ({ inputs }),
    applyMaterialDraft: value => { inputs = value; return true },
    attach: value => { inputs = value }, get materialOccupied () { return inputs.length > 0 } })
  return () => h('section', [slots.empty?.({locked:false}), slots['draft-reference']?.(),
    h('textarea', { value: props.draft, onInput: e => emit('update:draft', e.target.value) }),
    h('button', { class: 'probe-send', onClick: () => emit('send-message') }),
    h('button', { class: 'probe-new', onClick: () => emit('new-conversation') }),
    h('button', { class: 'probe-history', onClick: () => emit('select-conversation', '101') })])
} })
export const Dock = compile('src/components/juyiting/HallPrivateDock.vue', 'dock', {
  '../../composables/juyiting/usePrivateInbox.js': inbox,
  '../../composables/juyiting/usePrivateDockSession.js': sessions, '../../composables/juyiting/useHallPanels.js': panels,
  '../../composables/juyiting/useHallPageReturn.js': pageReturn, './PrivateDiscussionPanel.vue': Probe })
