import { useEffect, useRef } from 'react';

/** Quiet speech should already move the bar visibly. */
const GAIN = 6;

/** Shows how loud the microphone is, so the user can see that it hears them. */
export function LevelMeter({ stream }: { stream: MediaStream }) {
  const bar = useRef<HTMLMeterElement>(null);
  useEffect(() => {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let frame = 0;
    const draw = () => {
      analyser.getFloatTimeDomainData(samples);
      const loudness = Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);
      if (bar.current) bar.current.value = Math.min(1, loudness * GAIN);
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
      void context.close();
    };
  }, [stream]);
  return <meter className="level" ref={bar} min={0} max={1} aria-label="Microphone level" />;
}
