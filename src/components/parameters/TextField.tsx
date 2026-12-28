import { Field } from './Field';

interface TextFieldProps {
  label: string;
  description: string;
  value: string;
  placeholder: string;
  disabled?: boolean;
  wide?: boolean;
  onChange: (value: string) => void;
}

export function TextField({ label, description, value, placeholder, disabled, wide, onChange }: TextFieldProps) {
  return (
    <Field label={label} description={description} wide={wide}>
      {(control) => (
        <input
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          {...control}
        />
      )}
    </Field>
  );
}
