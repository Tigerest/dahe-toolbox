import type { FeatureDefinition } from '../../../shared/types';

interface PresetChoicesProps {
  feature: FeatureDefinition;
  activePresetId: string;
  onSelect: (presetId: string) => void;
}

export function PresetChoices({ feature, activePresetId, onSelect }: PresetChoicesProps) {
  return (
    <div className="feature-preset-choices" aria-label={`${feature.shortName}处理方式`}>
      {feature.presets.map((preset) => {
        const active = preset.id === activePresetId;
        return (
          <button
            type="button"
            key={preset.id}
            className={active ? 'is-active' : ''}
            aria-pressed={active}
            onClick={() => onSelect(preset.id)}
          >
            <strong>{preset.name}</strong>
            <span>{preset.description}</span>
          </button>
        );
      })}
    </div>
  );
}
