interface Props {
  enabled: boolean;
  folderName: string;
  onChange: (v: boolean) => void;
}

export function AutoSaveToggle({ enabled, folderName, onChange }: Props) {
  return (
    <label
      className="autosave"
      title={`Auto-save 1080p streams to ${folderName}`}
    >
      <span className={`toggle-switch ${enabled ? "on" : ""}`}>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="toggle-thumb" />
      </span>
      <span className="autosave-text">Auto-save 1080p to this folder</span>
    </label>
  );
}
