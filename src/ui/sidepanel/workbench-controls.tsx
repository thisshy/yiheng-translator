import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Button } from "../shared/components";
import { Icon } from "./icons";

// Keep the original selection while a copy action is chosen.
export function ActionMenu({
  label,
  images,
  disabled,
  children,
}: {
  label: string;
  images?: boolean;
  disabled?: boolean;
  children: ComponentChildren;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!anchor.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      if (anchor.current?.contains(document.activeElement))
        anchor.current.querySelector("button")?.focus();
    };
    document.addEventListener("keydown", escape, true);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    return () => {
      document.removeEventListener("keydown", escape, true);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
    };
  }, [open]);
  return (
    <div
      ref={anchor}
      class={images ? "side-menu image-menu" : "side-menu copy-menu"}
      onMouseDown={(e) => {
        if (!images && e.button === 0) e.preventDefault();
      }}
    >
      <Button
        variant="quiet"
        title={label}
        aria-label={label}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        {images && (
          <>
            <Icon name="image" />
            <span>{label}</span>
          </>
        )}
        <Icon name="down" />
      </Button>
      {open && (
        <div
          class="side-popover"
          onClick={(e) => {
            if ((e.target as Element).closest("button")) setOpen(false);
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
