import { Field } from './Field';

interface SwitchFieldProps {
  label: string;
  description: string;
  checked: boolean;
  onText?: string;
  offText?: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export function SwitchField({ label, description, checked, onText = '开启', offText = '关闭', disabled, onChange }: SwitchFieldProps) {
  return (
    <Field label={label} description={description}>
      {() => (
        <label className="switch-row">
          <input type="checkbox" disabled={disabled} checked={checked} onChange={(event) => onChange(event.target.checked)} />
          <span />
          {checked ? onText : offText}
        </label>
      )}
    </Field>
  );
}
