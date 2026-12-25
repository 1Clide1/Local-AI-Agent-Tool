import { VIDEO_SECONDS, type MediaKind, type MediaSettings } from '../shared/media.js';

interface Props {
  kind: MediaKind;
  settings: MediaSettings;
  onChange: (settings: MediaSettings) => void;
}

/** Shape and length of the next picture or video. Remembered for each engine. */
export function MediaOptions({ kind, settings, onChange }: Props) {
  const { image, video } = settings;
  if (kind === 'image') {
    return (
      <select aria-label="Shape" className="small" value={image.shape} onChange={(e) => onChange({ ...settings, image: { shape: e.target.value as typeof image.shape } })}>
        <option value="square">Square</option>
        <option value="wide">Wide</option>
        <option value="tall">Tall</option>
      </select>
    );
  }
  return (
    <>
      <select aria-label="Shape" className="small" value={video.shape} onChange={(e) => onChange({ ...settings, video: { ...video, shape: e.target.value as typeof video.shape } })}>
        <option value="wide">Wide</option>
        <option value="tall">Tall</option>
      </select>
      <select aria-label="Length" className="small" value={video.seconds} onChange={(e) => onChange({ ...settings, video: { ...video, seconds: Number(e.target.value) } })}>
        {VIDEO_SECONDS.map((s) => (
          <option key={s} value={s}>{s} seconds</option>
        ))}
      </select>
    </>
  );
}
