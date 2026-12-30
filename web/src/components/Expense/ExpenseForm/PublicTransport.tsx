import { FC, useEffect, useState } from 'react'

import type { EditExpenseById, CreateExpenseInput } from 'types/graphql'

import {
  Controller,
  FieldError,
  Form,
  Label,
  RWGqlError,
  TextField,
  useForm,
} from '@cedarjs/forms'

import DatetimeLocalField from 'src/components/Custom/DatePicker'
import { Combobox } from 'src/components/ui/combobox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'src/components/ui/Select'

import { CommonFields } from './CommonFields'
import {
  CURRENCIES_OF_COUTRIES,
  decimalField,
  DISTANCE_UNITS,
  parseDecimal,
  TAXI_CAR_SIZES,
  TAXI_DEFAULT_DRIVETRAIN,
  TAXI_DEFAULT_SIZE,
  TAXI_DRIVETRAINS,
  taxiEmission,
  toKilometers,
  TRAVEL_DISTANCE_OPTIONS,
  travelDistanceEmission,
  travelDistanceOption,
} from './constants'
import { ExchangeRateField } from './ExchangeRateField'
import type { BaseExpenseFormValues } from './formValues'
import SaveButton from './SaveButton'
import { getCurrencyConversionRate } from './service'
import UploadReciepts from './UploadReciepts'

type FormExpense = NonNullable<EditExpenseById['expense']>

interface ExpenseFormProps {
  onSave: (data: CreateExpenseInput, id?: number) => void
  expense?: FormExpense
  trips: { id: number; name: string }[]
  error?: RWGqlError
  loading?: boolean
  categoryId: number
  name: string
}

// The fields this form reads and writes through formMethods
interface PublicTransportFormValues extends BaseExpenseFormValues {
  // In distanceUnit; converted to km before saving and computing emissions
  distance: number
  distanceUnit: 'km' | 'miles'
  // Taxi only
  carSize: string
  drivetrain: string
  // Bus, train and ferry: which factor applies (e.g. coach, foot passenger)
  travelOption: string
}

export const PublicTransport: FC<ExpenseFormProps> = (
  props: ExpenseFormProps
) => {
  const date = new Date()
  const isTaxi = props.name === 'Taxi'

  // Taxi picks car size and drivetrain; bus, train and ferry pick one option
  const optionSelects: {
    name: 'carSize' | 'drivetrain' | 'travelOption'
    label: string
    options: readonly { value: string; label: string }[]
  }[] = isTaxi
    ? [
        { name: 'carSize', label: 'Car size', options: TAXI_CAR_SIZES },
        { name: 'drivetrain', label: 'Drivetrain', options: TAXI_DRIVETRAINS },
      ]
    : [
        {
          name: 'travelOption',
          label: 'Type',
          options: TRAVEL_DISTANCE_OPTIONS[props.name] || [],
        },
      ]

  const formMethods = useForm<PublicTransportFormValues>({
    defaultValues: {
      currency: props.expense?.currency || 'NOK',
      exchangeRate: props.expense?.exchangeRate || 1,
      distanceUnit: 'km',
      carSize: props.expense?.carSize || TAXI_DEFAULT_SIZE,
      drivetrain: props.expense?.fuelType || TAXI_DEFAULT_DRIVETRAIN,
      travelOption: travelDistanceOption(props.name, props.expense?.fuelType)
        ?.value,
    },
  })

  const [fileName, setFileName] = useState(
    props.expense?.receipt?.fileName || ''
  )
  const [fileType, setFileType] = useState(
    props.expense?.receipt?.fileType || ''
  )
  const [receiptUrl, setReceiptUrl] = useState(
    props.expense?.receipt?.url || ''
  )
  const [exchangeRate, setExchangeRate] = useState(
    props.expense?.exchangeRate || 1
  )
  const [selectedDate, setSelectedDate] = useState(date)

  const onCurrencyChange = async (value: string) => {
    try {
      const exchangeRate = await getCurrencyConversionRate(value, selectedDate)
      if (exchangeRate === 0) {
        formMethods.setError('exchangeRate', {
          type: 'manual',
          message: 'Failed to fetch exchange rate. Please enter manually.',
        })
      } else {
        formMethods.clearErrors('exchangeRate')
        setExchangeRate(exchangeRate)
        formMethods.setValue('exchangeRate', exchangeRate)
        const amount = formMethods.getValues('amount')

        if (amount) {
          const nokAmount = (amount * exchangeRate).toFixed(2)
          formMethods.setValue('nokAmount', parseFloat(nokAmount))
        }
      }
    } catch {
      formMethods.setError('exchangeRate', {
        type: 'manual',
        message: 'Failed to fetch exchange rate. Please enter manually.',
      })
    }
  }

  const getEmission = async (
    data: PublicTransportFormValues,
    kilometers: number
  ) => {
    const { carSize, drivetrain, travelOption } = data
    const emission = isTaxi
      ? taxiEmission(kilometers, carSize, drivetrain)
      : travelDistanceEmission(props.name, travelOption, kilometers)

    return {
      scope1Co2Emissions: 0,
      scope2Co2Emissions: 0,
      scope3Co2Emissions: Number(emission.toFixed(2)),
    }
  }

  const onSubmit = async (data: PublicTransportFormValues) => {
    const {
      date,
      tripId,
      amount,
      currency,
      nokAmount,
      exchangeRate,
      description,
      merchant,
      distance,
      distanceUnit,
      carSize,
      drivetrain,
      travelOption,
    } = data
    const kilometers = toKilometers(distance, distanceUnit)

    const receipt = receiptUrl
      ? { url: receiptUrl, fileName: fileName!, fileType: fileType! }
      : undefined

    const emission = await getEmission(data, kilometers)

    const dataWithReceipt = {
      date: date instanceof Date ? date.toISOString() : date,
      tripId: Number(tripId),
      amount,
      currency,
      nokAmount,
      exchangeRate: Number(exchangeRate),
      categoryId: props.categoryId,
      fuelAmountLiters: 0.0,
      fuelType: isTaxi ? drivetrain : travelOption,
      carSize: isTaxi ? carSize : null,
      kilometers,
      kwh: 0,
      description,
      merchant,
      scope3CategoryId: 6,
      ...emission,
      receipt,
    }

    props.onSave(dataWithReceipt, props?.expense?.id)
  }

  useEffect(() => {
    async function fetchExchangeRate(currency: string) {
      const exchangeRate = await getCurrencyConversionRate(
        currency,
        selectedDate
      )
      formMethods.setValue('exchangeRate', exchangeRate)
      setExchangeRate(exchangeRate)
    }
    if (props.expense?.currency) {
      fetchExchangeRate(props.expense?.currency)
    } else {
      // ponytail: no expense = new form, defaults to NOK which is 1:1 to NOK
      formMethods.setValue('exchangeRate', 1)
    }
  }, [selectedDate, formMethods, props.expense?.currency])

  return (
    <Form formMethods={formMethods} onSubmit={onSubmit}>
      <div className="grid grid-cols-2 gap-x-4">
        <div>
          <Label
            name="date"
            className="rw-label"
            errorClassName="rw-label rw-label-error"
          >
            Date
          </Label>

          <DatetimeLocalField
            name="date"
            defaultValue={new Date()}
            onChange={(date) => setSelectedDate(date)}
            className="rw-input-calendar"
            errorClassName="rw-input rw-input-error"
            validation={{ required: true }}
          />

          <FieldError name="date" className="rw-field-error" />
        </div>

        <div>
          <Label
            name="distance"
            className="rw-label"
            errorClassName="rw-label rw-label-error"
          >
            Distance
          </Label>
          <div className="flex items-center gap-x-2">
            <TextField
              name="distance"
              inputMode="decimal"
              defaultValue={props.expense?.kilometers || undefined}
              placeholder="0"
              className="rw-input flex-1"
              errorClassName="rw-input rw-input-error flex-1"
              validation={{ required: true, min: 0, ...decimalField }}
            />
            <Controller
              name="distanceUnit"
              render={({ field }) => (
                <Select onValueChange={field.onChange} value={field.value}>
                  <SelectTrigger
                    aria-label="Distance unit"
                    className="mt-2 w-24"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DISTANCE_UNITS.map((unit) => (
                      <SelectItem key={unit.value} value={unit.value}>
                        {unit.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>
          <FieldError name="distance" className="rw-field-error" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-4">
        {optionSelects.map(({ name, label, options }) => (
          <div key={name}>
            <Label name={name} className="rw-label mb-2">
              {label}
            </Label>
            <Controller
              name={name}
              rules={{ required: true }}
              render={({ field }) => (
                <Select onValueChange={field.onChange} value={field.value}>
                  <SelectTrigger aria-label={label}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {options.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-x-4 lg:grid-cols-4">
        <div>
          <Label
            name="amount"
            className="rw-label"
            errorClassName="rw-label rw-label-error"
          >
            Amount
          </Label>
          <TextField
            name="amount"
            placeholder="0"
            inputMode="decimal"
            defaultValue={props?.expense?.amount || undefined}
            className="rw-input"
            onChange={(e) => {
              const value = parseDecimal(e.target.value)
              const nokAmount = ((value ?? 0) * exchangeRate).toFixed(2)
              formMethods.setValue('nokAmount', parseFloat(nokAmount))
            }}
            errorClassName="rw-input rw-input-error"
            validation={{ required: true, ...decimalField }}
          />
          <FieldError name="amount" className="rw-field-error" />
        </div>

        <div>
          <Label
            name="currency"
            className="rw-label mb-2"
            errorClassName="rw-label rw-label-error"
          >
            Currency
          </Label>

          <Controller
            name="currency"
            defaultValue={props.expense?.currency}
            rules={{ required: true }}
            render={({ field }) => (
              <Combobox
                Data={CURRENCIES_OF_COUTRIES}
                defaultValue={props.expense?.currency || 'NOK'}
                defaultText="Currency"
                isActive={true}
                onChangeHandle={(value) => {
                  field.onChange(value)
                  onCurrencyChange(value)
                }}
              />
            )}
          />
          <FieldError name="currency" className="rw-field-error" />
        </div>

        <ExchangeRateField
          formMethods={formMethods}
          defaultValue={props.expense?.exchangeRate}
          onRateChange={setExchangeRate}
        />

        <div>
          <Label
            name="nokAmount"
            className="rw-label"
            errorClassName="rw-label rw-label-error"
          >
            NOK amount
          </Label>
          <TextField
            name="nokAmount"
            disabled
            defaultValue={
              props.expense?.nokAmount ? Number(props.expense.nokAmount) : 0
            }
            className="rw-input rw-input-disabled"
            errorClassName="rw-input rw-input-error"
            validation={{ valueAsNumber: true, required: true }}
          />
          <FieldError name="nokAmount" className="rw-field-error" />
        </div>
      </div>

      <div className="grid grid-cols-1">
        <div>
          <Label
            name="merchant"
            className="rw-label"
            errorClassName="rw-label rw-label-error"
          >
            Merchant
          </Label>
          <TextField
            name="merchant"
            defaultValue={props.expense?.merchant || ''}
            className="rw-input"
            errorClassName="rw-input rw-input-error"
            validation={{ valueAsNumber: false }}
          />
          <FieldError name="merchant" className="rw-field-error" />
        </div>
      </div>

      <CommonFields
        trips={props.trips}
        tripId={props.expense?.tripId}
        description={props.expense?.description}
        formMethods={formMethods}
      />

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <UploadReciepts
          fileName={fileName}
          fileType={fileType}
          id={props.expense?.receipt?.id}
          receiptUrl={receiptUrl}
          setFileName={setFileName}
          setFileType={setFileType}
          setReceiptUrl={setReceiptUrl}
        />
        <SaveButton
          saving={props.loading || formMethods.formState.isSubmitting}
        />
      </div>
    </Form>
  )
}
