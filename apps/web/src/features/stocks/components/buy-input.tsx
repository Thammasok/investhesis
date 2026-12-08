import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import type { FieldErrors, FieldName, FormValues } from '../stock-form-model'
import { FieldMessage, Required } from './form-controls'
import { errorProps } from './form-field-props'

type BuyName = 'buyDate' | 'buyTime' | 'buyShares' | 'buyPrice' | 'buyFee' | 'buyNote'

type Props = {
  name: BuyName
  label: string
  values: FormValues
  errors: FieldErrors
  pending: boolean
  set: <K extends keyof FormValues>(key: K, value: FormValues[K]) => void
  type?: 'date' | 'time'
  required?: boolean
  decimal?: boolean
  addon?: string | undefined
  max?: string
}

/** One field of the first-buy card; its error is kept as the domain's rule message and worded by `FieldMessage`. */
export function BuyInput({ name, label, values, errors, pending, set, type, required, decimal, addon, max }: Props) {
  const id = `stock-${name}`
  const field: FieldName = name
  const common = {
    id,
    'data-field': name,
    value: values[name],
    disabled: pending,
    autoComplete: 'off',
    onChange: (e: { target: { value: string } }) => set(name, e.target.value),
    ...errorProps(field, errors[field]),
  }
  return (
    <Field data-invalid={errors[field] ? true : undefined}>
      <FieldLabel htmlFor={id}>
        {label}
        {required ? <Required /> : null}
      </FieldLabel>
      {addon ? (
        <InputGroup>
          <InputGroupAddon>
            <span aria-hidden="true">{addon}</span>
          </InputGroupAddon>
          <InputGroupInput {...common} type="text" inputMode="decimal" className="tabular-nums" />
        </InputGroup>
      ) : (
        <Input {...common} type={type ?? 'text'} {...(max ? { max } : {})} {...(decimal ? { inputMode: 'decimal' as const, className: 'tabular-nums' } : {})} />
      )}
      <FieldMessage name={field} error={errors[field]} />
    </Field>
  )
}
