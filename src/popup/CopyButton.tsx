import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { IconCheck, IconCopy } from "./Icons";

interface Props {
  label: string;
  getText: () => string;
  title?: string;
  className?: string;
  showIcon?: boolean;
  iconOnly?: boolean;
  icon?: ReactNode;
}

export function CopyButton({
  label,
  getText,
  title,
  className,
  showIcon = true,
  iconOnly = false,
  icon,
}: Props) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>();

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await navigator.clipboard.writeText(getText());
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1100);
  };

  return (
    <button
      type="button"
      className={`btn-action ${iconOnly ? "btn-icon-only" : ""} ${className ?? ""} ${copied ? "copied" : ""}`.trim()}
      onClick={onClick}
      title={title ?? label}
      aria-label={title ?? label}
    >
      {copied ? (
        <>
          <IconCheck className="btn-icon text-success" />
          {!iconOnly && <span>Copied!</span>}
        </>
      ) : (
        <>
          {showIcon && (icon ?? <IconCopy className="btn-icon" />)}
          {!iconOnly && <span>{label}</span>}
        </>
      )}
    </button>
  );
}
