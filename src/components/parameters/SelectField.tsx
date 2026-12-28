import { Field } from './Field';

export interface SelectOption<Value extends string = string> {
  value: Value;
  label: string;
  disabled?: boolean;
}

export function SelectOptions({ options }: { options: readonly SelectOption[] }) {
  return options.map(({ value, label, disabled }) => (
    <option key={value} value={value} disabled={disabled}>{label}</option>
  ));
}

interface SelectFieldProps<Value extends string> {
  label: string;
  description: string;
  value: Value;
  options: ReadonlyArray<SelectOption<NoInfer<Value>>>;
  disabled?: boolean;
  onChange: (value: Value) => void;
}

export function SelectField<Value extends string>(props: SelectFieldProps<Value>) {
  const { label, description, value, options, disabled, onChange } = props;
  return (
    <Field label={label} description={description}>
      {(control) => (
        <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as Value)} {...control}>
          <SelectOptions options={options} />
        </select>
      )}
    </Field>
  );
}
