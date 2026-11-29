<template>
  <section class="requirement-scope" aria-label="交付范围">
    <p class="scope-hint">选择要交付的内容并填写数量、资料和验收要求。这里只确认需求，不扣费、不开始办理。</p>
    <p v-if="!Array.isArray(options)" role="status">交付能力尚未读取，暂不能确认范围。可关闭后重新打开。</p>
    <p v-else-if="!options.length" role="status">暂未提供可确认的交付能力，仍可保存普通需求。</p>
    <fieldset v-for="(item, index) in modelValue.items" :key="item.itemId" :disabled="disabled">
      <legend>交付项 {{ index + 1 }}</legend>
      <label>交付能力与版本
        <select :value="item.optionKey" @change="changeItem(index, { optionKey: $event.target.value, values: {} })">
          <option value="">请选择</option>
          <option v-if="item.optionKey && !selected(item)" :value="item.optionKey" disabled>原能力已不可用，请重新选择</option>
          <option v-for="option in options || []" :key="scopeOptionKey(option)" :value="scopeOptionKey(option)">{{ option.capabilityId }} · {{ option.capabilityVersion }}</option>
        </select>
      </label>
      <label v-for="[path, definition] in fields(item)" :key="path">
        {{ path.startsWith('deliverables.') ? '交付' : '要求' }} · {{ path.slice(path.indexOf('.') + 1) }}{{ definition.required ? '（必填）' : '（可选）' }} · {{ definition.unit }}
        <select v-if="definition.type === 'ENUM' || definition.type === 'BOOLEAN'" :value="item.values[path] || ''" @change="changeValue(index, path, $event.target.value)">
          <option value="">请选择</option>
          <template v-if="definition.type === 'BOOLEAN'"><option value="true">是</option><option value="false">否</option></template>
          <template v-else><option v-for="value in definition.values" :key="value" :value="value">{{ value }}</option></template>
        </select>
        <textarea
          v-else-if="definition.type === 'TEXT'"
          :value="item.values[path] || ''"
          rows="2"
          @input="changeValue(index, path, $event.target.value)"
        ></textarea>
        <input
          v-else
          :value="item.values[path] || ''"
          :inputmode="definition.type === 'INTEGER' ? 'numeric' : 'decimal'"
          @input="changeValue(index, path, $event.target.value)"
        />
        <small v-if="definition.min != null">允许范围：{{ definition.min }} — {{ definition.max }}</small>
        <small v-if="definition.maxLength != null">最多 {{ definition.maxLength }} 字符</small>
      </label>
      <div v-if="attachments.length" class="scope-choices"><span>使用资料（固定版本）</span>
        <label v-for="file in attachments" :key="`${file.fileId}@${file.version}`" class="scope-check">
          <input type="checkbox" :checked="item.inputRefs.includes(`${file.fileId}@${file.version}`)" @change="toggle(index, 'inputRefs', `${file.fileId}@${file.version}`, $event.target.checked)" />
          {{ file.displayName || file.fileId }} · 版本 {{ file.version }}
        </label>
      </div>
      <div v-if="index" class="scope-choices"><span>依赖先前交付项（按需选择）</span>
        <label v-for="(prior, before) in modelValue.items.slice(0, index)" :key="prior.itemId" class="scope-check">
          <input type="checkbox" :checked="item.dependsOn.includes(prior.itemId)" @change="toggle(index, 'dependsOn', prior.itemId, $event.target.checked)" />交付项 {{ before + 1 }}
        </label>
      </div>
      <button type="button" @click="remove(index)">移除此项</button>
    </fieldset>
    <button type="button" :disabled="disabled || !options?.length" @click="add">添加交付项</button>
    <label>验收要求<textarea
      :value="modelValue.acceptanceText"
      :disabled="disabled"
      maxlength="20000"
      rows="3"
      @input="patch({ acceptanceText: $event.target.value })"
    ></textarea></label>
    <label class="scope-check"><input
      type="checkbox"
      :checked="modelValue.confirmed"
      :disabled="disabled || !options?.length"
      @change="emit('update:modelValue', { ...modelValue, confirmed: $event.target.checked })"
    />我已核对交付内容、数量和资料，按此范围预估费用</label>
    <p class="scope-hint">未勾选时仅保存普通需求。正文或资料发生变化后，原确认范围失效；保存不会自动承办。</p>
  </section>
</template>
<script setup>
import { scopeOptionKey } from '@/composables/juyiting/requirementScope.js'
const props = defineProps({ modelValue: { type: Object, required: true }, options: { type: Array, default: null }, attachments: { type: Array, default: () => [] }, disabled: Boolean })
const emit = defineEmits(['update:modelValue'])
const selected = item => props.options?.find(option => scopeOptionKey(option) === item.optionKey)
const fields = item => Object.entries(selected(item)?.fields || {}).sort(([a], [b]) => a.localeCompare(b))
const patch = value => emit('update:modelValue', { ...props.modelValue, ...value, confirmed: false })
const changeItem = (index, value) => patch({ items: props.modelValue.items.map((item, i) => i === index ? { ...item, ...value } : item) })
const changeValue = (index, path, value) => changeItem(index, { values: { ...props.modelValue.items[index].values, [path]: value } })
const toggle = (index, field, value, checked) => changeItem(index, { [field]: checked ? [...props.modelValue.items[index][field], value] : props.modelValue.items[index][field].filter(v => v !== value) })
const add = () => patch({ items: [...props.modelValue.items, { itemId: crypto.randomUUID(), optionKey: '', values: {}, inputRefs: [], dependsOn: [] }] })
const remove = index => { const id = props.modelValue.items[index].itemId; patch({ items: props.modelValue.items.filter((_, i) => i !== index).map(item => ({ ...item, dependsOn: item.dependsOn.filter(ref => ref !== id) })) }) }
</script>
<style scoped>
.requirement-scope { min-width: 0; overflow-wrap: anywhere; }
fieldset { min-width: 0; margin: 12px 0; border: 1px solid var(--hall-border, #e3e5dc); border-radius: 8px; padding: 12px; }
label { display: grid; gap: 6px; margin: 12px 0; }
input, select, textarea { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; font: inherit; color: inherit; padding: 9px; border: 1px solid var(--hall-border, #e3e5dc); border-radius: 7px; background: #fff; }
textarea { resize: vertical; }
.scope-check { display: flex; align-items: start; gap: 8px; min-height: 28px; }
.scope-check input { width: auto; flex: none; margin-top: 5px; }
.scope-hint, small { color: var(--hall-text-muted, #68716b); font-size: 12px; }
button { min-height: 44px; padding: 7px 10px; font: inherit; color: var(--hall-brand, #923f30); background: transparent; border: 1px solid var(--hall-border, #e3e5dc); border-radius: 7px; cursor: pointer; }
button:disabled { opacity: .55; cursor: default; }
:is(button, input, textarea, select):focus-visible { outline: 2px solid var(--hall-brand, #923f30); outline-offset: 2px; }
</style>
