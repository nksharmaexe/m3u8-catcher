import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { IconMore } from "./Icons";

interface Props {
  children: (close: () => void) => ReactNode;
  title?: string;
  buttonClassName?: string;
}

export function MoreMenu({
  children,
  title = "More actions",
  buttonClassName = "btn-icon-square",
}: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div
      className="menu-wrap"
      ref={ref}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className={buttonClassName}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        title={title}
        aria-label={title}
        aria-expanded={open}
      >
        <IconMore className="btn-icon" />
      </button>
      {open && (
        <div className="menu-popover" role="menu">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
