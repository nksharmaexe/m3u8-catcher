import type { SavedLink } from "../types";
import { IconBookmark, IconCheck } from "./Icons";
import type { SavedApi } from "./useSaved";

interface Props {
  link: SavedLink;
  saved: SavedApi;
  className?: string;
  iconOnly?: boolean;
}

export function SaveButton({ link, saved, className, iconOnly = false }: Props) {
  const isSaved = saved.has(link.id);
  return (
    <button
      type="button"
      className={`btn-action save ${iconOnly ? "btn-icon-only" : ""} ${isSaved ? "saved" : ""} ${className ?? ""}`.trim()}
      onClick={(e) => {
        e.stopPropagation();
        if (isSaved) {
          saved.remove(link.id);
        } else {
          saved.save(link);
        }
      }}
      title={isSaved ? "Remove from saved" : "Save stream"}
      aria-label={isSaved ? "Remove from saved" : "Save stream"}
    >
      {iconOnly && isSaved ? (
        <IconCheck className="btn-icon text-success" />
      ) : (
        <IconBookmark
          filled={isSaved}
          className={`btn-icon ${isSaved ? "bookmark-filled" : ""}`}
        />
      )}
      {!iconOnly && <span>{isSaved ? "Saved" : "Save"}</span>}
    </button>
  );
}
