import { Bars3Icon, BookmarkIcon, CheckCircleIcon, CheckIcon, ChevronDownIcon, ChevronRightIcon, Cog6ToothIcon, DocumentTextIcon, ExclamationTriangleIcon, FolderIcon, FolderOpenIcon, MicrophoneIcon, PaperAirplaneIcon, PaperClipIcon, PencilSquareIcon, PlusIcon, PuzzlePieceIcon, Square2StackIcon, StopIcon, TrashIcon, XMarkIcon } from '@heroicons/react/24/outline';
import type { ComponentType, SVGProps } from 'react';
import { deviceName } from '../device.js';
import { MATERIAL, type IconName } from './materialIcons.js';

/** Heroicons (https://heroicons.com, MIT licence) for computers. */
const HERO: Record<IconName, ComponentType<SVGProps<SVGSVGElement>>> = {
  menu: Bars3Icon,
  close: XMarkIcon,
  edit: PencilSquareIcon,
  trash: TrashIcon,
  copy: Square2StackIcon,
  check: CheckIcon,
  done: CheckCircleIcon,
  mic: MicrophoneIcon,
  stop: StopIcon,
  down: ChevronDownIcon,
  right: ChevronRightIcon,
  warning: ExclamationTriangleIcon,
  folder: FolderIcon,
  folderOpen: FolderOpenIcon,
  file: DocumentTextIcon,
  attach: PaperClipIcon,
  send: PaperAirplaneIcon,
  add: PlusIcon,
  saved: BookmarkIcon,
  settings: Cog6ToothIcon,
  skills: PuzzlePieceIcon,
};
const isPhone = deviceName() !== undefined;

/** A picture next to or instead of words. Computers have Heroicons, and phones and tablets the Material icons that people know from there. */
export function Icon({ name, className = 'icon' }: { name: IconName; className?: string }) {
  const Hero = HERO[name];
  return isPhone ? <svg viewBox="0 -960 960 960" fill="currentColor" className={`${className} material`} aria-hidden="true"><path d={MATERIAL[name]} /></svg> : <Hero className={className} aria-hidden="true" />;
}
