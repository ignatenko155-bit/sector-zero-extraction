import type { ItemDef } from '../types/game';

interface ItemIconProps {
  item: ItemDef;
  className?: string;
}

/** Inline-SVG иконка предмета из данных (viewBox 0 0 24 24). */
export function ItemIcon({ item, className = 'h-5 w-5' }: ItemIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: item.icon }}
    />
  );
}
