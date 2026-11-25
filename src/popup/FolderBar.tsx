import { useState } from "react";
import { IconFolder, IconPlus } from "./Icons";
import type { SavedApi } from "./useSaved";

export function FolderBar({ saved }: { saved: SavedApi }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");

  const submit = async () => {
    const n = name.trim();
    if (!n) return;
    await saved.addFolder(n);
    setName("");
    setAdding(false);
  };

  return (
    <div className="folderbar">
      <div className="folderbar-label">
        <IconFolder className="folderbar-icon" />
        <span>Save to</span>
      </div>

      {adding ? (
        <div className="folderbar-input-group">
          <input
            autoFocus
            className="folderbar-input"
            value={name}
            placeholder="Folder name..."
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit();
              if (e.key === "Escape") setAdding(false);
            }}
          />
          <button type="button" className="btn-primary" onClick={() => void submit()}>
            Add
          </button>
          <button type="button" onClick={() => setAdding(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="folderbar-select-group">
          <select
            className="folderbar-select"
            value={saved.currentFolderId}
            onChange={(e) => saved.setCurrentFolder(e.target.value)}
            aria-label="Select save folder"
          >
            {saved.folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-icon-square"
            onClick={() => setAdding(true)}
            title="Create new folder"
            aria-label="Create new folder"
          >
            <IconPlus />
          </button>
        </div>
      )}
    </div>
  );
}
