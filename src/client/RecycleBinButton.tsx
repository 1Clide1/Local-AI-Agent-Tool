import { useRef, useState, type MouseEvent } from 'react';
import { Icon } from './ui/Icon.js';
import { Button } from './ui/index.js';
import { api } from './api.js';
import { formatBytes } from './formatBytes.js';

interface Props {
  isOpen: boolean;
  onOpen: () => void;
  onEmptied: () => void;
  onError: (e: Error) => void;
}

/** Opens the recycle bin. Hovering shows how much space it takes, and a right click offers to empty it. */
export function RecycleBinButton({ isOpen, onOpen, onEmptied, onError }: Props) {
  const [bytes, setBytes] = useState<number>();
  const menu = useRef<HTMLDivElement>(null);
  const measure = () => {
    api.recycleBin().then((bin) => setBytes(bin.bytes), onError);
  };
  const openMenu = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    measure();
    const box = e.currentTarget.getBoundingClientRect();
    if (!menu.current) return;
    menu.current.style.left = `${box.left + 12}px`;
    menu.current.style.top = `${box.bottom}px`;
    menu.current.showPopover();
  };
  const empty = () => {
    menu.current?.hidePopover();
    if (!confirm('Delete everything in the recycle bin for good? This cannot be undone. Your own words from the chats are kept in short form, unless Memory is off.')) return;
    api.emptyRecycleBin().then(() => {
      setBytes(0);
      onEmptied();
    }, onError);
  };
  const size = bytes === undefined ? '' : formatBytes(bytes);
  return (
    <>
      <Button
        className={isOpen ? 'recycle on' : 'recycle'}
        title={size && `Uses ${size}. Right-click to empty.`}
        onClick={onOpen}
        onMouseEnter={measure}
        onFocus={measure}
        onContextMenu={openMenu}
      >
        <span><Icon name="trash" /> Recycle bin</span> <span className="small muted size">{size}</span>
      </Button>
      <div ref={menu} popover="auto" className="menu">
        <Button disabled={!bytes} onClick={empty}>{bytes ? `Empty recycle bin (${size})` : 'The recycle bin is empty'}</Button>
      </div>
    </>
  );
}
