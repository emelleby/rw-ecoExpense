import React from 'react'

import type { FieldValues } from 'react-hook-form'

import {
  Controller,
  FieldError,
  Label,
  TextField,
  UseFormReturn,
} from '@cedarjs/forms'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'src/components/ui/Select'

// Generic type parameter for form values
interface CommonFieldsProps<T extends FieldValues = Record<string, unknown>> {
  trips: { id: number; name: string }[]
  tripId?: number
  description?: string | null
  formMethods?: UseFormReturn<T, unknown>
}

export const CommonFields = <T extends FieldValues = Record<string, unknown>>(
  props: CommonFieldsProps<T>
) => {
  const { trips, tripId, description, formMethods } = props

  return (
    <>
      <div className="grid grid-cols-1 gap-x-4">
        <Label
          name="description"
          className="rw-label"
          errorClassName="rw-label rw-label-error"
        >
          Description
        </Label>

        <TextField
          name="description"
          defaultValue={description ?? undefined}
          className="rw-input"
          errorClassName="rw-input rw-input-error"
        />

        <FieldError name="description" className="rw-field-error" />
      </div>
      <div>
        <Label
          name="tripId"
          htmlFor="tripId"
          className="rw-label mb-2"
          errorClassName="rw-label rw-label-error"
        >
          Trip
        </Label>
        <Controller
          name="tripId"
          defaultValue={tripId || (trips.length > 0 ? trips[0].id : undefined)}
          data-testid="trip-select"
          rules={{ required: true }}
          render={({ field }) => (
            <Select
              onValueChange={(value) => {
                field.onChange(Number(value))
                if (formMethods) {
                  // Use type assertion to handle the dynamic field name
                  ;(
                    formMethods as UseFormReturn<Record<string, unknown>>
                  ).setValue('tripId', Number(value))
                }
              }}
              value={field.value?.toString()}
            >
              <SelectTrigger id="tripId" data-testid="trip-select">
                <SelectValue placeholder="Select a trip..." />
              </SelectTrigger>
              <SelectContent>
                {trips?.map((trip) => (
                  <SelectItem key={trip.id} value={trip.id.toString()}>
                    {trip.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        <FieldError name="tripId" className="rw-field-error" />
      </div>
    </>
  )
}
