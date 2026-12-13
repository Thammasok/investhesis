import { useTranslation } from 'react-i18next'
import { AI_MODELS, type AiProvider } from '@investhesis/domain'
import { FieldError, FieldLabel, Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'

export const OTHER_MODEL = '__other__'

type ModelPickerProps = {
  provider: AiProvider
  /** A curated id or `OTHER_MODEL`. */
  choice: string
  customId: string
  readOnly: boolean
  problem: string | null
  describedBy?: string
  customRef: React.RefObject<HTMLInputElement | null>
  selectRef: React.RefObject<HTMLButtonElement | null>
  onChoice: (choice: string) => void
  onCustomId: (id: string) => void
}

/** The curated models of the provider plus "Other model id…", which reveals a monospace input. */
export function ModelPicker({ provider, choice, customId, readOnly, problem, describedBy, customRef, selectRef, onChoice, onCustomId }: ModelPickerProps) {
  const { t } = useTranslation('ai')
  const other = choice === OTHER_MODEL
  return (
    <Field data-invalid={problem ? true : undefined}>
      <FieldLabel htmlFor="ai-model">{t('dialog.model')}</FieldLabel>
      <Select value={choice} onValueChange={onChoice} disabled={readOnly}>
        <SelectTrigger id="ai-model" ref={selectRef} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {AI_MODELS[provider].map((m) => (
            <SelectItem key={m.id} value={m.id}>
              {m.name}
            </SelectItem>
          ))}
          <SelectSeparator />
          <SelectItem value={OTHER_MODEL}>{t('dialog.otherModel')}</SelectItem>
        </SelectContent>
      </Select>
      {other ? (
        <Input
          ref={customRef}
          aria-label={t('dialog.customModel')}
          value={customId}
          readOnly={readOnly}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          className="font-mono"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? describedBy : undefined}
          onChange={(e) => onCustomId(e.target.value)}
        />
      ) : null}
      {problem ? <FieldError id={describedBy}>{problem}</FieldError> : null}
    </Field>
  )
}
