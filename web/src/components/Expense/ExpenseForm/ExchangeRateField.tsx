import { FieldError, Label, TextField, UseFormReturn } from '@cedarjs/forms'

import { decimalField, parseDecimal } from './constants'

interface ExchangeRateFieldProps {
  // Needs the form's `amount` and `nokAmount` fields; any form values shape.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  formMethods: UseFormReturn<any, unknown>
  defaultValue?: number | null
  /** Called with the parsed rate (0 when empty/invalid) on every edit. */
  onRateChange: (rate: number) => void
}

/** Exchange rate input: comma and dot are equal decimal separators. */
export const ExchangeRateField = ({
  formMethods,
  defaultValue,
  onRateChange,
}: ExchangeRateFieldProps) => (
  <div>
    <Label
      name="exchangeRate"
      className="rw-label"
      errorClassName="rw-label rw-label-error"
    >
      Exchange rate
    </Label>
    <TextField
      name="exchangeRate"
      data-testid="exchange-rate-input"
      placeholder="0"
      inputMode="decimal"
      defaultValue={defaultValue || undefined}
      className="rw-input"
      errorClassName="rw-input rw-input-error"
      validation={{
        required: true,
        ...decimalField,
        validate: (value) =>
          (typeof value === 'number' && value > 0) ||
          'Exchange rate must be greater than 0',
      }}
      onChange={(e) => {
        const rate = parseDecimal(e.target.value) ?? 0
        onRateChange(rate)
        formMethods.clearErrors('exchangeRate')

        const amount = formMethods.getValues('amount')
        if (amount) {
          formMethods.setValue(
            'nokAmount',
            parseFloat((amount * rate).toFixed(2))
          )
        }
      }}
    />
    <FieldError name="exchangeRate" className="rw-field-error" />
  </div>
)
