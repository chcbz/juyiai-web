<template>
  <div class="juyi-hall-entry">
    <div ref="juyiHallContainer" class="juyi-hall-background">
      <JuyiHall
        :onboarding-visible="onboardingState.visible"
        @open-onboarding="reopen"
        @onboarding-auth-ready="onAuthReady"
        @return-active="returnActive = $event"
      />
    </div>

    <HallOnboarding
      v-model="onboardingState.visible"
      :template="templateId"
      :return-focus-target="onboardingReturnFocusTarget"
      @later="snooze"
      @skip="skip"
      @complete="complete"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useGlobalStore } from '@/stores/global'
import { useApiStore } from '@/stores/api'
import { guestDemoTemplates } from '@/constants/publicBetaDemo'
import JuyiHall from './JuyiHall.vue'
import HallOnboarding from '@/components/juyiting/HallOnboarding.vue'
import {
  consumeGuestDemoTemplateQuery,
  createHallOnboarding,
  hallOnboardingSubject
} from '@/composables/juyiting/useHallOnboarding'

const route = useRoute()
const router = useRouter()
const globalStore = useGlobalStore()
const apiStore = useApiStore()
// A direct panel visit should not be interrupted by the home tour. Manual help remains available.
const directPanel = Boolean(route.query?.panel)
const returnActive = ref(false)
const authReady = ref(false)
const handoffReady = ref(false)
const onboardingState = reactive({ visible: false, status: null, snoozed: false })
const templateId = ref(null)
const juyiHallContainer = ref(null)
const onboardingReturnFocusTarget = ref(null)
let onboarding = null

const currentSubject = computed(() => hallOnboardingSubject(globalStore))

const browserStorage = name => {
  try {
    return window[name]
  } catch {
    return null
  }
}

const syncOnboarding = (explicit = false) => {
  if (!authReady.value || !handoffReady.value || ((returnActive.value || directPanel) && !explicit)) return
  onboarding = createHallOnboarding({
    subject: currentSubject.value,
    localStorage: browserStorage('localStorage'),
    sessionStorage: browserStorage('sessionStorage')
  })
  Object.assign(onboardingState, onboarding.snapshot())
}

watch(returnActive, value => { if (value) onboardingState.visible = false; else syncOnboarding() })

const updateOnboarding = action => {
  if (!authReady.value || !handoffReady.value) return
  if (!onboarding) syncOnboarding(action === 'open')
  if (!onboarding) return
  Object.assign(onboardingState, onboarding[action]())
}

const onAuthReady = generation => {
  if (generation !== apiStore.authorizationGeneration) return
  authReady.value = true
  syncOnboarding()
}

const reopen = invoker => {
  onboardingReturnFocusTarget.value = invoker || null
  updateOnboarding('open')
}
const snooze = () => updateOnboarding('snooze')
const skip = () => updateOnboarding('skip')
const complete = () => updateOnboarding('complete')

onMounted(async () => {
  const handoff = consumeGuestDemoTemplateQuery(route.query, guestDemoTemplates)
  templateId.value = handoff.templateId
  try {
    if (handoff.consumed) {
      await router.replace({ path: route.path, query: handoff.query, hash: route.hash })
    }
  } catch {
    // Query cleanup is best effort. Onboarding must still be initialized.
  } finally {
    handoffReady.value = true
    syncOnboarding()
  }
})

watch(() => apiStore.authorizationGeneration, () => {
  authReady.value = false
  onboarding = null
  onboardingState.visible = false
}, { flush: 'sync' })

watch(currentSubject, (subject, previousSubject) => {
  if (subject !== previousSubject) syncOnboarding()
})
</script>

<style scoped>
.juyi-hall-entry { position: relative; height: 100%; min-height: 100%; }
.juyi-hall-background { height: 100%; min-height: 100%; }
</style>
